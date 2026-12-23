import { Fragment } from "react";
import { BookText } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/**
 * Renders AI-generated text safely: it is ALREADY stripped of HTML by sanitizeAiMarkdown on the
 * server, but this still never uses dangerouslySetInnerHTML. Formatting is a tiny hand-rolled
 * subset (paragraphs, **bold**, "- " bullet lines) — not a full markdown parser, on purpose.
 */

function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
        if (part.startsWith("*") && part.endsWith("*")) return <em key={i}>{part.slice(1, -1)}</em>;
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

export function MessageContent({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: { type: "p" | "ul"; lines: string[] }[] = [];
  for (const line of lines) {
    const isBullet = /^\s*[-*]\s+/.test(line);
    const last = blocks[blocks.length - 1];
    if (line.trim() === "") {
      blocks.push({ type: "p", lines: [] });
      continue;
    }
    if (isBullet) {
      if (last?.type === "ul") last.lines.push(line.replace(/^\s*[-*]\s+/, ""));
      else blocks.push({ type: "ul", lines: [line.replace(/^\s*[-*]\s+/, "")] });
    } else {
      if (last?.type === "p" && last.lines.length > 0) last.lines.push(line);
      else blocks.push({ type: "p", lines: [line] });
    }
  }

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {blocks
        .filter((b) => b.lines.length > 0)
        .map((b, i) =>
          b.type === "ul" ? (
            <ul key={i} className="list-disc space-y-0.5 pl-5">
              {b.lines.map((l, j) => (
                <li key={j}>
                  <InlineText text={l} />
                </li>
              ))}
            </ul>
          ) : (
            <p key={i} className="whitespace-pre-wrap">
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 ? <br /> : null}
                  <InlineText text={l} />
                </Fragment>
              ))}
            </p>
          ),
        )}
    </div>
  );
}

export function CitationPills({ citations }: { citations: { kind: string; label: string }[] }) {
  if (citations.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5" data-testid="citations">
      <BookText className="size-3.5 text-muted-foreground" aria-hidden />
      {citations.map((c, i) => (
        <Badge key={i} variant="outline" className="text-[11px]" title={`From: ${c.label}`}>
          {c.label}
        </Badge>
      ))}
    </div>
  );
}
