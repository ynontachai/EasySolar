#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createServerClient } from "@supabase/ssr";
import { validateThumbnailCandidate } from "./lib/datasheet-thumbnail.mjs";

const [command, ...args] = process.argv.slice(2);
const baseUrl = () => new URL(process.env.EASYSOLAR_BASE_URL ?? "http://localhost:3000").origin;
const sha256 = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

async function login() {
  const { EASYSOLAR_ADMIN_EMAIL: email, EASYSOLAR_ADMIN_PASSWORD: password,
    NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  if (!email || !password || !url || !key) throw new Error("Missing admin credentials or Supabase configuration");
  const cookies = new Map();
  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => cookies.set(name, value)),
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Admin login failed: ${error.message}`);
  return [...cookies].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join("; ");
}

async function request(route, body, cookie) {
  const multipart = body instanceof FormData;
  const response = await fetch(`${baseUrl()}${route}`, {
    method: "POST",
    body: multipart ? body : JSON.stringify(body),
    headers: multipart ? { cookie } : { cookie, "Content-Type": "application/json" },
    redirect: "error",
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.message ?? `HTTP ${response.status}`);
  return json;
}

async function validateManifest(filename) {
  const manifest = JSON.parse(await readFile(filename, "utf8"));
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.images) || !manifest.images.length) throw new Error("Invalid image manifest");
  const ids = new Set();
  const rows = [];
  for (const image of manifest.images) {
    if (!/^images\/[a-z0-9-]+\.webp$/i.test(image.file) || !sha256.test(image.sourceSha256) ||
        !["manual_crop", "ai_crop"].includes(image.method) || !Array.isArray(image.models) || !image.models.length) {
      throw new Error(`Invalid image source: ${image.file}`);
    }
    const bytes = await readFile(path.join(path.dirname(filename), image.file));
    if (bytes.length > 512 * 1024 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP" ||
        createHash("sha256").update(bytes).digest("hex") !== image.sha256) {
      throw new Error(`Invalid WebP or SHA-256 mismatch: ${image.file}`);
    }
    for (const target of image.models) {
      if (!uuid.test(target.revisionId) || ids.has(target.revisionId)) throw new Error(`Duplicate or invalid revision: ${target.model}`);
      ids.add(target.revisionId);
      const candidate = validateThumbnailCandidate({ ...image, altText: target.altText });
      rows.push({ target, image, bytes, candidate });
    }
  }
  return rows;
}

async function main() {
  if (command === "review") {
    const [assetId, decision, note, confirmed] = args;
    if (!uuid.test(assetId) || !["approved", "rejected"].includes(decision) || !note || confirmed !== "--yes") {
      throw new Error('Usage: review <asset-id> <approved|rejected> "<review note>" --yes');
    }
    const result = await request(`/api/v1/admin/datasheet-thumbnails/${assetId}/review`, { decision, note }, await login());
    console.log(result.decision);
    return;
  }
  const [manifest, confirmed] = args;
  if (!["assess", "stage"].includes(command) || !manifest || (command === "stage" && confirmed !== "--yes")) {
    throw new Error("Usage: assess <manifest.json> | stage <manifest.json> --yes");
  }
  const rows = await validateManifest(manifest);
  const cookie = command === "stage" ? await login() : null;
  for (const { target, image, bytes, candidate } of rows) {
    if (!cookie) {
      console.log(`${target.model} · ${target.revisionLabel} · ${image.sourceFilename} p${image.page} · ${image.confidence}`);
      continue;
    }
    const form = new FormData();
    form.set("source", JSON.stringify({ ...candidate, revisionId: target.revisionId, sourceSha256: image.sourceSha256, method: image.method }));
    form.set("image", new Blob([bytes], { type: "image/webp" }), path.basename(image.file));
    try {
      const result = await request("/api/v1/admin/datasheet-thumbnails", form, cookie);
      console.log(`${target.model} · ${result.assetId} · ${result.previewPath}`);
    } catch (error) {
      console.error(`${target.model} · ${error.message}`);
      process.exitCode = 1;
    }
  }
  console.log(`${rows.length} revisions · ${new Set(rows.map(({ image }) => image.file)).size} image files`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
