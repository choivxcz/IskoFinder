"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Search } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/scholarship";
import { Badge, DemoBadge, Empty, ErrorNote, Input, LeadBadge, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtDate, timeAgo } from "@/lib/format";
import type { Status } from "@/lib/types";

type Row = { id: number; title: string; provider: string | null; status: Status; verification: string; completeness: number; conflicts: string[]; closesOn: string | null; source: string | null; isDemo: boolean; isLead: boolean; createdAt: string };
const TABS = [["PENDING", "Pending"], ["conflicts", "Conflicts"], ["FLAGGED", "Flagged"], ["VERIFIED", "Verified"], ["REJECTED", "Rejected"], ["", "All"]];

export default function ReviewQueue() {
  const router = useRouter();
  const [tab, setTab] = useState(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab")) || "PENDING");
  const [q, setQ] = useState("");
  const [cur, setCur] = useState(0);
  const qs = tab === "conflicts" ? "conflicts_only=true" : tab ? `verification=${tab}` : "";
  const { data, error, reload } = useApi<{ items: Row[] }>(`/admin/scholarships?${qs}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const rows = data?.items ?? [];
  // j/k or arrows move through the queue, Enter opens the record: built for long review sessions.
  useEffect(() => {
    const rows = data?.items ?? [];
    const on = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName) || !rows.length) return;
      if (e.key === "j" || e.key === "ArrowDown") { e.preventDefault(); setCur((c) => Math.min(rows.length - 1, c + 1)); }
      if (e.key === "k" || e.key === "ArrowUp") { e.preventDefault(); setCur((c) => Math.max(0, c - 1)); }
      if (e.key === "Enter" && rows[cur]) router.push(`/admin/review/${rows[cur].id}`);
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [data, cur, router]);
  const pick = (k: string) => { setTab(k); setCur(0); window.history.replaceState(null, "", k === "PENDING" ? "/admin/review" : `/admin/review?tab=${k}`); };

  return (
    <>
      <PageHeader kicker="Console · verification" title="Review queue" sub="Check each extracted record against its source before it counts as verified." />
      <div className="mb-5 flex flex-col gap-3 border-b border-line md:flex-row md:items-end md:justify-between">
        <div role="tablist" className="scrollbar-none -mb-px flex overflow-x-auto">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => pick(k)}
              className={`h-10 pointer-coarse:h-11 shrink-0 border-b-2 px-3.5 text-[13.5px] font-semibold transition-colors ${tab === k ? "border-brand-700 text-ink" : "border-transparent text-muted hover:text-ink"}`}>{l}</button>
          ))}
        </div>
        <div className="relative mb-2 md:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input aria-label="Search titles" className="h-9 pointer-coarse:h-11 pl-9 text-sm" value={q} onChange={(e) => { setQ(e.target.value); setCur(0); }} placeholder="Search titles" />
        </div>
      </div>
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Skeleton className="h-80" /> : rows.length === 0 ? <Empty title="Queue is clear">No records in this view.</Empty> : (<>
        <p className="mb-2 flex justify-between text-[12.5px] text-muted"><span><span className="font-mono text-ink">{rows.length}</span> records</span><span className="hidden md:inline"><kbd className="font-mono">j</kbd>/<kbd className="font-mono">k</kbd> to move · <kbd className="font-mono">Enter</kbd> to open</span></p>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="stack-table w-full text-left md:min-w-[780px] text-sm">
            <thead className="border-b border-line bg-wash/60 text-[12px] text-muted">
              <tr><th className="px-4 py-2.5 font-medium">Scholarship</th><th className="px-4 py-2.5 font-medium">Status</th><th className="px-4 py-2.5 font-medium">Deadline</th><th className="px-4 py-2.5 font-medium">Complete</th><th className="px-4 py-2.5 font-medium">Source</th><th className="px-4 py-2.5 font-medium">Found</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => (
                <tr key={r.id} onMouseEnter={() => setCur(i)} aria-selected={i === cur} className={`group relative ${i === cur ? "bg-wash" : ""}`}>
                  <td className="px-4 py-3">
                    {i === cur && <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-brand-700" />}
                    <Link href={`/admin/review/${r.id}`} className="font-semibold group-hover:text-brand-700 max-md:block max-md:py-1.5 max-md:text-[15px]">{r.title}</Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">{r.provider ?? "No provider"}
                      {r.conflicts.length > 0 && <Badge tone="amber"><AlertTriangle className="size-3" />{r.conflicts.length} conflict{r.conflicts.length > 1 && "s"}</Badge>}
                      {r.isDemo && <DemoBadge />}{r.isLead && <LeadBadge />}
                    </div>
                  </td>
                  <td data-label="Status" className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td data-label="Deadline" className="px-4 py-3 font-mono text-[12.5px] text-ink-2">{r.closesOn ? fmtDate(r.closesOn) : <span className="text-warn">Missing</span>}</td>
                  <td data-label="Complete" className="px-4 py-3">
                    <span className="flex items-center gap-2"><span className="h-1.5 w-14 overflow-hidden rounded-full bg-wash"><span className={`block h-full rounded-full ${r.completeness < 0.5 ? "bg-warn-fill" : "bg-brand-500"}`} style={{ width: `${Math.round(r.completeness * 100)}%` }} /></span><span className="font-mono text-[12px]">{Math.round(r.completeness * 100)}%</span></span>
                  </td>
                  <td data-label="Source" className="px-4 py-3 text-ink-2">{r.source ?? "—"}</td>
                  <td data-label="Found" className="px-4 py-3 text-muted">{timeAgo(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>)}
    </>
  );

}
