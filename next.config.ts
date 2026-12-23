import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // "sanitize-html" was removed from this list: it's a plain CommonJS package with no native
  // bindings, no dynamic requires, and no "exports" map, so Next.js bundles it correctly on its
  // own — externalizing it made Vercel's serverless function tracing fail to include it at
  // runtime ("Failed to load external module sanitize-html-...", 500 on any page that renders
  // sanitized LMS content, e.g. /dashboard). "pg" stays: it has optional native (pg-native)
  // bindings and dynamic requires for connection types, which bundlers can't statically trace —
  // it's the standard, documented reason to keep a package external, and it's demonstrably still
  // working in production (sign-in already depends on it).
  serverExternalPackages: ["pg"],
  async headers() {
    // The nonce-based Content-Security-Policy is set per-request in src/proxy.ts.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default config;
