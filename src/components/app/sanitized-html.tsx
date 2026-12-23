import { sanitizeLmsHtml } from "@/lib/sanitize";
import { cn } from "@/lib/utils";

/**
 * The ONLY place LMS-provided HTML reaches the DOM. It is sanitized at ingest AND again here, so a
 * row edited directly in the database (or an older row) still can't inject markup. The CSP
 * additionally blocks inline scripts as a last line of defence.
 */
export function SanitizedHtml({ html, className, maxLength = 40_000 }: { html: string | null | undefined; className?: string; maxLength?: number }) {
  const clean = sanitizeLmsHtml(html, maxLength);
  if (!clean) return null;
  // Safe: sanitized above (see docs/PRIVACY_SECURITY.md).
  return <div className={cn("lms-html", className)} dangerouslySetInnerHTML={{ __html: clean }} />;
}
