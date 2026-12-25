# Backlog Change Request: ชุดติดตั้ง, Checkout, Product Media, Price List และกฎกำลัง PV

## ข้อมูล Task

- **Task ID:** `CR-2026-12-24-01`
- **ประเภท:** Backlog Change Request
- **สถานะ:** `BACKLOG — รอ Product Owner สั่งเริ่มเป็นรายส่วน`
- **วันที่รับคำขอ:** 2026-12-24
- **ขนาดโดยรวม:** Large / หลายระบบ
- **พื้นที่ที่กระทบ:** Public journey, Sizing engine, Checkout, Catalog media, Datasheet import, Commerce data, Admin import และ automated tests
- **ข้อจำกัดของรอบนี้:** วิเคราะห์และเตรียม backlog เท่านั้น ยังไม่แก้โค้ด, crop รูป, import ราคา, สร้าง Order จริง หรือเชื่อม Payment Gateway

## 1. สรุปคำขอและผลลัพธ์ที่ต้องการ

EasySolar ต้องเปลี่ยนจากเครื่องมือคำนวณบน Landing Page ที่จบด้วยการส่งผลให้ทีมวิศวกร ไปเป็น flow ที่ผู้ใช้เลือกแผงและ Inverter, เห็นแบบติดตั้งที่ผ่านกฎ, เลือกซื้อแบบใดแบบหนึ่ง และเข้าสู่หน้า Checkout/Order จำลองที่รอชำระเงินได้

พร้อมกันนี้ต้องเตรียมข้อมูลสินค้าให้พร้อมต่อการขาย โดยมี thumbnail ต่อ SKU, รองรับ Price List แบบมีประวัติราคา และทำให้กฎเลือกค่ากำลัง PV จาก Datasheet ใช้มาตรฐานเดียวกันทั้งระบบ

ผลลัพธ์เป้าหมาย:

1. ส่วน “รูปแบบการต่อที่เหมาะสม” และ “ออกแบบการต่อแบบ Custom” อยู่ต่อจากการเลือก Inverter และแผง
2. แบบที่สั่งซื้อได้แต่ละแบบมีปุ่ม `สั่งซื้อแบบนี้`
3. Checkout รับ exact Inverter, exact PV module, จำนวนแผง และ topology ของแบบที่เลือกโดยไม่ให้ผู้ใช้กรอกซ้ำ
4. ผู้ใช้เพิ่มจำนวนเป็น “จำนวนชุด” โดยหนึ่งชุดคูณ Inverter และจำนวนแผงตาม BOM ของแบบนั้นพร้อมกัน
5. สินค้าทุกรุ่น/SKU ที่เผยแพร่มี thumbnail ซึ่งได้จาก Datasheet หรือแหล่งที่อนุมัติ พร้อม provenance
6. โครงสร้างข้อมูลพร้อมรับ Price List แบบ effective-dated โดยไม่ปนราคากับ Engineering Spec
7. ระบบเก็บค่ากำลัง PV จาก Datasheet แยกตามประเภท ใช้ค่าที่น้อยกว่าเมื่อมีทั้งสองค่า หรือใช้ค่าที่มีทันทีเมื่อพบเพียงค่าเดียว แล้วแสดงผลภายใต้ label เดียว

## 2. สภาพปัจจุบันที่ตรวจพบ (AS-IS)

### 2.1 Journey และ UI

- Route `/` รวม Hero ของ Landing Page และ `CheckerWorkspace` ไว้หน้าเดียว
- Legacy routes เช่น `/checker`, `/equipment`, `/solar-value` ถูก redirect กลับ `/`
- หลังเลือก Inverter และแผง ผู้ใช้ต้องผ่าน Spec card และขั้นคำนวณ 1–4 ก่อนถึง:
  - ขั้น 5 `รูปแบบการต่อที่เหมาะสม`
  - ขั้น 6 `ออกแบบการต่อแบบ Custom`
- Candidate card ยังไม่มีปุ่มสั่งซื้อรายแบบ
- CTA ท้ายหน้าปัจจุบันส่งไป LINE เพื่อให้ทีมวิศวกรตรวจทาน ไม่ใช่ Checkout
- ยังไม่มี route, entity หรือ workflow ของ Cart/Order/Payment

### 2.2 Product media

- ระบบมี `product_media` และรองรับรูป `primary`/`gallery` แล้ว
- Checker อ่าน primary image มาแสดงใน Spec card ได้แล้ว
- Admin SKU form รับ JPEG/PNG/WebP 1–5 รูป แต่ยังต้องเลือกไฟล์เอง
- ยังไม่มี contract สำหรับ crop รูปจาก Datasheet, source page/bounding box, model applicability, crop review หรือการสร้าง thumbnail อัตโนมัติระหว่าง import revision
- Repository ปัจจุบันมี Datasheet 11 ไฟล์:
  - Inverter 7 ไฟล์
  - PV module 4 ไฟล์
- Bulk import fixture อ้างถึง 40 exact models รวม PV module และ Inverter จึงต้องทำ inventory ระดับ SKU/model ไม่ใช่นับเพียงจำนวน PDF เพราะหนึ่ง PDF ครอบคลุมหลายรุ่นได้

### 2.3 Price และ Commerce

- มี `product_variant`/SKU แต่ยังไม่มี price history, merchant offer, cart, order หรือ payment
- Architecture เดิมกำหนดไว้ถูกต้องแล้วว่า Engineering catalog ต้องแยกจาก Commerce data
- Price List import ยังไม่มี template, staging, dry-run, effective date, conflict policy หรือ audit contract

### 2.4 กฎกำลัง PV

ระบบปัจจุบันทำงานไม่สอดคล้องกันทั้งหมด:

- `buildWalkthrough()` เลือกค่าที่น้อยกว่าระหว่าง `maxRecommendedPvWp` และ `maxDcPowerWp` เพื่อหาจำนวนแผงสูงสุดแล้ว
- แต่ candidate generator, blocking reason, power finding และ custom layout ยังพึ่ง `maxDcPowerWp` เป็น hard limit
- UI ยังแสดงสองบรรทัด ได้แก่ “กำลัง PV สูงสุดที่แนะนำ” และ “กำลัง PV สูงสุดที่ใช้งานได้”
- ผลคือ Inverter ที่ Datasheet มีเฉพาะ `maxRecommendedPvWp` อาจแสดงสูตรได้ แต่ยังไม่สามารถสร้าง candidate/order ได้ตามกฎใหม่

## 3. ข้อเสนอด้าน Information Architecture

### ข้อเสนอที่แนะนำ

เมื่อมี Checkout และ Order แล้ว การให้เครื่องมือทั้งหมดอยู่ใน Landing Page เดียวไม่เหมาะเป็นโครงสร้างหลัก เพราะ:

- URL ไม่สามารถแทนสถานะของงานแต่ละขั้นได้ชัดเจน
- Back/refresh/deep link และการคืนค่าแบบที่เลือกทำได้ยาก
- Landing content, engineering detail และ transactional checkout มีวัตถุประสงค์ต่างกัน
- หน้ายาวมากขึ้นและ primary action ไม่ชัดเมื่อเพิ่ม candidate CTA และ Checkout

แนะนำ target routes:

```text
/                         Landing / อธิบายคุณค่า / CTA เข้าเครื่องมือ
/checker                  เลือกอุปกรณ์ + แบบแนะนำ + custom + รายละเอียดวิศวกรรม
/checkout/[orderDraftId]  สรุปชุด, จำนวนชุด, ราคา และสถานะรอชำระ
/orders/[orderId]         อนาคต: ติดตามคำสั่งซื้อหลังยืนยัน
```

Migration ควรทำแบบเป็นช่วง: เปิด `/checker` ให้ใช้งานจริงก่อน แล้วให้ CTA บน `/` พาเข้าเครื่องมือ โดยเก็บ redirect compatibility สำหรับ URL เดิมที่ยังมีผู้ใช้

### TO-BE flow

```text
Landing
  → Checker: เลือก Inverter และแผง
  → ระบบคำนวณด้วย revision ที่ verified
  → แสดงแบบแนะนำและ Custom ต่อจากตัวเลือกสินค้า
  → เลือก “สั่งซื้อแบบนี้” บนแบบที่ผ่านกฎ
  → สร้าง Order Draft พร้อม calculation/equipment snapshot
  → Checkout: ตรวจ BOM และเพิ่ม/ลด “จำนวนชุด”
  → รอ Engineering approval + ราคาที่ใช้ได้
  → สถานะ “รอชำระเงิน”
  → Payment Gateway ใน release ภายหลัง
```

## 4. ขอบเขต (In Scope)

### Epic A — Journey และตำแหน่งแบบติดตั้ง

- แยก Landing Page ออกจาก engineering workspace ตาม route proposal
- ย้ายส่วนแบบแนะนำและ custom ให้อยู่ต่อจาก equipment selection
- คงสูตรและ rule trace เป็นรายละเอียดรองที่เปิดดูได้หลังเห็นแบบ
- รักษา state เมื่อกลับจาก Checkout มายัง Checker
- ปรับ navigation, heading order และ focus หลังเปลี่ยน route

### Epic B — Candidate CTA และ Checkout/Order จำลอง

- เพิ่ม CTA ในทุก candidate ที่สั่งซื้อได้
- เพิ่ม CTA สำหรับ Custom เฉพาะแบบที่ผ่านกฎครบ
- สร้าง Order Draft จาก server-authoritative calculation
- สร้างหน้า Checkout จำลองพร้อมสถานะ `รอชำระเงิน`
- รองรับ quantity เป็นจำนวน complete set
- แสดง Inverter, แผง, จำนวนต่อชุด, จำนวนรวม, revision และ thumbnail
- เตรียม loading, unavailable, stale calculation, missing price และ price-expired states

### Epic C — Product thumbnail จาก Datasheet

- ทำ inventory SKU/model ↔ Datasheet revision ↔ source page
- Crop/derive รูปสินค้าของทุกรุ่นที่อยู่ใน published catalog
- กำหนด image quality, aspect ratio, alt text และ provenance contract
- ผูก primary image กับ SKU/model ที่ถูกต้อง
- เพิ่ม media candidate ใน future AI Datasheet extraction workflow
- Human review ต้องอนุมัติ crop ก่อนเป็น primary image

### Epic D — Price List readiness

- ออกแบบ Commerce schema และ import contract
- เพิ่ม staging/dry-run/issue report/idempotency/audit requirements
- รองรับราคาแบบ effective-dated และ currency ชัดเจน
- Map ราคาเข้ากับ sellable item/variant โดยไม่แก้ Engineering Spec
- กำหนดพฤติกรรมเมื่อ SKU ไม่พบ, ราคาซ้ำ, ช่วงเวลาทับกัน หรือราคาไม่พร้อม

### Epic E — Consolidated PV power limit

- เก็บ raw Datasheet fields สองค่าไว้เหมือนเดิมพร้อม source page
- ใช้ค่าที่น้อยกว่าเมื่อพบทั้งสองค่า หรือใช้ค่าที่พบเมื่อ Datasheet ระบุเพียงค่าเดียว
- ใช้ effective limit เดียวกันใน walkthrough, candidate generation, custom layout, findings และ order eligibility
- UI แสดงเพียง “กำลัง PV สูงสุดที่แนะนำ” โดยใช้ effective limit
- ไม่แสดง “กำลัง PV สูงสุดที่ใช้งานได้” เป็นอีกบรรทัดใน Public UI
- Admin/reviewer ยังคงเห็น raw value ทั้งสองและแหล่งที่มาเพื่อ audit ได้

## 5. นอกขอบเขตของ Change Request รอบแรก

- การหักเงินจริงและการเชื่อม Payment Gateway
- Refund, payment reconciliation, invoice/tax invoice และ accounting integration
- Shipping rate, installation scheduling และ fulfillment
- Stock reservation แบบ real-time
- Promotion, coupon, financing และ installment
- Marketplace ranking หรือหลาย merchant
- การสั่งซื้อผลที่มี blocker, unverified revision หรือ custom layout ที่ยังไม่ผ่านกฎ
- การนำ BOS/บริการติดตั้งทั้งหมดเข้า BOM หากยังไม่ได้กำหนดรายการและราคา

## 6. Business Rules

### Order และ Set

- **BR-ORD-001:** ปุ่มสั่งซื้อแสดงเฉพาะ candidate/custom layout ที่ผลล่าสุดผ่านกฎ, ไม่มี blocking reason และ equipment revision ทั้งสองเป็น verified
- **BR-ORD-002:** Order Draft ต้องอ้าง calculation ID, engine version, assumptions, candidate/custom topology และ exact equipment revision ที่ผู้ใช้เห็นตอนกด
- **BR-ORD-003:** หนึ่ง set ของ candidate ปัจจุบันประกอบด้วย Inverter 1 เครื่อง และ PV module เท่ากับ `totalModules` ของ candidate พร้อม topology ต่อ MPPT
- **BR-ORD-004:** เมื่อ quantity ของ set เปลี่ยนจาก `Q` เป็น `Q2` จำนวนสินค้ารวมต้องคูณทั้งชุดพร้อมกัน: Inverter = `1 × Q2`, PV module = `modulesPerSet × Q2`
- **BR-ORD-005:** MVP ห้ามแก้จำนวน Inverter หรือแผงแยกจาก set เพราะจะทำให้ BOM ไม่ตรงกับผลคำนวณ หากต้องเปลี่ยนต้องกลับไปเลือก/ออกแบบใหม่
- **BR-ORD-006:** การสร้าง Order Draft ไม่เท่ากับ engineering approval และไม่เท่ากับการรับชำระเงิน
- **BR-ORD-007:** Payment action ต้องถูกล็อกจนกว่าแบบผ่าน policy ที่กำหนด, ราคาครบและยังมีผล, และผู้ใช้ยืนยันข้อมูล Checkout แล้ว
- **BR-ORD-008:** หาก revision ถูก recall, ราคา expired หรือ calculation policy เปลี่ยนก่อนชำระ ระบบต้องหยุดและให้ revalidate โดยไม่แก้ snapshot เดิมเงียบ ๆ

### ราคา

- **BR-PRC-001:** ราคาไม่เก็บใน `product_model`, `datasheet_revision`, `pv_module_spec` หรือ `inverter_spec`
- **BR-PRC-002:** ราคาต้อง map ผ่าน sellable item/variant/SKU ไปยัง canonical equipment
- **BR-PRC-003:** ราคาใช้ decimal/numeric และต้องมี currency; MVP ใช้ `THB` แต่ห้าม infer currency จากตัวเลข
- **BR-PRC-004:** Price version ต้องมี `effective_from` และ optional `effective_to`; published intervals ของ offer เดียวกันห้ามทับกัน
- **BR-PRC-005:** Order item เก็บ price snapshot ณ เวลาที่ lock ราคา เพื่อไม่ให้ Price List ใหม่ rewrite order เก่า
- **BR-PRC-006:** SKU ที่ไม่มีราคาอาจอยู่ใน engineering result ได้ แต่ Checkout ต้องแสดง `ยังไม่มีราคา` และห้ามชำระ
- **BR-PRC-007:** Import ไม่ publish โดยอัตโนมัติ ต้อง dry-run, review impact และ commit ด้วย actor/audit

### Product media

- **BR-MED-001:** Published SKU/model ทุกตัวต้องมี primary thumbnail หรือมีสถานะ `media_missing` ที่มองเห็นได้ใน admin queue
- **BR-MED-002:** Crop จาก Datasheet ต้องเก็บ source revision, source asset, page, crop region/bounding box, method, confidence และ reviewer
- **BR-MED-003:** หากรูปเดียวกันใช้กับหลาย power variants ได้ ต้องระบุ applicability ชัดเจน ห้ามสมมติว่าใช้ร่วมกันเพียงเพราะอยู่ใน family เดียวกัน
- **BR-MED-004:** AI สร้างได้เฉพาะ media candidate; ห้ามตั้งเป็น primary/published โดยไม่มี review gate
- **BR-MED-005:** Thumbnail ต้องมี alt text ที่อธิบายอุปกรณ์ ไม่ใช้ชื่อไฟล์เป็น alt text โดยอัตโนมัติ
- **BR-MED-006:** Output ที่แนะนำคือ WebP/AVIF สำหรับ Public UI พร้อม fallback ตามระบบ storage; ต้องกำหนดมิติหรือ aspect ratio เพื่อป้องกัน layout shift

### กำลัง PV

- **BR-PVL-001:** Raw fields ยังคงเป็น `maxRecommendedPvWp` และ `maxDcPowerWp` แยกกัน พร้อม source provenance ของแต่ละค่า
- **BR-PVL-002:** ให้กำหนด `effectivePvPowerLimitWp = min(non-null(maxRecommendedPvWp, maxDcPowerWp))`
- **BR-PVL-003:** หาก Datasheet ระบุเพียงค่าเดียว ให้ใช้ค่านั้นเป็น `effectivePvPowerLimitWp` ทันที รวมถึงกรณีที่มีค่าแนะนำแต่ไม่มี Max DC/PV Input Power ระบบไม่ร้องขอค่าทดแทนและไม่ระบุว่าคำนวณไม่ได้เพียงเพราะอีกช่องว่าง
- **BR-PVL-004:** หาก Datasheet ไม่มีทั้งสองค่า ให้คำนวณและแสดงผลจากสเปกที่มี เช่น การตรวจแรงดัน กระแส และจำนวนแผงต่อสตริงเมื่อข้อมูลพอ ส่วนการตรวจเพดานกำลัง PV จากผู้ผลิตให้ระบุว่าข้อมูลไม่ครบ ชุดแนะนำและการสั่งซื้อยังใช้เกณฑ์ตรวจสอบข้อมูลที่มีอยู่เดิม
- **BR-PVL-005:** Public UI แสดง effective value ภายใต้ label `กำลัง PV สูงสุดที่แนะนำ` เพียงตำแหน่งเดียว
- **BR-PVL-006:** Calculation, candidate generator, custom layout, module cap, findings และ order eligibility ต้องใช้ effective value เดียวกัน
- **BR-PVL-007:** Result snapshot ต้องบันทึก raw values, effective value และ basis (`MAX_RECOMMENDED_PV`, `MAX_DC_POWER` หรือ `BOTH_EQUAL`) เพื่อ audit ย้อนหลัง
- **BR-PVL-008:** การเปลี่ยนกฎต้องเพิ่ม engine version และห้าม rewrite historical calculation

## 7. Data Requirements

### 7.1 Order Draft / Set / Item

โครงสร้างเชิงตรรกะที่ควรเตรียม:

| Entity | ข้อมูลสำคัญ |
| --- | --- |
| `order_draft` | id, actor/anonymous session, status, currency, calculation snapshot, pricing status, expires_at, created_at |
| `order_set` | order_draft_id, set_key, layout type, candidate/custom snapshot, quantity, modules_per_set, inverter_per_set |
| `order_item` | order_set_id, role, product_variant_id, equipment_revision_id, SKU/label snapshot, quantity_per_set, total_quantity, unit, price snapshot |
| `order_validation_event` | order id, engineering result, price result, policy/engine version, reasons, validated_at |

ข้อกำหนดเพิ่มเติม:

- Order snapshot ต้องไม่พึ่ง client-provided quantity/spec เพียงอย่างเดียว; server ต้อง resolve จาก candidate/calculation ที่ตรวจสอบได้
- Anonymous order ต้องมี opaque access token/short-lived ownership mechanism หากยังไม่บังคับ sign-in
- ห้ามใส่ราคาไว้ใน calculation engine หรือให้ราคาเปลี่ยน PASS/FAIL ด้านวิศวกรรม

### 7.2 Price List import

คอลัมน์ขั้นต่ำที่เสนอสำหรับ template:

| Field | Required | หมายเหตุ |
| --- | :---: | --- |
| `merchant_or_pricebook_code` | ✓ | แหล่งราคา/เจ้าของ Price List |
| `sku` | ✓ | ใช้ map กับ product variant/sellable item |
| `currency` | ✓ | MVP = THB |
| `unit_price` | ✓ | decimal > 0 |
| `price_basis` | ✓ | `per_unit` หรือค่าที่อนุมัติเพิ่มภายหลัง |
| `tax_inclusion` | ✓ | `inclusive`, `exclusive`, `not_applicable` |
| `effective_from` | ✓ | date/time ที่ราคาเริ่มใช้ |
| `effective_to` |  | null = ยังไม่กำหนดวันจบ |
| `minimum_quantity` |  | default 1 |
| `source_reference` |  | เลขที่เอกสารหรือ batch |

Import flow ต้องเป็น `Upload → Map → Dry run → Resolve issues → Review impact → Commit to staged/draft prices → Publish` และรองรับ downloadable issue report

### 7.3 Media derivation

ข้อมูลที่ควรเพิ่มใน media candidate/derivation record:

- source asset/revision/page
- normalized crop rectangle หรือ polygon
- detected model(s) และ exact-model applicability
- crop method/version
- confidence และ warnings
- output asset IDs/variants
- reviewer, decision, reason และ timestamps

## 8. UX/UI Requirements

- Candidate card แต่ละใบมี primary action ของตัวเอง ไม่ใช้ CTA กลางที่ไม่ระบุว่าเลือกแบบใด
- CTA ใช้ข้อความ `สั่งซื้อแบบนี้` และแสดงจำนวนแผง/กำลังรวมในบริบทเดียวกัน
- ขณะสร้าง Order Draft ให้ disable ปุ่มและแสดง loading เพื่อป้องกันการกดซ้ำ
- Checkout ต้องมี back path ไปยัง Checker และคืนค่าตัวเลือก/ตำแหน่งเดิม
- หน้า Checkout แสดง hierarchy อย่างน้อย: ชื่อชุด → อุปกรณ์ต่อชุด → จำนวนชุด → จำนวนรวม → ราคา/สถานะราคา → สถานะวิศวกรรม → action
- Quantity control ใช้ปุ่มลด/เพิ่มและ numeric input ที่ keyboard ใช้ได้ พร้อม min/max และข้อความ error
- การเปลี่ยนจำนวนชุดต้องประกาศผลรวมใหม่ใน live region ที่เหมาะสมโดยไม่ย้าย focus
- รูปสินค้าต้องมีพื้นที่คงที่ก่อนโหลด เพื่อลด layout shift
- Primary actions ควรมีพื้นที่แตะอย่างน้อย 44×44 CSS px; ทุก interactive target ต้องไม่ต่ำกว่า project minimum 24×24 CSS px
- ทุก route ต้องไม่มี horizontal page overflow และผ่าน 390px, 768px และ 1440px
- Mobile แสดง item เป็นแนวตั้งและให้ order summary/action เข้าถึงได้โดยไม่ซ่อนข้อมูลสำคัญ
- Focus indicator, heading order, labels, error recovery และ loading/empty/error/expired states ต้องตรวจด้วย keyboard

## 9. Backlog Items และ Acceptance Criteria

### Slice 0 — Product decisions และ contract freeze (`P0`, S)

#### CR-00.1 ยืนยัน Order/Payment boundary

กำหนดว่าผู้ใช้สามารถ “รอชำระเงิน” ได้เมื่อใด และ Engineering approval เป็น precondition ของ payment หรือไม่

**Acceptance criteria**

- Given backlog จะเริ่ม implementation, when ทีมเปิด CR นี้, then P0 decisions ในหัวข้อ 12 ต้องมี owner และ decision ชัดเจน
- Order status, price status และ engineering status ต้องถูกนิยามแยกกัน

### Slice 1 — Unified PV power limit (`P0`, M)

#### CR-01.1 สร้าง effective PV power limit ใน domain layer

**Acceptance criteria**

- Given Datasheet มี 13,000 Wp และ 15,000 Wp, when คำนวณ, then effective limit เท่ากับ 13,000 Wp
- Given Datasheet มีเฉพาะ `maxRecommendedPvWp` ที่ 15,000 Wp, when คำนวณ, then สูตร แบบแนะนำ และ Custom ใช้เพดาน 15,000 Wp โดยไม่ต้องกรอก Max DC/PV Input Power เพิ่ม และระบบแสดงแบบที่ผ่านเมื่อเงื่อนไขอื่นครบ
- Given Datasheet มีเฉพาะ `maxDcPowerWp` ที่ 13,000 Wp, when คำนวณ, then สูตร แบบแนะนำ และ Custom ใช้เพดาน 13,000 Wp โดยไม่ต้องกรอกค่าแนะนำเพิ่ม
- Given ไม่มีทั้งสองค่าแต่มีข้อมูลแรงดันและกระแสเพียงพอ, when คำนวณ, then ระบบแสดงผลตรวจแรงดันและกระแสตามข้อมูลที่มี พร้อมระบุเฉพาะข้อจำกัดที่ยังยืนยันไม่ได้ และใช้เกณฑ์เดิมสำหรับการแสดงปุ่มสั่งซื้อ
- Candidate, custom layout, walkthrough และ findings ให้ผลบน limit เดียวกัน
- Engine version เพิ่มขึ้นและมี regression tests สำหรับทั้งสี่กรณี

#### CR-01.2 รวมการแสดงผล Public UI

**Acceptance criteria**

- Public Spec card แสดงเพียง `กำลัง PV สูงสุดที่แนะนำ`
- ค่าในบรรทัดนี้เท่ากับ effective limit
- เมื่อ Datasheet มีค่าเดียว บรรทัดนี้แสดงค่าที่ใช้คำนวณได้ทันที เมื่อไม่มีทั้งสองค่า ข้อความ `Datasheet ไม่ระบุขีดจำกัดกำลัง PV` จะแสดงเฉพาะในส่วนที่ต้องใช้ค่านี้
- Public UI ไม่แสดงบรรทัด `กำลัง PV สูงสุดที่ใช้งานได้`
- Admin/reviewer ยังตรวจ raw fields และ source page ทั้งสองค่าได้

### Slice 2 — Product media backfill และ future import contract (`P1`, L)

#### CR-02.1 Inventory และ crop thumbnail ปัจจุบัน

**Acceptance criteria**

- มี manifest ของ published SKU/model ทุกตัว พร้อม Datasheet revision และสถานะรูป
- ทุก published SKU/model มี approved primary thumbnail หรือ visible exception พร้อมเหตุผล
- Crop ไม่รวมรูปผิดรุ่น, ตารางสเปก, watermark/ข้อความที่ทำให้เข้าใจผิด หรือส่วนของผลิตภัณฑ์อื่น
- Asset มี provenance และ alt text ครบ
- Thumbnail แสดงใน selector/spec/checkout ด้วยพื้นที่คงที่และไม่มี horizontal overflow

#### CR-02.2 เพิ่ม AI media candidate ตั้งแต่ Revision/Card import

**Acceptance criteria**

- Extraction output ระบุ source page, crop region, model applicability, confidence และ warning
- Dry-run แสดง preview และ hesitation/review decision
- AI crop ไม่ถูก publish เป็น primary อัตโนมัติ
- หากไม่พบรูปหรือระบุรุ่นไม่ได้ ระบบสร้าง `media_missing`/review task แทนการเดา
- Import ยังคงใช้ assess/confirm/commit gate ตาม skill `import-datasheets`

### Slice 3 — Route และ candidate-first workspace (`P1`, L)

#### CR-03.1 แยก Landing กับ Checker

**Acceptance criteria**

- `/` มี CTA ชัดเจนเพื่อเข้า `/checker`
- `/checker` เปิดตรงและ refresh ได้โดยไม่ถูก redirect กลับ `/`
- Navigation ระบุ current location และมี back path ที่คาดเดาได้
- Legacy link policy ถูกบันทึกและทดสอบ

#### CR-03.2 ย้ายแบบแนะนำ/Custom ต่อจาก equipment selection

**Acceptance criteria**

- หลังเลือกอุปกรณ์ ผู้ใช้พบแบบแนะนำและ Custom ก่อน formula trace รายละเอียด
- Formula/rule trace ยังเข้าถึงได้ครบและไม่สูญหาย
- Loading, no candidate, incomplete, fail และ stale response ไม่แสดง CTA ที่ใช้ไม่ได้
- Layout ผ่าน 390px, 768px, 1440px โดยไม่มี horizontal overflow

### Slice 4 — Per-layout order CTA และ Checkout จำลอง (`P1`, L)

#### CR-04.1 สั่งซื้อ Candidate

**Acceptance criteria**

- Candidate ที่ eligible ทุกใบมี `สั่งซื้อแบบนี้`
- Candidate ที่ไม่ eligible แสดงเหตุผลและไม่มี active order action
- การกดครั้งเดียวสร้าง Order Draft หนึ่งรายการแบบ idempotent
- Order Draft มี exact inverter revision, PV revision, modules per set และ topology ตรงกับ candidate ที่กด

#### CR-04.2 สั่งซื้อ Custom layout

**Acceptance criteria**

- ปุ่มสั่งซื้อเปิดเฉพาะเมื่อ custom evaluation เป็น PASS และไม่มี blocker
- Snapshot เก็บค่าที่ผู้ใช้กำหนดและผลตรวจครบ
- การแก้ custom layout หลังสร้าง draft ไม่แก้ Order Draft เดิมเงียบ ๆ

#### CR-04.3 Checkout + Set quantity

**Acceptance criteria**

- Checkout แสดง 1 Inverter และจำนวนแผงต่อ set ตาม snapshot
- Given set quantity = 3 และ modules per set = 20, then total คือ Inverter 3 เครื่องและแผง 60 แผง
- การเปลี่ยน quantity ไม่ทำให้ quantity ต่อ set เปลี่ยน
- Missing/expired price แสดงสถานะชัดและ payment action ถูก disable
- Mock checkout ใช้สถานะ `รอชำระเงิน` แต่ไม่มีการหักเงินจริง
- Back ไป Checker แล้ว state เดิมยังอยู่

### Slice 5 — Price List foundation (`P1`, L)

#### CR-05.1 Commerce schema และ versioned prices

**Acceptance criteria**

- Price records แยกจาก Engineering catalog
- ราคา map ถึง sellable item/variant และมี effective period, currency, tax inclusion, unit basis และ audit
- ระบบป้องกัน published price interval ที่ทับกันสำหรับ offer เดียวกัน
- Order เก็บ immutable price snapshot เมื่อราคา lock

#### CR-05.2 Price List staging/import

**Acceptance criteria**

- Upload ซ้ำด้วย file hash/idempotency key เดิมไม่สร้างราคา duplicate
- Dry-run แยก Create, Update, No change, Warning และ Error
- Unknown SKU, invalid currency, non-positive price, overlapping dates และ duplicate rows มี issue code ที่ดาวน์โหลดได้
- Blank cell ไม่ลบค่าเดิมโดยปริยาย
- Commit เขียนเข้า staged/draft records และ publish เป็น action แยก

### Slice 6 — Payment readiness ภายหลัง (`P2`, ไม่รวม implementation รอบแรก)

- Payment intent/provider abstraction
- Expiry/revalidation ก่อนชำระ
- Webhook idempotency และ reconciliation
- Paid/failed/expired/cancelled/refunded states
- Invoice/tax/fulfillment decisions

## 10. ลำดับดำเนินงานที่แนะนำ

1. **Slice 0:** ปิด P0 decisions
2. **Slice 1:** แก้ PV limit ให้เป็น source of truth เดียวก่อนเปิด Order
3. **Slice 2:** ทำ media manifest/backfill และ import contract
4. **Slice 3:** แยก route และจัดลำดับ UI ใหม่
5. **Slice 4:** เพิ่ม Order Draft และ Checkout จำลอง
6. **Slice 5:** เพิ่ม Price List foundation แล้วเชื่อม Checkout กับราคาจริง
7. **Slice 6:** ค่อยเชื่อม Payment เมื่อ order, price และ approval policy เสถียร

เหตุผลของลำดับนี้คือ Order ต้องสร้างจากผลวิศวกรรมที่ใช้กฎเดียวกัน และ Checkout ต้องอ้าง SKU/media/price ที่มี source of truth ก่อนรับเงินจริง

## 11. Risks และ Dependencies

| Risk / Dependency | ผลกระทบ | แนวทางควบคุม |
| --- | --- | --- |
| คำว่า recommended กับ hard maximum มีความหมายต่างกันในเอกสารผู้ผลิต | เปลี่ยนกฎอาจ conservative เกินไปหรือเปลี่ยนผลเดิม | เก็บ raw values + basis, version engine, ขอ engineering owner approve golden cases |
| Candidate ที่สร้างก่อน/หลัง engine version ให้จำนวนต่างกัน | Order ไม่ตรงกับผลเดิม | Immutable calculation/order snapshot และ revalidation event |
| Datasheet หนึ่งไฟล์ครอบคลุมหลายรุ่น แต่รูปไม่ระบุรุ่นย่อย | รูปผิด SKU | applicability + human review; ห้ามเดา |
| รูปจาก Datasheet มีคุณภาพ/สิทธิ์ใช้งานต่างกัน | Thumbnail ไม่เหมาะหรือมีความเสี่ยงด้านสิทธิ์ | ยืนยัน media usage policy และเก็บ source provenance |
| Price List ไม่มี tax/unit/effective date | ยอด Checkout ผิด | บังคับ import contract และ reject ambiguous rows |
| Anonymous Checkout ไม่มี ownership boundary | Order ถูกเข้าถึงข้ามผู้ใช้ | Opaque token/session binding, expiry และ authorization checks |
| Checkout เปิดก่อน BOS/บริการติดตั้งครบ | ผู้ใช้เข้าใจว่าเป็นราคารวมติดตั้ง | แสดง package coverage ชัดและล็อก payment จน scope/price ครบ |
| เปลี่ยนจาก single page เป็น routes | ลิงก์เก่าและ analytics ขาดตอน | Redirect plan, event mapping และ state restoration tests |

## 12. Open Decisions ที่ต้องตอบก่อนเริ่มส่วนที่เกี่ยวข้อง

### P0 — ต้องตัดสินใจก่อน Slice 4

1. Payment จะเปิดหลังทีมวิศวกร approve เท่านั้นหรือไม่? **ข้อเสนอ: ใช่**
2. Checkout จำลองต้องมีราคาหรืออนุญาตสถานะ `รอราคา`? **ข้อเสนอ: รองรับ `รอราคา` และห้ามชำระ**
3. ราคาใน Price List รวม VAT หรือไม่ และมีราคาเฉพาะอุปกรณ์หรือรวมติดตั้ง/BOS?
4. ผู้ใช้ anonymous สร้าง Order Draft ได้หรือบังคับ sign-in ก่อน Checkout?
5. Custom layout ที่ PASS สามารถสร้าง Order Draft ได้ทันที หรือยังต้องผ่าน manual review ก่อน?

### P1 — ตัดสินใจก่อน Price/Media implementation

6. MVP รองรับหลาย set แบบเดียวใน Order หรือผสมหลายแบบใน Order เดียว? **สมมติฐาน backlog: แบบเดียว × จำนวนชุด**
7. Inverter ต่อ set เป็น 1 เสมอใน product รุ่นแรกหรืออนาคตต้องรองรับหลายเครื่อง?
8. Product image จาก Datasheet ใช้ซ้ำระดับ family ได้เมื่อใด และใครเป็น reviewer/owner?
9. Thumbnail standard ที่ต้องการ: square, 4:3 หรือ transparent cutout? **ข้อเสนอ: กำหนด master crop + derived renditions แทนบังคับ crop เดียว**
10. Price List owner, รอบอัปเดต, timezone และ policy เมื่อราคาหมดอายุคืออะไร?
11. ราคา lock ตอนเปิด Checkout, ตอนยืนยัน Order หรือก่อนสร้าง Payment intent?

## 13. Definition of Ready สำหรับการหยิบแต่ละ Slice

- Product Owner ระบุ slice/Story ID ที่ให้เริ่ม
- P0/P1 decisions ที่เกี่ยวข้องถูกตอบและบันทึก
- Engineering owner อนุมัติกฎ PV limit และ golden examples ก่อนเปลี่ยน engine
- Media work มีรายชื่อ published SKU/model และสิทธิ์เข้าถึง source Datasheet
- Price work มี sample Price List ที่ไม่ปิดบังโครงสร้างจริงอย่างน้อยหนึ่งไฟล์
- Checkout work มีคำตอบเรื่อง anonymous/sign-in, VAT, package coverage และ approval gate
- UI work มี acceptance criteria สำหรับ 390px, 768px, 1440px, keyboard และ no-overflow

## 14. Traceability

| User request | Backlog coverage |
| --- | --- |
| ย้ายส่วน 5/6 ต่อจากการเลือกอุปกรณ์ + สั่งซื้อรายแบบ + Checkout + set | Epic A, B; BR-ORD; Slice 3–4 |
| พิจารณาความเหมาะสมของ Landing Page | Section 3; CR-03.1 |
| Crop รูปจาก Datasheet ทุกรุ่นและทำให้ AI crop ตั้งแต่ revision | Epic C; BR-MED; Slice 2 |
| เตรียมฐานข้อมูลนำเข้า Price List | Epic D; BR-PRC; Slice 5 |
| เลือกค่ากำลัง PV ที่น้อยกว่าและรวมการแสดงผล UI | Epic E; BR-PVL; Slice 1 |

## 15. References ในระบบปัจจุบัน

- `src/app/page.tsx`
- `next.config.ts`
- `src/components/checker-workspace.tsx`
- `src/domain/sizing/walkthrough.ts`
- `src/domain/sizing/engine.ts`
- `src/domain/sizing/custom-layout.ts`
- `src/domain/catalog/spec-schemas.ts`
- `src/lib/server/checker-data.ts`
- `src/lib/server/product-media-repository.ts`
- `supabase/migrations/20261031000100_product_media.sql`
- `supabase/migrations/20261029000400_admin_identity_and_skus.sql`
- `docs/data-architecture-plan.md`
- `docs/journey-feature-map.md`
- `docs/product-blueprint.md`
