import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { datasheetThumbnailReviewSchema, datasheetThumbnailUploadSchema } from "@/domain/assets/schemas";
import { isSuperAdmin, type AdminPrincipal } from "./admin-auth";
import { getDb } from "./db";
import { HttpError } from "./http-error";
import { createProductImageObjectKey } from "./object-storage";
import { getStorageRuntimeConfig } from "./runtime-config";

export interface DatasheetThumbnailReviewItem {
  assetId: string;
  altText: string;
  page: number;
  confidence: string;
  method: string;
  decision: "pending" | "approved";
  imageReady: boolean;
  sourceReady: boolean;
}

async function hasThumbnailSchema() {
  const [schema] = await getDb()<Array<{ deployed: boolean }>>`SELECT to_regclass('public.datasheet_thumbnail') IS NOT NULL AS deployed`;
  return schema.deployed;
}

export function requireThumbnailAdmin(principal: AdminPrincipal) {
  if (!isSuperAdmin(principal)) throw new HttpError(403, "SUPER_ADMIN_REQUIRED", "ต้องใช้สิทธิ์ Super Admin เพื่อจัดการรูปของ Revision");
}

export async function stageDatasheetThumbnail(principal: AdminPrincipal, input: z.infer<typeof datasheetThumbnailUploadSchema>) {
  requireThumbnailAdmin(principal);
  const sql = getDb();
  return sql.begin(async (transaction) => {
    const [source] = await transaction<Array<{ assetId: string; modelId: string }>>`
      SELECT asset.id::text AS "assetId", revision.product_model_id::text AS "modelId"
      FROM datasheet_revision AS revision
      JOIN datasheet_asset AS link ON link.datasheet_revision_id = revision.id AND link.role = 'original'
      JOIN asset ON asset.id = link.asset_id AND asset.sha256 = ${input.sourceSha256}
      WHERE revision.id = ${input.revisionId} AND revision.state IN ('draft', 'verified', 'published')
        AND asset.state NOT IN ('quarantined', 'deleted')
      FOR UPDATE OF revision
    `;
    if (!source) throw new HttpError(409, "THUMBNAIL_SOURCE_MISMATCH", "ไฟล์ต้นฉบับไม่ตรงกับ Datasheet Revision");

    const [existing] = await transaction<Array<{ assetId: string; objectKey: string; available: boolean }>>`
      SELECT asset.id::text AS "assetId", asset.object_key AS "objectKey", asset.state = 'available' AS available
      FROM datasheet_thumbnail AS crop
      JOIN asset ON asset.id = crop.image_asset_id
      WHERE crop.revision_id = ${input.revisionId} AND crop.source_asset_id = ${source.assetId}
        AND crop.source_page = ${input.page} AND crop.crop = ${transaction.array(input.crop)}::numeric[]
        AND asset.sha256 = ${input.sha256Hex} AND crop.decision IN ('pending', 'approved')
        AND asset.state IN ('pending_upload', 'available')
      ORDER BY crop.created_at DESC LIMIT 1
    `;
    if (existing) return existing;

    const assetId = randomUUID();
    const objectKey = createProductImageObjectKey({ assetId, mediaType: input.mediaType, productModelId: source.modelId });
    const { bucket } = getStorageRuntimeConfig();
    await transaction`
      INSERT INTO asset (id, purpose, storage_provider, bucket, object_key, original_filename,
        media_type, size_bytes, sha256, state, uploaded_by)
      VALUES (${assetId}, 'product_image', 's3', ${bucket}, ${objectKey}, ${input.filename},
        ${input.mediaType}, ${input.sizeBytes}, ${input.sha256Hex}, 'pending_upload', ${principal.userId})
    `;
    await transaction`
      INSERT INTO datasheet_thumbnail (image_asset_id, revision_id, source_asset_id, source_page, crop, method, confidence, alt_text)
      VALUES (${assetId}, ${input.revisionId}, ${source.assetId}, ${input.page},
        ${transaction.array(input.crop)}::numeric[], ${input.method}, ${input.confidence}, ${input.altText})
    `;
    return { assetId, objectKey, available: false };
  });
}

export async function reviewDatasheetThumbnail(principal: AdminPrincipal, assetId: string, review: z.infer<typeof datasheetThumbnailReviewSchema>) {
  requireThumbnailAdmin(principal);
  const sql = getDb();
  return sql.begin(async (transaction) => {
    const [locked] = await transaction<Array<{ id: string }>>`
      SELECT revision.id::text AS id FROM datasheet_revision AS revision
      JOIN datasheet_thumbnail AS crop ON crop.revision_id = revision.id
      WHERE crop.image_asset_id = ${assetId}
      FOR UPDATE OF revision
    `;
    if (!locked) throw new HttpError(404, "THUMBNAIL_NOT_FOUND", "ไม่พบรูปของ Revision");
    const [target] = await transaction<Array<{ revisionId: string; decision: string; ready: boolean }>>`
      SELECT revision.id::text AS "revisionId", crop.decision,
        (image.state = 'available' AND source.state = 'available' AND revision.state IN ('draft', 'verified', 'published')) AS ready
      FROM datasheet_thumbnail AS crop
      JOIN datasheet_revision AS revision ON revision.id = crop.revision_id
      JOIN asset AS image ON image.id = crop.image_asset_id
      JOIN asset AS source ON source.id = crop.source_asset_id
      WHERE crop.image_asset_id = ${assetId}
    `;
    if (!target) throw new HttpError(404, "THUMBNAIL_NOT_FOUND", "ไม่พบรูปของ Revision");
    if (target.decision === review.decision) return;
    if (target.decision !== 'pending' || (review.decision === 'approved' && !target.ready)) {
      throw new HttpError(409, "THUMBNAIL_NOT_REVIEWABLE", "รูปหรือ Datasheet ยังไม่พร้อมตรวจ หรือมีผลตรวจแล้ว");
    }
    if (review.decision === 'approved') {
      await transaction`
        UPDATE datasheet_thumbnail SET decision = 'superseded'
        WHERE revision_id = ${target.revisionId} AND decision = 'approved'
      `;
    }
    await transaction`
      UPDATE datasheet_thumbnail SET decision = ${review.decision}, reviewed_by = ${principal.userId},
        reviewed_at = now(), review_note = ${review.note}
      WHERE image_asset_id = ${assetId}
    `;
  });
}

export async function listPublishedDatasheetThumbnails(revisionIds: string[]) {
  const images = new Map<string, { assetId: string; altText: string }>();
  if (!revisionIds.length || !await hasThumbnailSchema()) return images;
  const sql = getDb();
  const rows = await sql<Array<{ revisionId: string; assetId: string; altText: string }>>`
    SELECT crop.revision_id::text AS "revisionId", crop.image_asset_id::text AS "assetId", crop.alt_text AS "altText"
    FROM datasheet_thumbnail AS crop
    JOIN asset AS image ON image.id = crop.image_asset_id AND image.state = 'available'
    JOIN asset AS source ON source.id = crop.source_asset_id AND source.state = 'available'
    WHERE crop.revision_id = ANY(${sql.array(revisionIds)}::uuid[]) AND crop.decision = 'approved'
  `;
  for (const row of rows) images.set(row.revisionId, row);
  return images;
}

export async function listRevisionThumbnailReviews(principal: AdminPrincipal, revisionId: string) {
  requireThumbnailAdmin(principal);
  if (!await hasThumbnailSchema()) return null;
  return getDb()<DatasheetThumbnailReviewItem[]>`
    SELECT crop.image_asset_id::text AS "assetId", crop.alt_text AS "altText", crop.source_page AS page,
      crop.decision, crop.method, crop.confidence, image.state = 'available' AS "imageReady",
      (source.state = 'available' AND revision.state IN ('draft', 'verified', 'published')) AS "sourceReady"
    FROM datasheet_thumbnail AS crop
    JOIN asset AS image ON image.id = crop.image_asset_id
    JOIN asset AS source ON source.id = crop.source_asset_id
    JOIN datasheet_revision AS revision ON revision.id = crop.revision_id
    WHERE crop.revision_id = ${revisionId} AND crop.decision IN ('approved', 'pending')
    ORDER BY (crop.decision = 'approved') DESC, crop.created_at DESC
  `;
}

export async function findViewableDatasheetThumbnail(assetId: string, principal: AdminPrincipal | null) {
  const sql = getDb();
  const [image] = await sql<Array<{ objectKey: string; mediaType: string; isPublic: boolean }>>`
    SELECT image.object_key AS "objectKey", image.media_type AS "mediaType",
      (crop.decision = 'approved' AND source.state = 'available' AND revision.state = 'published'
        AND model.status = 'published' AND model.is_active AND COALESCE(category_status.is_active, true)) AS "isPublic"
    FROM datasheet_thumbnail AS crop
    JOIN asset AS image ON image.id = crop.image_asset_id AND image.state = 'available'
    JOIN asset AS source ON source.id = crop.source_asset_id
    JOIN datasheet_revision AS revision ON revision.id = crop.revision_id
    JOIN product_model AS model ON model.id = revision.product_model_id
    LEFT JOIN manufacturer_category_status AS category_status
      ON category_status.manufacturer_id = model.manufacturer_id AND category_status.category = model.category
    WHERE crop.image_asset_id = ${assetId}
  `;
  if (!image || (!image.isPublic && (!principal || !isSuperAdmin(principal)))) {
    throw new HttpError(404, "THUMBNAIL_NOT_FOUND", "ไม่พบรูปที่พร้อมแสดง");
  }
  return image;
}
