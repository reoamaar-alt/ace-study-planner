import { describe, expect, it } from "vitest";
import { htmlToText, sanitizeLmsHtml } from "@/lib/sanitize";

const attacks: [name: string, html: string][] = [
  ["script tag", '<p>hi</p><script>window.__pwned=1</script>'],
  ["img onerror", '<img src="x" onerror="window.__pwned=1">'],
  ["svg onload", '<svg onload="window.__pwned=1"><circle/></svg>'],
  ["javascript: link", '<a href="javascript:window.__pwned=1">x</a>'],
  ["obfuscated javascript: link", '<a href="  JaVaScRiPt:window.__pwned=1">x</a>'],
  ["data: link", '<a href="data:text/html,<script>window.__pwned=1</script>">x</a>'],
  ["iframe", '<iframe src="https://evil.example"></iframe>'],
  ["form + input", '<form action="https://evil.example"><input name="password"></form>'],
  ["style tag", "<style>body{display:none}</style>"],
  ["inline style + expression", '<p style="background:url(javascript:alert(1))">x</p>'],
  ["event handler on allowed tag", '<p onclick="window.__pwned=1" onmouseover="window.__pwned=1">x</p>'],
  ["object/embed", '<object data="x.swf"></object><embed src="x.swf">'],
  ["meta refresh", '<meta http-equiv="refresh" content="0;url=https://evil.example">'],
  ["base tag", '<base href="https://evil.example/">'],
  ["nested script split", "<scr<script>ipt>window.__pwned=1</scr</script>ipt>"],
  ["math/mXSS", '<math><mtext><table><mglyph><style><img src=x onerror=window.__pwned=1>'],
];

describe("sanitizeLmsHtml", () => {
  it.each(attacks)("neutralizes %s", (_name, html) => {
    const out = sanitizeLmsHtml(html);
    expect(out).not.toMatch(/<script|<iframe|<svg|<form|<input|<style|<object|<embed|<meta|<base|<img|<math/i);
    expect(out).not.toMatch(/\son\w+\s*=/i);
    expect(out).not.toMatch(/javascript:|data:text/i);
    expect(out).not.toMatch(/style\s*=/i);
  });

  it("keeps useful structure", () => {
    const out = sanitizeLmsHtml("<h1>Title</h1><p>Some <strong>bold</strong> and <em>italic</em>.</p><ul><li>One</li><li>Two</li></ul>");
    expect(out).toContain("<h2>Title</h2>"); // h1 demoted
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain("<li>One</li>");
  });

  it("forces safe link attributes and keeps only http(s)/mailto", () => {
    const out = sanitizeLmsHtml('<a href="https://example.edu/a" onclick="x()" target="_self">a</a><a href="mailto:t@example.edu">m</a><a href="ftp://x">f</a>');
    expect(out).toContain('href="https://example.edu/a"');
    expect(out).toContain('rel="noopener noreferrer nofollow ugc"');
    expect(out).toContain('target="_blank"');
    expect(out).not.toContain("_self");
    expect(out).toContain("mailto:t@example.edu");
    expect(out).not.toContain("ftp:");
  });

  it("drops script CONTENT rather than showing it as text", () => {
    expect(sanitizeLmsHtml("<script>secret()</script>hello")).toBe("hello");
  });

  it("removes images entirely (no tracking pixels)", () => {
    expect(sanitizeLmsHtml('<p>a<img src="https://tracker.example/p.gif">b</p>')).toBe("<p>ab</p>");
  });

  it("caps length and still returns well-formed html", () => {
    const out = sanitizeLmsHtml(`<p>${"word ".repeat(10_000)}</p><ul><li>x</li></ul>`, 500);
    expect(out.length).toBeLessThanOrEqual(600);
    expect(out.startsWith("<p>")).toBe(true);
    expect(out.endsWith("</p>")).toBe(true);
  });

  it("handles empty input", () => {
    expect(sanitizeLmsHtml(null)).toBe("");
    expect(sanitizeLmsHtml("")).toBe("");
    expect(sanitizeLmsHtml(undefined)).toBe("");
  });

  it("is idempotent", () => {
    const once = sanitizeLmsHtml('<p onclick="x">a <a href="https://e.edu">l</a></p><script>x</script>');
    expect(sanitizeLmsHtml(once)).toBe(once);
  });
});

describe("htmlToText", () => {
  it("returns readable text with line breaks and decoded entities", () => {
    const t = htmlToText("<h3>Topics</h3><ul><li>A &amp; B</li><li>C</li></ul><script>x()</script>");
    expect(t).toBe("Topics\nA & B\nC");
  });
  it("never leaks markup or script text", () => {
    expect(htmlToText('<img src=x onerror=alert(1)><script>alert(1)</script>ok')).toBe("ok");
  });
});
