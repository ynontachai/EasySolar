import { expect, test, type Page } from "@playwright/test";
import { verifiedSizing } from "../fixtures/verified-sizing";

const sizing = verifiedSizing();
for (const width of [390, 768, 1440]) {
  test(`private candidate checkout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/checker");
    await expect(page.getByRole("button", { name: "เพิ่มลงตะกร้า" })).toHaveCount(0);
    await page.route("**/api/v1/sizing/evaluate", (route) => route.fulfill({ json: sizing }));
    await page.getByText("ปรับเงื่อนไขการคำนวณ", { exact: true }).click();
    await page.locator(".calc__advanced form button[type=submit]").click();
    const specToggle = page.locator(".calc__engineering summary");
    await specToggle.click();
    const spec = page.locator(".spec-card").first();
    await expect(spec.getByText("กำลัง PV สูงสุดที่แนะนำ", { exact: true })).toHaveCount(1);
    await expect(spec.getByText("13,000 Wp", { exact: false })).toBeVisible();
    await expect(spec.getByText("กำลัง PV สูงสุดที่ใช้งานได้", { exact: true })).toHaveCount(0);
    await expect(page.getByText("กำลัง PV สูงสุดที่แนะนำ ÷ กำลังแผงที่ใช้ในการออกแบบ", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await specToggle.click();
    const cards = page.locator(".layout-card");
    await expect(cards).toHaveCount(sizing.candidates.length);
    const index = sizing.candidates.length - 1;
    const candidate = sizing.candidates[index];
    const order = cards.nth(index).getByRole("button", { name: "เพิ่มลงตะกร้า" });
    const details = cards.nth(index).getByRole("button", { name: "ดูรายละเอียดการคำนวณ" });
    await details.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toHaveAccessibleName(`ผลตรวจแบบที่ ${candidate.rank}`);
    await expect(drawer.getByRole("listitem")).toHaveCount(candidate.findings.length);
    for (const [i, finding] of candidate.findings.entries()) {
      await expect(drawer.getByRole("listitem").nth(i)).toContainText(finding.measured);
    }
    expect(await drawer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(details).toBeFocused();
    await order.click();
    await expect(page).toHaveURL(/\/cart\?from=checker/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const checkout = page.locator(".cart-grid");
    await expect(checkout.getByRole("heading", { name: new RegExp(`แบบแนะนำที่ ${candidate.rank}`) })).toBeVisible();
    await expect(checkout.getByText("รอเสนอราคาเป็นการส่วนตัว")).toBeVisible();
    await checkout.locator("summary").click();
    await expect(checkout.getByText(sizing.equipment.pvModule.revisionId, { exact: false })).toBeVisible();
    const quantity = checkout.getByRole("spinbutton", { name: "จำนวนชุด" });
    await quantity.fill("3");
    await expect(checkout.locator("dd").first()).toHaveText("3 เครื่อง");
    await expect(checkout.locator("dd").last()).toHaveText(`${candidate.totalModules * 3} แผง`);
    await quantity.fill("0");
    const confirm = checkout.getByRole("button", { name: "จำลองขอใบเสนอราคา" });
    await expect(confirm).toBeDisabled();
    await quantity.fill("3");
    await checkLayout(page);
    await confirm.click();
    await expect(checkout.getByRole("status")).toContainText("ข้อมูลยังไม่ได้ส่ง");
    await expect(confirm).toBeDisabled();
    await page.getByRole("link", { name: "กลับไปเลือกแบบการต่อ" }).click();
    await expect(order).toBeFocused();
    if (index > 0) {
      await cards.first().getByRole("button", { name: "เพิ่มลงตะกร้า" }).click();
      await expect(page.locator(".cart-row")).toHaveCount(2);
      await page.getByRole("link", { name: "กลับไปเลือกแบบการต่อ" }).click();
    }
    await page.locator(".calc__advanced:not([open]) > summary").filter({ hasText: "ปรับเงื่อนไข" }).click();
    await page.locator("#target-power").fill("12");
    await expect(page.getByRole("button", { name: "เพิ่มลงตะกร้า" })).toHaveCount(0);
  });
}

test("custom checkout requires a fresh passing layout and preserves custom controls", async ({ page }) => {
  await page.goto("/checker");
  await page.route("**/api/v1/sizing/evaluate", (route) => route.fulfill({ json: sizing }));
  await page.getByText("ปรับเงื่อนไขการคำนวณ", { exact: true }).click();
  await page.locator(".calc__advanced form button[type=submit]").click();
  await expect(page.locator(".layout-card").first()).toBeVisible();
  await page.getByRole("button", { name: "ออกแบบเอง Custom" }).click();
  const stringInputs = page.getByRole("spinbutton", { name: /จำนวนแผง MPPT/ });
  await expect(stringInputs).toHaveCount(2);
  await stringInputs.nth(0).fill("11");
  await stringInputs.nth(1).fill("11");
  await page.getByRole("button", { name: "ตรวจสอบแบบ Custom" }).click();
  const customOrder = page.locator(".custom-check").getByRole("button", { name: "เพิ่มลงตะกร้า" });
  await customOrder.click();
  await expect(page.getByText(/22 แผง \/ ชุด/)).toBeVisible();
  await page.getByRole("link", { name: "กลับไปเลือกแบบการต่อ" }).click();
  await expect(stringInputs.nth(0)).toHaveValue("11");
  await stringInputs.nth(0).fill("1");
  await expect(customOrder).toHaveCount(0);
  await page.getByRole("button", { name: "ตรวจสอบแบบ Custom" }).click();
  await expect(customOrder).toHaveCount(0);
});

async function checkLayout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const targets = page.locator("button:visible, a:visible, input:visible, summary:visible, select:visible");
  expect(await targets.evaluateAll((nodes) => nodes.filter((node) => {
    const rect = node.getBoundingClientRect();
    return rect.width < 24 || rect.height < 24;
  }).map((node) => node.textContent))).toEqual([]);
}

for (const width of [390, 768, 1440]) {
  test(`direct purchase and mixed cart at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await checkLayout(page);
    await page.getByRole("link", { name: "ดูอุปกรณ์", exact: true }).click();
    await expect(page).toHaveURL(/\/products$/);
    await checkLayout(page);
    await page.getByRole("searchbox").fill("DEMO-INV");
    await expect(page.locator(".product")).toHaveCount(1);
    await page.getByRole("button", { name: "เพิ่มลงตะกร้า" }).click();
    await page.getByRole("button", { name: "แผงโซลาร์" }).click();
    await page.getByRole("button", { name: "เพิ่มลงตะกร้า" }).click();
    await checkLayout(page);
    await page.getByRole("link", { name: /ดูตะกร้า/ }).click();
    await expect(page.locator(".cart-row")).toHaveCount(2);
    await page.reload();
    await expect(page.getByText("DEMO-PV-550", { exact: false })).toBeVisible();
    await checkLayout(page);
    await page.getByRole("button", { name: "ลบ" }).first().click();
    await expect(page.locator(".cart-row")).toHaveCount(1);
    await page.getByRole("button", { name: "เลิกทำ" }).click();
    await expect(page.locator(".cart-row")).toHaveCount(2);
    await page.getByRole("link", { name: "เพิ่มชุด" }).click();
    await page.route("**/api/v1/sizing/evaluate", (route) => route.fulfill({ json: sizing }));
    await page.getByText("ปรับเงื่อนไขการคำนวณ", { exact: true }).click();
    await page.getByRole("button", { name: "คำนวณใหม่" }).click();
    await page.getByRole("button", { name: "เพิ่มลงตะกร้า" }).first().click();
    await expect(page.locator(".cart-row")).toHaveCount(3);
    await expect(page.locator(".cart-summary dd").first()).toHaveText("2 เครื่อง");
    await checkLayout(page);
    await page.reload();
    await page.getByRole("link", { name: "เพิ่มชุด" }).click();
    await page.getByText("ปรับเงื่อนไขการคำนวณ", { exact: true }).click();
    await page.getByRole("button", { name: "คำนวณใหม่" }).click();
    await page.getByRole("button", { name: "เพิ่มลงตะกร้า" }).first().click();
    await expect(page.locator(".cart-row")).toHaveCount(3);
    await expect(page.getByRole("spinbutton", { name: "จำนวนชุด" })).toHaveValue("2");
    await expect(page.locator(".cart-summary dd").first()).toHaveText("3 เครื่อง");
  });
}
