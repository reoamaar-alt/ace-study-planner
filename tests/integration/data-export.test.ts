import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { connectSample, exportUserData } from "@/server/connections";
import { makeUser, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(resetDb);

async function addStudyRecords(userId: string, label: string) {
  const { connectionId } = await connectSample(userId, "college");
  const course = await prisma.course.findFirstOrThrow({ where: { userId, connectionId } });
  const chat = await prisma.aIConversation.create({ data: {
    userId, courseId: course.id, scope: "COURSE", title: label + " chat",
    messages: { create: { userId, role: "USER", content: label + " message", citations: { create: { userId, kind: "course-info", label: label + " source" } } } },
  } });
  const quiz = await prisma.quiz.create({ data: {
    userId, courseId: course.id, title: label + " quiz", topic: "Math", difficulty: "easy", provider: "MOCK",
    questions: { create: { userId, type: "TRUE_FALSE", prompt: label + " prompt", correctAnswer: "hidden-key", explanation: "hidden-explanation" } },
    attempts: { create: { userId, answers: { q: label + " answer" }, score: 0, total: 1 } },
  } });
  const flashcardSet = await prisma.flashcardSet.create({ data: {
    userId, courseId: course.id, title: label + " set", topic: "Math", provider: "MOCK",
    cards: { create: { userId, kind: "definition", front: label + " front", back: label + " back", state: "KNOW", reviewedAt: new Date("2026-01-01T00:00:00Z") } },
  } });
  await prisma.aIUsage.create({ data: { userId, provider: "MOCK", feature: "chat", inputTokens: 10, outputTokens: 20 } });
  return { chat, quiz, flashcardSet };
}

describe("student export", () => {
  it("includes owned chat, citations, quiz attempts and flashcard progress without answer keys or another student's content", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    const a = await addStudyRecords(alice.id, "alice-fixture");
    await addStudyRecords(bob.id, "bob-fixture");
    // Defensive check: even an inconsistent denormalized child row is excluded.
    await prisma.aIMessage.create({ data: { userId: bob.id, conversationId: a.chat.id, role: "USER", content: "bob-inconsistent-child" } });
    await prisma.quizAttempt.create({ data: { userId: bob.id, quizId: a.quiz.id, answers: { q: "bob-inconsistent-child" }, score: 1, total: 1 } });
    await prisma.flashcard.create({ data: { userId: bob.id, setId: a.flashcardSet.id, kind: "definition", front: "bob-inconsistent-child", back: "not Alice" } });

    const exported = await exportUserData(alice.id);
    const json = JSON.stringify(exported);
    expect(exported).toMatchObject({
      conversations: [{ title: "alice-fixture chat", messages: [{ content: "alice-fixture message", citations: [{ label: "alice-fixture source" }] }] }],
      quizzes: [{ title: "alice-fixture quiz", questions: [{ prompt: "alice-fixture prompt" }], attempts: [{ answers: { q: "alice-fixture answer" }, score: 0, total: 1 }] }],
      flashcardSets: [{ title: "alice-fixture set", cards: [{ front: "alice-fixture front", back: "alice-fixture back", state: "KNOW" }] }],
      aiUsage: [{ provider: "MOCK", feature: "chat", inputTokens: 10, outputTokens: 20 }],
    });
    expect(json).not.toMatch(/bob-fixture|bob-inconsistent-child|hidden-key|hidden-explanation|passwordHash|tokenHash|accessTokenEnc|refreshTokenEnc|codeVerifier|stateHash/);
  });
});
