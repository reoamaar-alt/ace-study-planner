import { expect, test } from "@playwright/test";
import { card, noHorizontalOverflow, signUpAndConnect } from "./helpers";

/** Critical student workflows on a phone-sized viewport (Pixel 5, 393×727, touch). */
test.describe("mobile workflows", () => {
  test("bottom navigation replaces the sidebar and reaches every main screen", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    const bottom = page.locator("nav[aria-label='Main']").last();
    await expect(bottom).toBeVisible();
    await expect(page.locator("nav[aria-label='Main']").first()).toBeHidden(); // desktop sidebar
    for (const [label, url, heading] of [["Courses", /\/courses$/, "Your courses"], ["Upcoming", /upcoming/, "Upcoming work"], ["Resources", /resources/, "Study resources"], ["Settings", /settings/, "Settings & privacy"], ["Dashboard", /dashboard/, /where you stand/]] as const) {
      await bottom.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
      await noHorizontalOverflow(page);
    }
    await expect(bottom.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    // Touch targets are at least 44px tall.
    const box = await bottom.getByRole("link", { name: "Upcoming" }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test("dashboard cards stack in one column without horizontal scrolling", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    const boxes = await page.getByTestId("course-card").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
    expect(new Set(boxes.map((x) => Math.round(x))).size).toBe(1);
    await noHorizontalOverflow(page);
    await expect(card(page, "Algebra II").getByTestId("official-grade")).toBeVisible();
    await expect(card(page, "Algebra II").getByTestId("estimate-grade")).toBeVisible();
  });

  test("the redesigned dashboard's new sections all fit a phone screen", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await expect(page.getByTestId("dashboard-calculator")).toBeVisible();
    await noHorizontalOverflow(page);
    await expect(page.getByTestId("dashboard-upcoming")).toBeVisible();
    await noHorizontalOverflow(page);
    await expect(page.getByRole("heading", { name: "Grade trajectory" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Study resources" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Connected school systems" })).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test("set a target and see what is needed on a phone", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    await noHorizontalOverflow(page);
    await page.getByRole("link", { name: "Plan your grade" }).click();
    await expect(page.getByTestId("plan")).toBeVisible();
    await page.getByRole("button", { name: /^A \(\d+%\)/ }).click();
    await expect(page.getByTestId("needs").getByTestId("result-banner").first()).toBeVisible();
    await noHorizontalOverflow(page);
    // The long "Solve for" option text must not push the layout wider than the phone.
    const cardRight = await page.getByTestId("needs").evaluate((el) => el.getBoundingClientRect().right);
    expect(cardRight).toBeLessThanOrEqual(page.viewportSize()!.width);
    // Chart fits within the viewport and keeps a usable height.
    const chart = page.getByTestId("trajectory-chart").locator("svg.recharts-surface").first();
    await chart.scrollIntoViewIfNeeded();
    const b = (await chart.boundingBox())!;
    const vw = page.viewportSize()!.width;
    expect(b.width).toBeLessThanOrEqual(vw);
    expect(b.height).toBeGreaterThan(200);
    await expect(page.getByTestId("trajectory-chart").getByLabel("Chart legend")).toBeVisible();
  });

  test("study checklist works with touch and persists", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    await page.getByRole("link", { name: "Unit 5 Test: Quadratic Functions" }).first().click();
    await noHorizontalOverflow(page);
    const c = page.getByTestId("concept").filter({ hasText: "The quadratic formula" }).first();
    await c.getByRole("button", { name: "Understood" }).tap();
    await expect(c.getByRole("button", { name: "Understood" })).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.getByTestId("understood-count")).toHaveText("1");
    await noHorizontalOverflow(page);
  });

  test("settings destructive dialog is usable on a phone", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await page.goto("/settings");
    await noHorizontalOverflow(page);
    await page.getByRole("button", { name: "Disconnect", exact: true }).tap();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await dialog.getByRole("button", { name: "Cancel" }).tap();
    await expect(dialog).toBeHidden();
  });

  test("landing and auth pages fit a phone", async ({ page }) => {
    for (const path of ["/", "/sign-in", "/sign-up", "/privacy"]) {
      await page.goto(path);
      await noHorizontalOverflow(page);
    }
  });
});
