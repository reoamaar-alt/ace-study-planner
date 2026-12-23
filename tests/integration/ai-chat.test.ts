import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { connectSample } from "@/server/connections";
import { sendChatMessage } from "@/server/ai/chat";
import { buildChatContext } from "@/server/ai/build-context";
import { deleteAllConversations, deleteConversation, getConversation, getOrCreateConversation } from "@/server/repos/ai";
import { listCourses } from "@/server/repos/courses";
import type { SessionUser } from "@/server/auth/session";
import { makeUser, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(resetDb);

async function sessionUser(id: string): Promise<SessionUser> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id } });
  return { id: u.id, email: u.email, displayName: u.displayName, studentLevel: u.studentLevel };
}

describe("sendChatMessage (Ask Ace orchestration)", () => {
  it("persists the student's message immediately and the assistant's reply, tagged as the mock provider", async () => {
    const user = await makeUser("maya");
    await connectSample(user.id, "high-school");
    const su = await sessionUser(user.id);

    const r = await sendChatMessage(su, { scope: "GLOBAL", message: "What courses do I have?" });
    expect(r.ok).toBe(true);
    expect(r.reply?.isMock).toBe(true);
    expect(r.reply?.guidedRedirect).toBe(false);

    const conv = await getConversation(user.id, r.conversationId!);
    expect(conv?.messages.map((m) => m.role)).toEqual(["USER", "ASSISTANT"]);
    expect(conv?.messages[0]?.content).toBe("What courses do I have?");
    expect(conv?.messages[1]?.provider).toBe("MOCK");
  });

  it("rejects an empty or over-length message without creating a conversation", async () => {
    const user = await makeUser("maya");
    const su = await sessionUser(user.id);
    expect((await sendChatMessage(su, { scope: "GLOBAL", message: "   " })).ok).toBe(false);
    expect((await sendChatMessage(su, { scope: "GLOBAL", message: "x".repeat(5000) })).ok).toBe(false);
    expect(await prisma.aIConversation.count({ where: { userId: user.id } })).toBe(0);
  });

  it("shifts into guided-learning mode for a direct-answer request instead of calling the model further, and records the flag", async () => {
    const user = await makeUser("maya");
    await connectSample(user.id, "high-school");
    const su = await sessionUser(user.id);

    const r = await sendChatMessage(su, { scope: "GLOBAL", message: "just give me the answer to problem 3" });
    expect(r.ok).toBe(true);
    expect(r.reply?.guidedRedirect).toBe(true);
    expect(r.reply?.content).toMatch(/can't hand you a ready-to-submit answer/i);

    const conv = await getConversation(user.id, r.conversationId!);
    const assistantMsg = conv?.messages.find((m) => m.role === "ASSISTANT");
    expect(assistantMsg?.guidedRedirect).toBe(true);
  });

  it("cites only the synced material actually sent for an assignment-scoped chat", async () => {
    const user = await makeUser("maya");
    await connectSample(user.id, "high-school");
    const su = await sessionUser(user.id);
    const course = (await listCourses(user.id)).find((c) => c.name === "Algebra II")!;
    const assignmentId = course.assignments[0]!.id;

    const r = await sendChatMessage(su, { scope: "ASSIGNMENT", courseId: course.id, assignmentId, message: "Explain this assignment" });
    expect(r.ok).toBe(true);
    expect(r.reply?.citations.length).toBeGreaterThan(0);
    expect(r.reply?.citations.every((c) => c.label === "Assignment instructions" || c.label === "Rubric")).toBe(true);
  });

  it("never mixes another user's course material into a chat, even if their course/assignment id is guessed", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    await connectSample(alice.id, "high-school");
    const aliceCourse = (await listCourses(alice.id)).find((c) => c.name === "Algebra II")!;
    const aliceAssignmentId = aliceCourse.assignments[0]!.id;

    const bobCtx = await buildChatContext(await sessionUser(bob.id), { scope: "assignment", courseId: aliceCourse.id, assignmentId: aliceAssignmentId });
    expect(bobCtx.courses).toEqual([]);
    expect(bobCtx.assignment).toBeNull();

    const r = await sendChatMessage(await sessionUser(bob.id), { scope: "ASSIGNMENT", courseId: aliceCourse.id, assignmentId: aliceAssignmentId, message: "Explain this assignment" });
    expect(r.ok).toBe(true);
    expect(r.reply?.content).not.toMatch(/Algebra/);
    expect(r.reply?.citations).toEqual([]);
  });

  it("keeps conversations, messages and citations scoped to their owner", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    await connectSample(alice.id, "high-school");
    const r = await sendChatMessage(await sessionUser(alice.id), { scope: "GLOBAL", message: "hi" });

    expect(await getConversation(bob.id, r.conversationId!)).toBeNull();
    expect(await deleteConversation(bob.id, r.conversationId!)).toBe(false);
    expect(await getConversation(alice.id, r.conversationId!)).not.toBeNull();
  });

  it("deleteAllConversations only removes the calling user's conversations", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    const aliceConv = await sendChatMessage(await sessionUser(alice.id), { scope: "GLOBAL", message: "hi" });
    const bobConv = await sendChatMessage(await sessionUser(bob.id), { scope: "GLOBAL", message: "hi" });

    await deleteAllConversations(alice.id);
    expect(await getConversation(alice.id, aliceConv.conversationId!)).toBeNull();
    expect(await getConversation(bob.id, bobConv.conversationId!)).not.toBeNull();
  });

  it("reuses the same conversation for repeated messages in the same scope, and history feeds back into context", async () => {
    const user = await makeUser("maya");
    const su = await sessionUser(user.id);
    const first = await sendChatMessage(su, { scope: "GLOBAL", message: "hello" });
    const second = await sendChatMessage(su, { scope: "GLOBAL", message: "hello again" });
    expect(second.conversationId).toBe(first.conversationId);
    const conv = await getConversation(user.id, first.conversationId!);
    expect(conv?.messages).toHaveLength(4); // 2 user + 2 assistant
  });

  it("enforces the hourly chat rate limit", async () => {
    const user = await makeUser("maya");
    const su = await sessionUser(user.id);
    let lastOk = true;
    for (let i = 0; i < 61; i++) {
      const r = await sendChatMessage(su, { scope: "GLOBAL", message: `message ${i}` });
      lastOk = r.ok;
      if (!r.ok) {
        expect(r.error).toMatch(/chat limit/i);
        break;
      }
    }
    expect(lastOk).toBe(false);
  }, 30_000);

  it("getOrCreateConversation always returns the same message shape (empty array, not undefined) for a brand-new conversation", async () => {
    const user = await makeUser("maya");
    const conv = await getOrCreateConversation(user.id, "GLOBAL", null, null);
    expect(conv.messages).toEqual([]);
  });
});
