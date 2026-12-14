"use client";
import { PageHeader } from "@/components/AppShell";
import { Badge, ErrorNote, Select, Skeleton } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import type { User } from "@/lib/types";

export default function UsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();
  const { data, error, reload, setData } = useApi<{ items: User[] }>("/admin/users");
  async function patch(u: User, body: Record<string, unknown>) {
    try { const n = await api<User>(`/admin/users/${u.id}`, { method: "PATCH", body }); setData({ items: data!.items.map((x) => (x.id === u.id ? n : x)) }); toast("User updated"); }
    catch (e) { toast((e as ApiError).message, "error"); }
  }
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  return (
    <>
      <PageHeader kicker="Console · people" title="Users" sub="Roles control access. Student profile data is not shown here." />
      {!data ? <Skeleton className="h-80" /> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase"><tr><th className="px-4 py-3">User</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">Joined</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3"><span className="font-semibold">{u.fullName}</span><span className="block text-xs text-muted">{u.email}</span></td>
                  <td className="px-4 py-3">
                    <Select aria-label={`Role for ${u.fullName}`} className="h-9 w-36 text-sm" value={u.role} disabled={u.id === me?.id} onChange={(e) => patch(u, { role: e.target.value })}>
                      <option value="STUDENT">Student</option><option value="VERIFIER">Verifier</option><option value="ADMIN">Admin</option>
                    </Select>
                  </td>
                  <td className="px-4 py-3">
                    <button disabled={u.id === me?.id} onClick={() => patch(u, { is_active: !u.isActive })} className="pressable disabled:opacity-50">
                      <Badge tone={u.isActive ? "green" : "red"}>{u.isActive ? "Active" : "Suspended"}</Badge>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-muted">{timeAgo(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
