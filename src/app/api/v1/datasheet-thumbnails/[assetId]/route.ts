import { assetIdSchema } from "@/domain/assets/schemas";
import { getAdminPrincipal } from "@/lib/server/admin-auth";
import { findViewableDatasheetThumbnail } from "@/lib/server/datasheet-thumbnail-repository";
import { errorResponse, HttpError } from "@/lib/server/http-error";
import { createProductImageDownloadUrl } from "@/lib/server/object-storage";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ assetId: string }> }) {
  try {
    const assetId = assetIdSchema.safeParse((await context.params).assetId);
    if (!assetId.success) throw new HttpError(404, "THUMBNAIL_NOT_FOUND", "ไม่พบรูปที่พร้อมแสดง");
    const image = await findViewableDatasheetThumbnail(assetId.data, await getAdminPrincipal());
    const object = await fetch(await createProductImageDownloadUrl(image), {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!object.ok || !object.body) throw new HttpError(404, "THUMBNAIL_NOT_FOUND", "ไม่พบรูปที่พร้อมแสดง");
    return new Response(object.body, {
      headers: {
        "Content-Type": image.mediaType,
        "Cache-Control": image.isPublic ? "public, max-age=300" : "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
