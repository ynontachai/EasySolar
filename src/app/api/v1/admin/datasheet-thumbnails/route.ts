import { createHash } from "node:crypto";
import { datasheetThumbnailUploadSchema } from "@/domain/assets/schemas";
import { stageDatasheetThumbnail, requireThumbnailAdmin } from "@/lib/server/datasheet-thumbnail-repository";
import { finalizeAssetRecord } from "@/lib/server/datasheet-repository";
import { errorResponse, HttpError } from "@/lib/server/http-error";
import { createProductImageUploadUrl } from "@/lib/server/object-storage";
import { requireAdminRequest } from "@/lib/server/request-auth";

export const runtime = "nodejs";
const MAX_THUMBNAIL_BYTES = 512 * 1024;

export async function POST(request: Request) {
  try {
    const principal = await requireAdminRequest();
    requireThumbnailAdmin(principal);
    if (Number(request.headers.get("content-length")) > MAX_THUMBNAIL_BYTES + 4096) {
      throw new HttpError(413, "THUMBNAIL_TOO_LARGE", "ไฟล์รูปต้องไม่เกิน 512 KB");
    }
    const form = await request.formData().catch(() => null);
    const file = form?.get("image");
    const rawSource = form?.get("source");
    if (!(file instanceof File) || file.type !== "image/webp" || file.size > MAX_THUMBNAIL_BYTES || typeof rawSource !== "string") {
      throw new HttpError(400, "INVALID_THUMBNAIL", "กรุณาส่งไฟล์ WebP และข้อมูลอ้างอิงของ Datasheet");
    }
    let source: unknown;
    try { source = JSON.parse(rawSource); } catch { source = null; }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") {
      throw new HttpError(400, "INVALID_THUMBNAIL", "ไฟล์รูปต้องเป็น WebP");
    }
    const checksum = createHash("sha256").update(bytes);
    const parsed = datasheetThumbnailUploadSchema.safeParse({
      ...(typeof source === "object" && source !== null ? source : {}),
      filename: file.name,
      mediaType: file.type,
      sha256Base64: checksum.copy().digest("base64"),
      sha256Hex: checksum.digest("hex"),
      sizeBytes: file.size,
    });
    if (!parsed.success) throw new HttpError(400, "INVALID_THUMBNAIL", parsed.error.issues[0]?.message ?? "ข้อมูลรูปไม่ถูกต้อง");

    const { assetId, objectKey, available } = await stageDatasheetThumbnail(principal, parsed.data);
    if (!available) {
      const { mediaType, sha256Base64, sha256Hex } = parsed.data;
      const url = await createProductImageUploadUrl({ assetId, checksumBase64: sha256Base64, mediaType, objectKey, sha256Hex });
      const result = await fetch(url, {
        method: "PUT",
        signal: AbortSignal.timeout(15000),
        headers: {
          "content-type": mediaType,
          "x-amz-checksum-sha256": sha256Base64,
          "x-amz-meta-assetid": assetId,
          "x-amz-meta-sha256hex": sha256Hex,
        },
        body: new Uint8Array(bytes),
      });
      if (!result.ok) throw new HttpError(502, "THUMBNAIL_UPLOAD_FAILED", "อัปโหลดรูปไม่สำเร็จ ลองส่งรูปเดิมอีกครั้งได้");
      await finalizeAssetRecord({ assetId, etag: result.headers.get("etag")?.replaceAll('"', "") ?? null, state: "available" });
    }
    return Response.json({ assetId, previewPath: `/api/v1/datasheet-thumbnails/${assetId}` }, { status: available ? 200 : 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
