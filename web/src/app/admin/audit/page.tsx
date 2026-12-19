"use client";
import { Fragment, useState } from "react";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { ErrorNote, Input, Select, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtDate } from "@/lib/format";

type Row = { id: number; actor: string; action: string; entityType: string | null; entityId: number | null; details: Record<string, unknown> | null; ip: string | null; at: string };

export default function AuditPage() {
  const { data, error, reload } = useApi<{ items: Row[] }>("/admin/audit");
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  const actions = [...new Set((data?.items ?? []).map((r) => r.action))].sort();
  const rows = (data?.items ?? []).filter((r) => (!action || r.action === action) && (!q || `${r.actor} ${r.action} ${r.entityType ?? ""} ${r.entityId ?? ""} ${JSON.stringify(r.details ?? {})}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHeader kicker="Console · security" title="Audit log" sub="The last 300 security-relevant actions: sign-ins, profile and consent changes, verification, deletions." />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:w-72"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><Input aria-label="Search the log" className="h-9 pointer-coarse:h-11 pl-9 text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search actor, action, target" /></div>
        <Select aria-label="Filter by action" className="h-9 pointer-coarse:h-11 text-sm sm:w-56" value={action} onChange={(e) => setAction(e.target.value)}><option value="">All actions</option>{actions.map((x) => <option key={x}>{x}</option>)}</Select>
        <p className="text-[12.5px] text-muted sm:ml-auto"><span className="font-mono text-ink">{rows.length}</span> entries</p>
      </div>
      {!data ? <Skeleton className="h-80" /> : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="stack-table w-full text-left md:min-w-[760px] text-sm">
            <thead className="border-b border-line bg-wash/60 text-[12px] text-muted"><tr><th className="px-4 py-2.5 font-medium">When</th><th className="px-4 py-2.5 font-medium">Who</th><th className="px-4 py-2.5 font-medium">Action</th><th className="px-4 py-2.5 font-medium">Target</th><th className="px-4 py-2.5 font-medium">Details</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr className="align-top hover:bg-wash/40">
                    <td className="px-4 py-2.5 font-mono text-[12px] whitespace-nowrap text-muted">{fmtDate(r.at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                    <td data-label="Who" className="px-4 py-2.5">{r.actor}</td>
                    <td data-label="Action" className="px-4 py-2.5"><span className="rounded-[4px] bg-wash px-1.5 py-0.5 font-mono text-[11.5px] font-semibold">{r.action}</span></td>
                    <td data-label="Target" className="px-4 py-2.5 text-muted">{r.entityType ? `${r.entityType} #${r.entityId ?? ""}` : "—"}</td>
                    <td className="px-4 py-2.5">{r.details ? <button onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} className="tap block max-w-full truncate text-left md:max-w-md font-mono text-xs text-muted hover:text-ink">{open === r.id ? "Hide details" : JSON.stringify(r.details)}</button> : null}</td>
                  </tr>
                  {open === r.id && r.details && <tr><td colSpan={5} className="bg-wash/60 px-4 py-3"><pre className="overflow-x-auto font-mono text-[12px] whitespace-pre-wrap text-ink-2">{JSON.stringify(r.details, null, 2)}</pre></td></tr>}
                </Fragment>
              ))}
              {!rows.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">No entries match.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
