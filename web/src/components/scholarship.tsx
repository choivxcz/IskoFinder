"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, Bookmark, CalendarClock, Check, CircleHelp, ExternalLink, Globe, MapPin, ShieldCheck, Sparkles, X, Eye } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, LEVEL, MATCH, STATUS, daysUntil, deadlineText, peso } from "@/lib/format";
import type { Card, Check as CheckT, Match, Provenance, Status } from "@/lib/types";
import { Badge, DemoBadge, LeadBadge } from "./ui";
import { useToast } from "./Toast";
import { gsap, useGSAP } from "@/lib/motion";

export function StatusBadge({ status }: { status: Status }) {
  const s = STATUS[status];
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}

export function MatchBadge({ match }: { match: Match | null }) {
  if (!match) return null;
  const m = MATCH[match.result];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

/** Compatibility ring: share of checkable requirements met. Draws once when it enters. */
export function ScoreRing({ value, size = 44, stroke = 4, tone = "teal", label = true }: { value: number; size?: number; stroke?: number; tone?: string; label?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ref = useRef<SVGCircleElement>(null);
  useGSAP(() => {
    gsap.fromTo(ref.current, { strokeDashoffset: c }, { strokeDashoffset: c * (1 - value / 100), duration: 0.9, ease: "expo.out", delay: 0.05 });
  }, { dependencies: [value] });
  const color = { teal: "#2a4f63", green: "#25845a", amber: "#c58b32", red: "#c65353", gray: "#a3aba3", blue: "#2a4f63", brand: "#174c3c" }[tone] ?? "#174c3c";
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(value)}% of requirements met`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e4e8de" strokeWidth={stroke} />
        <circle ref={ref} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      {label && <span className="tnum absolute font-display text-ink" style={{ fontSize: Math.max(11, size * 0.26) }}>{Math.round(value)}</span>}
    </div>
  );
}

export function SaveButton({ id, saved, onChange, className = "" }: { id: number; saved: boolean; onChange?: (v: boolean) => void; className?: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const [on, setOn] = useState(saved);
  const [bump, setBump] = useState(0);
  const [prevSaved, setPrevSaved] = useState(saved);
  if (saved !== prevSaved) { setPrevSaved(saved); setOn(saved); }
  const router = useRouter();
  async function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!user) { router.push(`/login?next=/scholarships/${id}`); return; }
    const next = !on;
    setOn(next);
    if (next) setBump((b) => b + 1);
    try {
      await api(`/me/saved/${id}`, { method: next ? "POST" : "DELETE" });
      onChange?.(next);
      toast(next ? "Saved. We'll remind you before the deadline." : "Removed from saved");
    } catch {
      setOn(!next);
      toast("Couldn't update saved scholarships", "error");
    }
  }
  return (
    <button onClick={toggle} aria-pressed={on} aria-label={on ? "Remove from saved" : "Save scholarship"}
      className={`pressable grid size-10 place-items-center rounded-sm border pointer-coarse:size-11 transition-colors ${on ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line bg-surface text-muted hover:border-line-2 hover:text-ink"} ${className}`}>
      <Bookmark key={bump} className={`size-[18px] ${on ? "fill-current animate-pop" : ""}`} />
    </button>
  );
}


const SEG: Record<string, string> = { MATCH: "bg-ok-fill", VERIFY: "bg-warn-fill", MISSING: "bg-line-2", NO_MATCH: "bg-bad-fill" };

/** Segmented rule readiness bar: one segment per checkable rule, coloured by outcome, with a summary on hover or focus. */
export function MatchRuler({ checks, className = "", popover = true }: { checks: CheckT[]; className?: string; popover?: boolean }) {
  if (!checks.length) return null;
  const n = (o: string) => checks.filter((c) => c.outcome === o).length;
  return (
    <div className={`group/ruler relative ${className}`} tabIndex={popover ? 0 : undefined} aria-label={`${n("MATCH")} of ${checks.length} rules met, ${n("MISSING")} need info, ${n("VERIFY")} to verify, ${n("NO_MATCH")} not met`}>
      <div className="flex gap-[3px]" aria-hidden>
        {checks.slice(0, 8).map((c) => <span key={c.key} data-seg className={`h-1.5 flex-1 origin-left rounded-full ${SEG[c.outcome]}`} />)}
      </div>
      {popover && (
        <div role="tooltip" className="pointer-events-none absolute top-full right-0 z-30 mt-2 w-52 rounded-xl border border-line bg-surface p-3 text-[12.5px] opacity-0 shadow-[var(--shadow-pop)] transition-opacity duration-150 group-hover/ruler:opacity-100 group-focus-visible/ruler:opacity-100">
          {([["Met", n("MATCH"), "bg-ok-fill"], ["Need info", n("MISSING"), "bg-line-2"], ["To verify", n("VERIFY"), "bg-warn-fill"], ["Not met", n("NO_MATCH"), "bg-bad-fill"]] as const).map(([k, v, c]) => (
            <p key={k} className="flex items-center justify-between py-0.5"><span className="flex items-center gap-2 text-ink-2"><span className={`size-2 rounded-full ${c}`} />{k}</span><span className="font-mono">{v}</span></p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Plain-language count: what failed, else what is still to confirm, else all met. Never "Likely · 0/7". */
export function ruleSummary(checks: CheckT[]) {
  const n = (o: string) => checks.filter((c) => c.outcome === o).length;
  const met = n("MATCH"), no = n("NO_MATCH"), open = n("VERIFY") + n("MISSING");
  if (no) return `${no} not met`;
  if (open) return met ? `${met} met · ${open} to confirm` : `${open} to confirm`;
  return `All ${checks.length} met`;
}

const RESULT_INK = (r: string) => r === "NOT_QUALIFIED" ? "text-bad" : r === "QUALIFIED" || r === "LIKELY_QUALIFIED" ? "text-ok" : "text-warn";

/** Match verdict, rule summary and readiness bar: one block, used by every list. */
export function MatchMeta({ m, short = false }: { m: Match; short?: boolean }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3 text-[12.5px]">
        <span className={`font-semibold ${RESULT_INK(m.result)}`}>{short ? MATCH[m.result].short : MATCH[m.result].label}</span>
        <span className="font-mono text-[11.5px] whitespace-nowrap text-muted">{ruleSummary(m.checks)}</span>
      </div>
      <MatchRuler checks={m.checks} />
    </div>
  );
}

function trust(s: Card) {
  const verified = s.verification === "VERIFIED";
  return s.isDemo ? <DemoBadge /> : s.isLead && !verified ? <LeadBadge /> : verified ? <Badge tone="green"><ShieldCheck className="size-3" />Verified</Badge> : null;
}

export function sourceHost(u?: string | null) {
  try { return u ? new URL(u).hostname.replace(/^www\./, "") : null; } catch { return null; }
}

/** Where the record came from, on every result. A link only where the row isn't already one big link. */
export function SourceLine({ s, link = false }: { s: Card; link?: boolean }) {
  const host = sourceHost(s.sourceUrl);
  const gov = !!host && /\.gov\.ph$|\.edu\.ph$/.test(host);
  const cls = "mt-2.5 inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-[12px]";
  const tone = gov ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line bg-wash text-ink-2";
  const body = <>
    <Globe className="size-3.5 shrink-0" />
    <span className="shrink-0 text-muted">Source</span>
    <span className="truncate font-semibold">{host ?? "No link on record"}</span>
    {gov && <span className="shrink-0 text-[11px]">· {host!.endsWith(".edu.ph") ? "school site" : "government site"}</span>}
    {link && host && <ExternalLink className="size-3 shrink-0" />}
  </>;
  return link && host
    ? <a href={s.sourceUrl!} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Open the source on ${host}`}
        className={`${cls} ${tone} relative z-10 w-fit transition-colors hover:border-brand-500 pointer-coarse:py-2 hover:text-brand-700`}>{body}</a>
    : <span className={`${cls} ${tone} w-fit`}>{body}</span>;
}

export function moneyOf(s: Card) {
  return [
    s.monthlyAllowance ? `${peso(s.monthlyAllowance)}/mo stipend` : null,
    ...s.benefits.filter((b) => b !== "OTHER" && (b !== "MONTHLY_ALLOWANCE" || !s.monthlyAllowance)).map((b) => BENEFIT[b]),
  ].filter(Boolean).slice(0, 3);
}

export function DeadlineChip({ s }: { s: Card }) {
  const days = daysUntil(s.closesOn);
  const urgent = days !== null && days >= 0 && days <= 7;
  return (
    <span className={`inline-flex h-6 items-center gap-1 rounded-full border px-2.5 font-mono text-[11.5px] whitespace-nowrap ${urgent ? "border-warn-line bg-warn-bg text-warn" : "border-line text-ink-2"}`}>
      <CalendarClock className="size-3" />{deadlineText(s.closesOn, s.status)}
    </span>
  );
}

/** Directory row: dense enough to compare many results, one divider apart instead of one card each. */
export function ScholarshipRow({ s }: { s: Card }) {
  const days = daysUntil(s.closesOn);
  const closed = s.status === "CLOSED" || (days !== null && days < 0);
  const money = moneyOf(s);
  const where = (s.locations.slice(0, 2).join(", ") || "Location not stated") + (s.locations.length > 2 ? ` +${s.locations.length - 2}` : "");
  return (
    <li className={`group relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-4 px-4 py-5 transition-colors hover:bg-wash/60 sm:grid-cols-[minmax(0,1fr)_240px_auto] sm:gap-x-8 sm:px-5 ${closed ? "opacity-75" : ""}`}>
      <div className="min-w-0">
        <div className="flex items-center gap-x-2 gap-y-1 max-sm:flex-wrap">
          <span className="min-w-0 truncate text-[12.5px] font-medium text-ink-2">{s.provider ?? "Provider not disclosed"}</span>
          {trust(s)}
        </div>
        <h3 className="mt-1.5 font-display text-[18.5px] leading-[1.25] font-medium text-ink">
          {/* The title link covers the whole row; the save button sits above it. */}
          <Link href={`/scholarships/${s.id}`} className="after:absolute after:inset-0 group-hover:text-brand-700 focus-visible:outline-offset-4">{s.title}</Link>
        </h3>
        <p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-muted">
          <MapPin className="size-3.5 shrink-0" />
          <span className="line-clamp-1">{where}{s.levels.length > 0 && ` · ${s.levels.map((l) => LEVEL[l] ?? l).join(", ")}`}</span>
        </p>
        {money.length > 0 && <p className="mt-2 font-mono text-[12.5px] text-ink">{money.join("\u00a0· ")}</p>}
        <div><SourceLine s={s} link /></div>
      </div>
      <div className="col-span-2 row-start-2 flex flex-col gap-3 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:pt-0.5">
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={s.status} /><DeadlineChip s={s} /></div>
        {s.match && <MatchMeta m={s.match} short />}
      </div>
      <SaveButton id={s.id} saved={s.saved} className="relative z-10 col-start-2 row-start-1 size-9 sm:col-start-3" />
    </li>
  );
}

export function RowSkeleton() {
  return (
    <li className="grid gap-x-8 gap-y-4 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_240px_36px]" aria-hidden>
      <div><div className="skeleton h-3.5 w-40 rounded" /><div className="skeleton mt-3 h-5 w-4/5 rounded" /><div className="skeleton mt-2.5 h-3.5 w-1/2 rounded" /></div>
      <div><div className="skeleton h-6 w-32 rounded-full" /><div className="skeleton mt-4 h-1.5 w-full rounded-full" /></div>
    </li>
  );
}

const PILL: Record<string, [React.ReactNode, string]> = {
  MATCH: [<Check key="m" className="size-3" strokeWidth={2.6} />, "text-ok"],
  MISSING: [<CircleHelp key="q" className="size-3" />, "text-muted"],
  VERIFY: [<Eye key="v" className="size-3" />, "text-warn"],
  NO_MATCH: [<X key="x" className="size-3" strokeWidth={2.6} />, "text-bad"],
};

export function ScholarshipCard({ s, onSavedChange }: { s: Card; onSavedChange?: (v: boolean) => void }) {
  const days = daysUntil(s.closesOn);
  const closed = s.status === "CLOSED" || (days !== null && days < 0);
  const money = moneyOf(s);
  const m = s.match;
  return (
    <Link href={`/scholarships/${s.id}`}
      className={`lift-card group relative flex h-full flex-col rounded-xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] focus-visible:outline-offset-4 ${closed ? "opacity-75" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink-2">{s.provider ?? "Provider not disclosed"}</span>
        {trust(s)}
      </div>
      <div className="mt-3 flex items-start gap-4">
        <h3 className="min-w-0 flex-1 font-display text-[19px] leading-[1.25] font-medium text-ink group-hover:text-brand-700">{s.title}</h3>
        <SaveButton id={s.id} saved={s.saved} onChange={onSavedChange} className="-mt-0.5 shrink-0" />
      </div>
      <p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-muted">
        <MapPin className="size-3.5 shrink-0" />
        <span className="line-clamp-1">{s.locations.slice(0, 2).join(", ") || "Location not stated"}{s.locations.length > 2 ? ` +${s.locations.length - 2}` : ""}{s.levels.length > 0 && ` · ${s.levels.map((l) => LEVEL[l] ?? l).join(", ")}`}</span>
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <StatusBadge status={s.status} />
        <DeadlineChip s={s} />
      </div>
      {money.length > 0 && <p className="mt-3 font-mono text-[12.5px] text-ink">{money.join("\u00a0· ")}</p>}
      <SourceLine s={s} />
      <div className="min-h-4 grow" aria-hidden />
      {m && (
        <div className="mt-4 border-t border-line pt-4">
          <MatchMeta m={m} />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {m.checks.slice(0, 3).map((c) => (
              <span key={c.key} className={`inline-flex max-w-full items-center gap-1 truncate rounded-full bg-wash px-2 py-0.5 text-[11.5px] ${PILL[c.outcome][1]}`}>{PILL[c.outcome][0]}<span className="truncate">{c.label}</span></span>
            ))}
            {m.checks.length > 3 && <span className="px-1 py-0.5 text-[11.5px] text-muted">+{m.checks.length - 3}</span>}
          </div>
        </div>
      )}
    </Link>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <div className="flex justify-between"><div className="skeleton h-4 w-32 rounded" /><div className="skeleton h-6 w-20 rounded-full" /></div>
      <div className="skeleton mt-4 h-5 w-11/12 rounded" /><div className="skeleton mt-2 h-5 w-3/5 rounded" />
      <div className="skeleton mt-4 h-6 w-40 rounded-full" />
      <div className="skeleton mt-8 h-1.5 w-full rounded-full" />
    </div>
  );
}

const OUT: Record<string, { icon: React.ReactNode; cls: string; word: string }> = {
  MATCH: { icon: <Check className="size-3.5" strokeWidth={2.5} />, cls: "border-ok-line bg-ok-bg text-ok", word: "Match" },
  NO_MATCH: { icon: <X className="size-3.5" strokeWidth={2.5} />, cls: "border-bad-line bg-bad-bg text-bad", word: "Not eligible" },
  MISSING: { icon: <CircleHelp className="size-3.5" strokeWidth={2} />, cls: "border-neutral-line bg-neutral-bg text-neutral", word: "Missing info" },
  VERIFY: { icon: <Eye className="size-3.5" strokeWidth={2} />, cls: "border-warn-line bg-warn-bg text-warn", word: "Verify" },
};

export function ProvenanceTag({ p }: { p: Provenance }) {
  const m = { EXPLICIT: ["Stated in source", "Stated word for word in the provider's announcement"],
    AI_INTERPRETED: ["AI-interpreted", "Read from unstructured text by our extractor. Confirm with the provider."],
    VERIFIED: ["Verified", "Confirmed by an IskoFinder verification officer"] }[p];
  return (
    <span title={m[1]} className={`inline-flex h-5 items-center gap-1 rounded-full border px-2 font-mono text-[10.5px] tracking-[0.05em] whitespace-nowrap uppercase ${p === "AI_INTERPRETED" ? "border-info-line bg-info-bg text-info" : p === "VERIFIED" ? "border-ok-line bg-ok-bg text-ok" : "border-neutral-line bg-neutral-bg text-neutral"}`}>
      {p === "AI_INTERPRETED" && <Sparkles className="size-3" />}{p === "VERIFIED" && <ShieldCheck className="size-3" />}{m[0]}
    </span>
  );
}

export function EligibilityChecks({ checks }: { checks: CheckT[] }) {
  const ref = useRef<HTMLUListElement>(null);
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(ref.current!.children, { opacity: 0, y: 6, duration: 0.45, ease: "power3.out", stagger: 0.05 });
    });
  }, { scope: ref, dependencies: [checks.length] });
  return (
    <ul ref={ref} className="divide-y divide-line">
      {checks.map((c) => {
        const o = OUT[c.outcome];
        return (
          <li key={c.key} className="flex gap-3.5 py-4">
            <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border ${o.cls}`} aria-hidden>{o.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14.5px] font-semibold text-ink">{c.label}</span>
                <Badge tone={{ MATCH: "green", NO_MATCH: "red", MISSING: "gray", VERIFY: "amber" }[c.outcome]}>{o.word}</Badge>
                <ProvenanceTag p={c.provenance} />
              </div>
              <p className="mt-1 text-[14px] text-ink">{c.requirement}</p>
              <p className="mt-0.5 text-[13.5px] text-ink-2">{c.explanation}</p>
              {c.outcome === "MISSING" && <Link href="/settings" className="tap mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:underline">Complete this in your profile <ArrowRight className="size-3.5" /></Link>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
