"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft, ClipboardCheck, Gauge, Rss, ScrollText, Users } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";

const NAV = [
  { href: "/admin", label: "Overview", icon: Gauge, admin: false },
  { href: "/admin/review", label: "Review queue", icon: ClipboardCheck, admin: false },
  { href: "/admin/sources", label: "Sources & jobs", icon: Rss, admin: false },
  { href: "/admin/users", label: "Users", icon: Users, admin: true },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText, admin: true },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const staff = user && user.role !== "STUDENT";
  useEffect(() => {
    if (ready && !user) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (ready && user && !staff) router.replace("/dashboard");
  }, [ready, user, staff, path, router]);
  if (!staff) return <div className="grid min-h-dvh place-items-center"><div className="size-8 animate-spin rounded-full border-2 border-line-2 border-t-brand-600" /></div>;
  const nav = NAV.filter((n) => !n.admin || user.role === "ADMIN");
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="border-b border-line bg-white lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-b-0">
        <div className="flex h-16 items-center justify-between px-5"><Logo href="/admin" /><span className="rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-bold text-white">STAFF</span></div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
          {nav.map((n) => {
            const active = n.href === "/admin" ? path === n.href : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={`pressable flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[14.5px] font-semibold ${active ? "bg-brand-50 text-brand-700" : "text-ink-2 hover:bg-wash"}`}>
                <n.icon className="size-4" />{n.label}
              </Link>
            );
          })}
          <Link href="/dashboard" className="flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[14.5px] font-semibold text-muted hover:bg-wash lg:mt-6"><ArrowLeft className="size-4" />Student app</Link>
        </nav>
      </aside>
      <main id="main" className="min-w-0 px-5 py-8 md:px-10">{children}</main>
    </div>
  );
}
