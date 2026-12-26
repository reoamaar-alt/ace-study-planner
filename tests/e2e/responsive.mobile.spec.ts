import { expect, test, type Locator } from "@playwright/test";
import { connectSample, db, noHorizontalOverflow, signUp } from "./helpers";

async function fits(control: Locator, viewportWidth: number, touch = false) {
  await expect(control).toBeVisible();
  const box = (await control.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth + 1);
  if (touch) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
}

test("narrow phone: public actions, account header and chat stay reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const header = page.locator("header");
  await fits(header.getByRole("link", { name: "Sign in" }), 320, true);
  await fits(header.getByRole("link", { name: "Create account" }), 320, true);
  await noHorizontalOverflow(page);
  const email = await signUp(page);
  await fits(header.getByRole("link", { name: "Connect Canvas" }), 320, true);
  await fits(header.getByRole("button", { name: "Ask Ace" }), 320, true);
  await fits(header.getByRole("button", { name: /Account menu/ }), 320, true);
  await fits(header.getByRole("button", { name: /Theme:/ }), 320, true);
  await noHorizontalOverflow(page);
  await connectSample(page);
  await noHorizontalOverflow(page);
  await page.goto("/courses");
  await expect(page.getByTestId("course-card").first()).toBeVisible();
  await noHorizontalOverflow(page);
  await page.getByTestId("course-card").filter({ hasText: "Algebra II" }).getByRole("link", { name: /Algebra II/ }).click();
  const breakdown = page.getByRole("region", { name: /Grade breakdown/ });
  await expect(breakdown).toBeVisible();
  await breakdown.focus();
  await expect(breakdown).toBeFocused();
  await breakdown.press("ArrowRight");
  await expect.poll(() => breakdown.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await noHorizontalOverflow(page);
  await page.goto("/dashboard");
  await fits(header.getByRole("button", { name: "Refresh" }), 320, true);
  await header.getByRole("button", { name: "Ask Ace" }).tap();
  const panel = page.getByTestId("ask-ace-panel");
  await expect(panel).toBeVisible();
  await fits(panel.getByRole("textbox", { name: "Message Ace" }), 320);
  await fits(panel.getByRole("button", { name: "Close" }), 320, true);
  await fits(panel.getByRole("button", { name: "Send" }), 320, true);
  await panel.getByRole("button", { name: "Close" }).tap();
  await noHorizontalOverflow(page);
  await page.goto("/settings");
  await noHorizontalOverflow(page);
  await page.getByRole("button", { name: "Disconnect", exact: true }).tap();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).tap();
  await page.setViewportSize({ width: 640, height: 320 });
  await page.getByRole("button", { name: "Disconnect", exact: true }).tap();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(321);
  await dialog.getByRole("button", { name: "Cancel" }).tap();
  await expect(dialog).toBeHidden();
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  await db.providerConnection.updateMany({ where: { userId: user.id }, data: { status: "ERROR", lastSyncError: "Test sync error" } });
  for (const width of [320, 393, 768, 1023]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/courses");
    await expect(page.getByTestId("compact-sync-warning")).toBeVisible();
    await expect(page.getByTestId("compact-sync-warning")).toContainText("Sync failed");
    await noHorizontalOverflow(page);
  }
  await db.providerConnection.updateMany({ where: { userId: user.id }, data: { status: "NEEDS_REAUTH" } });
  await page.goto("/courses");
  await expect(page.getByTestId("compact-sync-warning")).toContainText("Sign in again");
});
