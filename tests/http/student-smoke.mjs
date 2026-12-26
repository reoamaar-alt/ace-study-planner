/**
 * Local production-server smoke check using native HTML form posts, not a browser.
 * Run only on a disposable test database/server. No real student or LMS data.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sanitizeHtml from "sanitize-html";

const origin = new URL(process.env.ACE_SMOKE_URL ?? "http://127.0.0.1:3100");
assert.equal(origin.protocol, "http:");
assert.equal(origin.hostname, "127.0.0.1");
assert.equal(origin.pathname, "/");
assert.equal(origin.username + origin.password + origin.search + origin.hash, "");
assert.equal(process.env.ACE_SMOKE_CONFIRMED_TEST_SERVER, "1",
  "Confirm a disposable local test server with ACE_SMOKE_CONFIRMED_TEST_SERVER=1");

// Never follow redirects automatically or send cookies outside the local origin.
class LocalSession {
  cookie = "";
  async request(path, init = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin.origin);
    const headers = new Headers(init.headers);
    if (this.cookie) headers.set("Cookie", this.cookie);
    if (init.method === "POST") headers.set("Origin", origin.origin);
    const response = await fetch(url, { ...init, headers, redirect: "manual" });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      if (pair.startsWith("gp_session=")) this.cookie = pair;
    }
    return response;
  }
  async page(path) {
    const r = await this.request(path);
    assert.equal(r.status, 200, path);
    return r.text();
  }
  async postForm(path, page, match, entry) {
    // Select the rendered form, then use its hidden Server Action fields exactly
    // as a native form submission does. sanitize-html decodes HTML attributes.
    const forms = [...page.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map(m => m[0]);
    const form = forms.find(match);
    assert.ok(form, `missing form at ${path}`);
    const body = new FormData();
    sanitizeHtml(form, {
      allowedTags: ["form", "input"],
      allowedAttributes: { input: ["name", "value", "type"] },
      transformTags: {
        input(tagName, attrs) {
          if (attrs.type === "hidden" && attrs.name) body.append(attrs.name, attrs.value ?? "");
          return { tagName, attribs: attrs };
        },
      },
    });
    assert.ok([...body.keys()].some(k => k.startsWith("$ACTION_")), "missing rendered action fields");
    for (const [key, value] of Object.entries(entry)) body.set(key, value);
    return this.request(path, { method: "POST", body });
  }
}

const checkRedirect = (r, pattern) => {
  assert.equal(r.status, 303);
  assert.match(r.headers.get("location") ?? "", pattern);
};
const email = () => `smoke-${randomUUID()}@example.test`;
// Intentionally fictional, unique per run, never printed or used elsewhere.
const password = "local-test-" + randomUUID();
const a = new LocalSession();
const b = new LocalSession();
const aEmail = email(), bEmail = email();
async function signUp(session, address) {
  const html = await session.page("/sign-up");
  const r = await session.postForm("/sign-up", html, f => f.includes('name="displayName"'), {
    displayName: "Fictional smoke tester", email: address, password, studentLevel: "COLLEGE", attested13Plus: "on",
  });
  checkRedirect(r, /^\/connect/);
  assert.ok(session.cookie.startsWith("gp_session="));
  assert.ok(r.headers.getSetCookie().some(c => /httponly/i.test(c) && /samesite=lax/i.test(c)));
}
async function remove(session, address) {
  const html = await session.page("/settings");
  checkRedirect(await session.postForm("/settings", html, f => f.includes('name="confirm"'), { confirm: address }), /^\/\?deleted=1/);
}
try {
  const guest = new LocalSession();
  assert.equal((await guest.request("/api/export")).status, 401);
  const privacy = await guest.page("/privacy");
  assert.match(privacy, /Draft\. Needs legal review before launch/);
  console.log("PASS anonymous export denied; privacy notice renders");

  await signUp(a, aEmail);
  await signUp(b, bEmail);
  console.log("PASS two fictional accounts registered with HTTP-only SameSite cookies");

  const connect = await a.page("/connect");
  assert.match(connect, /Canvas isn(?:&#x27;|&apos;|')t configured/);
  const r = await a.postForm("/connect", connect, form => form.includes('name="persona"') && form.includes('value="college"'), {});
  checkRedirect(r, /^\/dashboard/);
  const dashboard = await a.page("/dashboard");
  assert.match(dashboard, /data-testid="course-card"/);
  assert.match(dashboard, /Sample University/);
  const exportResponse = await a.request("/api/export");
  assert.equal(exportResponse.status, 200);
  assert.equal(exportResponse.headers.get("cache-control"), "no-store");
  const data = await exportResponse.json();
  assert.equal(data.account.email, aEmail);
  assert.ok(data.courses.length > 0);
  assert.ok(data.courses.every(c => Array.isArray(c.assignments)));
  assert.ok(!JSON.stringify(data).match(/passwordHash|tokenHash|accessTokenEnc|refreshTokenEnc|codeVerifier/));
  const courseId = data.courses[0].id;
  console.log("PASS sample-school import, dashboard and credential-free JSON export");

  const course = await a.page(`/courses/${courseId}`);
  assert.match(course, /data-testid="estimate-grade"/);
  const plan = await a.page(`/courses/${courseId}/plan`);
  assert.match(plan, /data-testid="projected-grade"/);
  await a.page("/upcoming");
  console.log("PASS course estimate, planner and upcoming pages render on production server");

  const otherData = await (await b.request("/api/export")).json();
  assert.equal(otherData.account.email, bEmail);
  assert.equal(otherData.courses.length, 0);
  const denied = await b.request(`/courses/${courseId}`);
  // Next can return a streamed 200 not-found shell; verify no private course grade UI.
  assert.ok([200, 404].includes(denied.status));
  assert.doesNotMatch(await denied.text(), /data-testid="estimate-grade"/);
  console.log("PASS second account cannot export or view first account's course");

  const oldCookie = a.cookie;
  await remove(a, aEmail);
  a.cookie = oldCookie;
  assert.equal((await a.request("/api/export")).status, 401);
  a.cookie = "";
  console.log("PASS account deletion revokes old session");
  await remove(b, bEmail);
  b.cookie = "";
  console.log("PASS second synthetic account deleted");
} finally {
  // Best-effort cleanup on failed checks; use only a disposable database regardless.
  for (const [session, address] of [[a, aEmail], [b, bEmail]]) {
    if (session.cookie) {
      try { await remove(session, address); } catch { /* disposable test DB is the fallback */ }
    }
  }
}
