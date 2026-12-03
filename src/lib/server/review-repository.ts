import "server-only";
import {
  percentToFraction,
  type InverterSpecInput,
  type PvSpecInput,
} from "@/domain/catalog/spec-schemas";
import {
  extractedModelSchema,
  extractionModelToSpecDefaults,
} from "@/domain/catalog/extraction-schema";
import {
  canPerform,
  evaluateFourEyes,
  evaluatePublishGates,
  evaluateVerifyGates,
  reviewRequirementsFor,
  type ReviewRole,
  type RevisionAction,
  type RevisionState,
} from "@/domain/catalog/review-workflow";
import type { AssetState } from "@/domain/assets/config";
import type { AdminPrincipal } from "./admin-auth";
import { getDb } from "./db";
import { HttpError } from "./http-error";

export interface ReviewQueueRow {
  // Batch id when the agent import force-verified this revision without a human check.
  aiImportBatchId: string | null;
  assetState: AssetState | null;
  category: "inverter" | "pv_module";
  criticalFields: string[];
  exactModel: string;
  hasSourceUrl: boolean;
  manufacturer: string;
  isBifacial: boolean;
  productModelId: string;
  revisionId: string;
  revisionLabel: string;
  requiresEngineeringApproval: boolean;
  specEnteredBy: string | null;
  state: RevisionState;
}

const nextState: Record<RevisionAction, RevisionState> = {
  enter_spec: "extracted_unverified",
  publish: "published",
  recall: "recalled",
  reject: "draft",
  verify: "verified",
};

export async function listReviewQueue(): Promise<ReviewQueueRow[]> {
  const sql = getDb();

  const rows = await sql<Array<Omit<ReviewQueueRow, "criticalFields" | "requiresEngineeringApproval"> & {
    betaVmpSource: "datasheet" | "derived" | null;
    hasMaxDcPower: boolean;
    hasMaxRecommendedPv: boolean;
    inverterType: "string" | "hybrid" | "micro" | null;
  }>>`
    SELECT
      datasheet_revision.id::text AS "revisionId",
      datasheet_revision.revision_label AS "revisionLabel",
      datasheet_revision.state::text AS state,
      datasheet_revision.spec_entered_by::text AS "specEnteredBy",
      (datasheet_revision.source_url IS NOT NULL) AS "hasSourceUrl",
      (
        SELECT verification_event.new_value #>> '{forced,batchId}'
        FROM verification_event
        WHERE verification_event.datasheet_revision_id = datasheet_revision.id
          AND verification_event.new_value #>> '{forced,source}' = 'ai_import'
        ORDER BY verification_event.created_at DESC
        LIMIT 1
      ) AS "aiImportBatchId",
      asset.state::text AS "assetState",
      product_model.id::text AS "productModelId",
      product_model.exact_model AS "exactModel",
      product_model.category::text AS category,
      manufacturer.name AS manufacturer,
      COALESCE(
        pv_module_spec.beta_vmp_source,
        CASE WHEN pv_module_spec.beta_vmp_per_c IS NOT NULL THEN 'datasheet' END
      ) AS "betaVmpSource",
      (inverter_spec.max_dc_power_wp IS NOT NULL) AS "hasMaxDcPower",
      (inverter_spec.max_recommended_pv_wp IS NOT NULL) AS "hasMaxRecommendedPv",
      inverter_spec.inverter_type AS "inverterType",
      (COALESCE(pv_module_spec.bifaciality_factor, 0) > 0) AS "isBifacial"
    FROM datasheet_revision
    JOIN product_model ON product_model.id = datasheet_revision.product_model_id
    JOIN manufacturer ON manufacturer.id = product_model.manufacturer_id
    LEFT JOIN datasheet_asset
      ON datasheet_asset.datasheet_revision_id = datasheet_revision.id
      AND datasheet_asset.role = 'original'
    LEFT JOIN asset ON asset.id = datasheet_asset.asset_id
    LEFT JOIN pv_module_spec ON pv_module_spec.datasheet_revision_id = datasheet_revision.id
    LEFT JOIN inverter_spec ON inverter_spec.datasheet_revision_id = datasheet_revision.id
    WHERE datasheet_revision.state IN ('draft', 'extracted_unverified', 'verified')
    ORDER BY datasheet_revision.created_at DESC
    LIMIT 100
  `;

  return rows.map((row) => {
    const context = {
      betaVmpSource: row.betaVmpSource,
      hasMaxDcPower: row.hasMaxDcPower,
      hasMaxRecommendedPv: row.hasMaxRecommendedPv,
      inverterType: row.inverterType,
    };
    return {
      ...row,
      criticalFields: reviewRequirementsFor(row.category, context).criticalFields,
      requiresEngineeringApproval: row.betaVmpSource === "derived",
    };
  });
}

export async function deleteDraftRevision(input: {
  actor: AdminPrincipal;
  revisionId: string;
}) {
  if (!input.actor.roles.some((role) => role.code === "account_admin" || role.code === "super_admin")) {
    throw new HttpError(403, "DRAFT_DELETE_NOT_ALLOWED", "เฉพาะ Account Admin หรือ Super Admin ที่ลบ Draft ได้");
  }

  const sql = getDb();

  return sql.begin(async (transaction) => {
    const [revision] = await transaction<
      Array<{
        revisionId: string;
        revisionLabel: string;
        state: RevisionState;
        snapshot: Record<string, unknown>;
      }>
    >`
      SELECT
        datasheet_revision.id::text AS "revisionId",
        datasheet_revision.revision_label AS "revisionLabel",
        datasheet_revision.state::text AS state,
        jsonb_build_object(
          'revision', jsonb_build_object(
            'id', datasheet_revision.id,
            'productModelId', datasheet_revision.product_model_id,
            'revisionLabel', datasheet_revision.revision_label,
            'issueDate', datasheet_revision.issue_date,
            'sourceUrl', datasheet_revision.source_url,
            'storageKey', datasheet_revision.storage_key,
            'sha256', datasheet_revision.sha256,
            'language', datasheet_revision.language,
            'suggestedInverterType', datasheet_revision.suggested_inverter_type,
            'state', datasheet_revision.state,
            'createdAt', datasheet_revision.created_at
          ),
          'productModel', jsonb_build_object(
            'id', product_model.id,
            'manufacturer', manufacturer.name,
            'category', product_model.category,
            'exactModel', product_model.exact_model,
            'market', product_model.market
          ),
          'pvModuleSpec', (
            SELECT to_jsonb(pv_module_spec)
            FROM pv_module_spec
            WHERE pv_module_spec.datasheet_revision_id = datasheet_revision.id
          ),
          'inverterSpec', (
            SELECT to_jsonb(inverter_spec)
            FROM inverter_spec
            WHERE inverter_spec.datasheet_revision_id = datasheet_revision.id
          ),
          'mpptTrackers', COALESCE((
            SELECT jsonb_agg(to_jsonb(mppt_tracker) ORDER BY mppt_tracker.tracker_index)
            FROM mppt_tracker
            WHERE mppt_tracker.inverter_revision_id = datasheet_revision.id
          ), '[]'::jsonb),
          'verificationEvents', COALESCE((
            SELECT jsonb_agg(to_jsonb(verification_event) ORDER BY verification_event.created_at)
            FROM verification_event
            WHERE verification_event.datasheet_revision_id = datasheet_revision.id
          ), '[]'::jsonb),
          'assets', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'asset', to_jsonb(asset),
              'role', datasheet_asset.role,
              'scanEvents', COALESCE((
                SELECT jsonb_agg(to_jsonb(asset_scan_event) ORDER BY asset_scan_event.created_at)
                FROM asset_scan_event
                WHERE asset_scan_event.asset_id = asset.id
              ), '[]'::jsonb)
            ))
            FROM datasheet_asset
            JOIN asset ON asset.id = datasheet_asset.asset_id
            WHERE datasheet_asset.datasheet_revision_id = datasheet_revision.id
          ), '[]'::jsonb)
        ) AS snapshot
      FROM datasheet_revision
      JOIN product_model ON product_model.id = datasheet_revision.product_model_id
      JOIN manufacturer ON manufacturer.id = product_model.manufacturer_id
      WHERE datasheet_revision.id = ${input.revisionId}::uuid
      FOR UPDATE OF datasheet_revision
    `;

    if (!revision) {
      throw new HttpError(404, "REVISION_NOT_FOUND", "ไม่พบ Draft ที่ระบุ");
    }
    if (revision.state !== "draft") {
      throw new HttpError(409, "REVISION_NOT_DRAFT", "ลบได้เฉพาะ revision สถานะ Draft เท่านั้น");
    }

    const linkedAssets = await transaction<
      Array<{ assetId: string; bucket: string; objectKey: string; storageProvider: string }>
    >`
      SELECT
        asset.id::text AS "assetId",
        asset.bucket,
        asset.object_key AS "objectKey",
        asset.storage_provider AS "storageProvider"
      FROM datasheet_asset
      JOIN asset ON asset.id = datasheet_asset.asset_id
      WHERE datasheet_asset.datasheet_revision_id = ${input.revisionId}::uuid
    `;

    await transaction`
      INSERT INTO audit_event (
        actor_id, organization_id, action, entity_type, entity_id, before_json, after_json
      ) VALUES (
        ${input.actor.userId}::uuid,
        NULL,
        'revision.delete_draft',
        'datasheet_revision',
        ${input.revisionId}::uuid,
        ${transaction.json(revision.snapshot as Parameters<typeof transaction.json>[0])},
        ${transaction.json({ deleted: true, revisionId: input.revisionId, revisionLabel: revision.revisionLabel })}
      )
    `;

    await transaction`DELETE FROM mppt_tracker WHERE inverter_revision_id = ${input.revisionId}::uuid`;
    await transaction`DELETE FROM pv_module_spec WHERE datasheet_revision_id = ${input.revisionId}::uuid`;
    await transaction`DELETE FROM inverter_spec WHERE datasheet_revision_id = ${input.revisionId}::uuid`;
    await transaction`DELETE FROM verification_event WHERE datasheet_revision_id = ${input.revisionId}::uuid`;
    await transaction`DELETE FROM datasheet_asset WHERE datasheet_revision_id = ${input.revisionId}::uuid`;

    const cleanupObjects: Array<{
      bucket: string;
      objectKey: string;
      storageProvider: string;
    }> = [];
    for (const asset of linkedAssets) {
      const [unlinkedAsset] = await transaction<
        Array<{ bucket: string; objectKey: string; storageProvider: string }>
      >`
        UPDATE asset
        SET state = 'deleted', deleted_at = now(), updated_at = now()
        WHERE id = ${asset.assetId}::uuid
          AND state <> 'deleted'
          AND NOT EXISTS (
            SELECT 1 FROM datasheet_asset WHERE datasheet_asset.asset_id = asset.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM product_media WHERE product_media.asset_id = asset.id
          )
        RETURNING bucket, object_key AS "objectKey", storage_provider AS "storageProvider"
      `;

      if (unlinkedAsset) {
        cleanupObjects.push({
          bucket: unlinkedAsset.bucket,
          objectKey: unlinkedAsset.objectKey,
          storageProvider: unlinkedAsset.storageProvider,
        });
      }
    }

    await transaction`DELETE FROM datasheet_revision WHERE id = ${input.revisionId}::uuid`;
    return { cleanupObjects };
  });
}

export async function applyReviewAction(input: {
  action: RevisionAction;
  actor: AdminPrincipal;
  confirmedFields: string[];
  // Set only by the agent import path. Skips the manual tick list and the four-eyes rule for
  // a revision the server itself judged confident. Recorded in verification_event and audit.
  force?: { batchId: string; hesitation: number };
  note: string | null;
  overrideReason: string | null;
  reason: string | null;
  revisionId: string;
}) {
  const sql = getDb();
  const roles = input.actor.roles.map((role) => role.code as ReviewRole);
  const eventReason =
    input.reason ?? input.overrideReason ?? input.note ?? `${input.action} by reviewer`;

  return sql.begin(async (transaction) => {
    const [revision] = await transaction<
      Array<{
        category: "inverter" | "pv_module";
        betaVmpSource: "datasheet" | "derived" | null;
        hasAvailableFile: boolean;
        hasSourceUrl: boolean;
        hasSpec: boolean;
        hasMaxDcPower: boolean;
        hasMaxRecommendedPv: boolean;
        inverterType: "string" | "hybrid" | "micro" | null;
        isBifacial: boolean;
        productModelId: string;
        sourcePages: Record<string, string | undefined>;
        specEnteredBy: string | null;
        state: RevisionState;
      }>
    >`
      SELECT
        datasheet_revision.state::text AS state,
        datasheet_revision.product_model_id::text AS "productModelId",
        product_model.category::text AS category,
        datasheet_revision.spec_entered_by::text AS "specEnteredBy",
        datasheet_revision.spec_source_pages AS "sourcePages",
        (
          SELECT COALESCE(
            beta_vmp_source,
            CASE WHEN beta_vmp_per_c IS NOT NULL THEN 'datasheet' END
          )
          FROM pv_module_spec
          WHERE datasheet_revision_id = datasheet_revision.id
        ) AS "betaVmpSource",
        EXISTS (
          SELECT 1 FROM inverter_spec
          WHERE datasheet_revision_id = datasheet_revision.id AND max_dc_power_wp IS NOT NULL
        ) AS "hasMaxDcPower",
        EXISTS (
          SELECT 1 FROM inverter_spec
          WHERE datasheet_revision_id = datasheet_revision.id AND max_recommended_pv_wp IS NOT NULL
        ) AS "hasMaxRecommendedPv",
        (
          SELECT inverter_type
          FROM inverter_spec
          WHERE datasheet_revision_id = datasheet_revision.id
        ) AS "inverterType",
        EXISTS (
          SELECT 1 FROM pv_module_spec
          WHERE datasheet_revision_id = datasheet_revision.id
            AND COALESCE(bifaciality_factor, 0) > 0
        ) AS "isBifacial",
        (datasheet_revision.source_url IS NOT NULL) AS "hasSourceUrl",
        EXISTS (
          SELECT 1
          FROM datasheet_asset
          JOIN asset ON asset.id = datasheet_asset.asset_id
          WHERE datasheet_asset.datasheet_revision_id = datasheet_revision.id
            AND datasheet_asset.role = 'original'
            AND asset.state = 'available'
        ) AS "hasAvailableFile",
        (
          EXISTS (SELECT 1 FROM pv_module_spec WHERE pv_module_spec.datasheet_revision_id = datasheet_revision.id)
          OR EXISTS (SELECT 1 FROM inverter_spec WHERE inverter_spec.datasheet_revision_id = datasheet_revision.id)
        ) AS "hasSpec"
      FROM datasheet_revision
      JOIN product_model ON product_model.id = datasheet_revision.product_model_id
      WHERE datasheet_revision.id = ${input.revisionId}
      FOR UPDATE OF datasheet_revision
    `;

    if (!revision) {
      throw new HttpError(404, "REVISION_NOT_FOUND", "ไม่พบ Datasheet revision ที่ระบุ");
    }

    if (!canPerform(input.action, revision.state, roles)) {
      throw new HttpError(
        403,
        "REVIEW_ACTION_NOT_ALLOWED",
        "สิทธิ์หรือสถานะของ revision นี้ไม่อนุญาตให้ทำรายการนี้",
      );
    }

    if (input.action === "verify") {
      if (!revision.hasSpec) {
        throw new HttpError(409, "SPEC_MISSING", "ยังไม่มีสเปกที่กรอกสำหรับ revision นี้");
      }

      const fourEyes = evaluateFourEyes({
        actorId: input.actor.userId,
        overrideReason: input.overrideReason,
        specEnteredBy: revision.specEnteredBy,
      });
      if (!fourEyes.allowed && !input.force) {
        throw new HttpError(
          403,
          "FOUR_EYES_REQUIRED",
          "ผู้ที่กรอกสเปกยืนยันเองได้ต่อเมื่อระบุเหตุผลอย่างน้อย 10 ตัวอักษร (บันทึกไว้)",
        );
      }

      if (revision.betaVmpSource === "derived") {
        const isSuperAdmin = input.actor.roles.some((role) => role.code === "super_admin");
        if (!isSuperAdmin) {
          throw new HttpError(
            403,
            "ENGINEERING_APPROVAL_REQUIRED",
            "βVmp แบบ Derived ต้องให้ Super Admin อนุมัติ",
          );
        }
        if (!input.overrideReason || input.overrideReason.trim().length < 10) {
          throw new HttpError(
            409,
            "ENGINEERING_APPROVAL_NOTE_REQUIRED",
            "กรุณาระบุเหตุผลอนุมัติค่า βVmp แบบ Derived อย่างน้อย 10 ตัวอักษร",
          );
        }
      }

      const gate = evaluateVerifyGates({
        category: revision.category,
        confirmedFields: input.confirmedFields,
        context: {
          betaVmpSource: revision.betaVmpSource,
          hasMaxDcPower: revision.hasMaxDcPower,
          hasMaxRecommendedPv: revision.hasMaxRecommendedPv,
          inverterType: revision.inverterType,
        },
        sourcePages: revision.sourcePages,
        state: revision.state,
      });
      if (!gate.ready && !input.force) {
        throw new HttpError(409, "VERIFY_GATES_FAILED", gate.blockers.join(" · "));
      }
    }

    if (input.action === "publish") {
      const gate = evaluatePublishGates({
        hasAvailableFile: revision.hasAvailableFile,
        hasSourceUrl: revision.hasSourceUrl,
        state: revision.state,
      });
      if (!gate.ready) throw new HttpError(409, "PUBLISH_GATES_FAILED", gate.blockers.join(" · "));
    }

    const next = nextState[input.action];

    // Supersede the previous published revision first so the one-published index holds.
    if (next === "published") {
      await transaction`
        UPDATE datasheet_revision
        SET state = 'superseded'
        WHERE product_model_id = ${revision.productModelId}::uuid
          AND state = 'published'
          AND id <> ${input.revisionId}::uuid
      `;
    }

    await transaction`
      UPDATE datasheet_revision
      SET
        state = ${next}::record_status,
        verified_at = CASE WHEN ${next} = 'verified' THEN now() ELSE verified_at END,
        verified_by = CASE WHEN ${next} = 'verified' THEN ${input.actor.userId}::uuid ELSE verified_by END,
        published_at = CASE WHEN ${next} = 'published' THEN now() ELSE published_at END,
        review_note = COALESCE(${eventReason}, review_note)
      WHERE id = ${input.revisionId}::uuid
    `;

    if (next === "verified" && revision.betaVmpSource === "derived") {
      await transaction`
        UPDATE pv_module_spec
        SET
          beta_vmp_approved_by = ${input.actor.userId}::uuid,
          beta_vmp_approved_at = now(),
          beta_vmp_approval_note = ${input.overrideReason}
        WHERE datasheet_revision_id = ${input.revisionId}::uuid
      `;
    }

    if (next === "published") {
      await transaction`
        UPDATE product_model SET status = 'published', updated_at = now()
        WHERE id = ${revision.productModelId}::uuid
      `;
    }
    if (next === "recalled") {
      await transaction`
        UPDATE product_model SET status = 'recalled', updated_at = now()
        WHERE id = ${revision.productModelId}::uuid
      `;
    }

    await transaction`
      INSERT INTO verification_event (
        datasheet_revision_id, field_path, old_value, new_value, reason, actor_id
      ) VALUES (
        ${input.revisionId}::uuid,
        'state',
        ${transaction.json({ state: revision.state })},
        ${transaction.json({
          confirmedFields: input.confirmedFields,
          bifacialPolicy: revision.isBifacial ? "front_side_only_system_override" : null,
          forced: input.force ? { ...input.force, source: "ai_import" } : null,
          selfVerified: input.action === "verify" && revision.specEnteredBy === input.actor.userId,
          state: next,
        })},
        ${eventReason},
        ${input.actor.userId}::uuid
      )
    `;

    await transaction`
      INSERT INTO audit_event (
        actor_id, organization_id, action, entity_type, entity_id, before_json, after_json
      ) VALUES (
        ${input.actor.userId}::uuid,
        NULL,
        ${`revision.${input.action}`},
        'datasheet_revision',
        ${input.revisionId}::uuid,
        ${transaction.json({ state: revision.state })},
        ${transaction.json({
          bifacialPolicy: revision.isBifacial ? "front_side_only_system_override" : null,
          forced: input.force ? { ...input.force, source: "ai_import" } : null,
          state: next,
        })}
      )
    `;

    return { next };
  });
}

const specValueKeys = [
  "alphaIscPercentPerC",
  "betaVmpDerivation",
  "betaVmpPercentPerC",
  "betaVmpSource",
  "betaVocPercentPerC",
  "bifacialityFactor",
  "gammaPmaxPercentPerC",
  "iscA",
  "impA",
  "inverterType",
  "batteryVoltageClass",
  "maxDcPowerWp",
  "maxDcVoltageV",
  "maxRecommendedPvWp",
  "maxSystemVoltageV",
  "pmaxWp",
  "phaseCount",
  "ratedAcKw",
  "startupVoltageV",
  "vmpV",
  "vocV",
] as const;

export interface RevisionSpecTarget {
  category: "inverter" | "pv_module";
  exactModel: string;
  hasPdfPreview: boolean;
  manufacturer: string;
  revisionId: string;
  revisionLabel: string;
  state: RevisionState;
  // Flat form defaults keyed by input name. Empty when the spec has not been entered yet.
  values: Record<string, string>;
  trackers: Array<Record<string, string>>;
}

export async function getRevisionSpecTarget(revisionId: string): Promise<RevisionSpecTarget | null> {
  const sql = getDb();

  const [row] = await sql<
    Array<{
      category: "inverter" | "pv_module";
      exactModel: string;
      extractionModel: unknown | null;
      hasPdfPreview: boolean;
      manufacturer: string;
      revisionLabel: string;
      sourcePages: Record<string, string>;
      sourceUrl: string | null;
      state: RevisionState;
      betaVmpPercentPerC: string | null;
      betaVmpDerivation: string | null;
      betaVmpSource: "datasheet" | "derived" | null;
      betaVocPercentPerC: string | null;
      alphaIscPercentPerC: string | null;
      bifacialityFactor: string | null;
      iscA: string | null;
      impA: string | null;
      gammaPmaxPercentPerC: string | null;
      maxDcPowerWp: string | null;
      maxDcVoltageV: string | null;
      maxRecommendedPvWp: string | null;
      maxSystemVoltageV: string | null;
      pmaxWp: string | null;
      ratedAcKw: string | null;
      startupVoltageV: string | null;
      inverterType: string | null;
      batteryVoltageClass: string | null;
      phaseCount: string | null;
      vmpV: string | null;
      vocV: string | null;
    }>
  >`
    SELECT
      product_model.category::text AS category,
      product_model.exact_model AS "exactModel",
      manufacturer.name AS manufacturer,
      datasheet_revision.revision_label AS "revisionLabel",
      datasheet_revision.state::text AS state,
      datasheet_revision.source_url AS "sourceUrl",
      datasheet_revision.spec_source_pages AS "sourcePages",
      EXISTS (
        SELECT 1
        FROM datasheet_asset AS preview_link
        JOIN asset AS preview_asset ON preview_asset.id = preview_link.asset_id
        WHERE preview_link.datasheet_revision_id = datasheet_revision.id
          AND preview_link.role = 'original'
          AND preview_asset.state = 'available'
      ) AS "hasPdfPreview",
      extraction_candidate.model_json AS "extractionModel",
      (pv_module_spec.beta_voc_per_c * 100)::text AS "betaVocPercentPerC",
      (pv_module_spec.beta_vmp_per_c * 100)::text AS "betaVmpPercentPerC",
      (pv_module_spec.alpha_isc_per_c * 100)::text AS "alphaIscPercentPerC",
      (pv_module_spec.gamma_pmax_per_c * 100)::text AS "gammaPmaxPercentPerC",
      pv_module_spec.beta_vmp_source AS "betaVmpSource",
      pv_module_spec.beta_vmp_derivation AS "betaVmpDerivation",
      pv_module_spec.bifaciality_factor::text AS "bifacialityFactor",
      pv_module_spec.isc_a::text AS "iscA",
      pv_module_spec.imp_a::text AS "impA",
      pv_module_spec.max_system_voltage_v::text AS "maxSystemVoltageV",
      pv_module_spec.pmax_wp::text AS "pmaxWp",
      pv_module_spec.voc_v::text AS "vocV",
      pv_module_spec.vmp_v::text AS "vmpV",
      COALESCE(
        inverter_spec.inverter_type,
        datasheet_revision.suggested_inverter_type
      ) AS "inverterType",
      inverter_spec.battery_voltage_class AS "batteryVoltageClass",
      inverter_spec.max_dc_power_wp::text AS "maxDcPowerWp",
      inverter_spec.max_dc_voltage_v::text AS "maxDcVoltageV",
      inverter_spec.max_recommended_pv_wp::text AS "maxRecommendedPvWp",
      inverter_spec.phase_count::text AS "phaseCount",
      inverter_spec.rated_ac_kw::text AS "ratedAcKw",
      inverter_spec.startup_voltage_v::text AS "startupVoltageV"
    FROM datasheet_revision
    JOIN product_model ON product_model.id = datasheet_revision.product_model_id
    JOIN manufacturer ON manufacturer.id = product_model.manufacturer_id
    LEFT JOIN pv_module_spec ON pv_module_spec.datasheet_revision_id = datasheet_revision.id
    LEFT JOIN inverter_spec ON inverter_spec.datasheet_revision_id = datasheet_revision.id
    LEFT JOIN datasheet_extraction_candidate AS extraction_candidate
      ON extraction_candidate.revision_id = datasheet_revision.id
    WHERE datasheet_revision.id = ${revisionId}::uuid
  `;

  if (!row) return null;

  const storedTrackerRows = await sql<Array<Record<string, string>>>`
    SELECT
      input_count::text AS "inputCount",
      max_operating_current_a::text AS "maxOperatingCurrentA",
      max_short_circuit_current_a::text AS "maxShortCircuitCurrentA",
      mppt_min_v::text AS "mpptMinV",
      mppt_max_v::text AS "mpptMaxV"
    FROM mppt_tracker
    WHERE inverter_revision_id = ${revisionId}::uuid
    ORDER BY tracker_index
  `;
  let trackerRows: Array<Record<string, string>> = [...storedTrackerRows];

  const { category, exactModel, hasPdfPreview, manufacturer, revisionLabel, sourcePages, sourceUrl, state } = row;
  const values: Record<string, string> = {};
  for (const key of specValueKeys) {
    const value = row[key];
    if (value) values[key] = value;
  }
  if (sourceUrl) values.sourceUrl = sourceUrl;
  for (const [key, value] of Object.entries(sourcePages ?? {})) {
    if (typeof value === "string") values[`sourcePages.${key}`] = value;
  }

  const proposal = extractedModelSchema.safeParse(row.extractionModel);
  if (proposal.success) {
    const defaults = extractionModelToSpecDefaults(proposal.data);
    for (const [key, value] of Object.entries(defaults.values)) {
      if (!(key in values)) values[key] = value;
    }
    if (trackerRows.length === 0) trackerRows = defaults.trackers;
  }

  return {
    category,
    exactModel,
    hasPdfPreview,
    manufacturer,
    revisionId,
    revisionLabel,
    state,
    trackers: trackerRows,
    values,
  };
}

export async function findAdminPreviewableDatasheet(revisionId: string) {
  const sql = getDb();
  const [asset] = await sql<Array<{ filename: string; objectKey: string }>>`
    SELECT
      asset.original_filename AS filename,
      asset.object_key AS "objectKey"
    FROM datasheet_revision
    JOIN datasheet_asset
      ON datasheet_asset.datasheet_revision_id = datasheet_revision.id
      AND datasheet_asset.role = 'original'
    JOIN asset ON asset.id = datasheet_asset.asset_id
    WHERE datasheet_revision.id = ${revisionId}::uuid
      AND asset.state = 'available'
    LIMIT 1
  `;

  if (!asset) {
    throw new HttpError(
      404,
      "DATASHEET_PREVIEW_NOT_AVAILABLE",
      "PDF จะเปิดดูได้หลัง Malware scan ผ่านแล้ว",
    );
  }

  return asset;
}

export type EnterSpecInput =
  | { actor: AdminPrincipal; category: "pv_module"; revisionId: string; spec: PvSpecInput }
  | { actor: AdminPrincipal; category: "inverter"; revisionId: string; spec: InverterSpecInput };

// Writes the entered spec and moves the revision to extracted_unverified. Replaces any spec
// already on the revision so re-entry after "send back" does not leave stale rows.
export async function enterRevisionSpec(input: EnterSpecInput) {
  const sql = getDb();
  const roles = input.actor.roles.map((role) => role.code as ReviewRole);
  const sourcePages = input.spec.sourcePages;

  return sql.begin(async (transaction) => {
    const [revision] = await transaction<
      Array<{ category: "inverter" | "pv_module"; state: RevisionState }>
    >`
      SELECT
        datasheet_revision.state::text AS state,
        product_model.category::text AS category
      FROM datasheet_revision
      JOIN product_model ON product_model.id = datasheet_revision.product_model_id
      WHERE datasheet_revision.id = ${input.revisionId}::uuid
      FOR UPDATE OF datasheet_revision
    `;

    if (!revision) {
      throw new HttpError(404, "REVISION_NOT_FOUND", "ไม่พบ Datasheet revision ที่ระบุ");
    }
    if (revision.category !== input.category) {
      throw new HttpError(409, "CATEGORY_MISMATCH", "ประเภทสินค้าไม่ตรงกับ revision นี้");
    }
    if (!canPerform("enter_spec", revision.state, roles)) {
      throw new HttpError(
        403,
        "REVIEW_ACTION_NOT_ALLOWED",
        "สิทธิ์หรือสถานะของ revision นี้ไม่อนุญาตให้ทำรายการนี้",
      );
    }

    if (input.category === "pv_module") {
      const spec = input.spec;
      await transaction`
        DELETE FROM pv_module_spec WHERE datasheet_revision_id = ${input.revisionId}::uuid
      `;
      await transaction`
        INSERT INTO pv_module_spec (
          datasheet_revision_id,
          pmax_wp,
          voc_v,
          vmp_v,
          isc_a,
          imp_a,
          beta_voc_per_c,
          beta_vmp_per_c,
          alpha_isc_per_c,
          gamma_pmax_per_c,
          beta_vmp_source,
          beta_vmp_derivation,
          bifaciality_factor,
          max_system_voltage_v
        )
        VALUES (
          ${input.revisionId}::uuid,
          ${spec.pmaxWp},
          ${spec.vocV},
          ${spec.vmpV},
          ${spec.iscA},
          ${spec.impA},
          ${percentToFraction(spec.betaVocPercentPerC)},
          ${percentToFraction(spec.betaVmpPercentPerC)},
          ${percentToFraction(spec.alphaIscPercentPerC)},
          ${percentToFraction(spec.gammaPmaxPercentPerC)},
          ${spec.betaVmpSource},
          ${spec.betaVmpDerivation},
          ${spec.bifacialityFactor},
          ${spec.maxSystemVoltageV}
        )
      `;
    } else {
      const spec = input.spec;
      await transaction`
        DELETE FROM mppt_tracker WHERE inverter_revision_id = ${input.revisionId}::uuid
      `;
      await transaction`
        DELETE FROM inverter_spec WHERE datasheet_revision_id = ${input.revisionId}::uuid
      `;
      await transaction`
        INSERT INTO inverter_spec (
          datasheet_revision_id,
          rated_ac_kw,
          max_dc_voltage_v,
          max_recommended_pv_wp,
          max_dc_power_wp,
          startup_voltage_v,
          inverter_type,
          phase_count,
          battery_voltage_class
        )
        VALUES (
          ${input.revisionId}::uuid,
          ${spec.ratedAcKw},
          ${spec.maxDcVoltageV},
          ${spec.maxRecommendedPvWp},
          ${spec.maxDcPowerWp},
          ${spec.startupVoltageV},
          ${spec.inverterType},
          ${spec.phaseCount},
          ${spec.batteryVoltageClass}
        )
      `;
      for (const [index, tracker] of spec.trackers.entries()) {
        await transaction`
          INSERT INTO mppt_tracker (
            inverter_revision_id,
            tracker_index,
            mppt_min_v,
            mppt_max_v,
            max_operating_current_a,
            max_short_circuit_current_a,
            input_count
          )
          VALUES (
            ${input.revisionId}::uuid,
            ${index + 1},
            ${tracker.mpptMinV},
            ${tracker.mpptMaxV},
            ${tracker.maxOperatingCurrentA},
            ${tracker.maxShortCircuitCurrentA},
            ${tracker.inputCount}
          )
        `;
      }
    }

    // source_url is kept when the form leaves it blank: uploaded revisions rely on storage_key,
    // and the table requires one of the two.
    await transaction`
      UPDATE datasheet_revision
      SET
        state = 'extracted_unverified',
        source_url = COALESCE(${input.spec.sourceUrl}, source_url),
        spec_source_pages = ${transaction.json(sourcePages)},
        spec_entered_by = ${input.actor.userId}::uuid,
        spec_entered_at = now(),
        review_note = NULL
      WHERE id = ${input.revisionId}::uuid
    `;

    await transaction`
      INSERT INTO verification_event (
        datasheet_revision_id, field_path, old_value, new_value, reason, actor_id
      ) VALUES (
        ${input.revisionId}::uuid,
        'state',
        ${transaction.json({ state: revision.state })},
        ${transaction.json({ state: "extracted_unverified" })},
        'enter_spec by reviewer',
        ${input.actor.userId}::uuid
      )
    `;

    await transaction`
      INSERT INTO audit_event (
        actor_id, organization_id, action, entity_type, entity_id, before_json, after_json
      ) VALUES (
        ${input.actor.userId}::uuid,
        NULL,
        'revision.enter_spec',
        'datasheet_revision',
        ${input.revisionId}::uuid,
        ${transaction.json({ state: revision.state })},
        ${transaction.json({ state: "extracted_unverified" })}
      )
    `;
  });
}
