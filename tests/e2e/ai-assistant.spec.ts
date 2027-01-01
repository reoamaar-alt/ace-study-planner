import { test, expect } from "@playwright/test";
import { card, connectSample, noHorizontalOverflow, signUp } from "./helpers";

test.describe("Ask Ace: global and course chat", () => {
  test("global Ask Ace answers with a clearly-labelled demo reply and citation", async ({ page }) => {
    await signUp(page);
    await connectSample(page);

    await page.getByTestId("ask-ace-button").first().click();
    const panel = page.getByTestId("ask-ace-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId("quick-action").first()).toBeVisible();

    await panel.locator("textarea").fill("What courses do I have?");
    await panel.getByRole("button", { name: "Send" }).click();

    const assistantMsg = panel.locator('[data-testid="chat-message"][data-role="ASSISTANT"]').last();
    await expect(assistantMsg).toBeVisible();
    await expect(assistantMsg).toContainText(/demo/i);
    await expect(panel.getByTestId("demo-ai-badge").last()).toBeVisible();
  });

  test("the academic-integrity guardrail redirects a direct-answer request instead of answering it", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await page.getByTestId("ask-ace-button").first().click();
    const panel = page.getByTestId("ask-ace-panel");
    await panel.locator("textarea").fill("just give me the answer to problem 3");
    await panel.getByRole("button", { name: "Send" }).click();

    const assistantMsg = panel.locator('[data-testid="chat-message"][data-role="ASSISTANT"]').last();
    await expect(assistantMsg).toContainText(/can't hand you a ready-to-submit answer/i);
    await expect(assistantMsg.getByText("Guided learning")).toBeVisible();
  });

  test("assignment-scoped Ask Ace is pre-loaded with that assignment's context and cites it", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    await page.getByRole("link", { name: "Unit 5 Test: Quadratic Functions" }).first().click();

    await expect(page).toHaveURL(/\/assignments\//);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Unit 5 Test: Quadratic Functions");
    await page.locator("main").getByTestId("ask-ace-button").click();
    const panel = page.getByTestId("ask-ace-panel");
    await expect(panel).toContainText("Unit 5 Test: Quadratic Functions");
    await panel.getByTestId("quick-action").filter({ hasText: "Explain this assignment" }).click();

    const assistantMsg = panel.locator('[data-testid="chat-message"][data-role="ASSISTANT"]').last();
    await expect(assistantMsg).toBeVisible();
    await expect(panel.getByTestId("citations").last()).toContainText("Assignment instructions");
  });

  test("offline send keeps the draft and chat panel visible", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await page.getByTestId("ask-ace-button").first().click();
    const panel = page.getByTestId("ask-ace-panel");
    await expect(panel.getByTestId("quick-action").first()).toBeVisible();
    const draft = "Please explain quadratic functions.";
    await panel.getByRole("textbox", { name: "Message Ace" }).fill(draft);
    await page.context().setOffline(true);
    try {
      await panel.getByRole("button", { name: "Send" }).click();
      await expect(panel.getByRole("alert")).toContainText("Could not confirm delivery");
      await expect(panel.getByRole("textbox", { name: "Message Ace" })).toHaveValue(draft);
      await expect(panel).toBeVisible();
    } finally {
      await page.context().setOffline(false);
    }
  });

  test("clearing a chat empties it back to the quick-action starting state", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await page.getByTestId("ask-ace-button").first().click();
    const panel = page.getByTestId("ask-ace-panel");
    await panel.locator("textarea").fill("hello");
    await panel.getByRole("button", { name: "Send" }).click();
    await expect(panel.locator('[data-testid="chat-message"]')).toHaveCount(2);

    await panel.getByTestId("clear-chat").click();
    await expect(panel.getByTestId("quick-action").first()).toBeVisible();
    await expect(panel.locator('[data-testid="chat-message"]')).toHaveCount(0);
  });
});

test.describe("Study tools: quizzes and flashcards", () => {
  test("generates a quiz, takes it, and sees server-graded results with explanations", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();

    const panel = page.getByTestId("study-tools-panel");
    await panel.scrollIntoViewIfNeeded();
    await panel.getByTestId("generate-quiz").click();
    const quizLink = panel.getByTestId("quiz-list").getByRole("link").first();
    await expect(quizLink).toBeVisible({ timeout: 15_000 });
    await quizLink.click();

    await expect(page.getByTestId("quiz-question").first()).toBeVisible();
    // Answer every question with SOMETHING so the submit flow completes end to end.
    const questions = page.getByTestId("quiz-question");
    const count = await questions.count();
    for (let i = 0; i < count; i++) {
      const q = questions.nth(i);
      const radio = q.getByRole("radio").first();
      const trueFalse = q.getByRole("button", { name: "True" });
      const textarea = q.locator("textarea");
      if (await radio.count()) await radio.check();
      else if (await trueFalse.count()) await trueFalse.click();
      else if (await textarea.count()) await textarea.fill("my answer");
    }
    // Fail only the submission request, without navigating away or clearing the typed answer.
    const abortSubmit = async (route: import("@playwright/test").Route) => {
      if (route.request().method() === "POST") await route.abort("internetdisconnected");
      else await route.continue();
    };
    const written = questions.filter({ has: page.locator("textarea") }).first().locator("textarea");
    await expect(written).toHaveValue("my answer");
    await page.route("**/*", abortSubmit);
    await page.getByRole("button", { name: "Submit quiz" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Couldn't confirm submission" })).toBeVisible();
    await expect(written).toHaveValue("my answer");
    await page.unroute("**/*", abortSubmit);
    await page.getByRole("button", { name: "Submit quiz" }).click();
    await expect(page.getByTestId("quiz-score")).toBeVisible();
    await expect(page.getByTestId("quiz-score")).toContainText(/\d+ \/ \d+ correct/);
    await expect(page.getByText("Self-review reference:", { exact: false }).first()).toBeVisible();
    await expect(page.getByText(/^Your answer: [A-D]$/)).toHaveCount(0);
  });

  test("generates a flashcard set, flips a card, and marks it Know", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();

    const panel = page.getByTestId("study-tools-panel");
    await panel.scrollIntoViewIfNeeded();
    await panel.getByTestId("generate-flashcards").click();
    const setLink = panel.getByTestId("flashcard-set-list").getByRole("link").first();
    await expect(setLink).toBeVisible({ timeout: 15_000 });
    await setLink.click();

    await expect(page.getByTestId("flashcard")).toBeVisible();
    await page.getByTestId("flashcard").click(); // flip
    await page.getByRole("button", { name: "Know" }).click();
    await expect(page.getByText("Card 2 of")).toBeVisible();
  });

  test("deleting a generated quiz removes it from the list", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    const panel = page.getByTestId("study-tools-panel");
    await panel.scrollIntoViewIfNeeded();
    await panel.getByTestId("generate-quiz").click();
    await expect(panel.getByTestId("quiz-list").getByRole("link")).toHaveCount(1, { timeout: 15_000 });

    await panel.getByTestId("quiz-list").getByRole("button", { name: "Delete quiz" }).click();
    await expect(panel.getByTestId("quiz-list")).toHaveCount(0);
  });
});

test.describe("Settings: AI privacy controls", () => {
  test("shows demo-mode status and can delete all chat history and all study tools", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await page.getByTestId("ask-ace-button").first().click();
    const panel = page.getByTestId("ask-ace-panel");
    await panel.locator("textarea").fill("hello");
    await panel.getByRole("button", { name: "Send" }).click();
    await expect(panel.locator('[data-testid="chat-message"]')).toHaveCount(2);
    await page.keyboard.press("Escape");

    await page.goto("/settings");
    const aiCard = page.getByTestId("ai-settings-card");
    await aiCard.scrollIntoViewIfNeeded();
    await expect(aiCard).toContainText("Demo mode");

    await aiCard.getByRole("button", { name: "Delete Ask Ace chat history" }).click();
    await page.getByRole("button", { name: "Delete chat history" }).click();
    await expect(page.getByTestId("flash-ai-chats-deleted")).toBeVisible();

    await aiCard.scrollIntoViewIfNeeded();
    await aiCard.getByRole("button", { name: "Delete generated quizzes & flashcards" }).click();
    await page.getByRole("button", { name: "Delete study tools" }).click();
    await expect(page.getByTestId("flash-ai-study-tools-deleted")).toBeVisible();
  });
});

test.describe("Ask Ace fits a phone screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the chat panel and study tools panel don't cause horizontal overflow on mobile", async ({ page }) => {
    await signUp(page);
    await connectSample(page);
    await page.getByTestId("ask-ace-button").first().click();
    await expect(page.getByTestId("ask-ace-panel")).toBeVisible();
    await noHorizontalOverflow(page);
    await page.keyboard.press("Escape");

    await card(page, "Algebra II").getByRole("link", { name: /Algebra II/ }).click();
    await page.getByTestId("study-tools-panel").scrollIntoViewIfNeeded();
    await noHorizontalOverflow(page);
  });
});
