"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, Bot, Info, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { StatusBadge } from "@/components/scholarship";
import { DemoBadge } from "@/components/ui";
import { ApiError, api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { LEVEL, fmtDate } from "@/lib/format";
import { gsap, useGSAP } from "@/lib/motion";
import type { Profile, Status } from "@/lib/types";

type Citation = { id: number; title: string; provider: string | null; status: Status; closes_on: string | null; verification: string; source_url: string | null; is_demo: boolean };
type Reply = { answer: string; citations: Citation[]; follow_ups: string[]; mode: "llm" | "retrieval" };
type Msg = { role: "user" | "assistant"; content: string; reply?: Reply; error?: boolean };

const STARTERS = ["What scholarships can I apply for?", "Find scholarships available in Laguna", "Scholarships for Computer Science students", "Which ones give a monthly allowance?", "What documents should I prepare?", "Which scholarships close this month?"];

export default function AssistantPage() {
  const { user } = useAuth();
  const { data: profile } = useApi<Profile>(user ? "/me/profile" : null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // A question passed in the URL (?q=) is asked once on arrival.
  const asked = useRef(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q && !asked.current) { asked.current = true; window.history.replaceState(null, "", "/assistant"); void send(q); }
  });
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, busy]);
  useGSAP(() => {
    const last = list.current?.lastElementChild;
    if (!last) return;
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(last, { opacity: 0, y: 10, duration: 0.32, ease: "power3.out" });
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

  const last = [...msgs].reverse().find((m) => m.reply)?.reply;
  const cites = [...msgs].reverse().find((m) => m.reply?.citations.length)?.reply?.citations ?? [];
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="mx-auto flex min-h-[calc(100dvh-12rem)] w-full max-w-[740px] min-w-0 flex-col">
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <p className="eyebrow text-muted">AI assistant</p>
            <h1 className="mt-1 text-[26px] leading-tight">Ask about scholarships</h1>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] text-ink-2 sm:inline-flex"><ShieldCheck className="size-3.5 text-brand-700" />Answers only from records on file</span>
        </div>

        {last?.mode === "retrieval" && (
          <div role="status" className="mb-4 flex gap-2.5 rounded-md border border-info-line bg-info-bg p-3 text-[13.5px] text-info">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p><strong className="font-semibold">Search-only mode.</strong> The AI writer is unavailable, so these answers are matching records from our index, not a written reply.</p>
          </div>
        )}

        {msgs.length === 0 ? (
          <div className="flex flex-1 flex-col justify-center py-6">
            <span className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700"><Bot className="size-6" /></span>
            <h2 className="mt-5 text-[28px] leading-tight md:text-[34px]">What do you want to know?</h2>
            <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-ink-2">
              Answers cite the scholarship records they come from. If a detail isn&rsquo;t on file, the assistant says so.
              {!user && " Sign in to get answers checked against your profile."}
            </p>
            <div className="mt-7 grid gap-2 sm:grid-cols-2">
              {STARTERS.map((q) => (
                <button key={q} onClick={() => send(q)} className="lift-card group flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 text-left text-[14.5px] text-ink">
                  {q}<ArrowRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div ref={list} className="flex-1 space-y-6 pb-8" aria-live="polite">
            {msgs.map((m, i) => m.role === "user" ? (
              <div key={i} className="flex justify-end">
                <p className="max-w-[85%] rounded-xl rounded-br-sm bg-brand-700 px-4 py-2.5 text-[15px] text-canvas">{m.content}</p>
              </div>
            ) : (
              <div key={i} className="flex gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700"><Sparkles className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className={`text-[15.5px] leading-[1.7] ${m.error ? "text-bad" : "text-ink"}`}><Markdown text={m.content} cites={m.reply?.citations ?? []} /></div>
                  {!!m.reply?.citations.length && (
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      {m.reply.citations.slice(0, 4).map((c, n) => <Dossier key={c.id} c={c} n={n + 1} />)}
                    </div>
                  )}
                  {!!m.reply?.citations.length && (
                    <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 font-mono text-[11.5px] text-muted">
                      {m.reply.citations.map((c, n) => <li key={c.id}><Link href={`/scholarships/${c.id}`} className="hover:text-brand-700 hover:underline">[{n + 1}] {c.title}</Link></li>)}
                    </ol>
                  )}
                  {i === msgs.length - 1 && !!m.reply?.follow_ups.length && (
                    <div className="mt-4 flex flex-wrap gap-2 xl:hidden">
                      {m.reply.follow_ups.map((f) => <FollowUp key={f} q={f} onClick={() => send(f)} />)}
                    </div>
                  )}
                  {m.reply?.mode === "llm" && <p className="mt-2 font-mono text-[11px] text-muted">AI-written from our records · confirm dates and rules on the provider&rsquo;s page</p>}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex gap-3" role="status">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700"><Sparkles className="size-4" /></span>
                <div className="flex-1 pt-1">
                  <p className="text-[14px] text-muted">Reading the records on file…</p>
                  <div className="mt-2 h-0.5 w-48 overflow-hidden rounded-full bg-line"><div className="h-full w-1/3 animate-[desk_1.4s_var(--ease-in-out-quart)_infinite] bg-brand-700" /></div>
                </div>
              </div>
            )}
            <div ref={end} />
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="sticky bottom-20 bg-canvas/95 pt-2 pb-2 backdrop-blur lg:bottom-0 lg:pb-4">
          <div className="flex items-end gap-2 rounded-xl border border-line-2 bg-surface p-2 shadow-[var(--shadow-card)] focus-within:border-brand-700 focus-within:ring-4 focus-within:ring-brand-50">
            <textarea aria-label="Your question" rows={1} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
              placeholder="Ask about deadlines, requirements, or what fits you…" className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-muted" />
            <button type="submit" disabled={busy || text.trim().length < 2} aria-label="Send" className="pressable grid size-10 place-items-center rounded-sm bg-brand-700 text-canvas hover:bg-brand-900 disabled:opacity-30"><ArrowUp className="size-5" /></button>
          </div>
        </form>
      </div>

      {/* Context shelf */}
      <aside className="hidden xl:block" aria-label="Context">
        <div className="sticky top-6 space-y-4">
          <Shelf title="Your profile">
            {!user ? <p className="text-[13.5px] text-ink-2"><Link href="/login?next=/assistant" className="font-semibold text-brand-700 hover:underline">Sign in</Link> so answers check your eligibility.</p>
              : !profile ? <div className="skeleton h-16 rounded-md" />
              : <dl className="space-y-1.5 text-[13.5px]">
                  <div className="flex items-center gap-2 font-semibold"><UserRound className="size-4 text-muted" />{profile.fullName}</div>
                  <Snap k="Level">{profile.educationLevel ? LEVEL[profile.educationLevel] ?? profile.educationLevel : null}</Snap>
                  <Snap k="Course">{profile.course ?? profile.degreeProgram}</Snap>
                  <Snap k="Location">{[profile.municipality, profile.province].filter(Boolean).join(", ") || null}</Snap>
                  <Snap k="GWA">{profile.gwa != null ? <span className="font-mono">{profile.gwa}</span> : null}</Snap>
                  <Link href="/settings" className="mt-2 inline-block text-[13px] font-semibold text-brand-700 hover:underline">Edit profile</Link>
                </dl>}
          </Shelf>
          <Shelf title="Cited programs">
            {cites.length ? <ul className="-my-1 divide-y divide-line">{cites.map((c, n) => (
              <li key={c.id}><Link href={`/scholarships/${c.id}`} className="group block py-2.5">
                <span className="font-mono text-[11px] text-muted">[{n + 1}] {c.provider}</span>
                <span className="block text-[14px] leading-snug font-medium group-hover:text-brand-700">{c.title}</span>
              </Link></li>
            ))}</ul> : <p className="text-[13.5px] text-muted">Records an answer relies on appear here.</p>}
          </Shelf>
          {!!last?.follow_ups.length && (
            <Shelf title="Ask next">
              <div className="flex flex-col items-start gap-2">{last.follow_ups.map((f) => <FollowUp key={f} q={f} onClick={() => send(f)} />)}</div>
            </Shelf>
          )}
        </div>
      </aside>
    </div>
  );
}

function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-line bg-surface p-4"><h2 className="eyebrow mb-3 text-muted">{title}</h2>{children}</section>;
}
function Snap({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="truncate text-right text-ink-2">{children ?? <span className="text-muted">Not set</span>}</dd></div>;
}
function FollowUp({ q, onClick }: { q: string; onClick: () => void }) {
  return <button onClick={onClick} className="pressable rounded-full border border-line-2 bg-surface px-3.5 py-1.5 text-left text-[13px] text-ink-2 hover:border-brand-700 hover:text-ink">{q}</button>;
}

/** Inline dossier card for a cited record. */
function Dossier({ c, n }: { c: Citation; n: number }) {
  return (
    <Link href={`/scholarships/${c.id}`} className="lift-card group block rounded-xl border border-line bg-surface p-3.5">
      <span className="flex items-center gap-2 font-mono text-[11px] text-muted"><span className="text-brand-700">[{n}]</span><span className="truncate">{c.provider}</span>
        {c.verification === "VERIFIED" && <ShieldCheck className="size-3.5 shrink-0 text-ok" aria-label="Verified" />}</span>
      <span className="mt-1 block font-display text-[16.5px] leading-snug font-medium group-hover:text-brand-700">{c.title}</span>
      <span className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
        <StatusBadge status={c.status} />{c.closes_on && <span className="font-mono text-muted">Due {fmtDate(c.closes_on, { month: "short", day: "numeric" })}</span>}
        {c.is_demo && <DemoBadge />}
      </span>
    </Link>
  );
}

/** Tiny markdown subset the assistant uses: paragraphs, "- " lists, **bold**, _italic_, [#id] citations. Text only, never HTML. */
function Markdown({ text, cites }: { text: string; cites: Citation[] }) {
  const num = new Map(cites.map((c, i) => [c.id, i + 1]));
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|_[^_]+_|\[#\d+\])/g).map((p, i) => {
    if (p.startsWith("**")) return <strong key={i} className="font-semibold">{p.slice(2, -2)}</strong>;
    if (/^_[^_]+_$/.test(p)) return <em key={i} className="text-muted">{p.slice(1, -1)}</em>;
    const m = p.match(/^\[#(\d+)\]$/);
    if (m) return num.has(+m[1])
      ? <Link key={i} href={`/scholarships/${m[1]}`} className="mx-0.5 rounded bg-brand-50 px-1 align-super font-mono text-[10.5px] text-brand-700 hover:underline">{num.get(+m[1])}</Link>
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
