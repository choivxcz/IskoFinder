"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bell, Bot, Compass, House, ListChecks, LogOut, Network, Settings, Shield, UserRound } from "lucide-react";
import { api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import type { Notification } from "@/lib/types";
import { Logo } from "./Logo";

const NAV = [
  { href: "/dashboard", label: "Home", icon: House, guest: false, tab: true },
  { href: "/scholarships", label: "Discover", icon: Compass, guest: true, tab: true },
  { href: "/assistant", label: "Assistant", icon: Bot, guest: true, tab: true },
  { href: "/my", label: "Tracker", icon: ListChecks, guest: false, tab: true },
  { href: "/settings", label: "Profile", icon: UserRound, guest: false, tab: true },
  { href: "/graph", label: "Knowledge graph", icon: Network, guest: true, tab: false },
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

function Notifications({ up = false }: { up?: boolean }) {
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
        className="pressable relative grid size-10 place-items-center rounded-sm text-ink-2 hover:bg-subtle hover:text-ink">
        <Bell className="size-5" />
        {!!data?.unread && <span className="tnum absolute top-1.5 right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand-700 px-1 font-mono text-[9.5px] text-canvas">{data.unread}</span>}
      </button>
      {open && (
        <div className={`animate-rise absolute z-50 w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-pop)] ${up ? "bottom-full left-0 mb-2" : "right-0 mt-2"}`}>
          <div className="flex items-baseline justify-between border-b border-line px-4 py-3"><span className="font-display text-[18px] leading-none font-medium">Notifications</span><span className="eyebrow text-muted">{data?.items.length ?? 0} total</span></div>
          <div className="max-h-[420px] overflow-y-auto" data-lenis-prevent>
            {!data?.items.length && <p className="px-4 py-10 text-center text-sm text-muted">Nothing yet. New matches and deadline reminders show up here.</p>}
            {data?.items.map((n) => (
              <Link key={n.id} href={n.scholarshipId ? `/scholarships/${n.scholarshipId}` : "/dashboard"} onClick={() => setOpen(false)}
                className="block border-b border-line px-4 py-3 last:border-0 hover:bg-wash">
                <div className="flex items-start gap-2">
                  {!n.readAt && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-700" />}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{n.body}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted">{timeAgo(n.createdAt)}</p>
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

function UserMenu({ up = false, wide = false }: { up?: boolean; wide?: boolean }) {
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
        className={`pressable flex items-center gap-2.5 rounded-sm text-left hover:bg-subtle ${wide ? "w-full p-1.5" : ""}`}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-700 text-[13px] font-semibold text-canvas">{initials}</span>
        {wide && <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold">{user.fullName}</span><span className="block truncate text-[12px] text-muted">{user.role === "STUDENT" ? "Student" : user.role === "ADMIN" ? "Administrator" : "Verifier"}</span></span>}
      </button>
      {open && (
        <div className={`animate-rise absolute z-50 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)] ${up ? "bottom-full left-0 mb-2" : "right-0 mt-2"}`}>
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <Link href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm hover:bg-wash"><Settings className="size-4" />Profile & settings</Link>
          <Link href="/graph" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm hover:bg-wash lg:hidden"><Network className="size-4" />Knowledge graph</Link>
          {staff && <Link href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm hover:bg-wash"><Shield className="size-4" />Admin console</Link>}
          <button onClick={async () => { await logout(); router.push("/"); }} className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm text-bad hover:bg-bad-bg"><LogOut className="size-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

/** Sidebar nav: the active row's background glides to the current page. */
function SideNav({ path, nav }: { path: string; nav: typeof NAV }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ y: number; h: number } | null>(null);
  const [animate, setAnimate] = useState(false);
  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLElement>("[data-active=true]");
    setMark(el ? { y: el.offsetTop, h: el.offsetHeight } : null);
    const t = setTimeout(() => setAnimate(true), 50);
    return () => clearTimeout(t);
  }, [path]);
  return (
    <div ref={wrap} className="relative flex flex-col gap-0.5">
      {mark && <span aria-hidden className={`absolute inset-x-0 rounded-sm border border-line bg-surface shadow-[var(--shadow-card)] ${animate ? "transition-all duration-300 ease-[var(--ease-out-quint)]" : ""}`} style={{ top: mark.y, height: mark.h }} />}
      {nav.map((n) => {
        const active = path === n.href || path.startsWith(n.href + "/");
        return (
          <Link key={n.href} href={n.href} data-active={active} aria-current={active ? "page" : undefined}
            className={`relative flex h-10 items-center gap-3 rounded-sm px-3 text-[14px] font-medium transition-colors ${active ? "text-brand-700" : "text-ink-2 hover:text-ink"}`}>
            <n.icon className="size-[18px]" strokeWidth={1.8} />{n.label}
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
    return <div className="grid min-h-dvh place-items-center"><div className="size-8 animate-spin rounded-full border-2 border-line-2 border-t-brand-700" /></div>;
  }
  const nav = user ? NAV : NAV.filter((n) => n.guest);
  const tabs = nav.filter((n) => n.tab);
  const guestCta = <>
    <Link href={`/login?next=${encodeURIComponent(path)}`} className="pressable inline-flex h-10 items-center justify-center rounded-sm border border-line-2 bg-surface px-4 text-[14px] font-semibold hover:bg-wash">Sign in</Link>
    <Link href="/register" className="pressable inline-flex h-10 items-center justify-center rounded-sm bg-brand-700 px-4 text-[14px] font-semibold text-canvas hover:bg-brand-900">Create profile</Link>
  </>;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="hidden border-r border-line bg-wash lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col" aria-label="Sidebar">
        <div className="flex h-[72px] items-center px-5"><Logo href={user ? "/dashboard" : "/"} /></div>
        <nav aria-label="Main" className="flex-1 px-3 pt-2"><SideNav path={path} nav={nav} /></nav>
        <div className="border-t border-line p-3">
          {user ? <div className="flex items-center gap-1"><div className="min-w-0 flex-1"><UserMenu up wide /></div><Notifications up /></div>
            : <div className="grid gap-2">{guestCta}</div>}
        </div>
      </aside>

      <div className="min-w-0 pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur-md lg:hidden">
          <Logo href={user ? "/dashboard" : "/"} />
          <div className="flex items-center gap-1.5">{user ? <><Notifications /><UserMenu /></> : <Link href="/login" className="px-2 text-[14px] font-semibold text-brand-700">Sign in</Link>}</div>
        </header>
        <main id="main" className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6 md:py-8 lg:px-8 lg:py-10">{children}</main>
      </div>

      <nav aria-label="Main mobile" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} className="fixed inset-x-0 bottom-0 z-40 grid border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {tabs.map((n) => {
          const active = path === n.href || path.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
              className={`pressable relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-brand-700" : "text-muted"}`}>
              <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${active ? "bg-brand-50" : ""}`}><n.icon className="size-[19px]" strokeWidth={1.8} /></span>{n.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** Page title block for inner pages: serif title, one line of context, optional action. */
export function PageHeader({ title, sub, action, kicker }: { title: string; sub?: React.ReactNode; action?: React.ReactNode; kicker?: string }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {kicker && <p className="eyebrow mb-2 text-muted">{kicker}</p>}
        <h1 className="text-[26px] leading-[1.15] md:text-[32px]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[14.5px] text-ink-2">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
