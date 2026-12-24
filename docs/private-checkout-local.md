# CR-04 — Private-price checkout prototype (local only)

Decision: 2026-12-24 Product Owner selected simulated checkout + private pricing, no option to disclose amounts, no real payment. Later explicitly authorized continuing development but **no deploy**. This slice is isolated from main/Production and remote Preview.

- Candidate-specific CTA only from current preliminary compatible results without blockers or failing/incomplete candidate findings; custom CTA only after the existing custom evaluator returns PASS without blockers. No sizing rules or PV limit changes.
- Any adjustment of calculation inputs disables checkout until a successful fresh evaluation. Editing custom layout clears the evaluation as before.
- Snapshot clones exact equipment revisions, engine/version/assumptions, selected topology, findings or custom evaluation. No substitution of top-ranked candidate for selected candidate.
- In-memory modal review holds exactly one selected layout. Back/Escape retains checker state. One inverter and N modules per set; integer 1–999 sets (prototype UI bound, not a commercial limit). Price status is private quotation; no amounts, payment control, stock, order API or customer information. Confirmation is explicitly simulated and cannot be repeated until quantity changes. Closing retains the immutable simulated draft in page memory; reopening the same calculated selection reuses the same mock ID, while a changed selection creates another. Quantity and confirmation in the modal reset on close; reload clears all mock drafts. No persisted draft or transmitted request.
- Package explicitly limited to the two selected equipment types; BOS/installation scope not confirmed. Preliminary pass is not engineering approval.

## Pending before a real request workflow

CR-04 production-grade draft persistence, server-side revalidation/ownership, unique idempotency, expiry/recovery, verified identity/email and actual submission remain gated on product and engineering decisions. No database, admin, email, payment or catalog changes. CR-01 PV limit requires engineering approval, CR-02 media review/rights, CR-05 private price list awaits sample and commercial policies. The original backlog's payment label is superseded for the prototype by the owner-confirmed private price/no payment boundary. Keep legacy LINE review link unchanged; no automatic contact.

## Verification

Synthetic verified-fixture tests only; demo catalog remains unverified and cannot order. Verified on 2026-12-24 against implementation commit `1d05f0b5e268ed9e72028c46a57221b2ff6c32b2`: `npm test` 142/142 (20 files), lint and typecheck PASS, Next production build PASS. Local Chromium Playwright production-readiness + private-checkout suites 13/13 PASS (390/768/1440 widths, no overflow, keyboard focus restoration, quantity bounds, repeated mock ID, stale/invalid custom blocking). Verified-catalog results were synthetic fixture responses intercepted in the browser; no live catalog or order API was contacted. Temporary browser executable and Playwright override stayed out of Git. No production or Vercel checks requiring deployment.
