import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
const markup = `
  <main class="admin-page">
    <form class="admin-sku-form spec-form">
      <div class="admin-sku-form__head"><div><h2>ค่าจาก Datasheet</h2><p>กรอกค่าและระบุหน้าอ้างอิง</p></div></div>
      <div class="spec-form__review-summary" data-status="needs-review" role="status">
        <div><strong>พบ 1 จุดที่ต้องตรวจหรือกรอก</strong><span>ช่องที่ต้องดำเนินการจะแสดงด้วยตัวอักษรและกรอบสีแดง</span></div>
      </div>
      <div class="spec-workspace">
        <div class="spec-workspace__editor">
          <fieldset class="spec-form__section">
            <legend>ค่าหลัก</legend>
            <label>
              <span>ประเภท *</span>
              <select name="inverterType" required><option value="">เลือกประเภท</option><option value="hybrid">Hybrid</option></select>
              <small class="spec-form__review-message">ต้องตรวจหรือเลือกประเภท Inverter</small>
            </label>
            <div class="spec-form__row">
              <label><span>Voc (V) *</span><input value="48.2"></label>
              <div class="spec-form__page-reference">
                <label for="source-page"><span>หน้าอ้างอิง</span></label>
                <span class="spec-form__page-control"><input value="2"><button type="button" aria-label="เปิดหน้าอ้างอิงใน PDF">ดู</button></span>
              </div>
            </div>
          </fieldset>
        </div>
        <aside class="spec-preview">
          <details open>
            <summary><span>PDF Datasheet</span><span>หน้า 2</span></summary>
            <div class="spec-preview__body">
              <div class="spec-preview__toolbar"><label><span>ไปที่หน้า</span><input value="2"></label><a href="#">เปิดแท็บใหม่</a></div>
              <iframe title="PDF Datasheet test หน้า 2"></iframe>
            </div>
          </details>
        </aside>
      </div>
      <div class="admin-sku-form__actions"><p></p><div class="spec-form__submit"><button class="button">กลับไปคิว</button><button class="button button--sun">บันทึกสเปก</button></div></div>
    </form>
  </main>
`;

for (const viewport of [
  { height: 844, name: "mobile", width: 390 },
  { height: 1024, name: "tablet", width: 768 },
  { height: 1000, name: "desktop", width: 1440 },
] as const) {
  test(`spec and PDF preview reflow at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.setContent(`<style>${css}</style>${markup}`);

    await expect(page.getByText("PDF Datasheet")).toBeVisible();
    await expect(page.getByRole("status")).toContainText("พบ 1 จุดที่ต้องตรวจหรือกรอก");
    await expect(page.getByText("ต้องตรวจหรือเลือกประเภท Inverter")).toBeVisible();
    await expect(page.getByLabel("เปิดหน้าอ้างอิงใน PDF")).toBeVisible();
    await expect(page.getByRole("button", { name: "บันทึกสเปก" })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
    ).toBe(false);

    const missingType = page.locator('select[name="inverterType"]');
    expect(await missingType.evaluate((element) => getComputedStyle(element).borderColor)).toBe("rgb(217, 45, 32)");
    await missingType.selectOption("hybrid");
    await expect(page.getByText("ต้องตรวจหรือเลือกประเภท Inverter")).toBeHidden();

    const editorBox = await page.locator(".spec-workspace__editor").boundingBox();
    const previewBox = await page.locator(".spec-preview").boundingBox();
    expect(editorBox).not.toBeNull();
    expect(previewBox).not.toBeNull();
    if (viewport.width > 900) expect(previewBox!.x).toBeGreaterThan(editorBox!.x);
    else expect(previewBox!.y).toBeLessThan(editorBox!.y);
  });
}
