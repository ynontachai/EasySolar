---
name: import-datasheets
description: Import PV module or inverter datasheet PDFs from a folder into EasySolar. Reads each PDF, writes extraction JSON, runs a dry-run with a hesitation index, asks the admin to confirm, then creates Draft revisions and force-verifies/publishes only the confident ones through the admin API. Use when the admin says "import datasheet", "นำเข้า datasheet" or points at a folder of PDFs.
---

# Import datasheets (agent flow)

Written for: Codex or Codex acting for the single EasySolar admin. Read `docs/codex-operating-rules.md` first.

## Steps

1. Folder holds `<name>.pdf` files. Handle 10-15 PDFs per run; split larger sets.
2. For each PDF, read it (20 pages per Read call) and write `<name>.easysolar.json` next to it.
   Follow `public/easysolar-extraction/easysolar-extraction-prompt-v1.txt` and the template for its category. `source_document.filename` must equal the PDF filename. Do not guess: use `value: null`, `status: "not_found"`, and lower `confidence` when unsure.
3. Inverters only: the template has no phase count or battery class. Write `<name>.supplement.json`:
   `{ "<exact_model>": { "phaseCount": 1, "phaseCountSourcePage": "1", "batteryVoltageClass": "lv", "batteryVoltageClassSourcePage": "1" } }`.
   `batteryVoltageClass` is needed for hybrid only.
4. Dry run (no writes):
   `node --env-file=.env.local scripts/datasheet-import.mjs assess <dir> --revision-label <label>`
5. Show the admin the table: model, hesitation index, decision, reasons. Decisions: `FORCE-VERIFY` (confident), `DRAFT-ONLY` (admin reviews), `BLOCKED` (revision exists or category conflict).
6. **Ask the admin to confirm before commit.** State counts, the target base URL, and whether `--publish` is included. Never run commit without that confirmation, and never against production unless the admin says so.
7. Commit:
   `node --env-file=.env.local scripts/datasheet-import.mjs commit <dir> --revision-label <label> --batch-id agent-<date>-<n> --yes [--publish]`
   Without `--publish` the confident models stop at `verified`.

## Rules

- The server recomputes the hesitation index. Confident means index <= 10, physics checks pass, schema parses, and (inverter) phase count has a page.
- Derived βVmp, composed model names, missing critical values and low confidence never skip review.
- Force-verify is recorded in `verification_event` / `audit_event` as `forced.source = "ai_import"` with the batch id. The queue shows "AI import · ยังไม่มีคนตรวจ".
- Publish still needs the PDF scanned (`available`) or a source URL. The script retries for up to 20 minutes.
- Do not commit, merge, push, deploy or push DB migrations unless the admin asks.
- Env needed in `.env.local`: `EASYSOLAR_BASE_URL`, `EASYSOLAR_ADMIN_EMAIL`, `EASYSOLAR_ADMIN_PASSWORD`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Never print the password.
