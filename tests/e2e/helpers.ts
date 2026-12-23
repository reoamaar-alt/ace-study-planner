import { expect, type Page } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

export const PASSWORD = "e2e-password-12345";
let counter = 0;
export const uniqueEmail = (label: string) => `e2e-${label}-${Date.now()}-${counter++}@example.test`;

/** Signs up through the real UI and lands on the connect page. */
export async function signUp(page: Page, opts: { email?: string; name?: string; level?: "HIGH_SCHOOL" | "COLLEGE" } = {}) {
  const email = opts.email ?? uniqueEmail("user");
  await page.goto("/sign-up");
  await page.getByLabel("First name or nickname").fill(opts.name ?? "Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  if (opts.level === "COLLEGE") await page.getByLabel("College").check();
  await page.getByLabel("I am 13 years old or older.").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/connect/);
  return email;
}

/** Connects the sample school (through the UI) and waits for the dashboard. */
export async function connectSample(page: Page, persona: "high-school" | "college" = "high-school") {
  await page.goto("/connect");
  await page.getByTestId("provider-sample").getByRole("button", { name: persona === "college" ? "College student" : "High-school student" }).click();
  await page.waitForURL(/\/dashboard/);
  await expect(page.getByTestId("course-card").first()).toBeVisible();
}

export async function signUpAndConnect(page: Page, persona: "high-school" | "college" = "high-school") {
  const email = await signUp(page, { level: persona === "college" ? "COLLEGE" : "HIGH_SCHOOL" });
  await connectSample(page, persona);
  return email;
}

export const card = (page: Page, name: string) => page.getByTestId("course-card").filter({ hasText: name });

export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page should not scroll horizontally").toBeLessThanOrEqual(1);
}
