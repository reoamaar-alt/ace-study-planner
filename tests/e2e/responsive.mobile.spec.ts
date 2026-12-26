import { expect, test, type Locator } from "@playwright/test";
import { connectSample, noHorizontalOverflow, signUp } from "./helpers";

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
  await signUp(page);
  await fits(header.getByRole("link", { name: "Connect Canvas" }), 320, true);
  await fits(header.getByRole("button", { name: "Ask Ace" }), 320, true);
  await fits(header.getByRole("button", { name: /Account menu/ }), 320, true);
  await fits(header.getByRole("button", { name: /Theme:/ }), 320, true);
  await noHorizontalOverflow(page);
  await connectSample(page);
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
  await page.setViewportSize({ width: 640, height: 320 });
  await page.getByRole("button", { name: "Disconnect", exact: true }).tap();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(321);
  await dialog.getByRole("button", { name: "Cancel" }).tap();
  await expect(dialog).toBeHidden();
});
