import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { RevisionThumbnailReview } from "@/components/revision-thumbnail-review";

const router = {
  back: () => undefined,
  bfcacheId: "test",
  forward: () => undefined,
  prefetch: async () => undefined,
  push: () => undefined,
  refresh: () => undefined,
  replace: () => undefined,
};
const css = readFileSync("src/app/globals.css", "utf8");
const markup = renderToStaticMarkup(
  <AppRouterContext.Provider value={router}>
    <main className="admin-page">
      <RevisionThumbnailReview revisionId="00000000-0000-0000-0000-000000000002" items={[{
        altText: "ภาพหน้าตรงของ Inverter รุ่น TEST-5K",
        assetId: "00000000-0000-0000-0000-000000000001",
        page: 1,
        confidence: "medium",
        method: "ai_crop",
        decision: "pending",
        imageReady: true,
        sourceReady: true,
      }]} />
    </main>
  </AppRouterContext.Provider>,
);

for (const width of [390, 768, 1440]) {
  test(`revision thumbnail review fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(`<style>${css}</style>${markup}`);
    await expect(page.getByRole("heading", { name: "รูปสินค้าจาก Datasheet" })).toBeVisible();
    await expect(page.getByRole("img", { name: "ภาพหน้าตรงของ Inverter รุ่น TEST-5K" })).toBeVisible();
    await expect(page.getByRole("button", { name: "อนุมัติรูป", exact: true })).toBeDisabled();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "เปิดหน้าอ้างอิงใน Datasheet" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("ผลตรวจรุ่นและสิทธิ์ใช้รูป")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
