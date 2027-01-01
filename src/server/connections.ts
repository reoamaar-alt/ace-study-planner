import "server-only";
import { PERSONAS, type PersonaId } from "@/lib/lms/mock/fixtures";
import { prisma } from "./db";
import { encryptSecret, randomToken, sha256Hex } from "./crypto";
import { createProvider, TOKEN_PURPOSE, type FactoryDeps } from "./lms/factory";
import type { SyncResult } from "./sync";
import { runTrackedSync } from "./sync-jobs";
import type { TokenSet } from "@/lib/lms/canvas/oauth";
import { codeChallengeFor, generateCodeVerifier } from "@/lib/lms/canvas/pkce";

/** Connection lifecycle: connect (sample or Canvas), OAuth state, disconnect, delete account. */

export async function connectSample(userId: string, persona: PersonaId): Promise<{ connectionId: string; sync: SyncResult }> {
  const label = PERSONAS[persona].schoolLabel;
  const conn = await prisma.providerConnection.upsert({
    where: { userId_provider_baseUrl: { userId, provider: "MOCK", baseUrl: "sample" } },
    create: { userId, provider: "MOCK", baseUrl: "sample", label, persona, status: "ACTIVE", externalUserId: PERSONAS[persona].studentId },
    update: { persona, label, status: "ACTIVE" },
  });
  // Switching persona replaces the previously synced sample courses.
  await prisma.course.deleteMany({ where: { userId, connectionId: conn.id } });
  return { connectionId: conn.id, sync: await runTrackedSync(userId, conn.id, "INITIAL", { force: true }) };
}

const STATE_TTL_MS = 10 * 60 * 1000;

/**
 * Creates a one-time OAuth `state` bound to this user, plus a PKCE code verifier (RFC 7636) kept
 * server-side only — the raw state goes to Canvas, only its hash is stored, and the verifier is
 * never exposed to the browser at all until it's sent back to Canvas in the token exchange.
 */
export async function createOAuthState(userId: string, baseUrl: string): Promise<{ state: string; codeChallenge: string }> {
  const state = randomToken(32);
  const codeVerifier = generateCodeVerifier();
  await prisma.oAuthState.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  await prisma.oAuthState.create({
    data: { userId, provider: "CANVAS", baseUrl, stateHash: sha256Hex(state), codeVerifier, expiresAt: new Date(Date.now() + STATE_TTL_MS) },
  });
  return { state, codeChallenge: codeChallengeFor(codeVerifier) };
}

/** Consumes the state exactly once. Returns the Canvas host and PKCE verifier it was issued for, or null if invalid/expired/not this user's. */
export async function consumeOAuthState(userId: string, state: string): Promise<{ baseUrl: string; codeVerifier: string | null } | null> {
  const row = await prisma.oAuthState.findUnique({ where: { stateHash: sha256Hex(state) } });
  if (!row) return null;
  await prisma.oAuthState.deleteMany({ where: { id: row.id } }); // single use, even on mismatch
  if (row.userId !== userId || row.expiresAt <= new Date()) return null;
  return { baseUrl: row.baseUrl, codeVerifier: row.codeVerifier };
}

export async function saveCanvasConnection(userId: string, baseUrl: string, tokens: TokenSet, profileName?: string) {
  const data = {
    label: `${new URL(baseUrl).hostname} (Canvas)`,
    externalUserId: tokens.externalUserId ?? null,
    status: "ACTIVE" as const,
    accessTokenEnc: encryptSecret(tokens.accessToken, TOKEN_PURPOSE.access),
    refreshTokenEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken, TOKEN_PURPOSE.refresh) : null,
    tokenExpiresAt: tokens.expiresAt ?? null,
    grantedScopes: [],
    lastSyncError: null,
  };
  void profileName;
  return prisma.providerConnection.upsert({
    where: { userId_provider_baseUrl: { userId, provider: "CANVAS", baseUrl } },
    create: { userId, provider: "CANVAS", baseUrl, ...data },
    update: data,
  });
}

/**
 * Disconnect a provider:
 *  1. best-effort revoke at the provider (Canvas: DELETE /login/oauth2/token),
 *  2. delete the connection row — which holds the ONLY copy of the encrypted tokens —
 *     and, through ON DELETE CASCADE, every course, assignment, module and snapshot synced through it.
 * Even if the provider is unreachable, the credentials are gone from this app.
 */
export async function disconnectProvider(userId: string, connectionId: string, deps: FactoryDeps = {}): Promise<boolean> {
  const conn = await prisma.providerConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) return false;
  try {
    await createProvider(conn, deps).revoke();
  } catch {
    /* revocation is best effort; local deletion below still happens */
  }
  const r = await prisma.providerConnection.deleteMany({ where: { id: conn.id, userId } });
  return r.count === 1;
}

/** Deletes the account and everything tied to it (cascade), after best-effort provider revocation. */
export async function deleteAccount(userId: string, deps: FactoryDeps = {}): Promise<void> {
  const conns = await prisma.providerConnection.findMany({ where: { userId } });
  for (const c of conns) {
    try {
      await createProvider(c, deps).revoke();
    } catch {
      /* best effort */
    }
  }
  await prisma.user.deleteMany({ where: { id: userId } });
}

/** Everything stored about the student, as a portable JSON document. Excludes credentials and sessions. */
export async function exportUserData(userId: string) {
  const [user, connections, courses, scenarios, topics, conversations, quizzes, flashcardSets, aiUsage] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, displayName: true, studentLevel: true, attested13Plus: true, createdAt: true } }),
    prisma.providerConnection.findMany({ where: { userId }, select: { id: true, provider: true, baseUrl: true, label: true, status: true, persona: true, lastSyncAt: true, createdAt: true } }),
    prisma.course.findMany({ where: { userId }, include: { groups: { where: { userId } }, assignments: { where: { userId } }, modules: { where: { userId } }, snapshots: { where: { userId } } } }),
    prisma.scenario.findMany({ where: { userId } }),
    prisma.topicProgress.findMany({ where: { userId } }),
    // Scope nested rows too: denormalized owner fields are a defence-in-depth
    // boundary even if a child has been incorrectly attached to a parent.
    prisma.aIConversation.findMany({
      where: { userId },
      include: { messages: { where: { userId }, orderBy: { createdAt: "asc" }, include: { citations: { where: { userId } } } } },
    }),
    prisma.quiz.findMany({
      where: { userId },
      include: {
        questions: { where: { userId }, orderBy: { position: "asc" }, select: { id: true, type: true, prompt: true, options: true, position: true } },
        attempts: { where: { userId }, orderBy: { completedAt: "asc" } },
      },
    }),
    prisma.flashcardSet.findMany({
      where: { userId },
      include: { cards: { where: { userId }, orderBy: { position: "asc" } } },
    }),
    prisma.aIUsage.findMany({
      where: { userId },
      select: { provider: true, feature: true, inputTokens: true, outputTokens: true, createdAt: true },
    }),
  ]);
  const strip = <T extends { userId: string }>({ userId: _u, ...rest }: T) => rest;
  return {
    exportedAt: new Date().toISOString(),
    notice: "Contains your account profile, school records, scenarios and study activity. Credentials, sessions, OAuth state, internal diagnostics and quiz answer keys are excluded.",
    account: user,
    connections,
    courses: courses.map(({ groups, assignments, modules, snapshots, ...c }) => ({
      ...strip(c),
      groups: groups.map(strip),
      assignments: assignments.map(strip),
      modules: modules.map(strip),
      officialGradeHistory: snapshots.map(({ capturedAt, score }) => ({ capturedAt, score })),
    })),
    scenarios: scenarios.map(strip),
    topicProgress: topics.map(strip),
    conversations: conversations.map(({ messages, ...conversation }) => ({
      ...strip(conversation),
      messages: messages.map(({ citations, ...message }) => ({ ...strip(message), citations: citations.map(strip) })),
    })),
    quizzes: quizzes.map(({ questions, attempts, ...quiz }) => ({
      ...strip(quiz),
      questions,
      attempts: attempts.map(strip),
    })),
    flashcardSets: flashcardSets.map(({ cards, ...set }) => ({ ...strip(set), cards: cards.map(strip) })),
    aiUsage,
  };
}
