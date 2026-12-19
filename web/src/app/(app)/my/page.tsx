"use client";
import Link from "next/link";
import { useState } from "react";
import { Bookmark, Check, ChevronDown, ClipboardList, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { RowSkeleton, ScholarshipRow, StatusBadge } from "@/components/scholarship";
import { Button, Empty, ErrorNote, Input, Select, Textarea, ButtonLink } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { daysUntil, deadlineText } from "@/lib/format";
import type { Application, Card as CardT } from "@/lib/types";

const APP_STATUS: Record<string, string> = {
  PLANNING: "Planning", PREPARING: "Preparing documents", SUBMITTED: "Submitted", UNDER_REVIEW: "Under review",
  ACCEPTED: "Accepted", REJECTED: "Not selected", WITHDRAWN: "Withdrawn",
};
const STAGE_TABS: [string, string, string[]][] = [
  ["all", "All", []], ["preparing", "Preparing", ["PLANNING", "PREPARING"]], ["submitted", "Submitted", ["SUBMITTED", "UNDER_REVIEW"]],
  ["awarded", "Awarded", ["ACCEPTED"]], ["archived", "Archived", ["REJECTED", "WITHDRAWN"]],
];

const FLOW = ["PLANNING", "PREPARING", "SUBMITTED", "UNDER_REVIEW", "ACCEPTED"];

export default function MyPage() {
  const [tab, setTab] = useState("all");
  const apps = useApi<{ items: Application[] }>("/me/applications");
  const saved = useApi<{ items: CardT[] }>("/me/saved");
  const items = apps.data?.items ?? [];
  const count = (st: string[]) => (st.length ? items.filter((a) => st.includes(a.status)).length : items.length);
  const shown = items.filter((a) => { const st = STAGE_TABS.find((t) => t[0] === tab)![2]; return !st.length || st.includes(a.status); });
  const savedOnly = (saved.data?.items ?? []).filter((s) => !items.some((a) => a.scholarshipId === s.id));

  return (
    <>
      <PageHeader kicker="My scholarships" title="Applications and saved" sub="Track where each application stands, tick off documents, and keep notes. Saved scholarships wait below." />

      <section aria-labelledby="apps">
        <div className="mb-4 flex items-baseline justify-between"><h2 id="apps" className="text-[22px] leading-tight">Applications</h2></div>
        <div role="tablist" aria-label="Filter by stage" className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-5">
          {STAGE_TABS.map(([k, l, st]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`relative px-4 py-3 text-left transition-colors ${tab === k ? "bg-surface" : "bg-wash/70 hover:bg-surface"}`}>
              {tab === k && <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-brand-700" />}
              <span className={`block text-[12.5px] ${tab === k ? "font-semibold text-ink" : "text-muted"}`}>{l}</span>
              <span className="mt-0.5 block font-display text-[24px] leading-none font-medium tnum">{apps.data ? count(st) : "–"}</span>
            </button>
          ))}
        </div>
        {apps.error ? <ErrorNote error={apps.error} onRetry={apps.reload} /> : !apps.data ? <ul className="rounded-xl border border-line bg-surface"><RowSkeleton /><RowSkeleton /></ul> : shown.length === 0 ? (
          items.length === 0
            ? <Empty icon={<ClipboardList className="size-5" />} title="No applications yet" action={<ButtonLink href="/dashboard">See my matches</ButtonLink>}>
                Press &ldquo;Track application&rdquo; on any scholarship to get its document checklist and a place for notes.
              </Empty>
            : <p className="border-y border-line py-6 text-[14.5px] text-muted">Nothing in this stage. Applications move here when you change their status.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {shown.map((a, i) => (
              <AppRow key={a.id} a={a} open={i === 0 && shown.length === 1}
                onChange={(n) => apps.setData({ items: items.map((x) => (x.id === n.id ? { ...x, ...n } : x)) })}
                onDelete={() => apps.setData({ items: items.filter((x) => x.id !== a.id) })} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="saved" className="mt-14">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 id="saved" className="text-[22px] leading-tight">Saved <span className="font-mono text-[14px] text-muted">{saved.data ? savedOnly.length : ""}</span></h2>
          <p className="hidden text-[13px] text-muted sm:block">You get a reminder before each one closes.</p>
        </div>
        {saved.error ? <ErrorNote error={saved.error} onRetry={saved.reload} /> : !saved.data ? <ul className="rounded-xl border border-line bg-surface"><RowSkeleton /></ul> : savedOnly.length === 0 ? (
          <Empty icon={<Bookmark className="size-5" />} title="Nothing saved" action={<ButtonLink href="/scholarships" variant="secondary">Discover scholarships</ButtonLink>}>Save a scholarship to get deadline reminders and status changes. Saved ones you start tracking move up to Applications.</Empty>
        ) : <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{savedOnly.map((s) => <ScholarshipRow key={s.id} s={s} />)}</ul>}
      </section>
    </>
  );
}

function Stepper({ status }: { status: string }) {
  if (!FLOW.includes(status)) return <p className="text-[13px] text-muted">{APP_STATUS[status]}: this application is archived.</p>;
  const at = FLOW.indexOf(status);
  return (
    <ol className="grid grid-cols-5 gap-1.5" aria-label={`Stage: ${APP_STATUS[status]}`}>
      {FLOW.map((k, i) => (
        <li key={k}>
          <span aria-hidden className={`block h-1 rounded-full ${i <= at ? "bg-brand-700" : "bg-line-2"}`} />
          <span className={`mt-1.5 block truncate text-[11.5px] ${i === at ? "font-semibold text-ink" : "text-muted"}`}>{APP_STATUS[k]}</span>
        </li>
      ))}
    </ol>
  );
}

function AppRow({ a, open: initial, onChange, onDelete }: { a: Application; open: boolean; onChange: (a: Application) => void; onDelete: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(initial);
  const [notes, setNotes] = useState(a.notes ?? "");
  const [doc, setDoc] = useState("");
  const ready = a.documents.filter((d) => d.isReady).length;
  const pct = a.documents.length ? (ready / a.documents.length) * 100 : 0;
  const s = a.scholarship;
  const days = s ? daysUntil(s.closesOn) : null;
  const soon = days != null && days >= 0 && days <= 7 && !["SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "REJECTED", "WITHDRAWN"].includes(a.status);

  async function run(path: string, method: string, body?: unknown) {
    try { onChange(await api<Application>(`/me/applications/${a.id}${path}`, { method, body })); }
    catch (e) { toast((e as ApiError).message, "error"); }
  }
  function toggle(id: number, isReady: boolean) {
    onChange({ ...a, documents: a.documents.map((d) => (d.id === id ? { ...d, isReady } : d)) }); // optimistic
    run(`/documents/${id}`, "PATCH", { is_ready: isReady });
  }
  async function remove() {
    if (!confirm("Remove this application from your tracker? Your checklist and notes will be deleted.")) return;
    await api(`/me/applications/${a.id}`, { method: "DELETE" }).then(onDelete, (e) => toast(e.message, "error"));
  }

  return (
    <li>
      <div className="flex items-center gap-3 p-4 md:gap-5 md:px-5">
        <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} className="pressable grid size-9 pointer-coarse:size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-wash hover:text-ink">
          <ChevronDown className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] text-muted">{s?.provider ?? "Provider not stated"}</p>
          <Link href={`/scholarships/${a.scholarshipId}`} className="line-clamp-2 font-display text-[18px] md:line-clamp-1 leading-snug font-medium hover:text-brand-700">{s?.title ?? "Scholarship"}</Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 md:hidden">
            {s && <StatusBadge status={s.status} />}
            <span className="font-mono text-[12px] text-muted">{ready}/{a.documents.length} docs</span>
          </div>
        </div>
        <div className="hidden w-36 shrink-0 md:block">
          <div className="flex justify-between font-mono text-[11.5px] text-muted"><span>Documents</span><span>{ready}/{a.documents.length}</span></div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden><div className="h-full rounded-full bg-brand-700 transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
        </div>
        <div className="hidden w-40 shrink-0 text-right lg:block">
          {soon ? <span className="inline-flex rounded-[5px] border border-warn-line bg-warn-bg px-2 py-0.5 font-mono text-[12px] text-warn">{days === 0 ? "Due today" : `${days} day${days === 1 ? "" : "s"} left`}</span>
            : s && <span className="font-mono text-[12px] text-muted">{deadlineText(s.closesOn, s.status)}</span>}
        </div>
        <Select aria-label="Application status" className="hidden h-9 !w-44 shrink-0 text-[13px] font-semibold sm:block" value={a.status} onChange={(e) => { onChange({ ...a, status: e.target.value }); run("", "PATCH", { status: e.target.value }); }}>
          {Object.entries(APP_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </div>

      {open && (
        <div className="animate-rise grid gap-8 border-t border-line bg-wash/60 p-5 md:grid-cols-2 md:pl-[68px]">
          <div className="col-span-full"><Stepper status={a.status} /></div>
          {soon && <p className="col-span-full rounded-md border border-warn-line bg-warn-bg px-3 py-2 text-[13.5px] text-warn">Closes in <span className="font-mono font-medium">{days}</span> {days === 1 ? "day" : "days"} · {a.documents.length - ready} document{a.documents.length - ready === 1 ? "" : "s"} still to prepare.</p>}
          <Select aria-label="Application status" className="h-10 text-[13.5px] font-semibold sm:hidden" value={a.status} onChange={(e) => { onChange({ ...a, status: e.target.value }); run("", "PATCH", { status: e.target.value }); }}>
            {Object.entries(APP_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <div>
            <p className="eyebrow mb-2 text-muted">Checklist</p>
            {a.documents.length > 0 && <ul className="divide-y divide-line rounded-md border border-line bg-surface">
              {a.documents.map((d) => (
                <li key={d.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                    <input type="checkbox" className="peer sr-only" checked={d.isReady} onChange={(e) => toggle(d.id, e.target.checked)} />
                    <span className={`grid size-5 shrink-0 place-items-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand-700 ${d.isReady ? "border-brand-700 bg-brand-700 text-canvas" : "border-line-2 bg-surface"}`}>
                      {d.isReady && <Check className="animate-pop size-3.5" strokeWidth={3} />}
                    </span>
                    <span className={`text-[14.5px] ${d.isReady ? "text-muted line-through" : ""}`}>{d.name}</span>
                  </label>
                </li>
              ))}
            </ul>}
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (doc.trim().length > 1) { run("/documents", "POST", { name: doc.trim() }); setDoc(""); } }}>
              <Input aria-label="Add a document" className="h-10 text-sm" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="Add your own item" />
              <Button type="submit" variant="secondary" size="sm" className="h-10" aria-label="Add document"><Plus className="size-4" /></Button>
            </form>
          </div>
          <div>
            <label htmlFor={`n${a.id}`} className="eyebrow mb-2 block text-muted">Notes</label>
            <Textarea id={`n${a.id}`} rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Interview dates, who to contact, reference numbers…"
              onBlur={() => notes !== (a.notes ?? "") && run("", "PATCH", { notes })} />
            <div className="mt-2 flex items-center justify-between">
              <p className="text-xs text-muted">Saved when you click away.</p>
              <button onClick={remove} className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1.5 text-[13px] font-semibold text-bad hover:bg-bad-bg pointer-coarse:py-3"><Trash2 className="size-3.5" />Remove</button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
