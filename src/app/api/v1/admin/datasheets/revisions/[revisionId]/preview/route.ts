import { assetIdSchema } from "@/domain/assets/schemas";
import { requireAdminPrincipal } from "@/lib/server/admin-auth";
import { errorResponse, HttpError } from "@/lib/server/http-error";
import { createDatasheetDownloadUrl } from "@/lib/server/object-storage";
import { findAdminPreviewableDatasheet } from "@/lib/server/review-repository";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ revisionId: string }>;
}

const forwardedPdfHeaders = [
  "accept-ranges",
  "content-length",
  "content-range",
  "etag",
  "last-modified",
] as const;

export async function GET(request: Request, context: RouteContext) {
  try {
    await requireAdminPrincipal(["account_admin", "reviewer", "super_admin"]);
    const { revisionId: rawRevisionId } = await context.params;
    const revisionId = assetIdSchema.safeParse(rawRevisionId);
    if (!revisionId.success) {
      throw new HttpError(400, "INVALID_REVISION_ID", "Revision ID ไม่ถูกต้อง");
    }

    const asset = await findAdminPreviewableDatasheet(revisionId.data);
    const signedUrl = await createDatasheetDownloadUrl(asset);
    const upstreamRequestHeaders = new Headers();
    const range = request.headers.get("range");
    const ifRange = request.headers.get("if-range");
    if (range) upstreamRequestHeaders.set("range", range);
    if (ifRange) upstreamRequestHeaders.set("if-range", ifRange);

    // Serve the PDF through this same-origin route. Redirecting the iframe to object
    // storage makes the browser apply the storage origin's framing policy and leaves the
    // native PDF viewer blank. Forward Range so large PDFs still load incrementally.
    const upstream = await fetch(signedUrl, {
      cache: "no-store",
      headers: upstreamRequestHeaders,
    });
    if (![200, 206, 416].includes(upstream.status)) {
      throw new HttpError(502, "DATASHEET_PREVIEW_FETCH_FAILED", "โหลด PDF preview ไม่สำเร็จ");
    }

    const responseHeaders = new Headers({
      "Cache-Control": "private, no-store",
      "Content-Disposition": upstream.headers.get("content-disposition") ?? "inline",
      "Content-Type": "application/pdf",
      "X-Content-Type-Options": "nosniff",
    });
    for (const header of forwardedPdfHeaders) {
      const value = upstream.headers.get(header);
      if (value) responseHeaders.set(header, value);
    }

    return new Response(upstream.body, {
      headers: responseHeaders,
      status: upstream.status,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
