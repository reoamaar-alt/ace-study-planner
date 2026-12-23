"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getEnv, isCanvasConfigured, isAllowedAccount, isSingleAccountMode } from "@/lib/env";
import { buildAuthorizeUrl, InvalidCanvasHostError, normalizeCanvasHost } from "@/lib/lms/canvas/oauth";
import { deleteAccount, connectSample, createOAuthState, disconnectProvider } from "@/server/connections";
import { requireUser, endSession } from "@/server/auth/session";
import { assertSameOrigin } from "@/server/csrf";
import { rateLimit } from "@/server/rate-limit";
import { deleteSyncedData } from "@/server/repos/connections";
import { setCourseTarget } from "@/server/repos/courses";
import { deleteScenario, saveScenario, scenarioInput, setTopicStatus } from "@/server/repos/study";
import { runTrackedSync } from "@/server/sync-jobs";

export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}

const idSchema = z.string().min(1).max(60);
const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

// ---- Connecting a school system --------------------------------------------------------------

export async function connectSampleAction(fd: FormData): Promise<void> {
  await assertSameOrigin();
  const user = await requireUser();
  const persona = z.enum(["high-school", "college"]).safeParse(str(fd, "persona"));
  if (!persona.success) redirect("/connect?error=invalid");
  const r = await connectSample(user.id, persona.data);
  revalidatePath("/", "layout");
  redirect(r.sync.ok ? "/dashboard?connected=sample" : "/connect?error=sync");
}

export async function startCanvasAction(_prev: ActionState | undefined, fd: FormData): Promise<ActionState> {
  await assertSameOrigin();
  const user = await requireUser();
  if (!isCanvasConfigured()) {
    return { error: "Canvas isn't set up on this server yet. An administrator needs to add Canvas developer-key credentials (see docs/CANVAS_INTEGRATION.md). You can explore with the sample school in the meantime." };
  }
  if (isSingleAccountMode() && !isAllowedAccount(user.email)) {
    return { error: "Canvas connection is limited to a single pre-configured account on this deployment." };
  }
  if (!rateLimit(`canvas-start:${user.id}`, 10, 10 * 60 * 1000).ok) return { error: "Too many attempts. Please wait a few minutes." };
  let baseUrl: string;
  try {
    baseUrl = normalizeCanvasHost(str(fd, "host"), getEnv().CANVAS_ALLOWED_HOSTS);
  } catch (e) {
    return { error: e instanceof InvalidCanvasHostError ? e.message : "That doesn't look like a valid Canvas address." };
  }
  const { state, codeChallenge } = await createOAuthState(user.id, baseUrl);
  const env = getEnv();
  redirect(
    buildAuthorizeUrl({
      baseUrl,
      clientId: env.CANVAS_CLIENT_ID as string,
      redirectUri: `${env.APP_URL}/api/connect/canvas/callback`,
      state,
      codeChallenge,
    }),
  );
}

// ---- Managing connections & data -------------------------------------------------------------

export async function syncNowAction(fd: FormData): Promise<void> {
  await assertSameOrigin();
  const user = await requireUser();
  const id = idSchema.safeParse(str(fd, "connectionId"));
  if (!id.success) redirect("/settings?error=invalid");
  const r = await runTrackedSync(user.id, id.data, "MANUAL");
  revalidatePath("/", "layout");
  const back = str(fd, "back") === "settings" ? "/settings" : "/dashboard";
  redirect(r.ok ? `${back}?synced=1` : `${back}?syncError=${r.reason}`);
}

export async function disconnectAction(fd: FormData): Promise<void> {
  await assertSameOrigin();
  const user = await requireUser();
  const id = idSchema.safeParse(str(fd, "connectionId"));
  if (!id.success) redirect("/settings?error=invalid");
  await disconnectProvider(user.id, id.data);
  revalidatePath("/", "layout");
  redirect("/settings?disconnected=1");
}

export async function deleteSyncedDataAction(): Promise<void> {
  await assertSameOrigin();
  const user = await requireUser();
  await deleteSyncedData(user.id);
  revalidatePath("/", "layout");
  redirect("/settings?dataDeleted=1");
}

export async function deleteAccountAction(_prev: ActionState | undefined, fd: FormData): Promise<ActionState> {
  await assertSameOrigin();
  const user = await requireUser();
  if (str(fd, "confirm").trim().toLowerCase() !== user.email.toLowerCase()) {
    return { error: "Type your account email exactly to confirm." };
  }
  await deleteAccount(user.id);
  await endSession();
  redirect("/?deleted=1");
}

// ---- Grade planning --------------------------------------------------------------------------

export async function setTargetAction(courseId: string, targetPercent: number | null): Promise<ActionState> {
  await assertSameOrigin();
  const user = await requireUser();
  const parsed = z.object({ id: idSchema, target: z.number().min(0).max(150).nullable() }).safeParse({ id: courseId, target: targetPercent });
  if (!parsed.success) return { error: "Choose a target between 0% and 150%." };
  const ok = await setCourseTarget(user.id, parsed.data.id, parsed.data.target);
  if (!ok) return { error: "Course not found." };
  revalidatePath("/dashboard");
  return { ok: true, message: "Target saved." };
}

export async function saveScenarioAction(courseId: string, input: unknown): Promise<ActionState> {
  await assertSameOrigin();
  const user = await requireUser();
  const id = idSchema.safeParse(courseId);
  const parsed = scenarioInput.safeParse(input);
  if (!id.success || !parsed.success) return { error: "That scenario isn't valid." };
  const saved = await saveScenario(user.id, id.data, parsed.data);
  return saved ? { ok: true, message: "Scenario saved." } : { error: "Couldn't save (you can keep up to 20 scenarios per course)." };
}

export async function deleteScenarioAction(scenarioId: string): Promise<ActionState> {
  await assertSameOrigin();
  const user = await requireUser();
  const id = idSchema.safeParse(scenarioId);
  if (!id.success) return { error: "Invalid scenario." };
  return (await deleteScenario(user.id, id.data)) ? { ok: true } : { error: "Scenario not found." };
}

export async function setTopicAction(courseId: string, conceptKey: string, label: string, status: "UNDERSTOOD" | "REVIEW" | null): Promise<ActionState> {
  await assertSameOrigin();
  const user = await requireUser();
  const parsed = z
    .object({ courseId: idSchema, key: z.string().regex(/^[a-z0-9-]{1,80}$/), label: z.string().min(1).max(120), status: z.enum(["UNDERSTOOD", "REVIEW"]).nullable() })
    .safeParse({ courseId, key: conceptKey, label, status });
  if (!parsed.success) return { error: "Invalid topic." };
  const ok = await setTopicStatus(user.id, parsed.data.courseId, parsed.data.key, parsed.data.label, parsed.data.status);
  return ok ? { ok: true } : { error: "Course not found." };
}
