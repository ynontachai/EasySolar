# CR-05 ราคาอุปกรณ์และการเตรียม Checkout ในอนาคต

สถานะ: design candidate สำหรับ local/test เท่านั้น ไม่ใช่คำสั่ง migrate ฐานข้อมูลจริง ไม่ใส่ราคาจริง ไม่เปิด public pricing ไม่รับชำระเงิน ไม่ push/deploy

## ขอบเขตที่ Product Owner ยืนยัน 24 ธ.ค. 2569
- คง Checkout จำลอง/Private price ในระยะนี้ คุณชายต้องการจัดเก็บราคาของ Inverter และ PV module แต่ละรุ่น เพื่อให้สามารถเปลี่ยนเป็น Checkout แบบแสดงราคาและ Proceed to payment ในอนาคต
- การชำระด้วยบัตรเครดิต, QR/PromptPay เป็นทางเลือกอนาคต ไม่ใช่การเลือก provider หรืออนุมัติรับเงินจริง
- ใช้ product_variant (SKU, organization, product_model) ที่มีอยู่ ไม่เพิ่มราคาใน Engineering spec หรือเปลี่ยนผลวิศวกรรม ราคาแบบต่อเครื่อง/แผง ไม่ใช่ราคาติดตั้งทั้งระบบ

## รากฐาน
- `commerce_price_book`: แหล่งราคา/เจ้าของ; `commerce_offer`: ผูก price book กับ SKU ในองค์กรเดียวกัน; `commerce_price_version`: ราคาต่อหน่วย THB, ภาษีรวม/ไม่รวม (บังคับระบุ), ช่วงมีผล [from,to), source, actor และสถานะ draft/published.
- ราคายังไม่ครบไม่เท่ากับ 0; draft, future/expired price ไม่สามารถนำไปชำระเงินได้; interval ของ published offer เดียวกันห้ามทับกันแม้มีคำขอพร้อมกัน.
- SQL candidate: [price-list-foundation.draft.sql](architecture/price-list-foundation.draft.sql). ไม่ได้อยู่ใน migrations และไม่ใช้เป็น production migration ก่อนผ่านการอนุมัติและ isolated staging.
- RLS บังคับอ่านเฉพาะ account_admin ในองค์กรเดียวกันและ super_admin ตาม role เดิม; reviewer, ลูกค้า และ anon ไม่มีสิทธิ์อ่านราคา; ไม่ grant client writes. ไม่มี public price API, price ใน Checker response, หรือราคาใน client bundle.
- การลงราคาจริง/แก้/เผยแพร่ต้องผ่าน server-side authorization และ audit_event แบบ transaction; ราคา published ไม่ rewrite ย้อนหลัง: สร้าง version ใหม่ ปิดช่วงเดิมโดยนโยบายอนุมัติ ออเดอร์เก็บ snapshot immutable แยกจาก current price.

## Import contract (เตรียม CR-05.2)
คอลัมน์ที่ต้องมี: price_book_code, SKU, currency, unit_price, price_basis, tax_inclusion, effective_from, effective_to (optional), source_reference. ระบุ timezone (เสนอ Asia/Bangkok) ใน import; เงินเป็น decimal ไม่ใช้ float; blank ไม่ลบราคาเดิม. ขั้นตอน Upload → map exact SKU → dry-run → issue report → stage drafts → explicit publish. ไม่จับคู่รุ่นจากข้อความยี่ห้อ/วัตต์โดยอัตโนมัติ; SKU ที่ยังไม่มีหรือมีหลาย variant ต้องให้ Admin map.

## ลำดับเปิดใช้จริง
1. ตรวจ SKU coverage ทั้ง inverter/PV published; ตัดสินใจ price owner, VAT/ขอบเขตอุปกรณ์/BOS, update/expiry, sample price list.
2. ทดสอบ schema และ RLS ใน Supabase staging ที่แยก Production; implement admin price entry/import, audit, overlap concurrency, publish.
3. CR-04 server order draft: verified identity/contact, ownership of order, idempotency, server revalidation exact revision/engine/layout, snapshot quantity; ไม่ใช่ engineering approval.
4. เมื่อมีอนุมัติให้เปิด price mode: server resolve exact offer and active version, คำนวณราคารวมจำนวนเครื่องและแผงเป็นจำนวนสตางค์อย่างแม่นยำ, แสดงภาษี/ขอบเขตอย่างชัดเจน, price lock+expiry และ immutable order line snapshot. ไม่ส่งต้นทุนหรือราคาอื่นที่ไม่ได้เปิดเผย.
5. Slice 6: provider abstraction; server-generated amount from locked order, revalidation engineering/price/ownership, hosted card/QR checkout, webhook authenticity + idempotency, reconciliation, expiry/refund, no card data stored. ไม่เปิด until owner approves policy, provider and acceptance.

## Local SQL checks
PGlite 0.6.4 with the repository's actual initial and admin/SKU migrations, synthetic Auth UID/users and btree_gist/citext/pgcrypto extensions: 12/12 checks passed, including adjacent/overlapping published periods, draft isolation, numeric/VAT/currency/period validation, cross-org SKU, duplicate offers, active as-of date, scoped read and denial of anonymous/client writes. Repro: copy `docs/architecture/price-list-foundation.check.mjs` to a temporary directory with pinned `@electric-sql/pglite@0.6.4` installed; run `node price-list-foundation.check.mjs /path/to/EasySolar`. Not a full live Supabase, PostgREST, concurrency or production migration test; no real data used.
