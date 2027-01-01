"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Loader2, Send, Trash2 } from "lucide-react";
import { deleteAskAceConversationAction, loadAskAceConversationAction, sendAskAceMessageAction, type ChatContextInput } from "@/app/(app)/ai-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CitationPills, MessageContent } from "./message-content";

interface ChatMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  isMock?: boolean;
  guidedRedirect: boolean;
  citations: { kind: string; label: string }[];
}

const QUICK_ACTIONS = [
  "Explain this assignment",
  "What should I learn first?",
  "Give me a hint",
  "Show the relevant formula",
  "Walk me through a similar example",
  "Check my reasoning",
  "Quiz me on this",
  "Make flashcards",
  "Build a study plan",
];

/** The "Ask Ace" chat panel: global, course-scoped, or assignment-scoped depending on `context`. */
export function AskAceChat({ context, blurb }: { context: ChatContextInput; blurb: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, startSend] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nextLocalId = useRef(0);

  useEffect(() => {
    let cancelled = false;
    loadAskAceConversationAction(context).then((conv) => {
      if (cancelled) return;
      if (conv) {
        setConversationId(conv.id);
        setMessages(
          conv.messages
            .filter((m): m is typeof m & { role: "USER" | "ASSISTANT" } => m.role !== "SYSTEM")
            .map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              isMock: m.provider === "MOCK",
              guidedRedirect: m.guidedRedirect,
              citations: m.citations.map((c) => ({ kind: c.kind, label: c.label })),
            })),
        );
      }
      setLoading(false);
    }).catch(() => {
      if (!cancelled) {
        setError("Could not load chat. Check your connection and reopen Ask Ace.");
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.scope, context.courseId, context.assignmentId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, sending]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending || loading) return;
    setError(null);
    setInput("");
    const localId = `local-${nextLocalId.current++}`;
    setMessages((m) => [...m, { id: localId, role: "USER", content: trimmed, guidedRedirect: false, citations: [] }]);
    startSend(async () => {
      try {
        const r = await sendAskAceMessageAction({ ...context, conversationId, message: trimmed });
        if (r.conversationId) setConversationId(r.conversationId);
        if (r.ok && r.reply) {
          setMessages((m) => [
            ...m,
            { id: `${localId}-reply`, role: "ASSISTANT", content: r.reply!.content, isMock: r.reply!.isMock, guidedRedirect: r.reply!.guidedRedirect, citations: r.reply!.citations },
          ]);
        } else {
          setError(r.error ?? "Something went wrong. Try again.");
          if (!r.conversationId) {
            setMessages((m) => m.filter((x) => x.id !== localId));
            setInput((draft) => draft || trimmed);
          }
        }
      } catch {
        // Transport failure: the server may or may not have accepted the message.
        setMessages((m) => m.filter((x) => x.id !== localId));
        setInput((draft) => draft || trimmed);
        setError("Could not confirm delivery. Your draft is still here. Check your connection; retrying may send the same message twice.");
      }
    });
  }

  function clearChat() {
    if (!conversationId) return;
    startSend(async () => {
      try {
        const result = await deleteAskAceConversationAction(conversationId);
        if (!result.ok) { setError("Could not clear chat. Reopen Ask Ace and try again."); return; }
        setMessages([]);
        setConversationId(undefined);
        setError(null);
      } catch {
        setError("Could not confirm chat deletion. Check your connection and reopen Ask Ace.");
      }
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{blurb}</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_ACTIONS.map((a) => (
                <button key={a} type="button" onClick={() => send(a)} className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted" data-testid="quick-action">
                  {a}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex justify-end">
              <button type="button" onClick={clearChat} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" data-testid="clear-chat">
                <Trash2 className="size-3" aria-hidden /> Clear chat
              </button>
            </div>
            {messages.map((m) => (
              <div key={m.id} className={m.role === "USER" ? "flex justify-end" : "flex justify-start"} data-testid="chat-message" data-role={m.role}>
                <div
                  className={
                    m.role === "USER"
                      ? "max-w-[85%] min-w-0 [overflow-wrap:anywhere] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground"
                      : `max-w-[90%] min-w-0 [overflow-wrap:anywhere] rounded-2xl rounded-bl-sm border px-3 py-2 ${m.guidedRedirect ? "border-warning/50 bg-warning-soft/40" : "bg-card"}`
                  }
                >
                  {m.role === "USER" ? (
                    <p className="text-sm whitespace-pre-wrap">{m.content}</p>
                  ) : (
                    <>
                      <MessageContent text={m.content} />
                      <CitationPills citations={m.citations} />
                      {m.guidedRedirect || m.isMock ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {m.guidedRedirect ? (
                            <Badge variant="warning" className="text-[11px]">
                              Guided learning
                            </Badge>
                          ) : null}
                          {m.isMock ? (
                            <Badge variant="muted" className="text-[11px]" data-testid="demo-ai-badge">
                              Demo AI
                            </Badge>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
        {sending ? (
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground" data-testid="chat-pending">
            <Loader2 className="size-3.5 animate-spin" aria-hidden /> Ace is thinking…
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <form
        className="flex items-end gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          value={input}
          readOnly={sending}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder="Ask Ace…"
          rows={1}
          maxLength={4000}
          className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-md border bg-background px-3 py-2 text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label="Message Ace"
        />
        <Button type="submit" size="icon" className="size-11" disabled={loading || sending || !input.trim()} aria-label="Send">
          <Send aria-hidden />
        </Button>
      </form>
    </div>
  );
}
