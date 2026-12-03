import { z } from "zod";
import {
  extractedImportPreflightSchema,
  MAX_EXTRACTION_JSON_SIZE_BYTES,
} from "@/domain/catalog/extraction-schema";
import { requireAdminPrincipal } from "@/lib/server/admin-auth";
import {
  assessImportModels,
  inverterSupplementSchema,
  lookupExistingRevisions,
} from "@/lib/server/agent-import-repository";
import { previewExtractedImport } from "@/lib/server/extracted-import-repository";
import { errorResponse, HttpError } from "@/lib/server/http-error";
import { getDatasheetRuntimeCapabilities } from "@/lib/server/runtime-config";

export const runtime = "nodejs";

const assessRequestSchema = z.object({
  extraction: extractedImportPreflightSchema.shape.extraction,
  market: extractedImportPreflightSchema.shape.market,
  revisionLabel: extractedImportPreflightSchema.shape.revisionLabel,
  sha256Hex: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  supplements: z.record(z.string(), inverterSupplementSchema).default({}),
});

// Dry run for the agent import: preflight result plus a hesitation index per model.
export async function POST(request: Request) {
  try {
    if (!getDatasheetRuntimeCapabilities().ready) {
      throw new HttpError(503, "DATASHEET_SERVICE_NOT_CONFIGURED", "ต้องตั้งค่า PostgreSQL, S3 storage และ admin auth ก่อนใช้งาน");
    }
    await requireAdminPrincipal(["account_admin", "super_admin"]);
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_EXTRACTION_JSON_SIZE_BYTES + 16 * 1024) {
      throw new HttpError(413, "EXTRACTION_JSON_TOO_LARGE", "ไฟล์ JSON ต้องไม่เกิน 1 MB");
    }
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new HttpError(400, "INVALID_JSON", "รูปแบบ JSON ไม่ถูกต้อง");
    }
    const parsed = assessRequestSchema.safeParse(json);
    if (!parsed.success) {
      throw new HttpError(400, "INVALID_AGENT_ASSESS", parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง");
    }

    const { extraction, market, revisionLabel, sha256Hex, supplements } = parsed.data;
    const preflight = await previewExtractedImport({ extraction, market, revisionLabel });
    const assessments = assessImportModels({
      category: extraction.template_id === "pv-module" ? "pv_module" : "inverter",
      models: extraction.models,
      supplements,
    });
    const existingRevisions = await lookupExistingRevisions({
      exactModels: extraction.models.map((model) => model.exact_model),
      manufacturerName: extraction.manufacturer.value,
      market,
      sha256Hex,
    });
    return Response.json({ assessments, existingRevisions, preflight });
  } catch (error) {
    return errorResponse(error);
  }
}
