"use client";
import { Play } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/AppShell";
import { Button, Card, ErrorNote, Skeleton } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { api, useApi } from "@/lib/api";
import { BENEFIT, LEVEL, MATCH, STATUS, fmtDate, timeAgo } from "@/lib/format";
import type { MatchResult, Status } from "@/lib/types";

type Pair = [string, number];
type Overview = {
  totals: Record<string, number>; byProvince: Pair[]; byLevel: Pair[]; byProvider: Pair[]; byCourse: Pair[]; byBenefit: Pair[]; byCategory: Pair[];
  discoveredDaily: Pair[];
  discovery: { jobs30d: number; failedJobs30d: number; announcements30d: number; announcementStates: Record<string, number>; extractionSuccessRate: number | null;
    duplicates30d: number; lastSuccessfulScan: string | null; nextScheduledScan: string | null; sourcesEnabled: number; sourcesFailing: number };
  matching: Record<MatchResult, number>;
};

export default function AdminOverview() {
  const { data: o, error, reload } = useApi<Overview>("/admin/overview");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function maintenance() {
    setBusy(true);
    try { await api("/admin/maintenance/run", { method: "POST" }); toast("Statuses refreshed and reminders sent"); reload(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!o) return <div className="grid gap-4 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>;
  const t = o.totals, d = o.discovery;
  return (
    <>
      <PageHeader kicker="Console" title="Overview" sub={t.demo ? `${t.demo} of ${t.discovered} records are synthetic demo data.` : "All records come from discovery sources or staff submissions."}
        action={<Button variant="secondary" loading={busy} onClick={maintenance}><Play className="size-4" />Run daily maintenance</Button>} />
      <div className="mb-6 grid grid-cols-2 divide-line overflow-hidden rounded-xl border border-line bg-surface md:grid-cols-4 md:divide-x" aria-label="System health">
        {([["Pending verification", t.pendingVerification, t.pendingVerification ? "bg-warn" : "bg-ok"], ["Flagged conflicts", t.withConflicts, t.withConflicts ? "bg-warn" : "bg-ok"],
          ["Active sources", `${d.sourcesEnabled - d.sourcesFailing} / ${d.sourcesEnabled}`, d.sourcesFailing ? "bg-bad" : "bg-ok"],
          ["Last scan", d.lastSuccessfulScan ? timeAgo(d.lastSuccessfulScan) : "Never", d.lastSuccessfulScan ? "bg-ok" : "bg-bad"]] as const).map(([k, v, dot]) => (
          <div key={k} className="border-b border-line p-4 md:border-b-0">
            <p className="flex items-center gap-2 text-[12.5px] text-muted"><span className={`size-2 rounded-full ${dot}`} aria-hidden />{k}</p>
            <p className="mt-1.5 font-mono text-[20px] font-medium">{v}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Visible scholarships" value={t.visible} />
        <Stat label="Open or closing soon" value={(t.OPEN ?? 0) + (t.CLOSING_SOON ?? 0)} />
        <Stat label="Waiting for review" value={t.pendingVerification} tone={t.pendingVerification ? "warn" : undefined} />
        <Stat label="Source conflicts" value={t.withConflicts} tone={t.withConflicts ? "warn" : undefined} />
        <Stat label="Students with profiles" value={t.students} />
        <Stat label="Extraction success (30d)" value={d.extractionSuccessRate == null ? "—" : `${Math.round(d.extractionSuccessRate * 100)}%`} />
        <Stat label="Duplicates merged (30d)" value={d.duplicates30d} />
        <Stat label="Failing sources" value={`${d.sourcesFailing} / ${d.sourcesEnabled}`} tone={d.sourcesFailing ? "bad" : undefined} />
      </div>

      <Card className="mt-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-[22px] leading-tight">New records per day, last 30 days</h2>
          <p className="text-sm text-muted">Last successful scan {d.lastSuccessfulScan ? timeAgo(d.lastSuccessfulScan) : "never"} · next {d.nextScheduledScan ? fmtDate(d.nextScheduledScan, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "not scheduled"}</p>
        </div>
        <Daily rows={o.discoveredDaily} />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Bars title="By status" rows={Object.keys(STATUS).map((k) => [STATUS[k as Status].label, t[k] ?? 0] as Pair).filter(([, v]) => v)} />
        <Bars title="Student match results" rows={(Object.keys(MATCH) as MatchResult[]).map((k) => [MATCH[k].label, o.matching[k] ?? 0] as Pair)} />
        <Bars title="By location" rows={o.byProvince} />
        <Bars title="By provider" rows={o.byProvider} />
        <Bars title="By education level" rows={o.byLevel.map(([k, v]) => [LEVEL[k] ?? k, v])} />
        <Bars title="By benefit" rows={o.byBenefit.map(([k, v]) => [BENEFIT[k] ?? k, v])} />
        <Bars title="By course" rows={o.byCourse} />
        <Bars title="Announcements processed (30d)" rows={Object.entries(d.announcementStates)} />
      </div>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "warn" | "bad" }) {
  return (
    <Card className="p-4">
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`mt-2 font-mono text-[32px] font-medium leading-none ${tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : "text-ink"}`}>{value}</p>
    </Card>
  );
}

/** Single-series horizontal bars: label, bar, value. One hue, so no legend; values in text ink. */
function Bars({ title, rows }: { title: string; rows: Pair[] }) {
  const max = Math.max(1, ...rows.map(([, v]) => v));
  return (
    <Card className="p-6">
      <h2 className="mb-4 text-[22px] leading-tight">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted">No data yet.</p> : (
        <ul className="space-y-2.5">
          {rows.map(([k, v]) => (
            <li key={k} className="group grid grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 text-sm" title={`${k}: ${v}`}>
              <span className="truncate text-ink-2">{k}</span>
              <span className="h-3 rounded-r-[4px] bg-wash"><span className="block h-full rounded-r-[4px] bg-brand-500 transition-colors group-hover:bg-brand-700" style={{ width: `${(v / max) * 100}%` }} /></span>
              <span className="tnum text-right font-semibold">{v}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Daily({ rows }: { rows: Pair[] }) {
  const map = new Map(rows);
  const [days] = useState(() => Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10)));
  const max = Math.max(1, ...days.map((k) => map.get(k) ?? 0));
  return (
    <div className="mt-5">
      <div className="flex h-36 items-end gap-[2px] border-b border-line">
        {days.map((k) => {
          const v = map.get(k) ?? 0;
          return (
            <div key={k} className="group relative flex h-full flex-1 items-end" title={`${fmtDate(k, { month: "short", day: "numeric" })}: ${v}`}>
              <div className="w-full rounded-t-[4px] bg-brand-500 transition-colors group-hover:bg-brand-700" style={{ height: v ? `${(v / max) * 100}%` : 0 }} />
              <span className="tnum pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100">
                {fmtDate(k, { month: "short", day: "numeric" })}: {v}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted"><span>{fmtDate(days[0], { month: "short", day: "numeric" })}</span><span>Today</span></div>
    </div>
  );
}
