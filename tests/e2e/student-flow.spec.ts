import { expect, test } from "@playwright/test";
import { card, PASSWORD, signUp, signUpAndConnect, uniqueEmail } from "./helpers";

test.describe("landing and auth", () => {
  test("signed-out home is the calculator, not a marketing page", async ({ page }) => {
    await page.goto("/");
    // No marketing hero, testimonials or pricing copy.
    await expect(page.getByText("Know exactly where you stand")).toHaveCount(0);
    await expect(page.getByText(/testimonial/i)).toHaveCount(0);
    await expect(page.getByText(/pricing|per month|\$\d+\/mo/i)).toHaveCount(0);
    // The calculator itself is the content, reachable with no scrolling past the fold-ish content.
    await expect(page.getByTestId("manual-calculator")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
    await expect(page.getByText(/Not affiliated with Instructure, Infinite Campus/)).toBeVisible();
    await page.getByRole("link", { name: "Create account" }).click();
    await expect(page).toHaveURL(/sign-up/);
  });

  test("signed-out visitors are redirected away from private pages", async ({ page }) => {
    for (const path of ["/dashboard", "/settings", "/connect", "/upcoming", "/courses/anything"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/sign-in/);
    }
    const res = await page.request.get("/api/export");
    expect(res.status()).toBe(401);
  });

  test("sign-up validates input, blocks under-13, and sign-in rejects bad passwords", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("First name or nickname").fill("Kid");
    await page.getByLabel("Email").fill(uniqueEmail("kid"));
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Use at least 10 characters")).toBeVisible();
    await expect(page.getByText("You must be 13 or older")).toBeVisible();
    // A failed submit must not wipe what the student typed (but never echoes the password).
    await expect(page.getByLabel("First name or nickname")).toHaveValue("Kid");
    await expect(page.getByLabel("Email")).toHaveValue(/e2e-kid-/);
    await expect(page.getByLabel("Password")).toHaveValue("");

    const email = await signUp(page);
    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/");
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("wrong-password-1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/dashboard/);
  });

  test("session cookie is HTTP-only and not readable by page scripts", async ({ page, context }) => {
    await signUp(page);
    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name.includes("gp_session"));
    expect(session?.httpOnly).toBe(true);
    expect(session?.sameSite).toBe("Lax");
    expect(await page.evaluate(() => document.cookie)).not.toContain("gp_session");
  });
});

test.describe("connect screen", () => {
  test("shows Canvas, sample data, and a disabled Infinite Campus with honest requirements", async ({ page }) => {
    await signUp(page);
    await expect(page.getByText("Welcome! Your account is ready.")).toBeVisible();
    await expect(page.getByTestId("provider-canvas")).toContainText("We never see your password");
    await expect(page.getByTestId("provider-canvas")).toContainText("isn't configured on this server");
    const ic = page.getByTestId("provider-infinite-campus");
    await expect(ic).toContainText("Coming soon");
    await expect(ic).toContainText("not aware of a universal");
    await expect(ic.getByRole("button")).toHaveCount(0);
    await expect(ic.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByText("We will never ask for your school password")).toBeVisible();
  });

  test("shows friendly integration errors from the OAuth callback", async ({ page }) => {
    await signUp(page);
    for (const [code, text] of [["denied", /chose not to allow access/], ["state", /expired or didn't match/], ["exchange", /didn't accept the connection/]] as const) {
      await page.goto(`/connect?error=${code}`);
      await expect(page.getByTestId("connect-error")).toContainText(text);
    }
  });

  test("the Canvas callback rejects a forged state and never connects anything", async ({ page }) => {
    await signUp(page);
    await page.goto("/api/connect/canvas/callback?code=abc&state=forged");
    await expect(page).toHaveURL(/connect\?error=state/);
    await page.goto("/settings");
    await expect(page.getByText("Nothing connected")).toBeVisible();
  });
});

test.describe("dashboard for a high-school student", () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndConnect(page, "high-school");
  });

  test("shows every course with official and estimated grades kept distinct", async ({ page }) => {
    await expect(page.getByTestId("course-card")).toHaveCount(4);
    const alg = card(page, "Algebra II");
    await expect(alg.getByTestId("official-grade")).toContainText("Official");
    await expect(alg.getByTestId("estimate-grade")).toContainText("Estimate");
    await expect(alg.getByTestId("estimate-grade")).toContainText("≈");
    await expect(alg.getByTestId("next-assignment")).toContainText(/Quiz 5B|Unit 5 Test|HW 5\.6/);
    await expect(alg.getByTestId("target")).toContainText("No target set");
    await expect(alg.getByTestId("trend")).toBeVisible();
    // Days remaining is shown ("Due in N days" / tomorrow / today).
    await expect(alg.getByTestId("next-assignment")).toContainText(/Due (in \d+ days|tomorrow|today)|Due [A-Z][a-z]{2} \d+/);
  });

  test("dashboard renders after syncing HTML-bearing course content (regression: sanitize-html module loading)", async ({ page }) => {
    // The dashboard page itself never calls the HTML sanitizer directly — but the shared (app)
    // layout renders the global "Ask Ace" entry point, whose server-action module graph imports
    // src/lib/sanitize.ts transitively. If that module fails to load in a given deployment (e.g. a
    // misconfigured next.config.ts serverExternalPackages entry breaking Vercel's function
    // bundling for it), every authenticated page 500s, not just pages that directly render
    // sanitized HTML. This asserts the dashboard still renders real content, that the Ask Ace
    // entry point itself is present, and that syllabus content synced as raw HTML (and, for other
    // courses, deliberately hostile HTML) reaches the page correctly sanitized.
    await expect(page.getByTestId("course-card")).toHaveCount(4);
    await expect(page.getByTestId("ask-ace-button").first()).toBeVisible();

    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Algebra II");
    await page.getByText("Read the syllabus").click();
    await expect(page.getByText(/Grading: Homework 15%/)).toBeVisible();
    // Scoped to the sanitized content container, not the whole page — Next.js's own framework
    // <script> tags are expected elsewhere on the page and aren't what this asserts against.
    await expect(page.locator(".lms-html").first().locator("script")).toHaveCount(0);
  });

  test("warns about incomplete data and unofficial differences instead of hiding them", async ({ page }) => {
    const eng = card(page, "English 11");
    await expect(eng.getByTestId("no-official-grade")).toContainText("Not shared by your school");
    await expect(eng).toContainText("Incomplete data");
    await expect(eng).toContainText("did not share the group weights");
    await expect(eng.getByText("Low confidence")).toBeVisible();

    const hist = card(page, "US History");
    await expect(hist).toContainText("1 missing assignment");
    await expect(hist).toContainText("Trust the official grade");

    const stat = page.getByTestId("course-card").filter({ hasText: "Algebra II" });
    await expect(stat).not.toContainText("Incomplete data");
  });

  test("course page: breakdown by category, assignment tabs, missing/excused, syllabus", async ({ page }) => {
    await card(page, "US History").getByRole("link", { name: /US History/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("US History");
    await expect(page.getByTestId("official-grade")).toContainText("87.4");
    await expect(page.getByTestId("estimate-grade")).toBeVisible();
    await expect(page.getByTestId("range")).toContainText("Still possible");
    await page.getByRole("tab", { name: /Missing\/excused/ }).click();
    await expect(page.getByTestId("list-attention")).toContainText("Reading Response 4");
    await expect(page.getByTestId("list-attention")).toContainText("Missing");
    await expect(page.getByTestId("list-attention")).toContainText("Field Trip Reflection");
    await expect(page.getByTestId("list-attention")).toContainText("Excused");

    await page.goto("/dashboard");
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    const table = page.getByTestId("group-table");
    await expect(table).toContainText("Quizzes");
    await expect(table).toContainText("25%");
    await expect(table).toContainText("Drops lowest 1");
    await page.getByRole("tab", { name: /Graded/ }).click();
    await expect(page.getByTestId("list-graded")).toContainText("Dropped");
    await page.getByText("Read the syllabus").click();
    await expect(page.getByText("lowest quiz dropped")).toBeVisible();
  });

  test("upcoming page lists work across courses with the biggest grade movers", async ({ page }) => {
    await page.goto("/upcoming");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Upcoming work");
    // English has unknown weights, so its large swing must be flagged rather than presented as fact.
    await expect(page.getByTestId("biggest-movers")).toContainText("Essay 2");
    await expect(page.getByTestId("biggest-movers")).toContainText("low-confidence estimate");
    await expect(page.getByTestId("assignment-row").filter({ hasText: "Semester Final Exam" })).toBeVisible();
    await expect(page.getByTestId("assignment-row").first()).toBeVisible();
  });
});

test.describe("grade planning", () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    await page.getByRole("link", { name: "Plan your grade" }).click();
    await expect(page.getByTestId("plan")).toBeVisible();
  });

  test("target → required score, with the math shown and estimates labelled", async ({ page }) => {
    await page.getByLabel("Target grade (%)").fill("90");
    const opt = page.locator("#which option", { hasText: "Semester Final Exam" });
    await page.locator("#which").selectOption((await opt.getAttribute("value")) as string);
    const banner = page.getByTestId("needs").getByTestId("result-banner").first();
    await expect(banner).toContainText("Semester Final Exam");
    await expect(banner).toContainText(/You need at least|already within reach|isn't reachable/);
    await page.getByTestId("needs").getByText("Show the math and assumptions").first().click();
    await expect(page.getByTestId("needs")).toContainText("Weighted by assignment group");
    await expect(page.getByTestId("needs")).toContainText("No rounding in your favour");
    await expect(page.getByTestId("projected-grade")).toContainText("Projected final");
    await expect(page.getByTestId("bounds")).toContainText("Highest still possible");
  });

  test("an impossible target says so instead of inventing a number", async ({ page }) => {
    await page.getByLabel("Target grade (%)").fill("110");
    await expect(page.getByTestId("needs").getByTestId("result-banner").first()).toContainText("isn't reachable");
    await expect(page.getByTestId("required-score")).toHaveCount(0);
  });

  test("hypothetical scores update the projection instantly", async ({ page }) => {
    const before = await page.getByTestId("projected-grade").innerText();
    const finalRow = page.getByTestId("scenario-editor");
    await finalRow.getByLabel(/Hypothetical score for Semester Final Exam/).fill("100");
    await expect.poll(async () => page.getByTestId("projected-grade").innerText()).not.toBe(before);
    await page.getByRole("button", { name: /Reset 1 hypothetical/ }).click();
    await expect.poll(async () => page.getByTestId("projected-grade").innerText()).toBe(before);
  });

  test("impact ranking puts the final exam first and can drive the solver", async ({ page }) => {
    const first = page.getByTestId("impact").locator("li").first();
    await expect(first).toContainText("Semester Final Exam");
    await expect(first).toContainText("±20.0");
    await page.getByTestId("impact").locator("li").nth(1).getByRole("button", { name: /Solve for/ }).click();
    await expect(page.locator("#which")).not.toHaveValue("");
  });

  test("unknown-weight final exam calculator", async ({ page }) => {
    await page.getByRole("checkbox", { name: /Include a final exam/ }).check();
    await page.getByLabel("Final exam weight in percent").fill("0");
    await expect(page.getByText("A final worth 0% can't change your grade").or(page.getByText("You're safe even with a 0"))).toBeVisible();
    await page.getByLabel("Final exam weight in percent").fill("20");
    await page.getByLabel("Target grade (%)").fill("60");
    await expect(page.getByText("safe even with a 0 on the final")).toBeVisible();
  });

  test("trajectory chart is accessible: summary, legend, keyboard-focusable and a data table", async ({ page }) => {
    const chart = page.getByTestId("trajectory-chart");
    await expect(chart).toBeVisible();
    await expect(chart.locator("svg.recharts-surface").first()).toBeVisible();
    await expect(page.getByRole("group", { name: /Grade trajectory for Algebra II/ })).toBeVisible();
    await expect(chart.locator("p.sr-only").first()).toContainText("Line chart of your estimated grade in Algebra II");
    await expect(chart.getByLabel("Chart legend")).toContainText("Expected");
    await expect(chart.getByLabel("Chart legend")).toContainText("Best/worst range");
    await expect(chart.getByText("Important upcoming dates")).toBeVisible();
    await chart.getByText("View chart data as a table").click();
    await expect(chart.getByRole("table")).toContainText("Estimated");
    const focusable = await chart.locator("svg.recharts-surface").first().getAttribute("tabindex");
    expect(focusable).not.toBeNull();
  });

  test("target and scenarios persist and the target reaches the dashboard", async ({ page }) => {
    await page.getByLabel("Target grade (%)").fill("92");
    await page.getByRole("button", { name: "Save as my target" }).click();
    await expect(page.getByText("Target of 92% saved")).toBeVisible();
    await page.getByLabel("Save this scenario").fill("Ace the final");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved “Ace the final”")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("saved-scenarios")).toContainText("Ace the final");
    await page.getByRole("button", { name: "Delete scenario Ace the final" }).click();
    await expect(page.getByTestId("saved-scenarios")).toHaveCount(0);
    await page.goto("/dashboard");
    await expect(card(page, "Algebra II").getByTestId("target")).toContainText("92%");
  });
});

test.describe("Statistics course whose final isn't in the gradebook (college)", () => {
  test("suggests the missing 40% weight and warns weights don't add up", async ({ page }) => {
    await signUpAndConnect(page, "college");
    await card(page, "Introductory Statistics").getByRole("link", { name: /Introductory Statistics/ }).click();
    await expect(page.getByTestId("warnings")).toContainText("Group weights add up to only 60%");
    await page.getByRole("link", { name: "Plan your grade" }).click();
    await expect(page.getByLabel("Final exam weight in percent")).toHaveValue("40");
    await page.getByLabel("Target grade (%)").fill("80");
    await expect(page.getByTestId("required-exam")).toBeVisible();
  });
});

test.describe("assignment study plan", () => {
  test.beforeEach(async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    await page.getByRole("link", { name: "Unit 5 Test: Quadratic Functions" }).first().click();
  });

  test("shows instructions, category, points, due date, module and the integrity notice", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Unit 5 Test");
    await expect(page.getByTestId("integrity-notice")).toContainText("not an answer key");
    await expect(page.getByTestId("fit")).toContainText("Unit Tests");
    await expect(page.getByTestId("fit")).toContainText("Worth 40% of the course");
    await expect(page.getByTestId("fit")).toContainText("Unit 5: Quadratic Functions");
    await expect(page.getByText("100 points")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Topics on the test" })).toBeVisible();
  });

  test("separates stated from inferred topics, with evidence and resource links", async ({ page }) => {
    const plan = page.getByTestId("study-plan");
    await expect(plan.getByText("What to review")).toBeVisible();
    await expect(plan.getByTestId("origin-stated").first()).toContainText("Stated by your teacher");
    await expect(plan.getByTestId("origin-inferred").first()).toContainText("Inferred");
    await expect(plan.locator("[data-key=the-quadratic-formula]")).toContainText("Listed under");
    const factoring = plan.getByTestId("concept").filter({ hasText: "Factoring quadratics" }).first();
    await factoring.getByText(/Learning resources/).click();
    const links = factoring.getByRole("link");
    await expect(links.first()).toHaveAttribute("href", /^https:\/\/www\.youtube\.com\/results\?search_query=/);
    await expect(links.first()).toHaveAttribute("rel", /noopener/);
    await expect(links.first()).toHaveAttribute("target", "_blank");
    await expect(factoring).toContainText("Video walkthroughs".slice(0, 5)); // "why" text present
    await expect(factoring.getByRole("link", { name: /Khan Academy/ })).toHaveAttribute("href", /khanacademy\.org/);
    // Instructor resources are titles only.
    await expect(page.getByTestId("instructor-resources")).toContainText("Factoring quadratics");
  });

  test("marking topics understood / needs review persists across reloads", async ({ page }) => {
    const c = page.locator("[data-key=the-quadratic-formula]").first();
    await c.getByRole("button", { name: "Understood" }).click();
    await expect(c.getByRole("button", { name: "Understood" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("understood-count")).toHaveText("1");
    const d = page.getByTestId("concept").filter({ hasText: "Completing the square" }).first();
    await d.getByRole("button", { name: "Needs review" }).click();
    await page.waitForTimeout(500);
    await page.reload();
    const c2 = page.locator("[data-key=the-quadratic-formula]").first();
    await expect(c2.getByRole("button", { name: "Understood" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("concept").filter({ hasText: "Completing the square" }).first().getByRole("button", { name: "Needs review" })).toHaveAttribute("aria-pressed", "true");
    await c2.getByRole("button", { name: "Understood" }).click(); // toggles off
    await expect(c2.getByRole("button", { name: "Understood" })).toHaveAttribute("aria-pressed", "false");
  });

  test("links to the calculator for this assignment", async ({ page }) => {
    await page.getByRole("link", { name: "What score do I need?" }).click();
    await expect(page.getByTestId("plan")).toBeVisible();
    await expect(page.locator("#which")).toContainText("Unit 5 Test");
  });
});

test.describe("hostile course HTML is neutralized", () => {
  test("scripts, handlers and javascript: links from the LMS never execute or render", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await signUpAndConnect(page, "high-school");
    await card(page, "US History").getByRole("link", { name: /US History/ }).click();
    await page.getByRole("link", { name: /Reading Response 5/ }).first().click();
    await expect(page.getByTestId("requirements").getByText("Explain why Federalists supported a strong national government")).toBeVisible();
    const html = page.locator(".lms-html").first();
    await expect(html.locator("script, img, iframe, form")).toHaveCount(0);
    expect(await html.innerHTML()).not.toMatch(/onerror|javascript:|<script/i);
    expect(await page.evaluate(() => (window as unknown as { __xss_from_lms?: number }).__xss_from_lms)).toBeUndefined();
    expect(errors).toEqual([]);
    const link = html.getByRole("link", { name: "open the chapter" });
    if (await link.count()) await expect(link).not.toHaveAttribute("href", /javascript:/i);
  });

  test("the response carries a nonce-based CSP with no unsafe-inline scripts", async ({ page }) => {
    const res = await page.goto("/");
    const csp = res?.headers()["content-security-policy"] ?? "";
    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(res?.headers()["x-frame-options"]).toBe("DENY");
  });
});
