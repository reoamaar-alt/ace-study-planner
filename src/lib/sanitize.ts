import sanitizeHtml from "sanitize-html";

/**
 * All LMS-provided HTML is untrusted (any teacher, or anyone who can edit a course page, can put
 * anything in it). It is sanitized TWICE: at ingest (before storing) and at render (defence in depth).
 *
 * Policy: a small allow-list of text-structure tags; no scripts, styles, forms, iframes, SVG, event
 * handlers, inline styles, classes or IDs. Images are removed entirely (no tracking pixels, no
 * third-party loads). Links are limited to http(s)/mailto and forced to open safely.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "hr", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "strong", "b", "em", "i", "u", "sub", "sup",
    "blockquote", "code", "pre", "table", "thead", "tbody", "tr", "th", "td", "a", "span",
  ],
  allowedAttributes: { a: ["href", "title", "target", "rel"] },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesAppliedToAttributes: ["href"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  // <script>/<style> content is discarded entirely (not turned into visible text).
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "object", "embed", "template"],
  transformTags: {
    h1: "h2", // one page-level <h1> only
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...(attribs.href ? { href: attribs.href } : {}), ...(attribs.title ? { title: attribs.title } : {}), rel: "noopener noreferrer nofollow ugc", target: "_blank" },
    }),
  },
};

const RAW_LIMIT = 200_000;

export function sanitizeLmsHtml(html: string | null | undefined, maxLength = 20_000): string {
  if (!html) return "";
  let clean = sanitizeHtml(html.slice(0, RAW_LIMIT), OPTIONS);
  if (clean.length > maxLength) {
    // Truncate, then sanitize again so any tag cut in half is dropped or closed.
    clean = sanitizeHtml(clean.slice(0, maxLength), OPTIONS);
  }
  return clean.trim();
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };

export function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITIES[m] ?? m);
}

/** Plain text of (sanitized) HTML with block structure kept as line breaks. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  const withBreaks = sanitizeLmsHtml(html, RAW_LIMIT)
    .replace(/<\/(p|li|h[1-6]|tr|blockquote|pre)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(td|th)>/gi, " ");
  const stripped = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} });
  return decodeEntities(stripped)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
