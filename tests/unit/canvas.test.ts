import { describe, expect, it, vi } from "vitest";
import { CanvasProvider } from "@/lib/lms/canvas/provider";
import { parseNextLink } from "@/lib/lms/canvas/client";
import { buildAuthorizeUrl, CANVAS_SCOPES, exchangeCode, InvalidCanvasHostError, normalizeCanvasHost, refreshAccessToken } from "@/lib/lms/canvas/oauth";
import { codeChallengeFor, generateCodeVerifier } from "@/lib/lms/canvas/pkce";
import { toGradeCourse } from "@/lib/lms/grade-adapter";
import { InfiniteCampusProvider } from "@/lib/lms/infinite-campus/provider";
import { PROVIDERS } from "@/lib/lms/registry";
import { ProviderAuthError, ProviderNotAvailableError, ProviderRateLimitError, ProviderUnavailableError } from "@/lib/lms/types";
import { computeCurrentGrade } from "@/lib/grades";

const BASE = "https://school.instructure.com";

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;
const json = (body: unknown, init: ResponseInit & { link?: string } = {}) =>
  new Response(JSON.stringify(body), { status: init.status ?? 200, headers: { "content-type": "application/json", ...(init.link ? { link: init.link } : {}) } });

function fakeCanvas(routes: Record<string, Handler | unknown>) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const h = routes[url.pathname];
    if (h === undefined) return new Response("not found", { status: 404 });
    return typeof h === "function" ? await (h as Handler)(url, init) : json(h);
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

const courses = [
  { id: 101, name: "Chemistry", course_code: "CHEM 101", workflow_state: "available", term: { name: "Fall" }, apply_assignment_group_weights: true, enrollments: [{ type: "student", computed_current_score: 91.2, computed_current_grade: "A-", computed_final_score: 70, computed_final_grade: "C-" }], syllabus_body: "<p>Syllabus</p><script>x()</script>" },
  { id: 102, name: "Art", workflow_state: "available", hide_final_grades: true, enrollments: [{ type: "student", computed_current_score: 99 }] },
  { id: 103, name: "Restricted", workflow_state: "available", access_restricted_by_date: true },
  { id: 104, name: "Old", workflow_state: "completed" },
];

const groups = [
  { id: 1, name: "Labs", position: 1, group_weight: 40, rules: { drop_lowest: 1, never_drop: [9001] } },
  { id: 2, name: "Exams", position: 2, group_weight: 60, rules: {} },
];

const assignments = [
  { id: 9001, name: "Lab 1", assignment_group_id: 1, points_possible: 20, submission_types: ["online_upload"], published: true, html_url: `${BASE}/courses/101/assignments/9001`, description: "<p>Do the lab</p>", due_at: "2030-01-05T23:59:00Z", rubric: [{ id: "_1", description: "Method", long_description: "Clear steps", points: 10, ratings: [{ description: "Full", points: 10 }, { description: "None", points: 0 }] }] },
  { id: 9002, name: "Lab 2", assignment_group_id: 1, points_possible: 20, submission_types: ["online_upload"], published: true },
  { id: 9003, name: "Midterm Exam", assignment_group_id: 2, points_possible: 100, published: true, html_url: "https://evil.example/steal", quiz_id: 77, submission_types: ["online_quiz"] },
  { id: 9004, name: "Draft (unpublished)", assignment_group_id: 2, points_possible: 10, published: false },
  { id: 9005, name: "Participation (not graded)", assignment_group_id: 2, points_possible: 5, grading_type: "not_graded", published: true },
  { id: 9006, name: "Final Exam", assignment_group_id: 2, points_possible: 100, published: true, due_at: "2030-03-01T23:59:00Z" },
];

const submissions = [
  { assignment_id: 9001, score: 18, workflow_state: "graded", graded_at: "2029-12-20T10:00:00Z", submitted_at: "2029-12-19T10:00:00Z" },
  { assignment_id: 9002, score: null, missing: true, workflow_state: "unsubmitted" },
  { assignment_id: 9003, score: 80, workflow_state: "graded", graded_at: "2030-01-10T10:00:00Z" },
  { assignment_id: 9005, excused: true, score: null },
  { assignment_id: 9006, score: null, missing: false },
];

const modules = [{ id: 5, name: "Unit 1", position: 1, items: [{ id: 50, title: "Reading page", type: "Page", html_url: `${BASE}/courses/101/pages/reading` }, { id: 51, title: "Lab 1", type: "Assignment", content_id: 9001 }, { id: 52, title: "Midterm", type: "Quiz", content_id: 77 }, { id: 53, title: "Header", type: "SubHeader" }, { id: 54, title: "Off-site", type: "ExternalUrl", html_url: "https://elsewhere.example/x" }] }];

function routes() {
  return {
    "/api/v1/courses": courses,
    "/api/v1/courses/101/assignment_groups": groups,
    "/api/v1/courses/101/assignments": assignments,
    "/api/v1/courses/101/students/submissions": submissions,
    "/api/v1/courses/101/modules": modules,
    "/api/v1/users/self/profile": { id: 42, name: "Test Student" },
  };
}

const make = (r: Record<string, Handler | unknown>, extra: Partial<ConstructorParameters<typeof CanvasProvider>[0]> = {}) => {
  const f = fakeCanvas(r);
  return { ...f, provider: new CanvasProvider({ baseUrl: BASE, accessToken: "tok_live_1234567890", fetchImpl: f.impl, ...extra }) };
};

describe("CanvasProvider mapping", () => {
  it("maps courses, hides withheld grades and skips restricted/concluded courses", async () => {
    const { provider } = make(routes());
    const cs = await provider.getCourses();
    expect(cs.map((c) => c.name)).toEqual(["Chemistry", "Art"]);
    const chem = cs[0]!;
    expect(chem).toMatchObject({ externalId: "101", code: "CHEM 101", term: "Fall", scheme: "weighted" });
    expect(chem.official).toEqual({ currentScore: 91.2, currentGrade: "A-", finalScore: 70, finalGrade: "C-" });
    expect(cs[1]!.official).toBeNull(); // hide_final_grades
    expect(cs[1]!.scheme).toBe("points");
  });

  it("maps assignment groups with weights and drop rules", async () => {
    const { provider } = make(routes());
    await provider.getCourses();
    const g = await provider.getAssignmentGroups("101");
    expect(g[0]).toMatchObject({ externalId: "1", name: "Labs", weight: 40, dropLowest: 1, dropHighest: 0, neverDropExternalIds: ["9001"] });
    expect(g[1]).toMatchObject({ weight: 60, dropLowest: 0 });
  });

  it("nulls weights in a points-based course", async () => {
    const { provider } = make({ ...routes(), "/api/v1/courses": [{ ...courses[0], apply_assignment_group_weights: false }] });
    await provider.getCourses();
    expect((await provider.getAssignmentGroups("101")).every((g) => g.weight === null)).toBe(true);
  });

  it("maps assignments: skips unpublished, omits not-graded, keeps rubrics, links modules, drops off-host URLs", async () => {
    const { provider } = make(routes());
    await provider.getCourses();
    const a = await provider.getAssignments("101");
    expect(a.map((x) => x.name)).not.toContain("Draft (unpublished)");
    expect(a.find((x) => x.name.startsWith("Participation"))?.omitFromFinal).toBe(true);
    const lab1 = a.find((x) => x.externalId === "9001")!;
    expect(lab1.rubric?.[0]).toMatchObject({ description: "Method", points: 10 });
    expect(lab1.externalUrl).toBe(`${BASE}/courses/101/assignments/9001`);
    expect(lab1.moduleExternalId).toBe("5");
    const midterm = a.find((x) => x.externalId === "9003")!;
    expect(midterm.externalUrl).toBeNull(); // evil.example link dropped
    expect(midterm.kind).toBe("test");
    expect(midterm.moduleExternalId).toBe("5"); // via quiz id 77
    expect(a.find((x) => x.externalId === "9006")?.kind).toBe("final-exam");
  });

  it("maps submissions: recorded score beats 'missing', excused stays excused", async () => {
    const { provider } = make(routes());
    const s = await provider.getSubmissions("101");
    expect(s.find((x) => x.assignmentExternalId === "9002")).toMatchObject({ score: null, missing: true });
    expect(s.find((x) => x.assignmentExternalId === "9005")?.excused).toBe(true);
    expect(s.find((x) => x.assignmentExternalId === "9001")).toMatchObject({ score: 18, missing: false });
    const withBoth = make({ ...routes(), "/api/v1/courses/101/students/submissions": [{ assignment_id: 1, score: 5, missing: true }] });
    expect((await withBoth.provider.getSubmissions("101"))[0]?.missing).toBe(false);
  });

  it("maps modules by title only and links quiz items to their assignment", async () => {
    const { provider } = make(routes());
    await provider.getCourses();
    const m = await provider.getModules("101");
    expect(m[0]!.items.map((i) => [i.title, i.type])).toEqual([["Reading page", "page"], ["Lab 1", "assignment"], ["Midterm", "quiz"], ["Header", "subheader"], ["Off-site", "external-url"]]);
    expect(m[0]!.items[1]!.assignmentExternalId).toBe("9001");
    expect(m[0]!.items[2]!.assignmentExternalId).toBe("9003");
    expect(m[0]!.items[0]!.url).toBe(`${BASE}/courses/101/pages/reading`);
    expect(m[0]!.items[4]!.url).toBeNull();
    expect(JSON.stringify(m)).not.toMatch(/body|content":/);
  });

  it("returns the raw syllabus (sanitized later at ingest) and current user", async () => {
    const { provider } = make(routes());
    await provider.getCourses();
    expect((await provider.getSyllabus("101"))?.html).toContain("Syllabus");
    expect(await provider.getSyllabus("102")).toBeNull();
    expect(await provider.getCurrentUser()).toMatchObject({ externalId: "42", displayName: "Test Student" });
  });

  it("treats disabled modules and hidden groups as empty, not as failures", async () => {
    const { provider } = make({ ...routes(), "/api/v1/courses/101/modules": () => json({ errors: [] }, { status: 403 }), "/api/v1/courses/101/assignment_groups": () => json({}, { status: 404 }) });
    await provider.getCourses();
    expect(await provider.getModules("101")).toEqual([]);
    expect(await provider.getAssignmentGroups("101")).toEqual([]);
  });

  it("feeds the grade engine end to end", async () => {
    const { provider } = make(routes());
    const course = (await provider.getCourses())[0]!;
    const gc = toGradeCourse(course, await provider.getAssignmentGroups("101"), await provider.getAssignments("101"), await provider.getSubmissions("101"));
    const r = computeCurrentGrade(gc);
    // Labs: 18/20 + missing 0/20 with drop-lowest 1 (never-drop Lab 1) → drops Lab 2 → 90%; Exams: 80/100.
    expect(r.groups.find((g) => g.name === "Labs")?.percent).toBe(90);
    expect(r.percent).toBe(84); // (90×40 + 80×60) / 100
    expect(r.warnings.find((w) => w.severity === "critical")).toBeUndefined();
  });

  it("flags hidden group data so the engine warns instead of guessing", async () => {
    const { provider } = make({ ...routes(), "/api/v1/courses/101/assignment_groups": () => json({}, { status: 403 }) });
    const course = (await provider.getCourses())[0]!;
    const gc = toGradeCourse(course, await provider.getAssignmentGroups("101"), await provider.getAssignments("101"), await provider.getSubmissions("101"));
    expect(gc.dataFlags).toContain("groups-unavailable");
    expect(computeCurrentGrade(gc).confidence).toBe("low");
  });
});

describe("CanvasClient safety", () => {
  it("follows pagination across pages", async () => {
    const { provider, calls } = make({
      ...routes(),
      "/api/v1/courses/101/students/submissions": (url: URL) =>
        url.searchParams.get("page") === "2" ? json([{ assignment_id: 2, score: 1 }]) : json([{ assignment_id: 1, score: 1 }], { link: `<${BASE}/api/v1/courses/101/students/submissions?page=2&per_page=100>; rel="next"` }),
    });
    const s = await provider.getSubmissions("101");
    expect(s.map((x) => x.assignmentExternalId)).toEqual(["1", "2"]);
    expect(calls.filter((c) => c.url.pathname.endsWith("/submissions"))).toHaveLength(2);
  });

  it("refuses a pagination link pointing at another host (token exfiltration)", async () => {
    const { provider, calls } = make({ ...routes(), "/api/v1/courses/101/students/submissions": () => json([], { link: '<https://evil.example/steal?page=2>; rel="next"' }) });
    await expect(provider.getSubmissions("101")).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(calls.every((c) => c.url.origin === BASE)).toBe(true);
  });

  it("sends the bearer token only to the Canvas origin and never in the URL", async () => {
    const { provider, calls } = make(routes());
    await provider.getCourses();
    await provider.getAssignments("101");
    for (const c of calls) {
      expect(c.url.origin).toBe(BASE);
      expect(c.url.toString()).not.toContain("tok_live");
      expect((c.init.headers as Record<string, string>).Authorization).toBe("Bearer tok_live_1234567890");
      expect(c.init.redirect).toBe("manual");
    }
  });

  it("does not follow redirects", async () => {
    const { provider } = make({ ...routes(), "/api/v1/users/self/profile": () => new Response(null, { status: 302, headers: { location: "https://evil.example" } }) });
    await expect(provider.getCurrentUser()).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it("refreshes an expired token once, persists it, and retries", async () => {
    const onTokens = vi.fn(async () => {});
    let hits = 0;
    const { provider, calls } = make(
      {
        ...routes(),
        "/api/v1/users/self/profile": (_u: URL, init: RequestInit) => {
          hits++;
          return (init.headers as Record<string, string>).Authorization === "Bearer new_access_token_123" ? json({ id: 1, name: "Ok" }) : json({}, { status: 401 });
        },
        "/login/oauth2/token": () => json({ access_token: "new_access_token_123", expires_in: 3600 }),
      },
      { refreshToken: "refresh_token_123456", clientId: "cid", clientSecret: "secret", onTokens },
    );
    expect((await provider.getCurrentUser()).displayName).toBe("Ok");
    expect(hits).toBe(2);
    expect(onTokens).toHaveBeenCalledTimes(1);
    expect(calls.some((c) => c.url.pathname === "/login/oauth2/token" && c.init.method === "POST")).toBe(true);
  });

  it("asks the student to reconnect when the token is rejected and can't be refreshed", async () => {
    const { provider } = make({ ...routes(), "/api/v1/users/self/profile": () => json({}, { status: 401 }) });
    await expect(provider.getCurrentUser()).rejects.toBeInstanceOf(ProviderAuthError);
  });

  it("maps Canvas rate limiting to a friendly error", async () => {
    const limited = make({ ...routes(), "/api/v1/courses": () => new Response("403 Forbidden (Rate Limit Exceeded)", { status: 403 }) });
    await expect(limited.provider.getCourses()).rejects.toBeInstanceOf(ProviderRateLimitError);
    const tooMany = make({ ...routes(), "/api/v1/courses": () => json({}, { status: 429 }) });
    await expect(tooMany.provider.getCourses()).rejects.toBeInstanceOf(ProviderRateLimitError);
  });

  it("retries a transient 5xx once and then reports unavailability", async () => {
    let n = 0;
    const flaky = make({ ...routes(), "/api/v1/users/self/profile": () => (++n === 1 ? json({}, { status: 503 }) : json({ id: 1, name: "Ok" })) });
    expect((await flaky.provider.getCurrentUser()).displayName).toBe("Ok");
    const down = make({ ...routes(), "/api/v1/users/self/profile": () => json({}, { status: 500 }) });
    await expect(down.provider.getCurrentUser()).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it("rejects malformed list responses", async () => {
    const { provider } = make({ ...routes(), "/api/v1/courses": { not: "a list" } });
    await expect(provider.getCourses()).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it("revokes the token at Canvas on request (best effort)", async () => {
    const del = vi.fn(() => json({}));
    const { provider } = make({ ...routes(), "/login/oauth2/token": del });
    await provider.revoke();
    expect(del).toHaveBeenCalledTimes(1);
  });

  it("parses Link headers and only accepts same-origin rel=next", () => {
    const base = new URL(BASE);
    expect(parseNextLink(`<${BASE}/a?page=2>; rel="next", <${BASE}/a?page=9>; rel="last"`, base)?.searchParams.get("page")).toBe("2");
    expect(parseNextLink(`<${BASE}/a?page=1>; rel="prev"`, base)).toBeNull();
    expect(parseNextLink(null, base)).toBeNull();
    expect(() => parseNextLink('<https://evil.example/x>; rel="next"', base)).toThrow();
  });
});

describe("Canvas OAuth helpers", () => {
  it("normalizes safe Canvas hosts", () => {
    expect(normalizeCanvasHost("MySchool.instructure.com")).toBe("https://myschool.instructure.com");
    expect(normalizeCanvasHost("https://myschool.instructure.com/login/canvas?x=1")).toBe("https://myschool.instructure.com");
    expect(normalizeCanvasHost("canvas.school.edu", ["canvas.school.edu"])).toBe("https://canvas.school.edu");
  });

  it.each([
    "", "http://myschool.instructure.com", "https://user:pw@myschool.instructure.com", "https://myschool.instructure.com:8443",
    "https://127.0.0.1", "https://localhost", "https://169.254.169.254", "https://evil.example", "https://myschool.instructure.com.evil.example",
    "not a url", "javascript:alert(1)", "https://instructure.com.evil.example",
  ])("rejects unsafe or non-Canvas host %j", (input) => {
    expect(() => normalizeCanvasHost(input)).toThrow(InvalidCanvasHostError);
  });

  it("enforces an explicit allow-list when configured", () => {
    expect(() => normalizeCanvasHost("other.instructure.com", ["school.instructure.com"])).toThrow(InvalidCanvasHostError);
  });

  describe("single-host lock (CANVAS_ALLOWED_HOSTS=exampledistrict.instructure.com)", () => {
    const LOCKED_HOSTS = ["exampledistrict.instructure.com"];

    it("accepts only the configured Canvas host", () => {
      expect(normalizeCanvasHost("exampledistrict.instructure.com", LOCKED_HOSTS)).toBe("https://exampledistrict.instructure.com");
      expect(normalizeCanvasHost("EXAMPLEDISTRICT.INSTRUCTURE.COM", LOCKED_HOSTS)).toBe("https://exampledistrict.instructure.com"); // case-insensitive
      expect(normalizeCanvasHost("https://exampledistrict.instructure.com/login/canvas", LOCKED_HOSTS)).toBe("https://exampledistrict.instructure.com"); // path stripped
    });

    it.each([
      "otherschool.instructure.com",
      "canvas.instructure.com",
      "instructure.com",
      "exampledistrict.instructure.com.evil.example",
      "evil.example",
    ])("rejects every other Canvas (or non-Canvas) host, even though it would otherwise be a valid *.instructure.com address: %j", (host) => {
      expect(() => normalizeCanvasHost(host, LOCKED_HOSTS)).toThrow(InvalidCanvasHostError);
    });

    it("still rejects unsafe hosts that would be rejected regardless of any allow-list", () => {
      for (const host of ["https://user:pw@exampledistrict.instructure.com", "https://exampledistrict.instructure.com:8443", "javascript:alert(1)", ""]) {
        expect(() => normalizeCanvasHost(host, LOCKED_HOSTS)).toThrow(InvalidCanvasHostError);
      }
    });
  });

  it("builds the authorization URL with state and read-only scopes", () => {
    const u = new URL(buildAuthorizeUrl({ baseUrl: BASE, clientId: "cid", redirectUri: "https://app.example/api/connect/canvas/callback", state: "st4te" }));
    expect(u.origin + u.pathname).toBe(`${BASE}/login/oauth2/auth`);
    expect(u.searchParams.get("response_type")).toBe("code");
    expect(u.searchParams.get("state")).toBe("st4te");
    expect(u.searchParams.get("scope")).toBe(CANVAS_SCOPES.join(" "));
    expect([...CANVAS_SCOPES].every((s) => s.startsWith("url:GET|"))).toBe(true); // read-only
  });

  it("exchanges a code and validates the token response", async () => {
    const f = fakeCanvas({ "/login/oauth2/token": () => json({ access_token: "access_token_abc", refresh_token: "refresh_token_abc", expires_in: 3600, user: { id: 7, name: "S" } }) });
    const t = await exchangeCode({ baseUrl: BASE, clientId: "c", clientSecret: "s", redirectUri: "https://app/cb", code: "code", fetchImpl: f.impl, now: new Date("2030-01-01T00:00:00Z") });
    expect(t).toMatchObject({ accessToken: "access_token_abc", refreshToken: "refresh_token_abc", externalUserId: "7" });
    expect(t.expiresAt?.toISOString()).toBe("2030-01-01T01:00:00.000Z");
    const body = String(f.calls[0]!.init.body);
    expect(body).toContain("grant_type=authorization_code");
  });

  it("rejects bad codes and malformed token responses", async () => {
    const bad = fakeCanvas({ "/login/oauth2/token": () => json({ error: "invalid_grant" }, { status: 400 }) });
    await expect(exchangeCode({ baseUrl: BASE, clientId: "c", clientSecret: "s", redirectUri: "u", code: "x", fetchImpl: bad.impl })).rejects.toBeInstanceOf(ProviderAuthError);
    const weird = fakeCanvas({ "/login/oauth2/token": () => json({ access_token: 5 }) });
    await expect(exchangeCode({ baseUrl: BASE, clientId: "c", clientSecret: "s", redirectUri: "u", code: "x", fetchImpl: weird.impl })).rejects.toBeInstanceOf(ProviderUnavailableError);
  });

  it("keeps the refresh token when Canvas omits it on refresh", async () => {
    const f = fakeCanvas({ "/login/oauth2/token": () => json({ access_token: "access_token_new", expires_in: 60 }) });
    const t = await refreshAccessToken({ baseUrl: BASE, clientId: "c", clientSecret: "s", refreshToken: "old_refresh_token", fetchImpl: f.impl });
    expect(t.refreshToken).toBe("old_refresh_token");
  });

  it("derives a deterministic S256 code_challenge from a verifier, base64url-encoded", () => {
    const verifier = generateCodeVerifier();
    expect(verifier.length).toBeGreaterThan(20);
    expect(verifier).not.toMatch(/[+/=]/);
    expect(codeChallengeFor(verifier)).toBe(codeChallengeFor(verifier)); // deterministic
    expect(generateCodeVerifier()).not.toBe(generateCodeVerifier()); // but random per call
  });

  it("includes the PKCE code_challenge in the authorization URL when provided, and omits it otherwise", () => {
    const verifier = generateCodeVerifier();
    const challenge = codeChallengeFor(verifier);
    const withPkce = new URL(buildAuthorizeUrl({ baseUrl: BASE, clientId: "cid", redirectUri: "https://app.example/cb", state: "st4te", codeChallenge: challenge }));
    expect(withPkce.searchParams.get("code_challenge")).toBe(challenge);
    expect(withPkce.searchParams.get("code_challenge_method")).toBe("S256");
    const without = new URL(buildAuthorizeUrl({ baseUrl: BASE, clientId: "cid", redirectUri: "https://app.example/cb", state: "st4te" }));
    expect(without.searchParams.has("code_challenge")).toBe(false);
  });

  it("sends the code_verifier in the token exchange body when provided", async () => {
    const f = fakeCanvas({ "/login/oauth2/token": () => json({ access_token: "access_token_abc", expires_in: 3600 }) });
    await exchangeCode({ baseUrl: BASE, clientId: "c", clientSecret: "s", redirectUri: "https://app/cb", code: "code", codeVerifier: "verifier_value_123", fetchImpl: f.impl });
    expect(String(f.calls[0]!.init.body)).toContain("code_verifier=verifier_value_123");
    const f2 = fakeCanvas({ "/login/oauth2/token": () => json({ access_token: "access_token_abc", expires_in: 3600 }) });
    await exchangeCode({ baseUrl: BASE, clientId: "c", clientSecret: "s", redirectUri: "https://app/cb", code: "code", fetchImpl: f2.impl });
    expect(String(f2.calls[0]!.init.body)).not.toContain("code_verifier");
  });
});

describe("Infinite Campus placeholder", () => {
  it("is registered as coming soon and requires official access", () => {
    const d = PROVIDERS.find((p) => p.id === "infinite-campus")!;
    expect(d.status).toBe("coming-soon");
    expect(d.summary).toMatch(/not aware of a universal/i);
    expect(d.summary).toMatch(/never enter a school password/i);
  });

  it("throws on every data method instead of pretending to work", async () => {
    const p = new InfiniteCampusProvider();
    await expect(p.authorize()).rejects.toBeInstanceOf(ProviderNotAvailableError);
    await expect(p.getCourses()).rejects.toBeInstanceOf(ProviderNotAvailableError);
    await expect(p.getAssignments()).rejects.toBeInstanceOf(ProviderNotAvailableError);
    await expect(p.revoke()).resolves.toBeUndefined();
  });
});
