import { expect, test, type Locator } from "@playwright/test";
import { card, db, signUp, signUpAndConnect } from "./helpers";

/** Parses a `rgb(r, g, b)` / `rgba(r, g, b, a)` computed-style string into channels. */
function parseRgb(css: string): [number, number, number] {
  const m = css.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
  if (!m) throw new Error(`Not an rgb() color: ${css}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** WCAG relative luminance + contrast ratio, computed from live computed styles (no hardcoded hexes). */
function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const lum = ([r, g, b2]: [number, number, number]) => {
    const chan = (c: number) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b2);
  };
  const sorted = [lum(a), lum(b)].sort((x, y) => y - x);
  const l1 = sorted[0] as number;
  const l2 = sorted[1] as number;
  return (l1 + 0.05) / (l2 + 0.05);
}

async function colorsOf(locator: Locator): Promise<{ fg: [number, number, number]; bg: [number, number, number] }> {
  const [fg, bg] = await locator.first().evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.color, s.backgroundColor];
  });
  return { fg: parseRgb(fg), bg: parseRgb(bg) };
}

test.describe("redesign: calculator-first home", () => {
  test("/ shows the manual calculator when signed out, with no marketing introduction page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("manual-calculator")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Simple points" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Weighted categories" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Final exam" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Target grade" })).toBeVisible();
    // No hero/testimonial/pricing marketing sections.
    await expect(page.getByText(/testimonial/i)).toHaveCount(0);
    await expect(page.getByText(/pricing|\$\d+\s*\/\s*(mo|month)/i)).toHaveCount(0);
    // A small, sign-in-gated Canvas nudge, not a full connect flow.
    await expect(page.getByRole("link", { name: /Sign in to connect Canvas/ })).toBeVisible();
  });

  test("/ sends a signed-in student straight to the dashboard, never through an intro page", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/where you stand/);
  });

  test("manual calculations work with no account: simple points, final exam and target grade", async ({ page }) => {
    await page.goto("/");
    const calc = page.getByTestId("manual-calculator");

    // Simple points: 80/100 existing.
    await calc.getByLabel("Existing points earned").fill("80");
    await calc.getByLabel("Existing points possible").fill("100");
    await expect(calc.getByTestId("simple-result")).toContainText("80%");

    // Final exam: 85 current, 20% weight, 90 target -> a specific required score, no navigation needed.
    await calc.getByRole("tab", { name: "Final exam" }).click();
    await calc.getByLabel("Current grade").fill("85");
    await calc.getByLabel("Final exam weight").fill("20");
    await calc.getByLabel("Desired grade").fill("87");
    await expect(calc.getByTestId("final-result")).toContainText(/need \d/);

    // Target grade: shows current grade, required score AND the highest possible grade together.
    await calc.getByRole("tab", { name: "Target grade" }).click();
    await calc.getByLabel("Existing points earned").fill("180");
    await calc.getByLabel("Existing points possible").fill("200");
    await calc.getByLabel("Remaining assignment: points possible").fill("100");
    await calc.getByLabel("Desired grade").fill("95");
    await expect(calc.getByTestId("target-current")).toContainText("90%");
    await expect(calc.getByTestId("target-result")).toBeVisible();
    await expect(calc.getByTestId("target-max")).toContainText("Highest mathematically possible");
    // Still on "/" — nothing here required an account or a page navigation.
    await expect(page).toHaveURL(/\/$/);
  });

  test("weighted calculator warns about weights exceeding 100%", async ({ page }) => {
    await page.goto("/");
    const calc = page.getByTestId("manual-calculator");
    await calc.getByRole("tab", { name: "Weighted categories" }).click();
    await calc.getByLabel("Weight", { exact: true }).first().fill("37");
    await expect(calc.getByRole("alert").filter({ hasText: "exceeding 100%" })).toContainText("117%");
    await expect(calc.getByText("That's fine", { exact: false })).toHaveCount(0);
    const weights = calc.getByLabel("Weight", { exact: true });
    const scores = calc.getByLabel("Score in category", { exact: true });
    for (const [i, weight] of ["40", "60", "30"].entries()) await weights.nth(i).fill(weight);
    await scores.nth(0).fill("100");
    await scores.nth(1).fill("100");
    await scores.nth(2).fill("0");
    await expect(calc.getByTestId("weighted-result")).toContainText("76.92%");
    for (let i = 0; i < 3; i++) await scores.nth(i).fill("90");
    await expect(calc.getByTestId("weighted-result")).toContainText("90%");
    await weights.first().fill("-10");
    await expect(calc.getByText("Correct the inputs to see a grade.")).toBeVisible();
    for (let i = 0; i < 3; i++) await weights.nth(i).fill("0");
    await expect(calc.getByText("Enter a score for at least one category with a positive weight.")).toBeVisible();
  });

  test("manual calculators reject invalid inputs without inventing a zero score", async ({ page }) => {
    await page.goto("/");
    const calc = page.getByTestId("manual-calculator");
    await calc.getByLabel("Existing points possible").fill("100");
    await expect(calc.getByTestId("simple-result")).toContainText("—");
    await calc.getByLabel("Existing points earned").fill("0");
    await expect(calc.getByTestId("simple-result")).toContainText("0%");
    await calc.getByLabel("Existing points earned").fill("-10");
    await expect(calc.getByTestId("simple-result")).toContainText("—");
    await expect(calc.getByText("Correct the inputs to see a grade.")).toBeVisible();
    await calc.getByLabel("Existing points earned").fill("110");
    await expect(calc.getByTestId("simple-result")).toContainText("110%");
    await calc.getByLabel("Assignment 1 score").fill("12");
    await expect(calc.getByTestId("simple-result")).toContainText("—");

    await calc.getByRole("tab", { name: "Weighted categories" }).click();
    const weights = calc.getByLabel("Weight", { exact: true });
    for (let i = 0; i < 3; i++) await weights.nth(i).fill("33.3");
    await expect(calc.getByText("Weights add up to 99.9%.", { exact: false })).toBeVisible();

    await calc.getByRole("tab", { name: "Final exam" }).click();
    await calc.getByLabel("Current grade").fill("-10");
    await expect(calc.getByTestId("final-result")).toHaveCount(0);
    await expect(calc.getByRole("alert")).toContainText("non-negative");
    await calc.getByLabel("Current grade").fill("85");
    await calc.getByLabel("Final exam weight").fill("101");
    await expect(calc.getByTestId("final-result")).toHaveCount(0);

    await calc.getByRole("tab", { name: "Target grade" }).click();
    await calc.getByLabel("Existing points possible").fill("100");
    await calc.getByLabel("Remaining assignment: points possible").fill("100");
    await expect(calc.getByTestId("target-result")).toHaveCount(0);
    await calc.getByLabel("Existing points earned").fill("80");
    await calc.getByLabel("Desired grade").fill("90");
    await expect(calc.getByTestId("target-current")).toContainText("80%");
    await expect(calc.getByTestId("target-result")).toBeVisible();
    await calc.getByLabel("Remaining assignment: points possible").fill("-100");
    await expect(calc.getByTestId("target-result")).toHaveCount(0);
    await expect(calc.getByTestId("target-max")).toHaveCount(0);
  });

  test("the same calculator is also available signed in, on the dashboard, requiring no extra setup", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    const calc = page.getByTestId("dashboard-calculator").getByTestId("manual-calculator");
    await expect(calc).toBeVisible();
    await calc.getByLabel("Existing points earned").fill("45");
    await calc.getByLabel("Existing points possible").fill("50");
    await expect(calc.getByTestId("simple-result")).toContainText("90%");
  });
});

test.describe("redesign: Canvas sync states", () => {
  test("shows 'Not connected' with a Connect Canvas prompt before anything is linked", async ({ page }) => {
    await signUp(page);
    await page.goto("/dashboard");
    await expect(page.getByTestId("sync-status")).toContainText("Not connected");
    await expect(page.getByRole("link", { name: "Connect Canvas" })).toBeVisible();
  });

  test("synced, needs-reconnect and sync-failed each render distinct top-bar status", async ({ page }) => {
    const email = await signUpAndConnect(page, "high-school");
    await page.goto("/dashboard");
    await expect(page.getByTestId("sync-status")).toContainText("Synced");

    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await db.providerConnection.updateMany({ where: { userId: user.id }, data: { status: "NEEDS_REAUTH", lastSyncError: "Please sign in again." } });
    await page.goto("/dashboard");
    await expect(page.getByTestId("sync-status")).toContainText("Sign in again");
    // The dashboard's own connection alert also offers a "Reconnect" link — scope to the top bar.
    await expect(page.locator("header").getByRole("link", { name: "Reconnect" })).toBeVisible();

    await db.providerConnection.updateMany({ where: { userId: user.id }, data: { status: "ERROR", lastSyncError: "The school system is not responding." } });
    await page.goto("/dashboard");
    await expect(page.getByTestId("sync-status")).toContainText("Sync failed");
  });
});

test.describe("redesign: visual design", () => {
  test("no school password is ever collected in the Canvas connect flow", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await page.goto("/connect");
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByText(/your school's canvas address/i)).toBeVisible();
  });

  test("official grades and Ace estimates stay visually distinct", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    const alg = card(page, "Algebra II");
    const official = alg.getByTestId("official-grade");
    const estimate = alg.getByTestId("estimate-grade");
    await expect(official).toContainText("Official");
    await expect(official).not.toContainText("≈");
    await expect(estimate).toContainText("≈");
    await expect(estimate).toContainText("Estimate");
    const officialBg = await official.evaluate((el) => getComputedStyle(el).backgroundColor);
    const estimateBg = await estimate.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(officialBg).not.toBe(estimateBg);
  });

  test("body text and the primary button meet WCAG AA contrast against the new blue/yellow palette", async ({ page }) => {
    await page.goto("/");
    const body = await colorsOf(page.locator("body"));
    expect(contrastRatio(body.fg, body.bg), "body text vs background").toBeGreaterThanOrEqual(4.5);

    const btn = await colorsOf(page.getByRole("link", { name: "Create account" }));
    expect(contrastRatio(btn.fg, btn.bg), "primary button text vs its background").toBeGreaterThanOrEqual(4.5);
  });

  test("the redesign also holds up in dark mode", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    const body = await colorsOf(page.locator("body"));
    expect(contrastRatio(body.fg, body.bg), "dark-mode body text vs background").toBeGreaterThanOrEqual(4.5);
  });
});
