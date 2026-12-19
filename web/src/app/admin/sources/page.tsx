"use client";
import Link from "next/link";
import { useState } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { Badge, Button, Card, ErrorNote, Field, Input, Select, Skeleton, Textarea } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";

type Source = { id: number; name: string; kind: string; url: string | null; category: string; enabled: boolean; intervalMinutes: number; nextScanAt: string | null; lastScanAt: string | null; lastSuccessAt: string | null; consecutiveFailures: number; totalScans: number; reliability: number; lastError: string | null };
type Job = { id: number; sourceName: string | null; trigger: string; status: string; startedAt: string; finishedAt: string | null; itemsFetched: number; announcementsNew: number; notScholarship: number; created: number; updated: number; duplicates: number; failures: number; error: string | null };
const KINDS: Record<string, string> = { WEBPAGE: "Web page", RSS: "RSS feed", WEB_SEARCH: "Web search", FACEBOOK_PAGE: "Facebook Page (Graph API)", MANUAL: "Manual" };
const URL_LABEL: Record<string, string> = { WEBPAGE: "Page URL", RSS: "Feed URL", WEB_SEARCH: "Search query", FACEBOOK_PAGE: "Page ID or username" };
const CATS = ["GOVERNMENT", "LGU", "UNIVERSITY", "FOUNDATION", "CORPORATE", "NGO", "OTHER"];
const JOB_TONE: Record<string, string> = { SUCCEEDED: "green", PARTIAL: "amber", FAILED: "red", RUNNING: "blue" };

export default function SourcesPage() {
  const { user } = useAuth();
  const admin = user?.role === "ADMIN";
  const toast = useToast();
  const sources = useApi<{ items: Source[] }>("/admin/sources");
  const jobs = useApi<{ items: Job[] }>("/admin/jobs");
  const [adding, setAdding] = useState(false);

  async function patch(s: Source, body: Record<string, unknown>) {
    try { const n = await api<Source>(`/admin/sources/${s.id}`, { method: "PATCH", body }); sources.setData({ items: sources.data!.items.map((x) => (x.id === s.id ? n : x)) }); }
    catch (e) { toast((e as ApiError).message, "error"); }
  }
  async function run(s: Source) {
    try { await api(`/admin/sources/${s.id}/run`, { method: "POST" }); toast(`Scan of “${s.name}” started`); setTimeout(() => { jobs.reload(); sources.reload(); }, 2500); }
    catch (e) { toast((e as ApiError).message, "error"); }
  }
  async function remove(s: Source) {
    if (!confirm(`Delete source “${s.name}”? Records it already found stay.`)) return;
    try { await api(`/admin/sources/${s.id}`, { method: "DELETE" }); sources.setData({ items: sources.data!.items.filter((x) => x.id !== s.id) }); }
    catch (e) { toast((e as ApiError).message, "error"); }
  }

  return (
    <>
      <PageHeader kicker="Console · discovery" title="Sources & jobs" sub="Where discovery looks, how often, and how each scan went."
        action={admin && <Button onClick={() => setAdding(!adding)}><Plus className="size-4" />Add source</Button>} />
      {adding && <AddSource onDone={(s) => { sources.setData({ items: [...(sources.data?.items ?? []), s] }); setAdding(false); }} />}

      <h2 className="mt-2 mb-4 text-[20px] leading-tight">Sources <span className="font-mono text-[14px] text-muted">{sources.data?.items.length ?? ""}</span></h2>
      {sources.error ? <ErrorNote error={sources.error} onRetry={sources.reload} /> : !sources.data ? <Skeleton className="h-64" /> : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {sources.data.items.map((s) => {
            const health = !s.enabled ? ["bg-line-2", "Paused"] : s.consecutiveFailures ? ["bg-bad-fill", `${s.consecutiveFailures} failed in a row`] : s.lastSuccessAt ? ["bg-ok-fill", "Healthy"] : ["bg-warn-fill", "Never succeeded"];
            return (
              <li key={s.id} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_200px_auto] md:items-center md:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`size-2 shrink-0 rounded-full ${health[0]}`} title={health[1]} aria-hidden />
                    <span className="font-semibold">{s.name}</span><Badge tone="gray">{KINDS[s.kind] ?? s.kind}</Badge>
                    <span className="text-[12px] text-muted">{health[1]}</span>
                  </div>
                  {s.url && <p className="mt-0.5 truncate pl-4 font-mono text-[12px] text-muted">{s.url}</p>}
                  {s.lastError && <p className="mt-1 truncate pl-4 text-xs text-bad" title={s.lastError}>{s.lastError}</p>}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 font-mono text-[12px] md:pl-0">
                  <dt className="text-muted">Every</dt><dd>{s.intervalMinutes >= 1440 ? `${Math.round(s.intervalMinutes / 1440)}d` : `${Math.round(s.intervalMinutes / 60)}h`}</dd>
                  <dt className="text-muted">Last ok</dt><dd>{s.lastSuccessAt ? timeAgo(s.lastSuccessAt) : "never"}</dd>
                  <dt className="text-muted">Reliable</dt><dd>{Math.round(s.reliability * 100)}% of {s.totalScans}</dd>
                </dl>
                <div className="flex shrink-0 items-center gap-2">
                  {admin && <Button variant="ghost" size="sm" onClick={() => patch(s, { enabled: !s.enabled })}>{s.enabled ? "Pause" : "Enable"}</Button>}
                  {s.kind !== "MANUAL" && <Button variant="secondary" size="sm" disabled={!s.enabled} onClick={() => run(s)}><Play className="size-4" />Scan now</Button>}
                  {admin && <button onClick={() => remove(s)} aria-label={`Delete ${s.name}`} className="pressable grid size-9 pointer-coarse:size-11 place-items-center rounded-md text-muted hover:bg-bad-bg hover:text-bad"><Trash2 className="size-4" /></button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-12 mb-4 text-[20px] leading-tight">Recent scans</h2>
      {!jobs.data ? <Skeleton className="h-40" /> : jobs.data.items.length === 0 ? <p className="text-sm text-muted">No scans yet.</p> : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-line bg-wash/60 text-[12px] text-muted"><tr>
              <th className="px-4 py-3">Source</th><th className="px-4 py-3">Result</th><th className="px-4 py-3 text-right">Fetched</th><th className="px-4 py-3 text-right">New</th><th className="px-4 py-3 text-right">Created</th><th className="px-4 py-3 text-right">Updated</th><th className="px-4 py-3 text-right">Dupes</th><th className="px-4 py-3">When</th>
            </tr></thead>
            <tbody className="tnum divide-y divide-line">
              {jobs.data.items.map((j) => (
                <tr key={j.id}>
                  <td className="px-4 py-3 font-semibold">{j.sourceName ?? "—"}<span className="block text-xs font-normal text-muted">{j.trigger}</span></td>
                  <td className="px-4 py-3"><Badge tone={JOB_TONE[j.status] ?? "gray"}>{j.status}</Badge>{j.error && <span className="mt-1 block max-w-64 truncate text-xs text-bad" title={j.error}>{j.error}</span>}</td>
                  <td className="px-4 py-3 text-right">{j.itemsFetched}</td><td className="px-4 py-3 text-right">{j.announcementsNew}</td>
                  <td className="px-4 py-3 text-right">{j.created}</td><td className="px-4 py-3 text-right">{j.updated}</td><td className="px-4 py-3 text-right">{j.duplicates}</td>
                  <td className="px-4 py-3 text-muted">{timeAgo(j.startedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ManualSubmit />
    </>
  );
}

function AddSource({ onDone }: { onDone: (s: Source) => void }) {
  const [f, setF] = useState({ name: "", kind: "WEBPAGE", url: "", category: "GOVERNMENT", interval_minutes: 1440 });
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { onDone(await api<Source>("/admin/sources", { method: "POST", body: { ...f, url: f.url || null } })); }
    catch (e) { setErr(e as ApiError); } finally { setBusy(false); }
  }
  const fe = err?.fields ?? {};
  return (
    <Card className="animate-rise mb-8 p-6">
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name" error={fe.name}>{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).filter(([k]) => k !== "MANUAL").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</Field>
        <Field label={URL_LABEL[f.kind]} error={fe.url} className="md:col-span-2"
          hint={f.kind === "FACEBOOK_PAGE" ? "Needs FACEBOOK_GRAPH_TOKEN with Meta's Page Public Content Access approval. Until then scans report unavailable." : f.kind === "WEB_SEARCH" ? "Needs ANTHROPIC_API_KEY. Result pages are fetched and checked like any other page." : "Only public pages. robots.txt is respected."}>
          {(id) => <Input id={id} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} required />}
        </Field>
        <Field label="Provider category">{(id) => <Select id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
        <Field label="Scan every">{(id) => <Select id={id} value={f.interval_minutes} onChange={(e) => setF({ ...f, interval_minutes: +e.target.value })}>{[[360, "6 hours"], [720, "12 hours"], [1440, "Day"], [4320, "3 days"], [10080, "Week"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
        {err && !err.fields && <div className="md:col-span-2"><ErrorNote error={err} /></div>}
        <div className="md:col-span-2"><Button type="submit" loading={busy}>Add source</Button></div>
      </form>
    </Card>
  );
}

function ManualSubmit() {
  const toast = useToast();
  const [f, setF] = useState({ text: "", url: "", title: "" });
  const [res, setRes] = useState<{ outcome: string; scholarshipId: number | null } | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const r = await api<{ outcome: string; scholarshipId: number | null }>("/admin/announcements", { method: "POST", body: { text: f.text, url: f.url || null, title: f.title || null } }); setRes(r); toast(`Processed: ${r.outcome}`); setF({ text: "", url: "", title: "" }); }
    catch (e) { setErr(e as ApiError); } finally { setBusy(false); }
  }
  return (
    <details className="group mt-12 rounded-xl border border-line bg-surface p-6 open:pb-6">
      <summary className="cursor-pointer list-none text-[18px] font-semibold marker:hidden">Submit an announcement by hand <span className="ml-1 text-[13px] font-normal text-muted group-open:hidden">· paste a notice you found</span></summary>
      <p className="mt-2 mb-5 text-sm text-muted">Paste a post or notice you found (for example a Facebook post a provider shared). It goes through the same extraction, de-duplication and status checks as discovered items.</p>
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Title (optional)">{(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Source link (optional)" error={err?.fields?.url}>{(id) => <Input id={id} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" />}</Field>
        <Field label="Announcement text" error={err?.fields?.text} className="md:col-span-2">{(id) => <Textarea id={id} rows={6} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} required minLength={40} />}</Field>
        {err && !err.fields && <div className="md:col-span-2"><ErrorNote error={err} /></div>}
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Button type="submit" loading={busy} disabled={f.text.trim().length < 40}>Process announcement</Button>
          {res && <span className="text-sm">Result: <span className="font-semibold">{res.outcome}</span>{res.scholarshipId && <> · <Link href={`/admin/review/${res.scholarshipId}`} className="font-semibold text-brand-700 underline">review record</Link></>}</span>}
        </div>
      </form>
    </details>
  );
}
