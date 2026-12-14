"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Bookmark, CalendarClock, Check, CircleHelp, MapPin, ShieldCheck, Sparkles, X, Eye } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, LEVEL, MATCH, STATUS, daysUntil, deadlineText, peso } from "@/lib/format";
import type { Card, Check as CheckT, Match, Provenance, Status } from "@/lib/types";
import { Badge, DemoBadge } from "./ui";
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
  const color = { teal: "#0f8c84", green: "#137a3d", amber: "#c98a10", red: "#d0413a", gray: "#98a2b3", blue: "#2655c9" }[tone] ?? "#0f8c84";
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(value)}% of requirements met`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e8ecf2" strokeWidth={stroke} />
        <circle ref={ref} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      {label && <span className="tnum absolute font-bold text-ink" style={{ fontSize: Math.max(11, size * 0.26) }}>{Math.round(value)}</span>}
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
      className={`pressable grid size-10 place-items-center rounded-xl border transition-colors ${on ? "border-brand-200 bg-brand-50 text-brand-700" : "border-line bg-white text-muted hover:text-ink hover:border-line-2"} ${className}`}>
      <Bookmark key={bump} className={`size-[18px] ${on ? "fill-current animate-pop" : ""}`} />
    </button>
  );
}

const TONE_FOR_RESULT: Record<string, string> = { QUALIFIED: "green", LIKELY_QUALIFIED: "teal", NEEDS_MORE_INFORMATION: "amber", UNVERIFIED_REQUIREMENTS: "gray", NOT_QUALIFIED: "red" };

export function ScholarshipCard({ s, onSavedChange }: { s: Card; onSavedChange?: (v: boolean) => void }) {
  const days = daysUntil(s.closesOn);
  const urgent = days !== null && days >= 0 && days <= 7;
  const perks = [
    s.monthlyAllowance ? `${peso(s.monthlyAllowance)}/mo` : null,
    ...s.benefits.filter((b) => b !== "MONTHLY_ALLOWANCE" || !s.monthlyAllowance).map((b) => BENEFIT[b]),
  ].filter(Boolean).slice(0, 3);
  return (
    <Link href={`/scholarships/${s.id}`}
      className="lift group relative flex h-full flex-col rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] focus-visible:outline-offset-4">
      <div className="flex items-start justify-between gap-3">
        <p className="line-clamp-1 text-[13px] font-medium text-muted">{s.provider ?? "Provider not disclosed"}</p>
        <StatusBadge status={s.status} />
      </div>
      <h3 className="mt-2 line-clamp-2 font-display text-[18px] leading-snug font-semibold text-ink group-hover:text-brand-700 transition-colors">{s.title}</h3>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-ink-2">
        <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-muted" />{s.locations.slice(0, 2).join(", ")}{s.locations.length > 2 ? ` +${s.locations.length - 2}` : ""}</span>
        {s.levels.length > 0 && <span>{s.levels.map((l) => LEVEL[l] ?? l).join(" · ")}</span>}
      </div>
      {perks.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {perks.map((p) => <span key={p} className="rounded-lg bg-wash px-2 py-1 text-xs font-semibold text-ink-2">{p}</span>)}
        </div>
      )}
      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <div className="min-w-0">
          <p className={`inline-flex items-center gap-1.5 text-sm font-semibold ${urgent ? "text-warn" : days !== null && days < 0 ? "text-muted" : "text-ink"}`}>
            <CalendarClock className="size-4" />{deadlineText(s.closesOn, s.status)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {s.verification === "VERIFIED"
              ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700"><ShieldCheck className="size-3.5" />Verified</span>
              : <span className="text-xs text-muted">Not yet verified</span>}
            {s.isDemo && <DemoBadge />}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {s.match && (
            <div className="flex items-center gap-2" title={MATCH[s.match.result].label}>
              <span className={`hidden text-xs font-semibold sm:block ${s.match.result === "NOT_QUALIFIED" ? "text-bad" : "text-ink-2"}`}>{MATCH[s.match.result].short}</span>
              <ScoreRing value={s.match.score} size={40} tone={TONE_FOR_RESULT[s.match.result]} />
            </div>
          )}
          <SaveButton id={s.id} saved={s.saved} onChange={onSavedChange} />
        </div>
      </div>
    </Link>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex justify-between"><div className="skeleton h-4 w-32 rounded" /><div className="skeleton h-6 w-20 rounded-full" /></div>
      <div className="skeleton mt-3 h-5 w-4/5 rounded" /><div className="skeleton mt-2 h-5 w-3/5 rounded" />
      <div className="skeleton mt-4 h-4 w-40 rounded" />
      <div className="mt-8 flex justify-between"><div className="skeleton h-5 w-28 rounded" /><div className="skeleton size-10 rounded-xl" /></div>
    </div>
  );
}

const OUT: Record<string, { icon: React.ReactNode; cls: string; word: string }> = {
  MATCH: { icon: <Check className="size-4" strokeWidth={3} />, cls: "bg-ok-bg text-ok", word: "Meets" },
  NO_MATCH: { icon: <X className="size-4" strokeWidth={3} />, cls: "bg-bad-bg text-bad", word: "Doesn't meet" },
  MISSING: { icon: <CircleHelp className="size-4" />, cls: "bg-amber-bg text-amber", word: "Need info" },
  VERIFY: { icon: <Eye className="size-4" />, cls: "bg-teal-50 text-teal-700", word: "Confirm" },
};

export function ProvenanceTag({ p }: { p: Provenance }) {
  const m = { EXPLICIT: ["From announcement", "Stated word for word in the provider's announcement"],
    AI_INTERPRETED: ["AI-interpreted", "Read from unstructured text by our extractor. Confirm with the provider."],
    VERIFIED: ["Verified", "Confirmed by an IskolarFinder verification officer"] }[p];
  return (
    <span title={m[1]} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${p === "AI_INTERPRETED" ? "bg-amber-bg text-amber" : p === "VERIFIED" ? "bg-teal-50 text-teal-700" : "bg-wash text-ink-2"}`}>
      {p === "AI_INTERPRETED" && <Sparkles className="size-3" />}{m[0]}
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
          <li key={c.key} className="flex gap-3.5 py-3.5">
            <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg ${o.cls}`} aria-label={o.word}>{o.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-ink">{c.label}</span>
                <span className="text-xs font-semibold text-muted">· {o.word}</span>
                <ProvenanceTag p={c.provenance} />
              </div>
              <p className="mt-0.5 text-sm text-ink-2">{c.requirement}</p>
              <p className="mt-1 text-sm text-muted">{c.explanation}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
