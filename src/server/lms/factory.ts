import "server-only";
import type { ProviderConnection } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";
import { CanvasProvider } from "@/lib/lms/canvas/provider";
import { MockProvider } from "@/lib/lms/mock/provider";
import { ProviderAuthError, type LMSProvider } from "@/lib/lms/types";
import { prisma } from "../db";
import { decryptSecret, encryptSecret } from "../crypto";

export interface FactoryDeps {
  fetchImpl?: typeof fetch;
  now?: Date;
}

export const TOKEN_PURPOSE = { access: "provider-access-token", refresh: "provider-refresh-token" } as const;

/**
 * Builds the right adapter for a stored connection. This is the ONE place provider tokens are
 * decrypted; the plaintext lives only inside the provider object for the duration of a request and is
 * never returned to callers, serialized, or logged. To add a provider: add a case here.
 */
export function createProvider(conn: ProviderConnection, deps: FactoryDeps = {}): LMSProvider {
  switch (conn.provider) {
    case "MOCK":
      return new MockProvider(conn.persona === "college" ? "college" : "high-school", deps.now);
    case "CANVAS": {
      if (!conn.accessTokenEnc) throw new ProviderAuthError("This connection has no credentials. Please reconnect.");
      const env = getEnv();
      return new CanvasProvider({
        baseUrl: conn.baseUrl,
        accessToken: decryptSecret(conn.accessTokenEnc, TOKEN_PURPOSE.access),
        refreshToken: conn.refreshTokenEnc ? decryptSecret(conn.refreshTokenEnc, TOKEN_PURPOSE.refresh) : null,
        expiresAt: conn.tokenExpiresAt,
        clientId: env.CANVAS_CLIENT_ID,
        clientSecret: env.CANVAS_CLIENT_SECRET,
        fetchImpl: deps.fetchImpl,
        onTokens: async (t) => {
          await prisma.providerConnection.updateMany({
            where: { id: conn.id, userId: conn.userId },
            data: {
              accessTokenEnc: encryptSecret(t.accessToken, TOKEN_PURPOSE.access),
              ...(t.refreshToken ? { refreshTokenEnc: encryptSecret(t.refreshToken, TOKEN_PURPOSE.refresh) } : {}),
              tokenExpiresAt: t.expiresAt ?? null,
              status: "ACTIVE",
            },
          });
        },
      });
    }
    default:
      throw new Error(`Unsupported provider: ${String(conn.provider)}`);
  }
}
