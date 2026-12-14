"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bell, Bot, Compass, LayoutGrid, LogOut, Network, Settings, Shield, Bookmark } from "lucide-react";
import { api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import type { Notification } from "@/lib/types";
import { Logo } from "./Logo";

const NAV = [
  { href: "/dashboard", label: "For you", icon: LayoutGrid, guest: false },
  { href: "/scholarships", label: "Discover", icon: Compass, guest: true },
  { href: "/my", label: "My scholarships", icon: Bookmark, guest: false },
  { href: "/assistant", label: "Assistant", icon: Bot, guest: true },
  { href: "/graph", label: "Graph", icon: Network, guest: true },
];
const PUBLIC = ["/scholarships", "/assistant", "/graph"];
const isPublic = (p: string) => PUBLIC.some((x) => p === x || p.startsWith(x + "/"));

function useOutside(ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const on = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", on);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", on); document.removeEventListener("keydown", key); };
  }, [ref, close]);
}

function Notifications() {
  const { data, reload, setData } = useApi<{ items: Notification[]; unread: number }>("/me/notifications");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  useEffect(() => { const t = setInterval(reload, 60_000); return () => clearInterval(t); }, [reload]);
  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && data?.unread) {
      await api("/me/notifications/read", { method: "POST" }).catch(() => {});
      setData({ ...data, unread: 0 });
    }
  }
  return (
    <div ref={ref} className="relative">
      <button onClick={toggle} aria-expanded={open} aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ""}`}
        className="pressable relative grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-wash hover:text-ink">
        <Bell className="size-5" />
        {!!data?.unread && <span className="tnum absolute top-1.5 right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-warn px-1 text-[10px] font-bold text-white">{data.unread}</span>}
      </button>
      {open && (
        <div className="animate-rise absolute right-0 z-50 mt-2 w-[min(380px,calc(100vw-24px))] origin-top-right overflow-hidden rounded-2xl border border-line bg-white shadow-[var(--shadow-pop)]">
          <div className="border-b border-line px-4 py-3 font-semibold">Notifications</div>
          <div className="max-h-[420px] overflow-y-auto" data-lenis-prevent>
            {!data?.items.length && <p className="px-4 py-10 text-center text-sm text-muted">Nothing yet. New matches and deadline reminders show up here.</p>}
            {data?.items.map((n) => (
              <Link key={n.id} href={n.scholarshipId ? `/scholarships/${n.scholarshipId}` : "/dashboard"} onClick={() => setOpen(false)}
                className="block border-b border-line px-4 py-3 last:border-0 hover:bg-wash">
                <div className="flex items-start gap-2">
                  {!n.readAt && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-500" />}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{n.body}</p>
                    <p className="mt-1 text-xs text-muted">{timeAgo(n.createdAt)}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  if (!user) return null;
  const initials = user.fullName.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const staff = user.role !== "STUDENT";
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Account menu"
        className="pressable grid size-10 place-items-center rounded-xl bg-brand-700 text-sm font-bold text-white">{initials}</button>
      {open && (
        <div className="animate-rise absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-line bg-white p-1.5 shadow-[var(--shadow-pop)]">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <Link href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm hover:bg-wash"><Settings className="size-4" />Profile & settings</Link>
          {staff && <Link href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm hover:bg-wash"><Shield className="size-4" />Admin console</Link>}
          <button onClick={async () => { await logout(); router.push("/"); }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-bad hover:bg-bad-bg"><LogOut className="size-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

/** Desktop nav with a pill that slides to the active item. */
function DesktopNav({ path, nav }: { path: string; nav: typeof NAV }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  const [animate, setAnimate] = useState(false);
  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLElement>("[data-active=true]");
    setPill(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
    const t = setTimeout(() => setAnimate(true), 50);
    return () => clearTimeout(t);
  }, [path]);
  return (
    <div ref={wrap} className="relative hidden items-center gap-1 md:flex">
      {pill && <span aria-hidden className={`absolute top-0 h-10 rounded-xl bg-brand-50 ${animate ? "transition-all duration-300 ease-[var(--ease-out-quint)]" : ""}`} style={{ left: pill.x, width: pill.w }} />}
      {nav.map((n) => {
        const active = path === n.href || path.startsWith(n.href + "/");
        return (
          <Link key={n.href} href={n.href} data-active={active} aria-current={active ? "page" : undefined}
            className={`pressable relative z-10 inline-flex h-10 items-center rounded-xl px-3.5 text-[14.5px] font-semibold ${active ? "text-brand-700" : "text-ink-2 hover:text-ink"}`}>
            {n.label}
          </Link>
        );
      })}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const guestOk = isPublic(path);
  useEffect(() => {
    if (ready && !user && !guestOk) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [ready, user, path, router, guestOk]);
  if (!ready || (!user && !guestOk)) {
    return <div className="grid min-h-dvh place-items-center"><div className="size-8 animate-spin rounded-full border-2 border-line-2 border-t-brand-600" /></div>;
  }
  const nav = user ? NAV : NAV.filter((n) => n.guest);
  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-5 md:px-8" aria-label="Main">
          <div className="flex items-center gap-8">
            <Logo href={user ? "/dashboard" : "/"} />
            <DesktopNav path={path} nav={nav} />
          </div>
          <div className="flex items-center gap-1.5">
            {user ? <><Notifications /><UserMenu /></> : <>
              <Link href={`/login?next=${encodeURIComponent(path)}`} className="pressable inline-flex h-10 items-center rounded-xl px-3.5 text-[14.5px] font-semibold text-ink-2 hover:bg-wash hover:text-ink">Sign in</Link>
              <Link href="/register" className="pressable inline-flex h-10 items-center rounded-xl bg-brand-700 px-4 text-[14.5px] font-semibold text-white hover:bg-brand-900">Create profile</Link>
            </>}
          </div>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-[1240px] px-5 py-8 md:px-8 md:py-10">{children}</main>
      <nav aria-label="Main mobile" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }} className="fixed inset-x-0 bottom-0 z-40 grid border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {nav.map((n) => {
          const active = path === n.href || path.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
              className={`pressable flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? "text-brand-700" : "text-muted"}`}>
              <n.icon className="size-5" />{n.label.replace("My scholarships", "Mine")}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function PageHeader({ title, sub, action }: { title: string; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[28px] leading-tight font-bold md:text-[34px]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[15px] text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
