"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, BadgeCheck, Bot } from "lucide-react";
import { StatusBadge } from "@/components/scholarship";
import { DemoBadge } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { gsap, useGSAP } from "@/lib/motion";
import type { Status } from "@/lib/types";

type Citation = { id: number; title: string; provider: string | null; status: Status; closes_on: string | null; verification: string; source_url: string | null; is_demo: boolean };
type Reply = { answer: string; citations: Citation[]; follow_ups: string[]; mode: "llm" | "retrieval" };
type Msg = { role: "user" | "assistant"; content: string; reply?: Reply; error?: boolean };

const STARTERS = ["Which scholarships can I apply to this month?", "Any scholarships for engineering students in my region?", "What documents do I usually need?", "Which ones give a monthly allowance?"];

export default function AssistantPage() {
  const { user } = useAuth();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, busy]);
  useGSAP(() => {
    const last = list.current?.lastElementChild;
    if (!last) return;
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(last, { opacity: 0, y: 10, duration: 0.4, ease: "power3.out" });
    });
  }, { scope: list, dependencies: [msgs.length] });

  async function send(message: string) {
    message = message.trim();
    if (message.length < 2 || busy) return;
    const history = msgs.filter((m) => !m.error).slice(-10).map((m) => ({ role: m.role, content: m.content }));
    setMsgs((x) => [...x, { role: "user", content: message }]);
    setText("");
    setBusy(true);
    try {
      const r = await api<Reply>("/assistant/chat", { method: "POST", body: { message, history } });
      setMsgs((x) => [...x, { role: "assistant", content: r.answer, reply: r }]);
    } catch (e) {
      setMsgs((x) => [...x, { role: "assistant", content: (e as ApiError).message, error: true }]);
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-14rem)] max-w-3xl flex-col">
      {msgs.length === 0 ? (
        <div className="flex flex-1 flex-col justify-center py-10">
          <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-brand-700 text-white"><Bot className="size-6" /></span>
          <h1 className="text-[30px] leading-tight font-bold md:text-[38px]">Ask about scholarships</h1>
          <p className="mt-2 max-w-xl text-muted">
            Answers come only from the scholarship records we hold, with a link to each one. If we don&rsquo;t have the detail, it says so.
            {!user && " Sign in to get answers checked against your profile."}
          </p>
          <div className="mt-8 grid gap-2 sm:grid-cols-2">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} className="pressable lift rounded-2xl border border-line bg-white px-4 py-3.5 text-left text-[15px] font-medium text-ink-2 hover:text-ink">{s}</button>
            ))}
          </div>
        </div>
      ) : (
        <div ref={list} className="flex-1 space-y-6 pb-6" aria-live="polite">
          {msgs.map((m, i) => m.role === "user" ? (
            <div key={i} className="flex justify-end"><p className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-700 px-4 py-2.5 text-[15px] text-white">{m.content}</p></div>
          ) : (
            <div key={i} className="flex gap-3">
              <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-xl bg-wash text-brand-700"><Bot className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <div className={`text-[15px] leading-relaxed ${m.error ? "text-bad" : "text-ink"}`}><Markdown text={m.content} cites={m.reply?.citations ?? []} /></div>
                {!!m.reply?.citations.length && (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {m.reply.citations.map((c) => (
                      <Link key={c.id} href={`/scholarships/${c.id}`} className="lift block rounded-xl border border-line bg-white p-3">
                        <span className="flex items-center gap-1.5 text-xs text-muted"><span className="tnum font-bold">#{c.id}</span>{c.provider}</span>
                        <span className="mt-0.5 block truncate text-sm font-semibold">{c.title}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <StatusBadge status={c.status} />{c.closes_on && `Due ${fmtDate(c.closes_on, { month: "short", day: "numeric" })}`}
                          {c.verification === "VERIFIED" && <BadgeCheck className="size-3.5 text-teal-600" aria-label="Verified" />}
                          {c.is_demo && <DemoBadge />}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
                {i === msgs.length - 1 && !!m.reply?.follow_ups.length && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {m.reply.follow_ups.map((f) => <button key={f} onClick={() => send(f)} className="pressable rounded-full border border-line-2 bg-white px-3.5 py-1.5 text-sm font-medium text-ink-2 hover:text-ink">{f}</button>)}
                  </div>
                )}
                {m.reply?.mode === "llm" && <p className="mt-3 text-xs text-muted">AI answer from our records. Confirm dates and rules on the provider&rsquo;s page.</p>}
              </div>
            </div>
          ))}
          {busy && <div className="flex gap-3"><span className="grid size-8 place-items-center rounded-xl bg-wash text-brand-700"><Bot className="size-4" /></span><span className="flex items-center gap-1 pt-2">{[0, 1, 2].map((d) => <span key={d} className="size-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d * 120}ms` }} />)}</span></div>}
          <div ref={end} />
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="sticky bottom-20 md:bottom-6">
        <div className="flex items-end gap-2 rounded-2xl border border-line-2 bg-white p-2 shadow-[var(--shadow-lift)] focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100">
          <textarea aria-label="Your question" rows={1} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
            placeholder="Ask a question" className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-[15px] outline-none field-sizing-content" />
          <button type="submit" disabled={busy || text.trim().length < 2} aria-label="Send" className="pressable grid size-10 place-items-center rounded-xl bg-brand-700 text-white disabled:opacity-40"><ArrowUp className="size-5" /></button>
        </div>
      </form>
    </div>
  );
}

/** Tiny markdown subset the assistant uses: paragraphs, "- " lists, **bold**, _italic_, [#id] citations. Text only, never HTML. */
function Markdown({ text, cites }: { text: string; cites: Citation[] }) {
  const ids = new Set(cites.map((c) => c.id));
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|_[^_]+_|\[#\d+\])/g).map((p, i) => {
    if (p.startsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (/^_[^_]+_$/.test(p)) return <em key={i} className="text-muted">{p.slice(1, -1)}</em>;
    const m = p.match(/^\[#(\d+)\]$/);
    if (m) return ids.has(+m[1])
      ? <Link key={i} href={`/scholarships/${m[1]}`} className="tnum mx-0.5 rounded bg-brand-50 px-1 text-xs font-bold text-brand-700 hover:bg-brand-100">#{m[1]}</Link>
      : null; // drop citations to records we did not return
    return p;
  });
  const blocks = text.split(/\n{2,}/);
  return <>{blocks.map((b, i) => {
    const lines = b.split("\n");
    return lines.every((l) => /^\s*[-*] /.test(l))
      ? <ul key={i} className="my-2 list-disc space-y-1.5 pl-5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*] /, ""))}</li>)}</ul>
      : <p key={i} className="my-2 whitespace-pre-line">{inline(b)}</p>;
  })}</>;
}
