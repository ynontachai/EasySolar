import { z } from "zod";
import {
  DATASHEET_MEDIA_TYPE,
  MAX_DATASHEET_SIZE_BYTES,
  MAX_PRODUCT_IMAGE_SIZE_BYTES,
  PRODUCT_IMAGE_MEDIA_TYPES,
} from "./config";

const sha256HexSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "SHA-256 ต้องเป็น lowercase hexadecimal 64 ตัวอักษร");

const sha256Base64Schema = z
  .string()
  .regex(/^[A-Za-z0-9+/]{43}=$/, "Checksum SHA-256 base64 ไม่ถูกต้อง");

export const datasheetUploadIntentSchema = z.object({
  manufacturer: z.string().trim().min(2).max(160),
  exactModel: z.string().trim().min(1).max(200),
  category: z.enum(["pv_module", "inverter"]),
  market: z.string().trim().min(2).max(16).default("TH"),
  revisionLabel: z.string().trim().min(1).max(100),
  language: z.string().trim().min(2).max(16).default("th"),
  filename: z.string().trim().min(1).max(255),
  mediaType: z.literal(DATASHEET_MEDIA_TYPE),
  sizeBytes: z.number().int().positive().max(MAX_DATASHEET_SIZE_BYTES),
  sha256Hex: sha256HexSchema,
  sha256Base64: sha256Base64Schema,
  suggestedInverterType: z.enum(["string", "hybrid", "micro"]).optional(),
}).superRefine((value, context) => {
  if (value.suggestedInverterType && value.category !== "inverter") {
    context.addIssue({
      code: "custom",
      message: "ประเภท Inverter ใช้ได้เฉพาะกับรายการ Inverter",
      path: ["suggestedInverterType"],
    });
  }
});

export const assetIdSchema = z.string().uuid();

const productImagePayload = z.object({
  altText: z.string().trim().min(2, "กรุณาระบุคำอธิบายรูป").max(180),
  filename: z.string().trim().min(1).max(255),
  mediaType: z.enum(PRODUCT_IMAGE_MEDIA_TYPES),
  sha256Base64: sha256Base64Schema,
  sha256Hex: sha256HexSchema,
  sizeBytes: z.number().int().positive().max(MAX_PRODUCT_IMAGE_SIZE_BYTES),
});

export const productImageUploadIntentSchema = productImagePayload.extend({
  organizationId: z.string().uuid(),
  productModelId: z.string().uuid(),
  productVariantId: z.string().uuid(),
  role: z.enum(["primary", "gallery"]),
  sortOrder: z.number().int().min(0).max(20),
});

const unitCoordinate = z.number().finite().min(0).max(1);
export const datasheetThumbnailUploadSchema = productImagePayload.extend({
  mediaType: z.literal("image/webp"),
  revisionId: assetIdSchema,
  sourceSha256: sha256HexSchema,
  page: z.number().int().min(1).max(2000),
  crop: z.tuple([unitCoordinate, unitCoordinate, unitCoordinate, unitCoordinate])
    .refine(([left, top, right, bottom]) => left < right && top < bottom, "กรอบรูปต้องมีพื้นที่"),
  confidence: z.enum(["high", "medium", "low"]),
  method: z.enum(["manual_crop", "ai_crop"]),
}).strict();

export const datasheetThumbnailReviewSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().min(5).max(500),
}).strict();

export const scanVerdictSchema = z.object({
  verdict: z.enum(["clean", "infected", "error"]),
  scanner: z.string().trim().min(2).max(100),
  details: z.record(z.string(), z.unknown()).default({}),
});

export const scanJobClaimSchema = z.object({
  limit: z.number().int().min(1).max(25).default(10),
});

export type DatasheetUploadIntentInput = z.infer<
  typeof datasheetUploadIntentSchema
>;
export type ProductImageUploadIntentInput = z.infer<
  typeof productImageUploadIntentSchema
>;
