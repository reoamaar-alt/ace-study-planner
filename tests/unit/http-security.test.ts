import { describe, expect, it } from "vitest";
import { isSameOrigin } from "@/server/csrf";
import { buildCsp } from "@/proxy";

describe("same-origin (CSRF defence in depth)", () => {
  it("accepts matching origin and host", () => {
    expect(isSameOrigin("https://app.example", "app.example")).toBe(true);
    expect(isSameOrigin("http://localhost:3000", "localhost:3000")).toBe(true);
    expect(isSameOrigin("https://APP.example", "app.EXAMPLE")).toBe(true);
  });
  it("rejects a different origin, port or a malformed origin", () => {
    expect(isSameOrigin("https://evil.example", "app.example")).toBe(false);
    expect(isSameOrigin("https://app.example.evil.example", "app.example")).toBe(false);
    expect(isSameOrigin("http://localhost:3001", "localhost:3000")).toBe(false);
    expect(isSameOrigin("null", "app.example")).toBe(false);
    expect(isSameOrigin("not a url", "app.example")).toBe(false);
  });
  it("rejects when a cross-site Origin is present but the host is unknown; tolerates a missing Origin (SameSite=Lax still applies)", () => {
    expect(isSameOrigin("https://app.example", null)).toBe(false);
    expect(isSameOrigin(null, "app.example")).toBe(true);
  });
});

describe("content security policy", () => {
  const csp = buildCsp("abc123", false);
  it("only allows nonce'd scripts and forbids unsafe-inline/eval in production", () => {
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toContain("unsafe-eval");
  });
  it("blocks framing, plugins, base-tag and cross-origin form posts and connections", () => {
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "connect-src 'self'", "default-src 'self'"]) expect(csp).toContain(d);
  });
  it("only relaxes eval/websockets in development", () => {
    const dev = buildCsp("n", true);
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("ws:");
  });
});
