"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { Badge, ErrorNote, Input, Select, Skeleton } from "@/components/ui";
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
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  const rows = (data?.items ?? []).filter((u) => (!role || u.role === role) && (!q || `${u.fullName} ${u.email}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHeader kicker="Console · people" title="Users" sub="Roles control access. Student profile data is not shown here." />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:w-72"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" /><Input aria-label="Search users" className="h-9 pointer-coarse:h-11 pl-9 text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" /></div>
        <Select aria-label="Filter by role" className="h-9 pointer-coarse:h-11 text-sm sm:w-40" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option><option value="STUDENT">Students</option><option value="VERIFIER">Verifiers</option><option value="ADMIN">Admins</option></Select>
        <p className="text-[12.5px] text-muted sm:ml-auto"><span className="font-mono text-ink">{rows.length}</span> of {data?.items.length ?? 0} users</p>
      </div>
      {!data ? <Skeleton className="h-80" /> : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="stack-table w-full text-left md:min-w-[760px] text-sm">
            <thead className="border-b border-line bg-wash/60 text-[12px] text-muted"><tr><th className="px-4 py-3 font-medium">User</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">Two-step</th><th className="px-4 py-3">Joined</th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3"><span className="font-semibold">{u.fullName}</span><span className="block text-xs text-muted">{u.email}</span></td>
                  <td data-label="Role" className="px-4 py-3">
                    <Select aria-label={`Role for ${u.fullName}`} className="h-9 pointer-coarse:h-11 !w-36 text-sm" value={u.role} disabled={u.id === me?.id} onChange={(e) => patch(u, { role: e.target.value })}>
                      <option value="STUDENT">Student</option><option value="VERIFIER">Verifier</option><option value="ADMIN">Admin</option>
                    </Select>
                  </td>
                  <td data-label="Account" className="px-4 py-3">
                    <button disabled={u.id === me?.id} onClick={() => patch(u, { is_active: !u.isActive })} className="tap pressable disabled:opacity-50">
                      <Badge tone={u.isActive ? "green" : "red"}>{u.isActive ? "Active" : "Suspended"}</Badge>
                    </button>
                  </td>
                  <td data-label="Two-step" className="px-4 py-3">
                    {u.role === "STUDENT" ? <span className="text-muted">-</span> : u.twoFactor ? (
                      <span className="flex items-center gap-2"><Badge tone="green">On</Badge>
                        {u.id !== me?.id && <button className="tap text-[12.5px] font-semibold text-brand-700 hover:underline"
                          onClick={() => confirm(`Reset two-step sign-in for ${u.fullName}? They will set it up again at their next sign-in, and every device they are signed in on is signed out.`) && patch(u, { reset_two_factor: true })}>Reset</button>}
                      </span>
                    ) : <Badge tone="gray">Not set up</Badge>}
                  </td>
                  <td data-label="Joined" className="px-4 py-3 text-muted" title={u.createdAt}>{timeAgo(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
