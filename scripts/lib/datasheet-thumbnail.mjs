import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile);

export function validateThumbnailCandidate(value) {
  const { page, crop, confidence, altText } = value ?? {};
  if (!Number.isSafeInteger(page) || page < 1 || page > 2000 ||
      !Array.isArray(crop) || crop.length !== 4 ||
      crop.some((coordinate) => !Number.isFinite(coordinate) || coordinate < 0 || coordinate > 1) ||
      crop[2] <= crop[0] || crop[3] <= crop[1] ||
      !["high", "medium", "low"].includes(confidence) ||
      typeof altText !== "string" || altText.trim().length < 2 || altText.trim().length > 180) {
    throw new Error("Thumbnail candidate must include page, normalized [left, top, right, bottom], confidence and altText");
  }
  return { page, crop, confidence, altText: altText.trim() };
}

export async function renderDatasheetThumbnail(pdfPath, rawCandidate) {
  const { page, crop: [x1, y1, x2, y2] } = validateThumbnailCandidate(rawCandidate);
  const { stdout } = await run("pdftoppm", [
    "-f", String(page), "-l", String(page), "-cropbox", "-singlefile",
    "-scale-to", "1200", "-png", pdfPath,
  ], { encoding: "buffer", maxBuffer: 8 * 1024 * 1024, timeout: 15000 });
  const raster = sharp(stdout);
  const { width, height } = await raster.metadata();
  const left = Math.floor(x1 * width);
  const top = Math.floor(y1 * height);
  return raster.extract({
    left,
    top,
    width: Math.ceil(x2 * width) - left,
    height: Math.ceil(y2 * height) - top,
  }).resize({ width: 360, height: 360, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 83 })
    .toBuffer();
}
