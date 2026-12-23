import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";

/**
 * Field-level encryption for provider tokens: AES-256-GCM with a random 96-bit IV per value and the
 * purpose string bound as additional authenticated data, so a ciphertext copied into another column
 * (or another purpose) fails to decrypt. Format: "v1.<base64(iv | tag | ciphertext)>".
 *
 * Key rotation: set the new key as TOKEN_ENCRYPTION_KEY and keep the old one as
 * TOKEN_ENCRYPTION_KEY_PREVIOUS; values decrypt with either and are re-encrypted on next write.
 */
const VERSION = "v1";

const key = (b64: string) => Buffer.from(b64, "base64");

export function encryptSecret(plain: string, purpose: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(getEnv().TOKEN_ENCRYPTION_KEY), iv);
  cipher.setAAD(Buffer.from(purpose));
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64")}`;
}

function tryDecrypt(payload: Buffer, purpose: string, keyB64: string): string | null {
  try {
    const iv = payload.subarray(0, 12);
    const tag = payload.subarray(12, 28);
    const data = payload.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key(keyB64), iv);
    decipher.setAAD(Buffer.from(purpose));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function decryptSecret(value: string, purpose: string): string {
  const [version, body] = value.split(".", 2);
  if (version !== VERSION || !body) throw new Error("Unsupported ciphertext format");
  const payload = Buffer.from(body, "base64");
  const env = getEnv();
  const result =
    tryDecrypt(payload, purpose, env.TOKEN_ENCRYPTION_KEY) ??
    (env.TOKEN_ENCRYPTION_KEY_PREVIOUS ? tryDecrypt(payload, purpose, env.TOKEN_ENCRYPTION_KEY_PREVIOUS) : null);
  if (result === null) throw new Error("Could not decrypt secret (wrong key or tampered data)");
  return result;
}

export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
