"use client";
import { PageHeader } from "@/components/AppShell";
import { ErrorNote, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fmtDate } from "@/lib/format";

type Row = { id: number; actor: string; action: string; entityType: string | null; entityId: number | null; details: Record<string, unknown> | null; ip: string | null; at: string };

export default function AuditPage() {
  const { data, error, reload } = useApi<{ items: Row[] }>("/admin/audit");
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  return (
    <>
      <PageHeader kicker="Console · security" title="Audit log" sub="The last 300 security-relevant actions: sign-ins, profile and consent changes, verification, deletions." />
      {!data ? <Skeleton className="h-80" /> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase"><tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Who</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Target</th><th className="px-4 py-3">Details</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.items.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="tnum px-4 py-2.5 whitespace-nowrap text-muted">{fmtDate(r.at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                  <td className="px-4 py-2.5">{r.actor}</td>
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold">{r.action}</td>
                  <td className="px-4 py-2.5 text-muted">{r.entityType ? `${r.entityType} #${r.entityId ?? ""}` : "—"}</td>
                  <td className="max-w-md truncate px-4 py-2.5 font-mono text-xs text-muted" title={r.details ? JSON.stringify(r.details) : ""}>{r.details ? JSON.stringify(r.details) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
