import { NextResponse, type NextRequest } from "next/server";
import { getEnv, isAllowedAccount, isSingleAccountMode } from "@/lib/env";
import { exchangeCode } from "@/lib/lms/canvas/oauth";
import { getCurrentUser } from "@/server/auth/session";
import { consumeOAuthState, saveCanvasConnection } from "@/server/connections";
import { runTrackedSync } from "@/server/sync-jobs";

export const dynamic = "force-dynamic";

/**
 * Canvas redirects the student back here after they approve (or deny) access on their school's Canvas.
 * Security properties:
 *  - `state` must match a one-time value we created for THIS signed-in user (login-CSRF protection);
 *  - the code is exchanged server-to-server; tokens are encrypted immediately and never placed in a
 *    URL, cookie, response body or log;
 *  - the redirect target is a fixed path on our own origin.
 */
export async function GET(request: NextRequest) {
  const env = getEnv();
  const go = (path: string) => {
    const res = NextResponse.redirect(new URL(path, env.APP_URL));
    res.headers.set("Cache-Control", "no-store");
    return res;
  };

  const user = await getCurrentUser();
  if (!user) return go("/sign-in");
  // Defence in depth: startCanvasAction already refuses to start this flow for a non-allowed account,
  // so a valid `state` should never exist for one — but never complete a connection here either.
  if (isSingleAccountMode() && !isAllowedAccount(user.email)) return go("/connect?error=account-restricted");

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return go("/connect?error=denied");
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || code.length > 2048 || state.length > 256) return go("/connect?error=invalid");

  const consumed = await consumeOAuthState(user.id, state);
  if (!consumed) return go("/connect?error=state");
  const { baseUrl, codeVerifier } = consumed;

  try {
    const tokens = await exchangeCode({
      baseUrl,
      clientId: env.CANVAS_CLIENT_ID as string,
      clientSecret: env.CANVAS_CLIENT_SECRET as string,
      redirectUri: `${env.APP_URL}/api/connect/canvas/callback`,
      code,
      codeVerifier: codeVerifier ?? undefined,
    });
    const conn = await saveCanvasConnection(user.id, baseUrl, tokens);
    const result = await runTrackedSync(user.id, conn.id, "INITIAL", { force: true });
    return go(result.ok ? "/dashboard?connected=canvas" : "/dashboard?syncError=failed");
  } catch {
    return go("/connect?error=exchange");
  }
}
