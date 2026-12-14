"use client";
import Link from "next/link";
import { useState } from "react";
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
  const [tab, setTab] = useState("PENDING");
  const [q, setQ] = useState("");
  const qs = tab === "conflicts" ? "conflicts_only=true" : tab ? `verification=${tab}` : "";
  const { data, error, reload } = useApi<{ items: Row[] }>(`/admin/scholarships?${qs}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  return (
    <>
      <PageHeader kicker="Console · verification" title="Review queue" sub="Check each extracted record against its source before it counts as verified." />
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div role="tablist" className="flex gap-1 overflow-x-auto">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`pressable h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold ${tab === k ? "bg-brand-700 text-canvas" : "text-ink-2 hover:bg-wash"}`}>{l}</button>
          ))}
        </div>
        <div className="relative md:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input aria-label="Search titles" className="h-10 pl-9 text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles" />
        </div>
      </div>
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Skeleton className="h-80" /> : data.items.length === 0 ? <Empty title="Queue is clear">No records in this view.</Empty> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
              <tr><th className="px-4 py-3">Scholarship</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Deadline</th><th className="px-4 py-3">Complete</th><th className="px-4 py-3">Source</th><th className="px-4 py-3">Found</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((r) => (
                <tr key={r.id} className="group hover:bg-wash/60">
                  <td className="px-4 py-3">
                    <Link href={`/admin/review/${r.id}`} className="font-semibold group-hover:text-brand-700">{r.title}</Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">{r.provider ?? "No provider"}
                      {r.conflicts.length > 0 && <Badge tone="amber"><AlertTriangle className="size-3" />{r.conflicts.length} conflict{r.conflicts.length > 1 && "s"}</Badge>}
                      {r.isDemo && <DemoBadge />}{r.isLead && <LeadBadge />}
                    </div>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="tnum px-4 py-3 text-ink-2">{r.closesOn ? fmtDate(r.closesOn) : "—"}</td>
                  <td className="px-4 py-3"><span className="tnum font-semibold">{Math.round(r.completeness * 100)}%</span></td>
                  <td className="px-4 py-3 text-ink-2">{r.source ?? "—"}</td>
                  <td className="px-4 py-3 text-muted">{timeAgo(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
