import { expect, test } from "@playwright/test";

const viewports = [
  { height: 844, name: "mobile", width: 390 },
  { height: 1024, name: "tablet", width: 768 },
  { height: 1000, name: "desktop", width: 1440 },
] as const;

for (const viewport of viewports) {
  test(`${viewport.name} reflows without horizontal overflow`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("วันนี้คุณอยากทำอะไร");
    await expect(page.locator(".calc__pickers")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    await page.getByRole("link", { name: "เริ่มคำนวณจับคู่" }).click();
    await expect(page).toHaveURL(/\/checker$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("จับคู่แผงกับอินเวอร์เตอร์");
    await page.reload();
    await expect(page).toHaveURL(/\/checker$/);
    await expect(page.locator("#calculator")).toBeVisible();
    await expect(page.locator("#inverter-model")).toContainText("10 kW");
    for (const selector of ["#inverter-model", "#pv-module-size"]) {
      const preview = page.locator(`${selector} .product-thumbnail`);
      await expect(preview).toBeVisible();
      const box = await preview.boundingBox();
      expect(box?.width).toBe(36);
      expect(box?.height).toBe(36);
    }
    await expect(page.locator(".picker").first().locator(".field-group > label")).toHaveText([
      "ยี่ห้อ",
      "ประเภท",
      "รุ่น",
    ]);
    await expect(page.locator(".picker").nth(1).locator(".field-group > label")).toHaveText([
      "ยี่ห้อ",
      "รุ่น",
      "กำลังแผง",
    ]);

    const pvPickerLayout = await page.locator(".picker--pv-module").evaluate((picker) => {
      const manufacturer = picker.querySelector("#pv-module-manufacturer")?.getBoundingClientRect();
      const model = picker.querySelector("#pv-module-model")?.getBoundingClientRect();
      const size = picker.querySelector("#pv-module-size")?.getBoundingClientRect();
      if (!manufacturer || !model || !size) return null;
      return {
        manufacturer: { bottom: manufacturer.bottom, left: manufacturer.left, top: manufacturer.top, width: manufacturer.width },
        model: { bottom: model.bottom, left: model.left, top: model.top, width: model.width },
        size: { left: size.left, top: size.top, width: size.width },
      };
    });
    expect(pvPickerLayout).not.toBeNull();
    if (viewport.width <= 760) {
      expect(pvPickerLayout!.model.top).toBeGreaterThan(pvPickerLayout!.manufacturer.bottom);
      expect(Math.abs(pvPickerLayout!.size.width - pvPickerLayout!.manufacturer.width)).toBeLessThan(2);
    } else {
      expect(Math.abs(pvPickerLayout!.manufacturer.top - pvPickerLayout!.model.top)).toBeLessThan(2);
      expect(pvPickerLayout!.model.left).toBeGreaterThan(pvPickerLayout!.manufacturer.left);
      expect(pvPickerLayout!.size.width).toBeGreaterThan(pvPickerLayout!.manufacturer.width);
    }
    expect(pvPickerLayout!.size.top).toBeGreaterThan(pvPickerLayout!.model.bottom);

    await page.locator("#pv-module-manufacturer").click();
    await expect(page.locator("#pv-module-manufacturer-listbox")).toBeVisible();
    await expect(page.locator(".theme-select__popover input[type=search]")).toHaveCount(0);
    await expect(page.locator("#pv-module-manufacturer")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("#pv-module-manufacturer")).toBeFocused();

    await page.locator("#inverter-model").click();
    const modelList = page.locator("#inverter-model-listbox");
    await expect(modelList).toBeVisible();
    await expect(modelList.getByRole("option", { selected: true }).locator(".product-thumbnail")).toBeVisible();
    await expect(page.locator(".theme-select__popover input[type=search]")).toHaveCount(0);
    await expect(page.locator("#inverter-model")).toBeFocused();
    await modelList.getByRole("option", { selected: true }).click();

    await page.locator("#inverter-manufacturer").click();
    const brandList = page.locator("#inverter-manufacturer-listbox");
    await expect(modelList).toHaveCount(0);
    await expect(brandList).toBeVisible();
    const openMenuIsAboveModel = await brandList.evaluate((list) => {
      const brandPicker = list.closest(".theme-select");
      const modelPicker = document.querySelector("#inverter-model")?.closest(".theme-select");
      if (!brandPicker || !modelPicker) return false;
      return Number(getComputedStyle(brandPicker).zIndex) > Number(getComputedStyle(modelPicker).zIndex);
    });
    expect(openMenuIsAboveModel).toBe(true);
    await brandList.getByRole("option").first().click();
    await expect(page.getByRole("heading", { name: /รูปแบบการต่อที่เหมาะสม.*DC\/AC 1\.20–1\.50/ })).toBeVisible();
    const layouts = page.getByRole("heading", { name: "เลือกแบบการต่อ" });
    const engineering = page.locator(".calc__engineering");
    await expect(layouts).toBeVisible();
    await expect(engineering).not.toHaveAttribute("open", "");
    expect(await layouts.evaluate((element) => Boolean(element.compareDocumentPosition(document.querySelector(".calc__engineering")!) & Node.DOCUMENT_POSITION_PRECEDING))).toBe(true);
    await engineering.locator("summary").click();
    await expect(page.getByRole("heading", { name: "MPPT 1 / MPPT 2", exact: true })).toBeVisible();
    await expect(page.getByText("กระแสออกแบบวงจร", { exact: false })).toHaveCount(0);
    await page.getByRole("button", { name: "ออกแบบเอง Custom" }).click();
    await expect(page.getByRole("heading", { name: /ออกแบบการต่อแบบ Custom/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "ส่งให้ทีมวิศวกรตรวจทาน" })).toHaveCount(0);

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    const undersizedTargets = await page.locator("a:visible, button:visible, summary:visible, input:visible").evaluateAll(
      (elements) => elements
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return { height: rect.height, label: element.getAttribute("aria-label") ?? element.textContent?.trim(), width: rect.width };
        })
        .filter((target) => target.height < 24 || target.width < 24),
    );
    expect(undersizedTargets).toEqual([]);

    await page.keyboard.press("Tab");
    const focusStyle = await page.evaluate(() => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return null;
      const style = getComputedStyle(active);
      return { boxShadow: style.boxShadow, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
    });
    expect(focusStyle).not.toBeNull();
    expect(
      (focusStyle?.outlineStyle !== "none" && focusStyle?.outlineWidth !== "0px") ||
        focusStyle?.boxShadow !== "none",
    ).toBe(true);
  });
}

test("formula uses datasheet percent units and incomplete data blocks ordering", async ({ page }) => {
  await page.goto("/checker");
  await page.locator(".calc__engineering summary").click();
  await expect(page.getByText("βVmp% ÷ 100", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("ยังไม่เปิดการสั่งซื้อชุดนี้")).toBeVisible();
  await expect(page.getByText("Datasheet แผงยังไม่ผ่านการตรวจสอบ", { exact: true })).toBeVisible();
});

test("custom layout follows inverter MPPT and string input counts", async ({ page }) => {
  await page.goto("/checker");

  await page.getByRole("button", { name: "ออกแบบเอง Custom" }).click();
  await expect(page.getByRole("spinbutton", { name: /จำนวนแผง MPPT \d String \d$/ })).toHaveCount(2);
  await expect(page.getByRole("spinbutton", { name: /String 2$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "ตรวจสอบแบบ Custom" }).click();
  await expect(page.getByRole("heading", { name: "ผลตรวจสอบแบบ Custom" })).toBeVisible();
  await expect(page.getByText("จำนวน String ที่ใช้งาน", { exact: true })).toHaveCount(2);
  const dcAcMetric = page.locator(".custom-check__metric").filter({ hasText: "DC / AC" });
  await expect(dcAcMetric.locator(".custom-check__status")).toHaveCount(0);
  await expect(page.locator(".custom-check").getByRole("heading", { name: "String 2" })).toHaveCount(0);
});

test("production responses include security headers", async ({ request }) => {
  const response = await request.get("/");
  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(response.headers()["strict-transport-security"]).toContain("max-age=");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["x-frame-options"]).toBe("DENY");
});

test("authenticated PDF preview is frameable only by EasySolar", async ({ request }) => {
  const response = await request.get(
    "/api/v1/admin/datasheets/revisions/00000000-0000-4000-8000-000000000000/preview",
    { maxRedirects: 0 },
  );

  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(response.headers()["x-frame-options"]).toBe("SAMEORIGIN");
});

test("legacy anchors still lead to the checker and its review flow", async ({ page }) => {
  await page.goto("/#calculator");
  await expect(page.getByRole("link", { name: "เริ่มคำนวณจับคู่" })).toBeVisible();
  await page.goto("/#order");
  await expect(page.locator("#order").getByRole("link", { name: "เริ่มคำนวณจับคู่" })).toBeVisible();
  await page.locator("#order").getByRole("link", { name: "เริ่มคำนวณจับคู่" }).click();
  await expect(page).toHaveURL(/\/checker$/);
  await expect(page.getByRole("link", { name: "หน้าหลัก", exact: true })).toBeVisible();
  await expect(page.locator("#order")).toBeVisible();
});

test("failed recalculation hides prior layout and CTA until fresh result", async ({ page }) => {
  await page.goto("/checker");
  await expect(page.getByRole("heading", { name: "เลือกแบบการต่อ" })).toBeVisible();
  await page.route("**/api/v1/sizing/evaluate", async (route) => {
    await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "จำลองข้อผิดพลาด" }) });
  });
  await page.getByText("ปรับเงื่อนไขการคำนวณ", { exact: true }).click();
  await page.getByRole("button", { name: "คำนวณใหม่" }).click();
  await expect(page.getByText("จำลองข้อผิดพลาด", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "เลือกแบบการต่อ" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "ส่งให้ทีมวิศวกรตรวจทาน" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ลองคำนวณอีกครั้ง" })).toBeVisible();
});
