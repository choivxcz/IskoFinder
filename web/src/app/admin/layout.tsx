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
  if (!staff) return <div className="grid min-h-dvh place-items-center"><div className="size-8 animate-spin rounded-full border-2 border-line-2 border-t-ink" /></div>;
  const nav = NAV.filter((n) => !n.admin || user.role === "ADMIN");
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="border-b border-line bg-wash lg:sticky lg:border-r lg:border-b-0 lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex h-16 items-center justify-between px-5 lg:h-[72px]"><Logo href="/admin" /></div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-3 pb-3 scrollbar-none lg:flex-1 lg:flex-col lg:gap-0 lg:gap-0.5 lg:px-3 lg:pb-0">
          {nav.map((n) => {
            const active = n.href === "/admin" ? path === n.href : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={`flex h-10 shrink-0 items-center gap-3 rounded-sm px-3 text-[14px] font-medium transition-colors ${active ? "bg-surface text-brand-700 shadow-[var(--shadow-card)] ring-1 ring-line" : "text-ink-2 hover:bg-surface/70 hover:text-ink"}`}>
                <n.icon className="size-4" strokeWidth={1.8} />{n.label}
              </Link>
            );
          })}
          <Link href="/dashboard" className="flex h-10 shrink-0 items-center gap-2 px-3 text-[13.5px] text-muted hover:text-ink lg:mt-auto lg:mb-6"><ArrowLeft className="size-4" />Student app</Link>
        </nav>
      </aside>
      <main id="main" className="min-w-0 px-5 py-8 md:px-12 md:py-12">{children}</main>
    </div>
  );
}
