import { assetIdSchema, datasheetThumbnailReviewSchema } from "@/domain/assets/schemas";
import { reviewDatasheetThumbnail } from "@/lib/server/datasheet-thumbnail-repository";
import { errorResponse, HttpError, parseJsonRequest } from "@/lib/server/http-error";
import { requireAdminRequest } from "@/lib/server/request-auth";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ assetId: string }> }) {
  try {
    const principal = await requireAdminRequest();
    const assetId = assetIdSchema.safeParse((await context.params).assetId);
    const review = datasheetThumbnailReviewSchema.safeParse(await parseJsonRequest(request));
    if (!assetId.success || !review.success) throw new HttpError(400, "INVALID_THUMBNAIL_REVIEW", "กรุณาระบุผลตรวจรูปและเหตุผล");
    await reviewDatasheetThumbnail(principal, assetId.data, review.data);
    return Response.json({ decision: review.data.decision });
  } catch (error) {
    return errorResponse(error);
  }
}
