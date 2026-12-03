import { assetIdSchema } from "@/domain/assets/schemas";
import { requireAdminPrincipal } from "@/lib/server/admin-auth";
import { errorResponse, HttpError } from "@/lib/server/http-error";
import { createDatasheetDownloadUrl } from "@/lib/server/object-storage";
import { findAdminPreviewableDatasheet } from "@/lib/server/review-repository";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ revisionId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    await requireAdminPrincipal(["account_admin", "reviewer", "super_admin"]);
    const { revisionId: rawRevisionId } = await context.params;
    const revisionId = assetIdSchema.safeParse(rawRevisionId);
    if (!revisionId.success) {
      throw new HttpError(400, "INVALID_REVISION_ID", "Revision ID ไม่ถูกต้อง");
    }

    const asset = await findAdminPreviewableDatasheet(revisionId.data);
    const signedUrl = await createDatasheetDownloadUrl(asset);
    return Response.redirect(signedUrl, 307);
  } catch (error) {
    return errorResponse(error);
  }
}
