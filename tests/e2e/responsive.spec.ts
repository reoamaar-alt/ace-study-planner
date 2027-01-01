import { expect, test } from "@playwright/test";
import { noHorizontalOverflow, signUpAndConnect } from "./helpers";

test("tablet and laptop: navigation and core screens stay within the viewport", async ({ page }) => {
  await signUpAndConnect(page);
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const sidebar = page.locator("nav[aria-label='Main']").first();
    await expect(sidebar).toBeVisible();
    await expect(page.locator("nav[aria-label='Main']").last()).toBeHidden();
    for (const path of ["/dashboard", "/courses", "/upcoming", "/resources", "/settings"]) {
      await page.goto(path);
      await noHorizontalOverflow(page);
      const box = (await page.locator("header").getByRole("button", { name: /Account menu/ }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    }
  }
});
