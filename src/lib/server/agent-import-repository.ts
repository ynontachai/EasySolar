import "server-only";
import { z } from "zod";
import {
  extractedModelSchema,
  type ExtractionCategory,
} from "@/domain/catalog/extraction-schema";
import {
  assessExtractedModel,
  buildSpecFromExtraction,
  type InverterSupplement,
  type ModelAssessment,
} from "@/domain/catalog/import-confidence";
import type { AdminPrincipal } from "./admin-auth";
import { getDb } from "./db";
import { HttpError } from "./http-error";
import { applyReviewAction, enterRevisionSpec } from "./review-repository";

export const inverterSupplementSchema = z
  .object({
    batteryVoltageClass: z.enum(["hv", "lv", "none"]).optional(),
    batteryVoltageClassSourcePage: z.string().trim().min(1).max(40).optional(),
    phaseCount: z.union([z.literal(1), z.literal(3)]).optional(),
    phaseCountSourcePage: z.string().trim().min(1).max(40).optional(),
  })
  .strict();

export const agentCommitSchema = z
  .object({
    batchId: z.string().trim().min(8).max(80),
    supplement: inverterSupplementSchema.optional(),
  })
  .strict();

export const agentPublishSchema = z
  .object({ batchId: z.string().trim().min(8).max(80) })
  .strict();

interface CandidateRow {
  category: ExtractionCategory;
  modelJson: unknown;
  state: string;
}

async function loadCandidate(revisionId: string): Promise<CandidateRow> {
  const sql = getDb();
  const [row] = await sql<CandidateRow[]>`
    SELECT
      product_model.category::text AS category,
      datasheet_revision.state::text AS state,
      candidate.model_json AS "modelJson"
    FROM datasheet_revision
    JOIN product_model ON product_model.id = datasheet_revision.product_model_id
    LEFT JOIN datasheet_extraction_candidate AS candidate
      ON candidate.revision_id = datasheet_revision.id
    WHERE datasheet_revision.id = ${revisionId}::uuid
  `;
  if (!row) throw new HttpError(404, "REVISION_NOT_FOUND", "ไม่พบ Datasheet revision ที่ระบุ");
  if (!row.modelJson) {
    throw new HttpError(409, "NO_EXTRACTION_CANDIDATE", "Revision นี้ไม่ได้มาจากการนำเข้า JSON");
  }
  return row;
}

// Enters the spec from the stored extraction and force-verifies it. The server recomputes the
// hesitation index itself, so a caller cannot claim confidence it does not have.
export async function commitAgentRevision(input: {
  actor: AdminPrincipal;
  batchId: string;
  revisionId: string;
  supplement?: InverterSupplement;
}) {
  const candidate = await loadCandidate(input.revisionId);
  if (candidate.state === "verified" || candidate.state === "published") {
    return { assessment: null, state: candidate.state };
  }

  const model = extractedModelSchema.safeParse(candidate.modelJson);
  if (!model.success) {
    throw new HttpError(409, "EXTRACTION_CANDIDATE_INVALID", "ข้อมูลที่สกัดไว้อ่านไม่ได้");
  }

  const assessment = assessExtractedModel({
    category: candidate.category,
    model: model.data,
    supplement: input.supplement,
  });
  if (!assessment.confident) {
    throw new HttpError(
      422,
      "AGENT_IMPORT_NOT_CONFIDENT",
      `ไม่ผ่านเกณฑ์ความมั่นใจ (${assessment.hesitation}): ${assessment.reasons.join(" · ")}`,
    );
  }

  const spec = buildSpecFromExtraction(candidate.category, model.data, input.supplement);
  if ("error" in spec) throw new HttpError(422, "AGENT_IMPORT_SPEC_INVALID", spec.error);

  await enterRevisionSpec({ ...spec, actor: input.actor, revisionId: input.revisionId });
  await applyReviewAction({
    action: "verify",
    actor: input.actor,
    confirmedFields: [],
    force: { batchId: input.batchId, hesitation: assessment.hesitation },
    note: null,
    overrideReason: null,
    reason: `AI import batch ${input.batchId} · hesitation ${assessment.hesitation}/100 · ไม่ผ่านการตรวจโดยคน`,
    revisionId: input.revisionId,
  });
  return { assessment, state: "verified" as const };
}

// Publishes only a revision that this batch force-verified. Publish gates stay in force, so a
// file still being malware-scanned returns PUBLISH_GATES_FAILED and the caller retries.
export async function publishAgentRevision(input: {
  actor: AdminPrincipal;
  batchId: string;
  revisionId: string;
}) {
  const sql = getDb();
  const [event] = await sql<Array<{ state: string }>>`
    SELECT datasheet_revision.state::text AS state
    FROM datasheet_revision
    WHERE datasheet_revision.id = ${input.revisionId}::uuid
      AND EXISTS (
        SELECT 1 FROM verification_event
        WHERE verification_event.datasheet_revision_id = datasheet_revision.id
          AND verification_event.new_value #>> '{forced,batchId}' = ${input.batchId}
      )
  `;
  if (!event) {
    throw new HttpError(
      409,
      "NOT_FORCED_IN_BATCH",
      "Revision นี้ไม่ได้ถูกยืนยันโดยชุด import นี้ จึง publish อัตโนมัติไม่ได้",
    );
  }
  if (event.state === "published") return { state: "published" as const };

  await applyReviewAction({
    action: "publish",
    actor: input.actor,
    confirmedFields: [],
    note: null,
    overrideReason: null,
    reason: `AI import batch ${input.batchId} · publish หลังยืนยันโดยระบบ`,
    revisionId: input.revisionId,
  });
  return { state: "published" as const };
}

export function assessImportModels(input: {
  category: ExtractionCategory;
  models: Parameters<typeof assessExtractedModel>[0]["model"][];
  supplements: Record<string, InverterSupplement>;
}): ModelAssessment[] {
  return input.models.map((model) =>
    assessExtractedModel({
      category: input.category,
      model,
      supplement: input.supplements[model.exact_model],
    }),
  );
}
