"use client";
import Link from "next/link";
import { ArrowRight, Check, Play } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/AppShell";
import { Button, ErrorNote, Skeleton } from "@/components/ui";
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
  const [now] = useState(() => Date.now());
  async function maintenance() {
    setBusy(true);
    try { await api("/admin/maintenance/run", { method: "POST" }); toast("Statuses refreshed and reminders sent"); reload(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!o) return <div className="space-y-6"><Skeleton className="h-10 w-1/3" /><Skeleton className="h-32" /><Skeleton className="h-64" /></div>;
  const t = o.totals, d = o.discovery;
  const stale = !d.lastSuccessfulScan || now - new Date(d.lastSuccessfulScan).getTime() > 2 * 86_400_000;
  const tasks: [number | string, string, string][] = [];
  if (t.pendingVerification) tasks.push([t.pendingVerification, `record${t.pendingVerification === 1 ? "" : "s"} waiting for verification`, "/admin/review"]);
  if (t.withConflicts) tasks.push([t.withConflicts, `record${t.withConflicts === 1 ? " has" : "s have"} sources that disagree`, "/admin/review?tab=conflicts"]);
  if (d.sourcesFailing) tasks.push([d.sourcesFailing, `source${d.sourcesFailing === 1 ? " is" : "s are"} failing to scan`, "/admin/sources"]);
  if (stale) tasks.push(["!", d.lastSuccessfulScan ? `No successful scan since ${timeAgo(d.lastSuccessfulScan)}` : "No scan has ever finished", "/admin/sources"]);
  const ledger: [string, number | string][] = [
    ["Visible scholarships", t.visible], ["Open or closing soon", (t.OPEN ?? 0) + (t.CLOSING_SOON ?? 0)], ["Students with profiles", t.students],
    ["Scan jobs (30d)", d.jobs30d], ["Failed jobs (30d)", d.failedJobs30d], ["Announcements read (30d)", d.announcements30d],
    ["Extraction success (30d)", d.extractionSuccessRate == null ? "—" : `${Math.round(d.extractionSuccessRate * 100)}%`], ["Duplicates merged (30d)", d.duplicates30d],
  ];
  return (
    <>
      <PageHeader kicker="Console" title="Overview" sub={t.demo ? `${t.demo} of ${t.discovered} records are synthetic demo data.` : "All records come from discovery sources or staff submissions."}
        action={<Button variant="secondary" loading={busy} onClick={maintenance}><Play className="size-4" />Run daily maintenance</Button>} />

      <section aria-labelledby="todo" className="mb-8">
        <h2 id="todo" className="eyebrow text-muted">Needs attention</h2>
        {tasks.length ? (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {tasks.map(([n, text, href]) => (
              <li key={text}><Link href={href} className="group flex items-center gap-4 py-3.5 transition-colors hover:bg-wash/60">
                <span className="w-12 shrink-0 text-right font-display text-[26px] leading-none font-medium text-warn tnum">{n}</span>
                <span className="flex-1 text-[15px]">{text}</span>
                <ArrowRight className="mr-2 size-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
              </Link></li>
            ))}
          </ul>
        ) : <p className="mt-3 flex items-center gap-2 border-y border-line py-4 text-[14.5px] text-ink-2"><Check className="size-4 text-ok" />Queue clear, sources healthy, last scan {timeAgo(d.lastSuccessfulScan!)}.</p>}
      </section>

      <div className="mb-10 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-4" aria-label="System health">
        {([["Pending verification", t.pendingVerification, t.pendingVerification ? "bg-warn-fill" : "bg-ok-fill"], ["Flagged conflicts", t.withConflicts, t.withConflicts ? "bg-warn-fill" : "bg-ok-fill"],
          ["Healthy sources", `${d.sourcesEnabled - d.sourcesFailing} / ${d.sourcesEnabled}`, d.sourcesFailing ? "bg-bad-fill" : "bg-ok-fill"],
          ["Next scan", d.nextScheduledScan ? fmtDate(d.nextScheduledScan, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not scheduled", d.nextScheduledScan ? "bg-ok-fill" : "bg-warn-fill"]] as const).map(([k, v, dot]) => (
          <div key={k} className="bg-surface p-4">
            <p className="flex items-center gap-2 text-[12.5px] text-muted"><span className={`size-2 rounded-full ${dot}`} aria-hidden />{k}</p>
            <p className="mt-1.5 font-mono text-[19px] font-medium">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="daily" className="min-w-0 overflow-x-clip">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="daily" className="text-[20px] leading-tight">New records per day</h2>
            <p className="text-[13px] text-muted">Last 30 days · last good scan {d.lastSuccessfulScan ? timeAgo(d.lastSuccessfulScan) : "never"}</p>
          </div>
          <Daily rows={o.discoveredDaily} />
        </section>
        <section aria-labelledby="figs">
          <h2 id="figs" className="text-[20px] leading-tight">Figures</h2>
          <dl className="mt-4 border-t border-line">
            {ledger.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 text-[14px]"><dt className="text-ink-2">{k}</dt><dd className="font-mono font-medium tnum">{v}</dd></div>)}
          </dl>
        </section>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-x-10 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
        <Bars title="By status" rows={Object.keys(STATUS).map((k) => [STATUS[k as Status].label, t[k] ?? 0] as Pair).filter(([, v]) => v)} />
        <Bars title="Student match results" rows={(Object.keys(MATCH) as MatchResult[]).map((k) => [MATCH[k].label, o.matching[k] ?? 0] as Pair)} />
        <Bars title="Announcements processed (30d)" rows={Object.entries(d.announcementStates)} />
        <Bars title="By location" rows={o.byProvince} />
        <Bars title="By provider" rows={o.byProvider} />
        <Bars title="By education level" rows={o.byLevel.map(([k, v]) => [LEVEL[k] ?? k, v])} />
        <Bars title="By benefit" rows={o.byBenefit.map(([k, v]) => [BENEFIT[k] ?? k, v])} />
        <Bars title="By course" rows={o.byCourse} />
      </div>
    </>
  );
}

/** Single-series horizontal bars: label, bar, value. One hue, so no legend; values in text ink. */
function Bars({ title, rows }: { title: string; rows: Pair[] }) {
  const max = Math.max(1, ...rows.map(([, v]) => v));
  return (
    <section className="border-t border-ink pt-3">
      <h2 className="mb-4 text-[15px] font-semibold font-sans">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted">No data yet.</p> : (
        <ul className="space-y-2.5">
          {rows.map(([k, v]) => (
            <li key={k} className="group grid grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-3 text-[13px]" title={`${k}: ${v}`}>
              <span className="truncate text-ink-2">{k}</span>
              <span className="h-2 rounded-r-[3px] bg-wash"><span className="block h-full rounded-r-[3px] bg-brand-500 transition-colors group-hover:bg-brand-700" style={{ width: `${(v / max) * 100}%` }} /></span>
              <span className="tnum text-right font-semibold">{v}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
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
