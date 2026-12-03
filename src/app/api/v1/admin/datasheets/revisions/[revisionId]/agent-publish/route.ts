import { z } from "zod";
import { requireAdminPrincipal } from "@/lib/server/admin-auth";
import {
  agentPublishSchema,
  publishAgentRevision,
} from "@/lib/server/agent-import-repository";
import { errorResponse, HttpError } from "@/lib/server/http-error";
import { getDatasheetRuntimeCapabilities } from "@/lib/server/runtime-config";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ revisionId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    if (!getDatasheetRuntimeCapabilities().ready) {
      throw new HttpError(503, "DATASHEET_SERVICE_NOT_CONFIGURED", "ต้องตั้งค่า PostgreSQL, S3 storage และ admin auth ก่อนใช้งาน");
    }
    const actor = await requireAdminPrincipal(["account_admin", "super_admin"]);
    const revisionId = z.string().uuid().safeParse((await context.params).revisionId);
    if (!revisionId.success) throw new HttpError(400, "INVALID_REVISION_ID", "Revision ID ไม่ถูกต้อง");
    const parsed = agentPublishSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new HttpError(400, "INVALID_AGENT_REQUEST", parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง");
    }
    return Response.json(
      await publishAgentRevision({ ...parsed.data, actor, revisionId: revisionId.data }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
