"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bell, Bot, Compass, House, ListChecks, LogOut, Network, Search, Settings, Shield, UserRound } from "lucide-react";
import { api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { DISCLAIMER, timeAgo } from "@/lib/format";
import type { Notification } from "@/lib/types";
import { Logo } from "./Logo";

const NAV = [
  { href: "/dashboard", label: "Dashboard", short: "Home", icon: House, guest: false, tab: true, group: "Find" },
  { href: "/scholarships", label: "Discover", short: "Discover", icon: Compass, guest: true, tab: true, group: "Find" },
  { href: "/assistant", label: "Assistant", short: "Ask", icon: Bot, guest: true, tab: true, group: "Find" },
  { href: "/graph", label: "Knowledge graph", short: "Graph", icon: Network, guest: true, tab: false, group: "Find" },
  { href: "/my", label: "My scholarships", short: "Tracker", icon: ListChecks, guest: false, tab: true, group: "Yours" },
  { href: "/settings", label: "Profile & settings", short: "Profile", icon: UserRound, guest: false, tab: true, group: "Yours" },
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
        className="pressable relative grid size-10 place-items-center rounded-md text-ink-2 hover:bg-wash hover:text-ink pointer-coarse:size-11">
        <Bell className="size-5" />
        {!!data?.unread && <span className="tnum absolute top-1.5 right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand-700 px-1 font-mono text-[9.5px] text-canvas">{data.unread}</span>}
      </button>
      {open && (
        <div className={`animate-rise absolute z-50 overflow-hidden max-lg:fixed max-lg:inset-x-3 max-lg:top-[60px] max-lg:mt-0 sm:max-lg:left-auto sm:max-lg:w-[380px] lg:w-[380px] rounded-xl border border-line bg-surface shadow-[var(--shadow-pop)] ${up ? "bottom-full left-0 mb-2" : "lg:right-0 lg:mt-2"}`}>
          <div className="flex items-baseline justify-between border-b border-line px-4 py-3"><span className="font-display text-[18px] leading-none font-medium">Notifications</span><span className="eyebrow text-muted">{data?.items.length ?? 0} total</span></div>
          <div className="max-h-[min(420px,65dvh)] overflow-y-auto overscroll-contain" data-lenis-prevent>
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
        className={`pressable flex items-center gap-2.5 rounded-md text-left hover:bg-wash ${wide ? "w-full p-2" : "size-10 justify-center pointer-coarse:size-11"}`}>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-100 text-[12px] font-semibold text-brand-900">{initials}</span>
        {wide && <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold">{user.fullName}</span><span className="block truncate text-[12px] text-muted">{user.role === "STUDENT" ? "Student" : user.role === "ADMIN" ? "Administrator" : "Verifier"}</span></span>}
      </button>
      {open && (
        <div className={`animate-rise absolute z-50 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)] ${up ? "bottom-full left-0 mb-2" : "right-0 mt-2"}`}>
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <Link href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm pointer-coarse:py-3 hover:bg-wash"><Settings className="size-4" />Profile & settings</Link>
          <Link href="/graph" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm pointer-coarse:py-3 hover:bg-wash lg:hidden"><Network className="size-4" />Knowledge graph</Link>
          {staff && <Link href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm pointer-coarse:py-3 hover:bg-wash"><Shield className="size-4" />Admin console</Link>}
          <button onClick={async () => { await logout(); router.push("/"); }} className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2.5 text-sm pointer-coarse:py-3 text-bad hover:bg-bad-bg"><LogOut className="size-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

/** Sidebar nav, grouped. A 2px rail glides to the current page. */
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
  const groups = [...new Set(nav.map((n) => n.group))];
  return (
    <div ref={wrap} className="relative">
      {mark && <span aria-hidden className={`absolute left-0 w-[2px] rounded-full bg-brand-700 ${animate ? "transition-[top,height] duration-300 ease-[var(--ease-out)]" : ""}`} style={{ top: mark.y + 8, height: mark.h - 16 }} />}
      {groups.map((g) => (
        <div key={g} className="mb-5">
          <p className="eyebrow mb-1.5 px-4 text-muted/80">{g}</p>
          {nav.filter((n) => n.group === g).map((n) => {
            const active = path === n.href || path.startsWith(n.href + "/");
            return (
              <Link key={n.href} href={n.href} data-active={active} aria-current={active ? "page" : undefined}
                className={`relative mx-2 flex h-9 items-center gap-3 rounded-md px-2.5 text-[14px] pointer-coarse:h-11 transition-colors ${active ? "bg-wash font-semibold text-ink" : "text-ink-2 hover:bg-wash/70 hover:text-ink"}`}>
                <n.icon className={`size-[17px] ${active ? "text-brand-700" : "text-muted"}`} strokeWidth={1.8} />{n.label}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Search any page can reach: hands the query to the directory. "/" focuses it. */
function QuickSearch() {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(el.tagName) && !el.isContentEditable) { e.preventDefault(); ref.current?.focus(); }
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);
  return (
    <form role="search" className="relative w-full max-w-[420px]" onSubmit={(e) => {
      e.preventDefault();
      const q = ref.current?.value.trim();
      router.push(q ? `/scholarships?q=${encodeURIComponent(q)}` : "/scholarships");
    }}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input ref={ref} type="search" aria-label="Search scholarships" enterKeyHint="search" placeholder="Search scholarships, providers, places"
        className="h-9 w-full rounded-md border border-line bg-surface pr-10 pl-9 text-[13.5px] placeholder:text-muted transition-[border-color,box-shadow] duration-150 hover:border-line-2 focus:border-brand-700 focus:ring-4 focus:ring-brand-50 focus:outline-none" />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-line px-1.5 font-mono text-[11px] text-muted">/</kbd>
    </form>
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
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="hidden border-r border-line bg-canvas lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col" aria-label="Sidebar">
        <div className="flex h-16 items-center px-5"><Logo href={user ? "/dashboard" : "/"} /></div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto pt-4"><SideNav path={path} nav={nav} /></nav>
        <div className="border-t border-line p-2">
          {user ? <UserMenu up wide /> : <div className="grid gap-2 p-1">{guestCta}</div>}
        </div>
      </aside>

      <div className="min-w-0 pb-(--tabbar)">
        <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:hidden">
            <Logo href={user ? "/dashboard" : "/"} />
            <div className="flex items-center gap-1">
              <Link href="/scholarships" aria-label="Search scholarships" className="pressable grid size-10 place-items-center rounded-md text-ink-2 hover:bg-wash pointer-coarse:size-11"><Search className="size-5" /></Link>
              {user ? <><Notifications /><UserMenu /></> : <Link href="/login" className="inline-flex h-11 items-center px-2 text-[14px] font-semibold text-brand-700">Sign in</Link>}
            </div>
          </div>
          <div className="hidden h-16 items-center justify-between gap-6 px-8 lg:flex">
            <QuickSearch />
            <div className="flex items-center gap-2">
              {user && user.role !== "STUDENT" && <Link href="/admin" className="pressable inline-flex h-9 items-center gap-2 rounded-md px-3 text-[13.5px] font-medium text-ink-2 hover:bg-wash hover:text-ink"><Shield className="size-4" />Admin console</Link>}
              {user ? <Notifications /> : <div className="flex gap-2">{guestCta}</div>}
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 md:py-8 lg:px-10 lg:py-10">{user?.confirmEmail && <ConfirmEmail email={user.email} />}{children}</main>
        <footer className="mx-auto max-w-[1280px] border-t border-line px-4 py-5 text-[12px] leading-relaxed text-muted sm:px-6 lg:px-10">{DISCLAIMER} <Link href="/privacy" className="underline hover:text-ink">Privacy notice</Link> · <Link href="/terms" className="underline hover:text-ink">Terms of use</Link></footer>
      </div>

      <nav aria-label="Main mobile" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} className="tabbar fixed inset-x-0 bottom-0 z-40 grid border-t border-line bg-canvas/95 px-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {tabs.map((n) => {
          const active = path === n.href || path.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
              className={`pressable relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-brand-700" : "text-muted"}`}>
              {active && <span aria-hidden className="absolute top-0 h-[2px] w-8 rounded-full bg-brand-700" />}
              <n.icon className="size-[19px]" strokeWidth={active ? 2.1 : 1.8} />{n.short}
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
    <div className="mb-8 flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {kicker && <p className="eyebrow mb-2.5 text-brand-700">{kicker}</p>}
        <h1 className="text-[28px] leading-[1.1] tracking-[-0.01em] md:text-[34px]">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-2">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}

/** Shown until the student proves the address is theirs; everything else keeps working meanwhile. */
function ConfirmEmail({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);
  async function send() {
    setState("busy");
    setErr(null);
    try { await api("/auth/verify-email/send", { method: "POST" }); setState("sent"); }
    catch (e) { setErr((e as Error).message); setState("idle"); }
  }
  return (
    <div role="status" className="mb-6 flex flex-col gap-2 rounded-xl border border-info-line bg-info-bg px-4 py-3 text-[13.5px] text-info sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 break-words">{err ?? (state === "sent" ? <>New link sent to <strong className="font-semibold">{email}</strong>. Check your spam folder if you don&rsquo;t see it.</>
        : <>Confirm your email: open the link we sent to <strong className="font-semibold">{email}</strong>.</>)}</p>
      {state !== "sent" && <button type="button" onClick={send} disabled={state === "busy"} className="tap shrink-0 self-start text-left font-semibold underline underline-offset-2 disabled:opacity-60">{state === "busy" ? "Sending…" : "Send it again"}</button>}
    </div>
  );
}
