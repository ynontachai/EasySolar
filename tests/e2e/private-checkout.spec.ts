import { expect, test } from "@playwright/test";
import { verifiedSizing } from "../fixtures/verified-sizing";

const sizing = verifiedSizing();
for (const width of [390, 768, 1440]) {
  test(`private candidate checkout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/checker");
    await expect(page.getByRole("button", { name: "สั่งซื้อแบบนี้" })).toHaveCount(0);
    await page.route("**/api/v1/sizing/evaluate", (route) => route.fulfill({ json: sizing }));
    await page.getByText("ปรับเงื่อนไขการคำนวณ", { exact: true }).click();
    await page.locator(".calc__advanced form button[type=submit]").click();
    const cards = page.locator(".layout-card");
    await expect(cards).toHaveCount(sizing.candidates.length);
    const index = sizing.candidates.length - 1;
    const candidate = sizing.candidates[index];
    const order = cards.nth(index).getByRole("button", { name: "สั่งซื้อแบบนี้" });
    await order.click();
    const checkout = page.getByRole("dialog");
    await expect(checkout).toBeVisible();
    await expect(checkout.getByRole("heading", { name: new RegExp(`แบบแนะนำที่ ${candidate.rank}`) })).toBeVisible();
    await expect(checkout.getByText("รอเสนอราคาเป็นการส่วนตัว")).toBeVisible();
    await expect(checkout.getByText(sizing.equipment.pvModule.revisionId, { exact: false })).toBeVisible();
    await checkout.getByRole("spinbutton", { name: "จำนวนชุด" }).fill("3");
    await expect(checkout.getByText(`อินเวอร์เตอร์ 3 เครื่อง · แผง PV ${candidate.totalModules * 3} แผง`)).toBeVisible();
    await checkout.getByRole("spinbutton", { name: "จำนวนชุด" }).fill("0");
    await expect(checkout.getByRole("button", { name: "จำลองยืนยันคำขอ" })).toBeDisabled();
    await checkout.getByRole("spinbutton", { name: "จำนวนชุด" }).fill("3");
    expect(await checkout.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const undersized = await checkout.locator("button, input, summary").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().width < 24 || el.getBoundingClientRect().height < 24).length);
    expect(undersized).toBe(0);
    await checkout.getByRole("button", { name: "จำลองยืนยันคำขอ" }).click();
    await expect(checkout.getByRole("status")).toContainText("ข้อมูลยังไม่ได้ส่ง");
    await expect(checkout.getByRole("button", { name: "จำลองยืนยันคำขอ" })).toBeDisabled();
    await checkout.getByRole("button", { name: "กลับไป Checker" }).click();
    await expect(checkout).toHaveCount(0);
    await expect(order).toBeFocused();
    await order.click();
    await expect(checkout.getByText(/MOCK-001/)).toBeVisible();
    await checkout.getByRole("button", { name: "กลับไป Checker" }).click();
    await page.locator("#target-power").fill("12");
    await expect(page.getByRole("button", { name: "สั่งซื้อแบบนี้" })).toHaveCount(0);
  });
}

test("custom checkout requires a fresh passing layout and preserves custom controls", async ({ page }) => {
  await page.goto("/checker");
  await page.route("**/api/v1/sizing/evaluate", (route) => route.fulfill({ json: sizing }));
  await page.getByText("ปรับเงื่อนไขการคำนวณ", { exact: true }).click();
  await page.locator(".calc__advanced form button[type=submit]").click();
  await expect(page.locator(".layout-card").first()).toBeVisible();
  const stringInputs = page.getByRole("spinbutton", { name: /จำนวนแผง MPPT/ });
  await expect(stringInputs).toHaveCount(2);
  await stringInputs.nth(0).fill("11");
  await stringInputs.nth(1).fill("11");
  await page.getByRole("button", { name: "ตรวจสอบแบบ Custom" }).click();
  const customOrder = page.locator(".custom-check").getByRole("button", { name: "สั่งซื้อแบบนี้" });
  await customOrder.click();
  await expect(page.getByRole("dialog").getByText("แผง PV · 22 แผง / ชุด")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(stringInputs.nth(0)).toHaveValue("11");
  await stringInputs.nth(0).fill("1");
  await expect(customOrder).toHaveCount(0);
  await page.getByRole("button", { name: "ตรวจสอบแบบ Custom" }).click();
  await expect(customOrder).toHaveCount(0);
});
