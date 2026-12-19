"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, Archive, ArrowLeft, ArrowRight, Check, Flag, GitMerge, RotateCcw, X } from "lucide-react";
import { ProvenanceTag, StatusBadge } from "@/components/scholarship";
import { Badge, Button, DemoBadge, ErrorNote, Field, Input, LeadBadge, Select, Skeleton, Textarea } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { STATUS, fmtDate, timeAgo } from "@/lib/format";
import type { Detail, Status } from "@/lib/types";

type AdminDetail = Detail & {
  verificationHistory: { action: string; notes: string | null; at: string; reviewer: string }[];
  statusHistory: { from: string | null; to: string; reason: string | null; at: string }[];
  announcements: { id: number; url: string | null; title: string | null; source: string | null; fetchedAt: string; text: string; state: string; extraction: { method: string; model: string | null } | null }[];
  possibleDuplicates: { id: number; title: string; provider: string | null; similarity: number; flagged: boolean }[];
};

export default function ReviewRecord() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { data: s, error, reload } = useApi<AdminDetail>(`/admin/scholarships/${id}`);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState({ title: "", opens_on: "", closes_on: "", application_url: "", status_override: "" });
  const [ann, setAnn] = useState(0);
  const [seen, setSeen] = useState<AdminDetail>();
  const { data: queue } = useApi<{ items: { id: number }[] }>("/admin/scholarships?verification=PENDING");
  const next = queue?.items.find((x) => String(x.id) !== id);
  if (s && s !== seen) {
    setSeen(s);
    setEdit({ title: s.title, opens_on: s.opensOn ?? "", closes_on: s.closesOn ?? "", application_url: s.applicationUrl ?? "", status_override: "" });
  }

  async function act(key: string, fn: () => Promise<unknown>, ok: string, after?: () => void) {
    setBusy(key);
    try { await fn(); toast(ok); if (after) after(); else reload(); }
    catch (e) { toast((e as ApiError).message, "error"); } finally { setBusy(null); }
  }
  const verify = (action: string) => act(action, () => api(`/admin/scholarships/${id}/verify`, { method: "POST", body: { action, notes: notes || null } }), `Marked ${action.toLowerCase()}`);
  function save(extra: Record<string, unknown> = {}) {
    const body: Record<string, unknown> = { title: edit.title, opens_on: edit.opens_on || null, closes_on: edit.closes_on || null, application_url: edit.application_url || null, notes: notes || null, ...extra };
    if (edit.status_override) body.status_override = edit.status_override;
    return act("save", () => api(`/admin/scholarships/${id}`, { method: "PATCH", body }), "Saved as verified edits");
  }

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!s) return <Skeleton className="h-96" />;
  const a = s.announcements[ann];
  // Evidence-first: every quote the extractor kept is found in the source text and marked there.
  const evs = [
    ...s.eligibility.map((c) => ({ label: "Eligibility", text: c.description, p: c.provenance, ev: c.evidence })),
    ...s.benefitItems.map((b) => ({ label: "Benefit", text: b.description, p: b.provenance, ev: b.evidence })),
    ...s.periods.map((p) => ({ label: "Period", text: `${fmtDate(p.opensOn)} to ${fmtDate(p.closesOn)}${p.isCurrent ? " (current)" : ""}`, p: p.provenance, ev: p.evidence })),
    ...s.requirements.map((r) => ({ label: "Document", text: r.name, p: r.provenance, ev: null as string | null })),
  ];
  const marked = a ? highlight(a.text, evs.map((e) => e.ev)) : { nodes: [], found: new Set<number>() };
  const dateConflict = s.conflicts.some((c) => /date|deadline|clos|open/i.test(c));
  const fields: [string, boolean, boolean?][] = [
    ["Provider", !!s.provider], ["Opens", !!s.opensOn, dateConflict], ["Closes", !!s.closesOn, dateConflict], ["Application link", !!s.applicationUrl],
    ["Eligibility", s.eligibility.length > 0], ["Benefits", s.benefitItems.length > 0], ["Documents", s.requirements.length > 0], ["Coverage", s.locations.length > 0],
  ];
  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link href="/admin/review" className="tap link-draw inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2"><ArrowLeft className="size-4" />Review queue</Link>
        {next && <Link href={`/admin/review/${next.id}`} className="tap link-draw inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700">Next pending<ArrowRight className="size-4" /></Link>}
      </div>
      <header className="mb-6 flex flex-col gap-4 border-b border-line pb-6 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="mb-2.5 flex flex-wrap gap-2"><StatusBadge status={s.status} /><Badge tone={s.verification === "VERIFIED" ? "green" : s.verification === "PENDING" ? "amber" : "red"}>{s.verification.toLowerCase()}</Badge>{s.isDemo && <DemoBadge />}{s.isLead && <LeadBadge />}</div>
          <h1 className="text-[26px] leading-tight md:text-[32px]">{s.title}</h1>
          <p className="mt-1.5 text-[14px] text-muted">{s.provider ?? "No provider"} · <span className="font-mono">{Math.round(s.completeness * 100)}%</span> complete · <Link href={`/scholarships/${s.id}`} className="link-draw font-semibold text-brand-700">Public page</Link></p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 xl:flex-nowrap">
          <Button loading={busy === "APPROVE"} disabled={s.conflicts.length > 0} title={s.conflicts.length ? "Resolve conflicts first" : undefined} onClick={() => verify("APPROVE")}><Check className="size-4" />Verify</Button>
          <Button variant="secondary" loading={busy === "FLAG"} onClick={() => verify("FLAG")}><Flag className="size-4" />Flag</Button>
          <Button variant="danger" loading={busy === "REJECT"} onClick={() => verify("REJECT")}><X className="size-4" />Reject</Button>
          {s.verification !== "PENDING" && <Button variant="ghost" loading={busy === "REOPEN"} onClick={() => verify("REOPEN")}><RotateCcw className="size-4" />Reopen</Button>}
        </div>
      </header>

      {s.conflicts.length > 0 && (
        <div role="alert" className="mb-6 flex flex-col gap-3 rounded-lg border border-warn-line bg-warn-bg p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3 text-warn"><AlertTriangle className="mt-0.5 size-5 shrink-0" /><div><p className="font-semibold">Sources disagree. Verify is locked until this is resolved.</p><ul className="mt-1 text-[14px] text-ink-2">{s.conflicts.map((c) => <li key={c}>{c}</li>)}</ul></div></div>
          <Button variant="secondary" size="sm" loading={busy === "save"} onClick={() => save({ clear_conflicts: true })}>Fix dates below, then clear</Button>
        </div>
      )}

      <section aria-label="Field check" className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4 xl:grid-cols-8">
        {fields.map(([k, ok, clash]) => (
          <div key={k} className="bg-surface px-3 py-2.5">
            <p className="text-[12px] text-muted">{k}</p>
            <p className={`mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold ${clash ? "text-warn" : ok ? "text-ok" : "text-bad"}`}>
              <span className={`size-1.5 rounded-full ${clash ? "bg-warn-fill" : ok ? "bg-ok-fill" : "bg-bad-fill"}`} aria-hidden />{clash ? "Conflicting" : ok ? "Present" : "Missing"}
            </p>
          </div>
        ))}
      </section>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="src" className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-surface xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)] xl:self-start">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-wash/60 px-5 py-3">
            <h2 id="src" className="text-[14px] font-semibold font-sans">Original announcement</h2>
            {s.announcements.length > 1 && <Select aria-label="Announcement" className="h-8 w-auto text-[13px]" value={ann} onChange={(e) => setAnn(+e.target.value)}>
              {s.announcements.map((x, i) => <option key={x.id} value={i}>{x.source} · {fmtDate(x.fetchedAt)}</option>)}
            </Select>}
          </div>
          {a ? <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line px-5 py-2.5 font-mono text-[11.5px] text-muted">
              <span>{a.source}</span><span>{timeAgo(a.fetchedAt)}</span>{a.extraction && <span>{a.extraction.method}{a.extraction.model ? ` · ${a.extraction.model}` : ""}</span>}
              <span><span className="text-brand-700">{marked.found.size}</span> of {evs.filter((e) => e.ev).length} quotes found</span>
              {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer nofollow" className="tap font-semibold text-brand-700 underline">Open source URL</a>}
            </div>
            <pre className="min-h-0 flex-1 overflow-auto px-5 py-4 font-sans text-[14px] leading-[1.7] whitespace-pre-wrap text-ink-2" data-lenis-prevent>{marked.nodes}</pre>
          </> : <p className="p-5 text-sm text-muted">No stored announcement for this record.</p>}
        </section>

        <div className="min-w-0 space-y-10">
          <section aria-labelledby="ext">
            <h2 id="ext" className="text-[20px] leading-tight">Extracted record</h2>
            <p className="mt-1 text-[13px] text-muted">Click a value with a quote to find it in the announcement.</p>
            <ul className="mt-4 divide-y divide-line border-y border-line text-[14px]">
              {evs.map((e, k) => <Item key={k} {...e} k={k} found={marked.found.has(k)} />)}
              {!evs.length && <li className="py-3 text-muted">Nothing was extracted.</li>}
            </ul>
          </section>
          <section aria-labelledby="fix">
            <h2 id="fix" className="text-[20px] leading-tight">Correct the record</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Title" className="sm:col-span-2">{(fid) => <Input id={fid} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />}</Field>
              <Field label="Opens">{(fid) => <Input id={fid} type="date" value={edit.opens_on} onChange={(e) => setEdit({ ...edit, opens_on: e.target.value })} />}</Field>
              <Field label="Closes">{(fid) => <Input id={fid} type="date" value={edit.closes_on} onChange={(e) => setEdit({ ...edit, closes_on: e.target.value })} />}</Field>
              <Field label="Application URL" className="sm:col-span-2">{(fid) => <Input id={fid} value={edit.application_url} onChange={(e) => setEdit({ ...edit, application_url: e.target.value })} />}</Field>
              <Field label="Force status" hint="Overrides the automatic status until cleared." className="sm:col-span-2">{(fid) => (
                <Select id={fid} value={edit.status_override} onChange={(e) => setEdit({ ...edit, status_override: e.target.value })}>
                  <option value="">Automatic</option>{(Object.keys(STATUS) as Status[]).map((k) => <option key={k} value={k}>{STATUS[k].label}</option>)}
                </Select>)}
              </Field>
              <Field label="Reviewer notes" hint="Saved with your next action or edit." className="sm:col-span-2">{(fid) => <Textarea id={fid} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What you checked, who you called, why you rejected…" />}</Field>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="secondary" loading={busy === "save"} onClick={() => save()}>Save edits</Button>
              <Button variant="ghost" onClick={() => save({ clear_status_override: true })}>Clear forced status</Button>
            </div>
          </section>
          {s.possibleDuplicates.length > 0 && (
            <section aria-labelledby="dup">
              <h2 id="dup" className="text-[20px] leading-tight">Possible duplicates</h2>
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {s.possibleDuplicates.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0"><Link href={`/admin/review/${d.id}`} className="font-semibold hover:text-brand-700">{d.title}</Link><span className="block text-xs text-muted">{d.provider} · <span className="font-mono">{Math.round(d.similarity * 100)}%</span> similar{d.flagged && " · likely same"}</span></span>
                    <Button variant="secondary" size="sm" loading={busy === `m${d.id}`} onClick={() => confirm(`Merge this record into “${d.title}”? This record will redirect there.`) &&
                      act(`m${d.id}`, () => api(`/admin/scholarships/${id}/merge/${d.id}`, { method: "POST" }), "Merged", () => router.push(`/admin/review/${d.id}`))}><GitMerge className="size-4" />Merge into</Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="hist">
            <h2 id="hist" className="text-[20px] leading-tight">History</h2>
            <ol className="mt-4 space-y-3 border-l border-line pl-4 text-sm">
              {s.verificationHistory.map((v, i) => <li key={`v${i}`}><span className="font-semibold">{v.action.toLowerCase()}</span> by {v.reviewer} · <span className="text-muted">{timeAgo(v.at)}</span>{v.notes && <span className="block text-muted">{v.notes}</span>}</li>)}
              {s.statusHistory.map((h, i) => <li key={`h${i}`}>Status {h.from ?? "new"} → <span className="font-semibold">{h.to}</span> · <span className="text-muted">{timeAgo(h.at)}</span>{h.reason && <span className="block text-muted">{h.reason}</span>}</li>)}
              {!s.verificationHistory.length && !s.statusHistory.length && <li className="text-muted">No history yet.</li>}
            </ol>
            <Button variant="danger" size="sm" className="mt-6" loading={busy === "archive"} onClick={() => confirm("Archive this record? It disappears from student views.") &&
              act("archive", () => api(`/admin/scholarships/${id}/archive`, { method: "POST" }), "Archived", () => router.push("/admin/review"))}><Archive className="size-4" />Archive record</Button>
          </section>
        </div>
      </div>
    </>
  );
}

/** Marks each quote's first verbatim (case-insensitive) occurrence. Returns the text as nodes and which quotes were found. */
function highlight(text: string, quotes: (string | null)[]) {
  const low = text.toLowerCase();
  const hits = quotes.flatMap((q, k) => {
    const n = q?.trim();
    const i = n ? low.indexOf(n.toLowerCase()) : -1;
    return i >= 0 ? [[i, i + n!.length, k] as const] : [];
  }).sort((x, y) => x[0] - y[0]);
  const nodes: React.ReactNode[] = [];
  const found = new Set<number>();
  let at = 0;
  for (const [s, e, k] of hits) {
    if (s < at) { found.add(k); continue; } // overlaps an earlier mark: it is in the text
    nodes.push(text.slice(at, s), <mark key={k} id={`ev-${k}`} className="rounded-[3px] bg-brand-100 px-0.5 text-ink transition-shadow">{text.slice(s, e)}</mark>);
    found.add(k);
    at = e;
  }
  nodes.push(text.slice(at));
  return { nodes, found };
}

function Item({ label, text, p, ev, k, found }: { label: string; text: string; p: "EXPLICIT" | "AI_INTERPRETED" | "VERIFIED"; ev: string | null; k: number; found: boolean }) {
  const go = () => {
    const el = document.getElementById(`ev-${k}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("ring-2", "ring-brand-700");
    setTimeout(() => el.classList.remove("ring-2", "ring-brand-700"), 1200);
  };
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0 flex-1"><span className="mr-1.5 text-[12px] text-muted">{label}</span>{text}</span><ProvenanceTag p={p} />
      </div>
      {ev && (found
        ? <button onClick={go} className="mt-1.5 block w-full border-l-2 border-brand-200 pl-2.5 text-left text-[12.5px] text-ink-2 italic hover:border-brand-700 hover:text-ink">&ldquo;{ev}&rdquo; <span className="not-italic text-brand-700">· show in source</span></button>
        : <p className="mt-1.5 border-l-2 border-warn-line pl-2.5 text-[12.5px] text-muted italic">&ldquo;{ev}&rdquo; <span className="not-italic text-warn">· not found verbatim in this text</span></p>)}
    </li>
  );
}
