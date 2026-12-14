"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, Archive, ArrowLeft, Check, Flag, GitMerge, RotateCcw, X } from "lucide-react";
import { ProvenanceTag, StatusBadge } from "@/components/scholarship";
import { Badge, Button, Card, DemoBadge, ErrorNote, Field, Input, LeadBadge, Select, Skeleton, Textarea } from "@/components/ui";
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
  return (
    <>
      <Link href="/admin/review" className="draw-underline mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2"><ArrowLeft className="size-4" />Review queue</Link>
      <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap gap-2"><StatusBadge status={s.status} /><Badge tone={s.verification === "VERIFIED" ? "teal" : s.verification === "PENDING" ? "amber" : "red"}>{s.verification}</Badge>{s.isDemo && <DemoBadge />}{s.isLead && <LeadBadge />}</div>
          <h1 className="text-[26px] leading-tight md:text-[32px]">{s.title}</h1>
          <p className="mt-1 text-muted">{s.provider ?? "No provider"} · <span className="tnum">{Math.round(s.completeness * 100)}%</span> complete · <Link href={`/scholarships/${s.id}`} className="draw-underline font-semibold text-brand-700">Public page</Link></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="teal" loading={busy === "APPROVE"} disabled={s.conflicts.length > 0} title={s.conflicts.length ? "Resolve conflicts first" : undefined} onClick={() => verify("APPROVE")}><Check className="size-4" />Approve</Button>
          <Button variant="secondary" loading={busy === "FLAG"} onClick={() => verify("FLAG")}><Flag className="size-4" />Flag</Button>
          <Button variant="danger" loading={busy === "REJECT"} onClick={() => verify("REJECT")}><X className="size-4" />Reject</Button>
          {s.verification !== "PENDING" && <Button variant="ghost" loading={busy === "REOPEN"} onClick={() => verify("REOPEN")}><RotateCcw className="size-4" />Reopen</Button>}
        </div>
      </div>
      <Field label="Reviewer notes (saved with your next action)" className="mb-6">{(fid) => <Textarea id={fid} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What you checked, who you called, why you rejected…" />}</Field>

      {s.conflicts.length > 0 && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber/30 bg-amber-bg p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber" /><ul className="text-[15px]">{s.conflicts.map((c) => <li key={c}>{c}</li>)}</ul></div>
          <Button variant="secondary" size="sm" loading={busy === "save"} onClick={() => save({ clear_conflicts: true })}>Fix dates below, then clear</Button>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="flex min-h-0 flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
            <h2 className="font-semibold">Source text</h2>
            {s.announcements.length > 1 && <Select aria-label="Announcement" className="h-9 w-auto text-sm" value={ann} onChange={(e) => setAnn(+e.target.value)}>
              {s.announcements.map((x, i) => <option key={x.id} value={i}>{x.source} · {fmtDate(x.fetchedAt)}</option>)}
            </Select>}
          </div>
          {a ? <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pt-3 text-xs text-muted">
              <span>{a.source}</span><span>{timeAgo(a.fetchedAt)}</span>{a.extraction && <span>Extracted by {a.extraction.method}{a.extraction.model ? ` (${a.extraction.model})` : ""}</span>}
              {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand-700 underline">Original</a>}
            </div>
            <pre className="max-h-[560px] overflow-auto px-5 py-4 font-sans text-[14px] leading-relaxed whitespace-pre-wrap text-ink-2" data-lenis-prevent>{a.text}</pre>
          </> : <p className="p-5 text-sm text-muted">No stored announcement.</p>}
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Extracted record</h2>
            <ul className="space-y-2.5 text-[14px]">
              {s.eligibility.map((c) => <Item key={`c${c.id}`} label="Eligibility" text={c.description} p={c.provenance} ev={c.evidence} />)}
              {s.benefitItems.map((b) => <Item key={`b${b.id}`} label="Benefit" text={b.description} p={b.provenance} ev={b.evidence} />)}
              {s.periods.map((p) => <Item key={`p${p.id}`} label="Period" text={`${fmtDate(p.opensOn)} to ${fmtDate(p.closesOn)}${p.isCurrent ? " (current)" : ""}`} p={p.provenance} ev={p.evidence} />)}
              {s.requirements.map((r) => <Item key={`r${r.id}`} label="Document" text={r.name} p={r.provenance} />)}
            </ul>
          </Card>
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">Correct the record</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" className="sm:col-span-2">{(fid) => <Input id={fid} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />}</Field>
              <Field label="Opens">{(fid) => <Input id={fid} type="date" value={edit.opens_on} onChange={(e) => setEdit({ ...edit, opens_on: e.target.value })} />}</Field>
              <Field label="Closes">{(fid) => <Input id={fid} type="date" value={edit.closes_on} onChange={(e) => setEdit({ ...edit, closes_on: e.target.value })} />}</Field>
              <Field label="Application URL" className="sm:col-span-2">{(fid) => <Input id={fid} value={edit.application_url} onChange={(e) => setEdit({ ...edit, application_url: e.target.value })} />}</Field>
              <Field label="Force status" hint="Overrides the automatic status until cleared." className="sm:col-span-2">{(fid) => (
                <Select id={fid} value={edit.status_override} onChange={(e) => setEdit({ ...edit, status_override: e.target.value })}>
                  <option value="">Automatic</option>{(Object.keys(STATUS) as Status[]).map((k) => <option key={k} value={k}>{STATUS[k].label}</option>)}
                </Select>)}
              </Field>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button loading={busy === "save"} onClick={() => save()}>Save edits</Button>
              <Button variant="ghost" onClick={() => save({ clear_status_override: true })}>Clear forced status</Button>
            </div>
          </Card>
          {s.possibleDuplicates.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">Possible duplicates</h2>
              <ul className="divide-y divide-line">
                {s.possibleDuplicates.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0"><Link href={`/admin/review/${d.id}`} className="font-semibold hover:text-brand-700">{d.title}</Link><span className="block text-xs text-muted">{d.provider} · <span className="tnum">{Math.round(d.similarity * 100)}%</span> similar{d.flagged && " · likely same"}</span></span>
                    <Button variant="secondary" size="sm" loading={busy === `m${d.id}`} onClick={() => confirm(`Merge this record into “${d.title}”? This record will redirect there.`) &&
                      act(`m${d.id}`, () => api(`/admin/scholarships/${id}/merge/${d.id}`, { method: "POST" }), "Merged", () => router.push(`/admin/review/${d.id}`))}><GitMerge className="size-4" />Merge into</Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">History</h2>
            <ul className="space-y-2 text-sm">
              {s.verificationHistory.map((v, i) => <li key={`v${i}`}><span className="font-semibold">{v.action}</span> by {v.reviewer} · <span className="text-muted">{timeAgo(v.at)}</span>{v.notes && <span className="block text-muted">{v.notes}</span>}</li>)}
              {s.statusHistory.map((h, i) => <li key={`h${i}`}>Status {h.from ?? "new"} → <span className="font-semibold">{h.to}</span> · <span className="text-muted">{timeAgo(h.at)}</span>{h.reason && <span className="block text-muted">{h.reason}</span>}</li>)}
              {!s.verificationHistory.length && !s.statusHistory.length && <li className="text-muted">No history yet.</li>}
            </ul>
            <Button variant="danger" size="sm" className="mt-5" loading={busy === "archive"} onClick={() => confirm("Archive this record? It disappears from student views.") &&
              act("archive", () => api(`/admin/scholarships/${id}/archive`, { method: "POST" }), "Archived", () => router.push("/admin/review"))}><Archive className="size-4" />Archive</Button>
          </Card>
        </div>
      </div>
    </>
  );
}

function Item({ label, text, p, ev }: { label: string; text: string; p: "EXPLICIT" | "AI_INTERPRETED" | "VERIFIED"; ev?: string | null }) {
  return (
    <li className="rounded-xl bg-wash/70 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><span><span className="font-semibold text-muted">{label}:</span> {text}</span><ProvenanceTag p={p} /></div>
      {ev && <p className="mt-1 border-l-2 border-line-2 pl-2 text-xs text-muted italic">&ldquo;{ev}&rdquo;</p>}
    </li>
  );
}
