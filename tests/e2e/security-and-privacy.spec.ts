import { expect, test } from "@playwright/test";
import { encryptSecret } from "../../src/server/crypto";
import { card, db, PASSWORD, signUp, signUpAndConnect, uniqueEmail } from "./helpers";

test.describe("access control between real accounts", () => {
  test("one student cannot open another student's course, assignment or plan by URL", async ({ browser }) => {
    const a = await (await browser.newContext()).newPage();
    await signUpAndConnect(a, "high-school");
    await card(a, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    const courseUrl = new URL(a.url());
    const courseId = courseUrl.pathname.split("/")[2] as string;
    await a.getByRole("link", { name: "Unit 5 Test: Quadratic Functions" }).first().click();
    const assignmentPath = new URL(a.url()).pathname;

    const b = await (await browser.newContext()).newPage();
    await signUpAndConnect(b, "college");
    for (const path of [`/courses/${courseId}`, `/courses/${courseId}/plan`, assignmentPath]) {
      await b.goto(path);
      // (The status is 200 because Next streams the shell before notFound() runs; the content is what matters.)
      await expect(b.getByText("We can't find that page")).toBeVisible();
      await expect(b.locator("body")).not.toContainText("Algebra II");
      await expect(b.locator("body")).not.toContainText("Quadratic");
    }
    // ... while the owner still can.
    expect((await a.goto(courseUrl.pathname))?.status()).toBe(200);
    await a.context().close();
    await b.context().close();
  });

  test("a student's export contains only their own data", async ({ page }) => {
    const email = await signUpAndConnect(page, "college");
    const res = await page.request.get("/api/export");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
    const text = await res.text();
    expect(text).toContain(email);
    expect(text).toContain("Data Structures");
    expect(text).not.toContain("Algebra II");
    expect(text).not.toMatch(/passwordHash|tokenHash|accessTokenEnc|refreshTokenEnc/);
  });
});

test.describe("provider tokens never reach the browser", () => {
  test("no page, RSC payload or API response contains a stored token or ciphertext", async ({ page }) => {
    test.setTimeout(120_000);
    const email = await signUpAndConnect(page, "high-school");
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    const PLAINTEXT = "PLAINTEXT-CANVAS-TOKEN-must-never-leak-1234567890";
    const ciphertext = encryptSecret(PLAINTEXT, "provider-access-token");
    await db.providerConnection.create({
      data: { userId: user.id, provider: "CANVAS", baseUrl: "https://leaktest.instructure.com", label: "leaktest.instructure.com (Canvas)", accessTokenEnc: ciphertext, refreshTokenEnc: encryptSecret("REFRESH-must-never-leak-0987654321", "provider-refresh-token") },
    });

    const bodies: string[] = [];
    const pending: Promise<void>[] = [];
    page.on("response", (r) => {
      const type = r.headers()["content-type"] ?? "";
      if (/text|json|javascript/.test(type)) pending.push(r.text().then((t) => void bodies.push(t)).catch(() => {}));
    });
    for (const path of ["/dashboard", "/connect", "/settings", "/upcoming"]) {
      await page.goto(path);
      bodies.push(await page.content());
    }
    await page.goto("/settings");
    await expect(page.getByTestId("connection-item")).toHaveCount(2); // sample + the seeded Canvas connection
    bodies.push(await (await page.request.get("/api/export")).text());
    const cookies = JSON.stringify(await page.context().cookies());
    const storage = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage } }));

    const all = [...bodies, cookies, storage].join("\n");
    expect(all).not.toContain(PLAINTEXT);
    expect(all).not.toContain("REFRESH-must-never-leak");
    expect(all).not.toContain(ciphertext);
    expect(all).not.toMatch(/accessTokenEnc|refreshTokenEnc/);
  });
});

test.describe("integration error and re-authorization states", () => {
  test("a connection that needs sign-in again shows a clear, actionable message and keeps data", async ({ page }) => {
    const email = await signUpAndConnect(page, "high-school");
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await db.providerConnection.updateMany({ where: { userId: user.id }, data: { status: "NEEDS_REAUTH", lastSyncError: "Your school system needs you to sign in again. Reconnect to keep your grades up to date." } });
    await page.goto("/dashboard");
    const alert = page.getByTestId("connection-error");
    await expect(alert).toContainText("please sign in again");
    await expect(alert).toContainText("nothing was deleted");
    await expect(alert.getByRole("link", { name: "Reconnect" })).toBeVisible();
    await expect(page.getByTestId("course-card")).toHaveCount(4); // last good data still visible
  });

  test("a failing sync is reported with a retry button", async ({ page }) => {
    const email = await signUpAndConnect(page, "high-school");
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await db.providerConnection.updateMany({ where: { userId: user.id }, data: { status: "ERROR", lastSyncError: "The school system is not responding right now." } });
    await page.goto("/dashboard");
    await expect(page.getByTestId("connection-error")).toContainText("couldn't sync");
    await expect(page.getByTestId("connection-error").getByRole("button", { name: "Refresh" })).toBeVisible();
  });

  test("dashboard empty states: no connection, and connection with no courses", async ({ page }) => {
    const email = await signUp(page);
    await page.goto("/dashboard");
    await expect(page.getByText("Connect your school system")).toBeVisible();
    await expect(page.getByRole("link", { name: "Connect a school" })).toBeVisible();
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await db.providerConnection.create({ data: { userId: user.id, provider: "MOCK", baseUrl: "sample", label: "Empty sample", persona: "high-school" } });
    await page.goto("/dashboard");
    await expect(page.getByText("No active courses found")).toBeVisible();
  });

  test("refreshing twice quickly is rate-limited with a friendly message", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await page.getByRole("button", { name: "Refresh" }).first().click();
    await expect(page).toHaveURL(/syncError=too-soon/);
    await expect(page.getByText("Just synced")).toBeVisible();
  });
});

test.describe("privacy controls", () => {
  test("disconnecting removes the imported data and credentials", async ({ page }) => {
    const email = await signUpAndConnect(page, "high-school");
    await page.goto("/settings");
    await expect(page.getByTestId("connections-card")).toContainText("Sample High School");
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText("delete the courses");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("connection-item")).toHaveCount(1); // cancel changes nothing
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await page.getByRole("button", { name: "Disconnect and delete its data" }).click();
    await expect(page.getByTestId("flash-disconnected")).toBeVisible();
    await expect(page.getByText("Nothing connected")).toBeVisible();
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(await db.providerConnection.count({ where: { userId: user.id } })).toBe(0);
    expect(await db.course.count({ where: { userId: user.id } })).toBe(0);
    await page.goto("/dashboard");
    await expect(page.getByText("Connect your school system")).toBeVisible();
  });

  test("deleting imported data keeps the connection and can be refreshed back", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await page.goto("/settings");
    await page.getByRole("button", { name: "Delete imported school data" }).click();
    await page.getByRole("button", { name: "Delete imported data" }).click();
    await expect(page.getByTestId("flash-data-deleted")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByText("No active courses found")).toBeVisible();
  });

  test("data export downloads a JSON file", async ({ page }) => {
    await signUpAndConnect(page, "high-school");
    await page.goto("/settings");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /Download my data/ }).click()]);
    expect(download.suggestedFilename()).toBe("ace-my-data.json");
  });

  test("deleting the account requires typing the email, then erases everything and blocks sign-in", async ({ page }) => {
    const email = await signUpAndConnect(page, "high-school");
    await page.goto("/settings");
    await page.getByLabel(/Type .* to confirm/).fill("wrong@example.test");
    await page.getByRole("button", { name: "Delete my account and all data" }).click();
    await expect(page.getByText("Type your account email exactly")).toBeVisible();
    await page.getByLabel(/Type .* to confirm/).fill(email);
    await page.getByRole("button", { name: "Delete my account and all data" }).click();
    await expect(page).toHaveURL(/\/\?deleted=1/);
    expect(await db.user.count({ where: { email } })).toBe(0);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/sign-in/);
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("don't match")).toBeVisible();
  });

  test("privacy notice states the commitments and the legal-review caveat", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByText("Needs legal review before launch")).toBeVisible();
    await expect(page.getByText(/do not use your records or content to train AI models/i)).toBeVisible();
    await expect(page.getByText(/do not by themselves make the service compliant with FERPA, COPPA/)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/FERPA[- ]compliant\./i);
  });

  test("sign-in is rate limited against brute force", async ({ page }) => {
    const email = uniqueEmail("brute");
    await page.goto("/sign-in");
    for (let i = 0; i < 9; i++) {
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(`wrong-password-${i}`);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("alert").first()).toBeVisible();
    }
    await expect(page.getByText(/Too many sign-in attempts/)).toBeVisible();
  });
});
