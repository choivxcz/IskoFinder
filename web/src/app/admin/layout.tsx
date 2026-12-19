"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ArrowLeft, ClipboardCheck, CopyCheck, Gauge, Rss, ScrollText, Users } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import { centerCurrent } from "@/lib/motion";

const NAV = [
  { href: "/admin", label: "Overview", icon: Gauge, admin: false },
  { href: "/admin/review", label: "Review queue", icon: ClipboardCheck, admin: false },
  { href: "/admin/duplicates", label: "Duplicates", icon: CopyCheck, admin: false },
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
    else if (ready && staff && !user.twoFactor) router.replace("/two-factor");
  }, [ready, user, staff, path, router]);
  const strip = useRef<HTMLElement>(null);
  useEffect(() => centerCurrent(strip.current), [path, staff]);
  if (!staff || !user.twoFactor) return <div className="grid min-h-dvh place-items-center"><div className="size-8 animate-spin rounded-full border-2 border-line-2 border-t-ink" /></div>;
  const nav = NAV.filter((n) => !n.admin || user.role === "ADMIN");
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="bg-brand-900 text-canvas lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex h-14 items-center justify-between px-5 lg:h-16">
          <Logo href="/admin" light />
        </div>
        <nav ref={strip} aria-label="Admin" className="relative flex gap-1 overflow-x-auto px-3 pb-3 scrollbar-none lg:flex-1 lg:flex-col lg:gap-0.5 lg:pt-4 lg:pb-0">
          <p className="eyebrow mb-1.5 hidden px-2.5 text-canvas/45 lg:block">Staff console</p>
          {nav.map((n) => {
            const active = n.href === "/admin" ? path === n.href : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={`flex h-9 pointer-coarse:h-11 shrink-0 items-center gap-3 rounded-md px-2.5 text-[13.5px] transition-colors ${active ? "bg-canvas/12 font-semibold text-canvas" : "text-canvas/70 hover:bg-canvas/6 hover:text-canvas"}`}>
                <n.icon className="size-4" strokeWidth={1.8} />{n.label}
              </Link>
            );
          })}
          <div className="hidden border-t border-canvas/12 pt-3 pb-4 lg:mt-auto lg:block">
            <p className="truncate px-2.5 text-[13px] font-semibold">{user.fullName}</p>
            <p className="truncate px-2.5 text-[12px] text-canvas/55">{user.role === "ADMIN" ? "Administrator" : "Verifier"}</p>
          </div>
          <Link href="/dashboard" className="flex h-9 pointer-coarse:h-11 shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] text-canvas/60 hover:text-canvas lg:mb-4"><ArrowLeft className="size-4" />Student app</Link>
        </nav>
      </aside>
      <main id="main" className="min-w-0 bg-canvas px-4 py-6 sm:px-5 md:py-8 md:px-10 md:py-10">{children}</main>
    </div>
  );
}
