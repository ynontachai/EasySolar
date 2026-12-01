import "server-only";
import { randomUUID } from "node:crypto";
import type { ExtractedImportUploadIntent } from "@/domain/catalog/extraction-schema";
import type { ExtractedImportPreflightInput } from "@/domain/catalog/extraction-schema";
import { groupExtractedModelFamilies } from "@/domain/catalog/extraction-schema";
import {
  classifyImportModels,
  type ExtractedImportPreflightResult,
  type ExistingImportModel,
} from "@/domain/catalog/import-preflight";
import type { AdminPrincipal } from "./admin-auth";
import { getDb } from "./db";
import { HttpError } from "./http-error";
import { createDatasheetImportObjectKey } from "./object-storage";
import { getStorageRuntimeConfig } from "./runtime-config";

export interface ExtractedImportUploadRecord {
  assetId: string;
  importId: string;
  objectKey: string;
  revisions: Array<{ exactModel: string; revisionId: string }>;
}

export async function previewExtractedImport(
  input: ExtractedImportPreflightInput,
): Promise<ExtractedImportPreflightResult> {
  const sql = getDb();
  const category = input.extraction.template_id === "pv-module" ? "pv_module" : "inverter";
  const market = input.market.toUpperCase();
  const [manufacturer] = await sql<Array<{ id: string; name: string }>>`
    SELECT id::text AS id, name
    FROM manufacturer
    WHERE lower(name) = lower(${input.extraction.manufacturer.value})
    LIMIT 1
  `;

  let existingModels: ExistingImportModel[] = [];
  const familyGroups = groupExtractedModelFamilies(input.extraction);
  let existingFamilyIdentifiers = new Set<string>();
  if (manufacturer) {
    const normalizedModels = input.extraction.models.map((model) =>
      model.exact_model.toLocaleLowerCase("en-US"),
    );
    const rows = await sql<
      Array<{
        category: "inverter" | "pv_module";
        exactModel: string;
        revisionLabel: string | null;
      }>
    >`
      SELECT
        product_model.category::text AS category,
        product_model.exact_model AS "exactModel",
        datasheet_revision.revision_label AS "revisionLabel"
      FROM product_model
      LEFT JOIN datasheet_revision ON datasheet_revision.product_model_id = product_model.id
      WHERE product_model.manufacturer_id = ${manufacturer.id}::uuid
        AND product_model.market = ${market}
        AND lower(product_model.exact_model) IN ${sql(normalizedModels)}
      ORDER BY product_model.exact_model, datasheet_revision.created_at
    `;
    const grouped = new Map<string, ExistingImportModel>();
    for (const row of rows) {
      const key = row.exactModel.toLocaleLowerCase("en-US");
      const current = grouped.get(key) ?? {
        category: row.category,
        exactModel: row.exactModel,
        revisionLabels: [],
      };
      if (row.revisionLabel) current.revisionLabels.push(row.revisionLabel);
      grouped.set(key, current);
    }
    existingModels = [...grouped.values()];

    if (familyGroups.families.length > 0) {
      const normalizedFamilies = familyGroups.families.map((family) =>
        family.identifier.toLocaleLowerCase("en-US"),
      );
      const rows = await sql<Array<{ identifier: string }>>`
        SELECT family_identifier AS identifier
        FROM product_family
        WHERE manufacturer_id = ${manufacturer.id}::uuid
          AND category = ${category}
          AND market = ${market}
          AND lower(family_identifier) IN ${sql(normalizedFamilies)}
      `;
      existingFamilyIdentifiers = new Set(
        rows.map((row) => row.identifier.toLocaleLowerCase("en-US")),
      );
    }
  }

  const models = classifyImportModels({
    category,
    exactModels: input.extraction.models.map((model) => model.exact_model),
    existingModels,
    revisionLabel: input.revisionLabel,
  });
  const blockedModels = models.filter((model) =>
    model.status === "REVISION_EXISTS" || model.status === "CATEGORY_CONFLICT"
  ).length;
  const blocked = blockedModels + familyGroups.errors.length;
  const families = familyGroups.families.map((family) => ({
    displayName: family.displayName,
    identifier: family.identifier,
    status: existingFamilyIdentifiers.has(family.identifier.toLocaleLowerCase("en-US"))
      ? "EXISTING_FAMILY" as const
      : "NEW_FAMILY" as const,
    variantCount: family.models.length,
  }));

  return {
    canImport: blocked === 0,
    manufacturer: {
      inputName: input.extraction.manufacturer.value,
      matchedName: manufacturer?.name ?? null,
      status: manufacturer ? "EXISTING" : "NEW",
    },
    families,
    familyErrors: familyGroups.errors,
    market,
    models,
    revisionLabel: input.revisionLabel,
    summary: {
      blocked,
      existingFamilies: families.filter((family) => family.status === "EXISTING_FAMILY").length,
      newFamilies: families.filter((family) => family.status === "NEW_FAMILY").length,
      newModels: models.filter((model) => model.status === "NEW_MODEL").length,
      newRevisions: models.filter((model) => model.status === "NEW_REVISION").length,
    },
  };
}

export async function createExtractedImportUploadRecord(
  principal: AdminPrincipal,
  input: ExtractedImportUploadIntent,
): Promise<ExtractedImportUploadRecord> {
  const sql = getDb();
  const storage = getStorageRuntimeConfig();
  const familyGroups = groupExtractedModelFamilies(input.extraction);
  if (familyGroups.errors.length > 0) {
    throw new HttpError(
      422,
      "PV_MODEL_FAMILY_REQUIRED",
      familyGroups.errors.join("; "),
    );
  }

  const [pendingImport] = await sql<
    Array<{ assetId: string; importId: string; objectKey: string }>
  >`
    SELECT
      asset.id::text AS "assetId",
      datasheet_extraction_import.id::text AS "importId",
      asset.object_key AS "objectKey"
    FROM datasheet_extraction_import
    JOIN asset ON asset.id = datasheet_extraction_import.asset_id
    WHERE datasheet_extraction_import.created_by = ${principal.userId}::uuid
      AND datasheet_extraction_import.source_output = ${sql.json(input.extraction)}::jsonb
      AND asset.original_filename = ${input.filename}
      AND asset.sha256 = ${input.sha256Hex}
      AND asset.state = 'pending_upload'
    ORDER BY datasheet_extraction_import.created_at DESC
    LIMIT 1
  `;

  if (pendingImport) {
    const revisions = await sql<ExtractedImportUploadRecord["revisions"]>`
      SELECT
        product_model.exact_model AS "exactModel",
        datasheet_revision.id::text AS "revisionId"
      FROM datasheet_extraction_candidate
      JOIN datasheet_revision
        ON datasheet_revision.id = datasheet_extraction_candidate.revision_id
      JOIN product_model ON product_model.id = datasheet_revision.product_model_id
      WHERE datasheet_extraction_candidate.import_id = ${pendingImport.importId}::uuid
        AND datasheet_revision.revision_label = ${input.revisionLabel}
        AND datasheet_revision.language = ${input.language.toLowerCase()}
        AND product_model.market = ${input.market.toUpperCase()}
      ORDER BY datasheet_extraction_candidate.model_index
    `;

    if (
      revisions.length === input.extraction.models.length &&
      revisions.every(
        (revision, index) =>
          revision.exactModel === input.extraction.models[index]?.exact_model,
      )
    ) {
      return { ...pendingImport, revisions };
    }
  }

  const importId = randomUUID();
  const assetId = randomUUID();
  const objectKey = createDatasheetImportObjectKey({ assetId, importId });
  const category = input.extraction.template_id === "pv-module" ? "pv_module" : "inverter";

  try {
    return await sql.begin(async (transaction) => {
      await transaction`
        INSERT INTO asset (
          id, purpose, storage_provider, bucket, object_key, original_filename,
          media_type, size_bytes, sha256, state, uploaded_by
        ) VALUES (
          ${assetId}, 'datasheet', 's3', ${storage.bucket}, ${objectKey},
          ${input.filename}, ${input.mediaType}, ${input.sizeBytes}, ${input.sha256Hex},
          'pending_upload', ${principal.userId}::uuid
        )
      `;

      await transaction`
        INSERT INTO datasheet_extraction_import (
          id, asset_id, schema_id, schema_version, template_id, template_version,
          prompt_version, source_output, created_by
        ) VALUES (
          ${importId}::uuid,
          ${assetId}::uuid,
          ${input.extraction.schema_id},
          ${input.extraction.schema_version},
          ${input.extraction.template_id},
          ${input.extraction.template_version},
          ${input.extraction.prompt_version},
          ${transaction.json(input.extraction)},
          ${principal.userId}::uuid
        )
      `;

      const matchedManufacturers = await transaction<Array<{ id: string }>>`
        SELECT id::text AS id
        FROM manufacturer
        WHERE lower(name) = lower(${input.extraction.manufacturer.value})
        LIMIT 1
      `;
      const [manufacturer] = matchedManufacturers.length
        ? matchedManufacturers
        : await transaction<Array<{ id: string }>>`
            INSERT INTO manufacturer (name, status)
            VALUES (${input.extraction.manufacturer.value}, 'draft')
            RETURNING id::text AS id
          `;
      if (!manufacturer) throw new Error("MANUFACTURER_INSERT_FAILED");

      const familyIds = new Map<string, string>();
      for (const family of familyGroups.families) {
        const [productFamily] = await transaction<Array<{ id: string }>>`
          INSERT INTO product_family (
            manufacturer_id, category, family_identifier, display_name, market, status
          ) VALUES (
            ${manufacturer.id}::uuid,
            ${category},
            ${family.identifier},
            ${family.displayName},
            ${input.market.toUpperCase()},
            'draft'
          )
          ON CONFLICT (
            manufacturer_id,
            category,
            market,
            lower(family_identifier)
          ) DO UPDATE SET
            display_name = CASE
              WHEN product_family.display_name = product_family.family_identifier
                AND EXCLUDED.display_name <> EXCLUDED.family_identifier
              THEN EXCLUDED.display_name
              ELSE product_family.display_name
            END,
            updated_at = now()
          RETURNING id::text AS id
        `;
        if (!productFamily) throw new Error("PRODUCT_FAMILY_INSERT_FAILED");
        familyIds.set(family.identifier.toLocaleLowerCase("en-US"), productFamily.id);
      }

      const revisions: ExtractedImportUploadRecord["revisions"] = [];
      for (const [modelIndex, model] of input.extraction.models.entries()) {
        const productFamilyId = model.model_family
          ? familyIds.get(model.model_family.toLocaleLowerCase("en-US")) ?? null
          : null;
        const matchedProducts = await transaction<
          Array<{
            category: "inverter" | "pv_module";
            id: string;
            productFamilyId: string | null;
          }>
        >`
          SELECT
            id::text AS id,
            category::text AS category,
            product_family_id::text AS "productFamilyId"
          FROM product_model
          WHERE manufacturer_id = ${manufacturer.id}::uuid
            AND lower(exact_model) = lower(${model.exact_model})
            AND market = ${input.market.toUpperCase()}
          LIMIT 1
        `;
        const matchedProduct = matchedProducts[0];
        if (matchedProduct && matchedProduct.category !== category) {
          throw new HttpError(
            409,
            "PRODUCT_MODEL_CATEGORY_CONFLICT",
            `Model ${model.exact_model} มีอยู่แล้วในประเภทอื่น`,
          );
        }
        if (
          matchedProduct?.productFamilyId &&
          productFamilyId &&
          matchedProduct.productFamilyId !== productFamilyId
        ) {
          throw new HttpError(
            409,
            "PRODUCT_MODEL_FAMILY_CONFLICT",
            `Model ${model.exact_model} อยู่ใน Family อื่นแล้ว`,
          );
        }

        let productModelId = matchedProduct?.id;
        if (matchedProduct && !matchedProduct.productFamilyId && productFamilyId) {
          await transaction`
            UPDATE product_model
            SET product_family_id = ${productFamilyId}::uuid, updated_at = now()
            WHERE id = ${matchedProduct.id}::uuid
          `;
        }
        if (!productModelId) {
          const [createdProduct] = await transaction<Array<{ id: string }>>`
            INSERT INTO product_model (
              manufacturer_id, category, product_family_id, exact_model, market, status
            ) VALUES (
              ${manufacturer.id}::uuid,
              ${category},
              ${productFamilyId}::uuid,
              ${model.exact_model},
              ${input.market.toUpperCase()},
              'draft'
            )
            RETURNING id::text AS id
          `;
          productModelId = createdProduct?.id;
        }
        if (!productModelId) throw new Error("PRODUCT_MODEL_INSERT_FAILED");

        const existingRevisions = await transaction<Array<{ id: string }>>`
          SELECT id::text AS id
          FROM datasheet_revision
          WHERE product_model_id = ${productModelId}::uuid
            AND revision_label = ${input.revisionLabel}
          LIMIT 1
        `;
        if (existingRevisions[0]) {
          throw new HttpError(
            409,
            "DATASHEET_REVISION_EXISTS",
            `Model ${model.exact_model} มี revision ${input.revisionLabel} อยู่แล้ว`,
          );
        }

        const revisionId = randomUUID();
        await transaction`
          INSERT INTO datasheet_revision (
            id, product_model_id, revision_label, storage_key, sha256, language, state
          ) VALUES (
            ${revisionId}::uuid,
            ${productModelId}::uuid,
            ${input.revisionLabel},
            ${objectKey},
            ${input.sha256Hex},
            ${input.language.toLowerCase()},
            'draft'
          )
        `;
        await transaction`
          INSERT INTO datasheet_asset (datasheet_revision_id, asset_id, role)
          VALUES (${revisionId}::uuid, ${assetId}::uuid, 'original')
        `;
        await transaction`
          INSERT INTO datasheet_extraction_candidate (
            import_id, revision_id, model_index, model_json
          ) VALUES (
            ${importId}::uuid,
            ${revisionId}::uuid,
            ${modelIndex},
            ${transaction.json(model)}
          )
        `;
        revisions.push({ exactModel: model.exact_model, revisionId });
      }

      await transaction`
        INSERT INTO audit_event (
          actor_id, organization_id, action, entity_type, entity_id, after_json
        ) VALUES (
          ${principal.userId}::uuid,
          NULL,
          'datasheet.external_extraction_import.created',
          'datasheet_extraction_import',
          ${importId}::uuid,
          ${transaction.json({
            assetId,
            category,
            modelCount: revisions.length,
            revisionIds: revisions.map((revision) => revision.revisionId),
            schemaVersion: input.extraction.schema_version,
            templateId: input.extraction.template_id,
            templateVersion: input.extraction.template_version,
          })}
        )
      `;

      return { assetId, importId, objectKey, revisions };
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "23505"
    ) {
      throw new HttpError(
        409,
        "EXTRACTED_IMPORT_CONFLICT",
        "มี Model หรือ Revision ในชุดนำเข้านี้อยู่แล้ว กรุณาตรวจรายการเดิม",
      );
    }
    throw error;
  }
}
