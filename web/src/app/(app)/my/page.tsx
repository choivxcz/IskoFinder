"use client";
import Link from "next/link";
import { useState } from "react";
import { Bookmark, Check, ClipboardList, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { CardSkeleton, ScholarshipCard, StatusBadge } from "@/components/scholarship";
import { Button, Card, Empty, ErrorNote, Input, Select, Textarea, ButtonLink } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { deadlineText } from "@/lib/format";
import type { Application, Card as CardT } from "@/lib/types";

const APP_STATUS: Record<string, string> = {
  PLANNING: "Planning", PREPARING: "Preparing documents", SUBMITTED: "Submitted", UNDER_REVIEW: "Under review",
  ACCEPTED: "Accepted", REJECTED: "Not selected", WITHDRAWN: "Withdrawn",
};

export default function MyPage() {
  const [tab, setTab] = useState<"apps" | "saved">("apps");
  const apps = useApi<{ items: Application[] }>("/me/applications");
  const saved = useApi<{ items: CardT[] }>("/me/saved");
  const tabs = [["apps", "Applications", apps.data?.items.length], ["saved", "Saved", saved.data?.items.length]] as const;
  return (
    <>
      <PageHeader title="My scholarships" sub="Track what you're applying to and what you still need to prepare." />
      <div role="tablist" className="mb-8 inline-flex rounded-2xl border border-line bg-white p-1">
        {tabs.map(([k, l, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`pressable relative h-10 rounded-xl px-4 text-[15px] font-semibold transition-colors duration-200 ${tab === k ? "bg-brand-700 text-white" : "text-ink-2 hover:text-ink"}`}>
            {l}{n != null && <span className={`tnum ml-2 text-sm ${tab === k ? "text-white/70" : "text-muted"}`}>{n}</span>}
          </button>
        ))}
      </div>
      {tab === "apps" ? (
        apps.error ? <ErrorNote error={apps.error} onRetry={apps.reload} /> : !apps.data ? <CardSkeleton /> : apps.data.items.length === 0 ? (
          <Empty icon={<ClipboardList className="size-6" />} title="No applications yet" action={<ButtonLink href="/dashboard">See my matches</ButtonLink>}>
            Press &ldquo;Track my application&rdquo; on any scholarship to get a document checklist and status tracker.
          </Empty>
        ) : <div className="grid gap-5">{apps.data.items.map((a) => (
          <AppCard key={a.id} a={a} onChange={(n) => apps.setData({ items: apps.data!.items.map((x) => (x.id === n.id ? { ...x, ...n } : x)) })}
            onDelete={() => apps.setData({ items: apps.data!.items.filter((x) => x.id !== a.id) })} />
        ))}</div>
      ) : (
        saved.error ? <ErrorNote error={saved.error} onRetry={saved.reload} /> : !saved.data ? <CardSkeleton /> : saved.data.items.length === 0 ? (
          <Empty icon={<Bookmark className="size-6" />} title="Nothing saved" action={<ButtonLink href="/scholarships">Discover scholarships</ButtonLink>}>Save scholarships to get deadline reminders and status changes.</Empty>
        ) : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{saved.data.items.map((s) => (
          <ScholarshipCard key={s.id} s={s} onSavedChange={(v) => !v && saved.setData({ items: saved.data!.items.filter((x) => x.id !== s.id) })} />
        ))}</div>
      )}
    </>
  );
}

function AppCard({ a, onChange, onDelete }: { a: Application; onChange: (a: Application) => void; onDelete: () => void }) {
  const toast = useToast();
  const [notes, setNotes] = useState(a.notes ?? "");
  const [doc, setDoc] = useState("");
  const ready = a.documents.filter((d) => d.isReady).length;
  const pct = a.documents.length ? (ready / a.documents.length) * 100 : 0;
  const s = a.scholarship;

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
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted">{s?.provider ?? "Provider not stated"}</p>
          <Link href={`/scholarships/${a.scholarshipId}`} className="draw-underline text-lg font-bold">{s?.title ?? "Scholarship"}</Link>
          {s && <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted"><StatusBadge status={s.status} />{deadlineText(s.closesOn, s.status)}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Select aria-label="Application status" className="h-10 w-auto text-sm font-semibold" value={a.status} onChange={(e) => { onChange({ ...a, status: e.target.value }); run("", "PATCH", { status: e.target.value }); }}>
            {Object.entries(APP_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <button onClick={remove} aria-label="Remove application" className="pressable grid size-10 place-items-center rounded-xl text-muted hover:bg-bad-bg hover:text-bad"><Trash2 className="size-4" /></button>
        </div>
      </div>
      <div className="grid gap-6 p-5 md:grid-cols-[1fr_1fr]">
        <div>
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="font-semibold">Documents</span>
            <span className="tnum text-muted">{ready} of {a.documents.length} ready</span>
          </div>
          <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
            <div className="h-full rounded-full bg-teal-500 transition-[width] duration-500 ease-[var(--ease-out-quint)]" style={{ width: `${pct}%` }} />
          </div>
          <ul className="space-y-1">
            {a.documents.map((d) => (
              <li key={d.id}>
                <label className="group flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-wash">
                  <input type="checkbox" className="peer sr-only" checked={d.isReady} onChange={(e) => toggle(d.id, e.target.checked)} />
                  <span className={`grid size-5 shrink-0 place-items-center rounded-md border-2 transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100 ${d.isReady ? "border-teal-600 bg-teal-600 text-white" : "border-line-2 bg-white"}`}>
                    {d.isReady && <Check className="animate-pop size-3.5" strokeWidth={3.5} />}
                  </span>
                  <span className={`text-[15px] transition-colors ${d.isReady ? "text-muted line-through" : ""}`}>{d.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (doc.trim().length > 1) { run("/documents", "POST", { name: doc.trim() }); setDoc(""); } }}>
            <Input aria-label="Add a document" className="h-10 text-sm" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="Add your own item" />
            <Button type="submit" variant="secondary" size="sm" className="h-10" aria-label="Add document"><Plus className="size-4" /></Button>
          </form>
        </div>
        <div>
          <label htmlFor={`n${a.id}`} className="mb-3 block text-sm font-semibold">Notes</label>
          <Textarea id={`n${a.id}`} rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Interview dates, who to contact, reference numbers…"
            onBlur={() => notes !== (a.notes ?? "") && run("", "PATCH", { notes })} />
          <p className="mt-1.5 text-xs text-muted">Saved when you click away.</p>
        </div>
      </div>
    </Card>
  );
}
