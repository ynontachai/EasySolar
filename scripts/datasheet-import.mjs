#!/usr/bin/env node
// Agent datasheet import. Pairs PDFs with extraction JSON from a folder, runs a dry-run
// assessment, and (with --yes) uploads, creates Draft revisions, force-verifies the confident
// ones and optionally publishes them. Every call goes through the admin API, so audit rows
// are written under the logged-in admin.
//
// Folder layout, one set per PDF:
//   <name>.pdf
//   <name>.easysolar.json            extraction JSON (template v1.1)
//   <name>.supplement.json           optional, inverter only: { "<exact_model>": { phaseCount, ... } }
//   <name>.thumbnail.json            optional product-image proposals keyed by exact model
//
// Usage:
//   node --env-file=.env.local scripts/datasheet-import.mjs assess <dir> [--revision-label V1]
//   node --env-file=.env.local scripts/datasheet-import.mjs commit <dir> --revision-label V1 \
//     --batch-id agent-2026-12-03-a --yes [--publish]
//
// Env: EASYSOLAR_BASE_URL (default http://localhost:3000), EASYSOLAR_ADMIN_EMAIL,
//      EASYSOLAR_ADMIN_PASSWORD, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createServerClient } from "@supabase/ssr";
import { renderDatasheetThumbnail, validateThumbnailCandidate } from "./lib/datasheet-thumbnail.mjs";

const args = process.argv.slice(2);
const command = args[0];
const directory = args[1];

function flag(name) {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const next = args[index + 1];
  return next && !next.startsWith("--") ? next : true;
}

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

if (!["assess", "commit"].includes(command) || !directory) {
  fail("usage: datasheet-import.mjs <assess|commit> <dir> [--revision-label V] [--batch-id ID] [--yes] [--publish]");
}

const baseUrl = (process.env.EASYSOLAR_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const market = String(flag("market") ?? "TH");
const language = String(flag("language") ?? "en");
const revisionLabel = String(flag("revision-label") ?? (command === "assess" ? "dry-run" : ""));
const batchId = String(flag("batch-id") ?? "");
const publish = flag("publish") === true;
const confirmed = flag("yes") === true;

if (command === "commit") {
  if (!revisionLabel) fail("--revision-label is required for commit");
  if (batchId.length < 8) fail("--batch-id (8+ characters) is required for commit");
  if (!confirmed) fail("commit needs --yes. Run assess first and confirm the plan.");
}

async function login() {
  const email = process.env.EASYSOLAR_ADMIN_EMAIL;
  const password = process.env.EASYSOLAR_ADMIN_PASSWORD;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!email || !password || !url || !key) {
    fail("set EASYSOLAR_ADMIN_EMAIL, EASYSOLAR_ADMIN_PASSWORD, NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }
  const jar = new Map();
  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) fail(`login failed: ${error.message}`);
  return [...jar].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join("; ");
}

let cookieHeader = "";

async function api(route, body) {
  const multipart = body instanceof FormData;
  const response = await fetch(`${baseUrl}${route}`, {
    body: multipart ? body : JSON.stringify(body ?? {}),
    headers: multipart ? { cookie: cookieHeader } : { "content-type": "application/json", cookie: cookieHeader },
    method: "POST",
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // keep text for the error message
  }
  if (!response.ok) {
    const error = new Error(json?.message ?? text.slice(0, 200));
    error.code = typeof json?.error === "string" ? json.error : String(response.status);
    throw error;
  }
  return json;
}

async function loadSets() {
  const files = (await readdir(directory)).sort();
  const sets = [];
  const problems = [];
  for (const file of files.filter((name) => name.toLowerCase().endsWith(".pdf"))) {
    const stem = file.slice(0, -4);
    const jsonName = files.find((name) => name === `${stem}.easysolar.json`);
    if (!jsonName) {
      problems.push(`${file}: ไม่มี ${stem}.easysolar.json`);
      continue;
    }
    let extraction;
    try {
      extraction = JSON.parse(await readFile(path.join(directory, jsonName), "utf8"));
    } catch {
      problems.push(`${jsonName}: อ่าน JSON ไม่ได้`);
      continue;
    }
    if (extraction?.source_document?.filename !== file) {
      problems.push(`${jsonName}: source_document.filename ไม่ตรงกับ ${file}`);
      continue;
    }
    let supplements = {};
    const supplementName = `${stem}.supplement.json`;
    if (files.includes(supplementName)) {
      supplements = JSON.parse(await readFile(path.join(directory, supplementName), "utf8"));
    }
    const pdfBytes = await readFile(path.join(directory, file));
    const sha256Hex = createHash("sha256").update(pdfBytes).digest("hex");
    const thumbnails = new Map();
    const thumbnailFile = files.find((name) => name === `${stem}.thumbnail.json`);
    if (thumbnailFile) {
      try {
        const entries = JSON.parse(await readFile(path.join(directory, thumbnailFile), "utf8"));
        for (const [model, candidate] of Object.entries(entries)) {
          if (!extraction.models.some((entry) => entry.exact_model === model)) throw new Error(`Unknown exact model: ${model}`);
          if (candidate === null) continue;
          const meta = validateThumbnailCandidate(candidate);
          if (meta.page > extraction.source_document.page_count) throw new Error(`Page outside source PDF: ${model}`);
          thumbnails.set(model, { meta, bytes: await renderDatasheetThumbnail(path.resolve(directory, file), meta) });
        }
      } catch (error) {
        thumbnails.clear();
        problems.push(`${thumbnailFile}: ${error.message}`);
      }
    }
    sets.push({ extraction, file, sha256Hex, supplements, thumbnails });
  }
  return { problems, sets };
}

function row(cells) {
  return cells.join(" | ");
}

async function main() {
  const { problems, sets } = await loadSets();
  for (const problem of problems) console.warn(`SKIP ${problem}`);
  if (sets.length === 0) fail("ไม่พบชุด PDF + JSON ที่ใช้ได้");

  cookieHeader = await login();

  const plans = [];
  for (const set of sets) {
    try {
      const result = await api("/api/v1/admin/datasheets/extracted-imports/assess", {
        extraction: set.extraction,
        market,
        revisionLabel,
        sha256Hex: set.sha256Hex,
        supplements: set.supplements,
      });
      plans.push({ ...set, ...result });
    } catch (error) {
      console.warn(`SKIP ${set.file}: ${error.code} ${error.message}`);
    }
  }

  for (const plan of plans) {
    const maker = plan.preflight.manufacturer;
    console.log(`manufacturer: "${maker.inputName}" -> ${maker.status}${maker.matchedName ? ` (matched "${maker.matchedName}")` : ""} [${plan.file}]`);
  }
  let confident = 0;
  let needsReview = 0;
  console.log(row(["file", "model", "preflight", "hesitation", "decision", "reasons"]));
  for (const plan of plans) {
    for (const assessment of plan.assessments) {
      const preflight = plan.preflight.models.find((model) => model.exactModel === assessment.exactModel);
      const existing = (plan.existingRevisions ?? []).filter((item) => item.exactModel === assessment.exactModel);
      const alreadyImported = existing.some((item) => item.samePdf);
      const blocked = !preflight || preflight.status === "REVISION_EXISTS" || preflight.status === "CATEGORY_CONFLICT";
      const decision = alreadyImported ? "ALREADY-IMPORTED" : blocked ? "BLOCKED" : assessment.confident ? "FORCE-VERIFY" : "DRAFT-ONLY";
      if (existing.length > 0) {
        console.log(
          `  existing ${assessment.exactModel}: ${existing.map((item) => `${item.revisionLabel} [${item.state}]${item.samePdf ? " SAME-PDF" : ""}`).join(", ")}`,
        );
      }
      plan.skip ??= new Set();
      if (alreadyImported) plan.skip.add(assessment.exactModel);
      if (preflight && preflight.status !== "NEW_MODEL") {
        console.log(`  note ${assessment.exactModel}: ${preflight.status} - ${preflight.message}`);
      }
      if (decision === "FORCE-VERIFY") confident += 1;
      else needsReview += 1;
      console.log(
        row([plan.file, assessment.exactModel, preflight?.status ?? "?", assessment.hesitation, decision, assessment.reasons.join("; ") || "-"]),
      );
      const image = plan.thumbnails.get(assessment.exactModel);
      console.log(image ? `  thumbnail: page ${image.meta.page} · ${image.meta.confidence} · pending review` : "  thumbnail: unavailable");
    }
  }
  console.log(
    `\nสรุป: ${confident} model มั่นใจ (${publish ? "จะ publish" : "จะ verify แต่ยังไม่ publish"}), ${needsReview} model เป็น Draft/ถูกบล็อก`,
  );

  if (command === "assess") return;

  // commit
  const published = [];
  for (const plan of plans) {
    if (plan.skip && plan.skip.size > 0) {
      console.warn(`SKIP ${plan.file}: PDF เดียวกันนำเข้าไปแล้ว (${plan.skip.size} model) ไม่นำเข้าซ้ำ`);
      continue;
    }
    if (!plan.preflight.canImport) {
      console.warn(`SKIP ${plan.file}: preflight ไม่ผ่าน (${plan.preflight.summary.blocked} blocked)`);
      continue;
    }
    const bytes = await readFile(path.join(directory, plan.file));
    const sha256 = createHash("sha256").update(bytes);
    const sha256Hex = sha256.copy().digest("hex");
    const sha256Base64 = sha256.digest("base64");

    const intent = await api("/api/v1/admin/datasheets/extracted-imports/upload-intents", {
      extraction: plan.extraction,
      filename: plan.file,
      language,
      market,
      mediaType: "application/pdf",
      revisionLabel,
      sha256Base64,
      sha256Hex,
      sizeBytes: bytes.byteLength,
    });
    const upload = await fetch(intent.uploadUrl, { body: bytes, headers: intent.uploadHeaders, method: "PUT" });
    if (!upload.ok) {
      console.error(`FAIL ${plan.file}: upload ${upload.status} (Draft ถูกสร้างแล้ว รอไฟล์ ต้องลบหรือลองใหม่)`);
      continue;
    }
    const finalized = await api(`/api/v1/admin/datasheets/${intent.assetId}/finalize`);
    console.log(`OK   ${plan.file}: ${intent.revisions.length} Draft, ${finalized.message}`);

    for (const revision of intent.revisions) {
      const image = plan.thumbnails.get(revision.exactModel);
      if (image) {
        const form = new FormData();
        form.set("source", JSON.stringify({
          ...image.meta, revisionId: revision.revisionId, sourceSha256: sha256Hex, method: "ai_crop",
        }));
        form.set("image", new Blob([image.bytes], { type: "image/webp" }), "datasheet-thumbnail.webp");
        try {
          const proposed = await api("/api/v1/admin/datasheet-thumbnails", form);
          console.log(`     thumbnail waiting for review ${revision.exactModel}: ${proposed.previewPath}`);
        } catch (error) {
          console.warn(`     thumbnail ${revision.exactModel}: ${error.code} ${error.message}`);
        }
      }
      const assessment = plan.assessments.find((item) => item.exactModel === revision.exactModel);
      if (!assessment?.confident) continue;
      try {
        await api(`/api/v1/admin/datasheets/revisions/${revision.revisionId}/agent-commit`, {
          batchId,
          supplement: plan.supplements[revision.exactModel],
        });
        console.log(`     verified ${revision.exactModel} (${revision.revisionId})`);
        published.push(revision);
      } catch (error) {
        console.warn(`     คงเป็น Draft ${revision.exactModel}: ${error.code} ${error.message}`);
      }
    }
  }

  if (!publish) {
    console.log(`\nเสร็จ. batch ${batchId}: ยังไม่ publish (ไม่ได้ใส่ --publish)`);
    return;
  }

  // Publish waits for the malware scan (GitHub Actions) to mark the PDF available.
  const pending = new Set(published.map((revision) => revision.revisionId));
  const deadline = Date.now() + 20 * 60_000;
  while (pending.size > 0 && Date.now() < deadline) {
    for (const revision of published.filter((item) => pending.has(item.revisionId))) {
      try {
        await api(`/api/v1/admin/datasheets/revisions/${revision.revisionId}/agent-publish`, { batchId });
        pending.delete(revision.revisionId);
        console.log(`PUBLISHED ${revision.exactModel}`);
      } catch (error) {
        if (error.code !== "PUBLISH_GATES_FAILED") {
          pending.delete(revision.revisionId);
          console.warn(`NOT PUBLISHED ${revision.exactModel}: ${error.code} ${error.message}`);
        }
      }
    }
    if (pending.size > 0) await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  for (const revision of published.filter((item) => pending.has(item.revisionId))) {
    console.warn(`รอ scan ไม่เสร็จ ${revision.exactModel}: ยัง verified, publish เองหรือรันซ้ำภายหลัง`);
  }
  console.log(`\nเสร็จ. batch ${batchId}`);
}

main().catch((error) => fail(error?.message ?? String(error)));
