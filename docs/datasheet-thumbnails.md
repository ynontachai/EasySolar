# รูปสินค้าจาก Datasheet

รูปใช้ exact model และ Datasheet Revision เป็นตัวอ้างอิง จึงเตรียมให้รุ่นที่ยังไม่มี SKU ได้ เมื่อหลายรุ่นใช้รูปเดียวกัน manifest จะระบุแต่ละ Revision ที่เกี่ยวข้อง แหล่งอ้างอิงประกอบด้วย SHA-256 ของ PDF, หน้า และกรอบ `[left, top, right, bottom]` ช่วง 0–1 จากมุมบนซ้ายของหน้าที่แสดง

## รูปของรุ่นปัจจุบัน

ส่งออกจากแค็ตตาล็อกแบบอ่านอย่างเดียวเมื่อ 24 ธ.ค. 2569 พบ 80 รุ่นที่เผยแพร่ (Inverter 29, PV Module 51) จาก PDF ต้นฉบับ 26 ไฟล์ ทั้ง 80 รุ่นยังไม่มี SKU หรือรูปหลักที่พร้อมแสดง ณ เวลาตรวจ

ชุด `EasySolar-artifacts/product-thumbnails-20261224` มี WebP 26 ไฟล์, `manifest.json` และ `preview.png` ภาพ LONGi และ AIKO แสดงบางส่วนของแผงตามภาพต้นฉบับ จึงระบุไว้ใน manifest ให้ตรวจดูเป็นพิเศษ

1. ใช้ `node scripts/datasheet-thumbnail-backfill.mjs assess <manifest.json>` ตรวจไฟล์ รูป และรายการ Revision ในเครื่อง
2. ติดตั้ง migration `20261224000100_datasheet_thumbnails.sql` ในฐานข้อมูลทดสอบและรันแอปที่เชื่อมกับระบบนั้น
3. ใช้ `node --env-file=<env-for-target> scripts/datasheet-thumbnail-backfill.mjs stage <manifest.json> --yes` ด้วยบัญชี Super Admin เพื่อส่งรูปเข้าคิวตรวจ ระบบตรวจ SHA-256 ของ PDF เทียบกับต้นฉบับที่ผูกกับ Revision ปลายทาง Revision IDs ในชุดปัจจุบันเป็นของแค็ตตาล็อกที่ตรวจมา หากทดสอบด้วยฐานข้อมูลอื่นต้องใช้ Revision IDs ของปลายทางที่ตรงกับต้นฉบับเดียวกัน
4. เปิดหน้า Spec ของ Revision จากคิวตรวจสเปก หรือเปิดลิงก์ตรวจรูปใน Spec Management สำหรับรุ่นที่เผยแพร่แล้ว ตรวจภาพ รุ่น และสิทธิ์ใช้ภาพก่อนบันทึกผล รูปที่อนุมัติแล้วจะใช้กับ Revision ที่เผยแพร่ใน Checker หากไม่พบรูปของ Revision ระบบจะยังอ่านรูปหลักเดิมของโมเดลเมื่อมี

`stage` ใช้ซ้ำกับไฟล์และกรอบเดิมได้ ระบบสร้าง asset ของรูปใน object storage พร้อม metadata ในฐานข้อมูล การตรวจรูปไม่เปลี่ยนสถานะ Datasheet หรือสเปกวิศวกรรม

## AI เสนอรูปตั้งแต่การนำเข้า Revision

ตัวนำเข้าแบบ agent รองรับไฟล์เสริม `<ชื่อไฟล์ PDF ไม่รวมนามสกุล>.thumbnail.json` โดยคีย์ต้องตรงกับ exact model ใน extraction ใส่ `null` สำหรับรุ่นที่ไม่มีรูปหรือระบุไม่ได้ เช่น

```json
{
  "EXACT-MODEL-A": {
    "page": 1,
    "crop": [0.42, 0.23, 0.68, 0.77],
    "confidence": "medium",
    "altText": "ภาพอินเวอร์เตอร์ EXACT-MODEL-A จาก Datasheet"
  },
  "EXACT-MODEL-B": null
}
```

ใช้ `pdftoppm` และ `sharp` จากการติดตั้ง Next.js ตามปกติเพื่อ render กรอบจริงเป็น WebP ภาพต้องมาจาก PDF ต้นฉบับของ Revision เดียวกัน `assess` แสดงสถานะรูปและ `commit` ส่งรูปเข้า Revision เพื่อรอให้คนตรวจ การใช้ `--publish` กับสเปกยังคงต้องมีผลอนุมัติรูปแยกต่างหาก
