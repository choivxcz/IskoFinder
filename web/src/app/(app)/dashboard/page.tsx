"use client";
import Link from "next/link";
import { useRef } from "react";
import { ArrowRight, CalendarClock, Compass, UserRoundPen } from "lucide-react";
import CountUp from "@/components/CountUp/CountUp";
import { CardSkeleton, ScholarshipCard, StatusBadge } from "@/components/scholarship";
import { ButtonLink, Empty, ErrorNote, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MATCH, daysUntil, deadlineText } from "@/lib/format";
import { gsap, useGSAP } from "@/lib/motion";
import type { Card, MatchResult } from "@/lib/types";

type Dash = {
  headline: { total: number; open: number; upcoming: number; needsVerification: number; qualified: number };
  profileComplete: boolean; recommended: Card[]; openNow: Card[]; deadlines: Card[]; recent: Card[];
  matchCounts: Partial<Record<MatchResult, number>>; savedCount: number; applications: Record<string, number>;
};

export default function Dashboard() {
  const { user } = useAuth();
  const { data, error, reload } = useApi<Dash>("/me/dashboard");
  const grid = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (!data) return;
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-stagger] > *", { opacity: 0, y: 12, duration: 0.55, ease: "power3.out", stagger: 0.06 });
    });
  }, { scope: grid, dependencies: [!!data] });

  const first = user?.fullName.split(/\s+/)[0];
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return (
    <div className="space-y-8">
      <Skeleton className="h-12 w-2/3" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />)}</div>
    </div>
  );
  const h = data.headline;
  return (
    <div ref={grid}>
      <section className="mb-10">
        <p className="text-[15px] font-semibold text-muted">Hi {first}.</p>
        <h1 className="mt-1 max-w-3xl text-[30px] leading-[1.12] font-bold md:text-[42px]">
          {h.qualified > 0 ? <>
            <span className="tnum text-brand-700"><CountUp to={h.qualified} duration={1.2} /></span> {h.qualified === 1 ? "scholarship fits" : "scholarships fit"} you right now
            {h.open > 0 && <span className="text-muted">, {h.open} of them open for applications.</span>}
          </> : <>No full matches yet. <span className="text-muted">Here&rsquo;s what&rsquo;s closest.</span></>}
        </h1>
        <div className="mt-6 flex flex-wrap gap-2">
          {(Object.keys(MATCH) as MatchResult[]).filter((k) => data.matchCounts[k]).map((k) => (
            <Link key={k} href={`/scholarships?sort=match${k === "QUALIFIED" || k === "LIKELY_QUALIFIED" ? "&eligible_only=true" : ""}`}
              className="pressable lift inline-flex h-9 items-center gap-2 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink-2 hover:text-ink">
              <span className="tnum text-ink">{data.matchCounts[k]}</span>{MATCH[k].label.toLowerCase()}
            </Link>
          ))}
        </div>
      </section>

      {!data.profileComplete && (
        <div className="mb-10 flex flex-col gap-4 rounded-2xl border border-amber/25 bg-amber-bg p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3">
            <UserRoundPen className="mt-0.5 size-5 shrink-0 text-amber" />
            <p className="text-[15px] text-ink"><span className="font-semibold">Your profile is missing your province or education level.</span> Matches stay rough until you add them.</p>
          </div>
          <ButtonLink href="/onboarding" variant="secondary" size="sm">Finish profile</ButtonLink>
        </div>
      )}

      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[1fr_340px]">
        <section aria-labelledby="rec" className="min-w-0">
          <div className="mb-4 flex items-end justify-between">
            <h2 id="rec" className="text-xl font-bold">Best matches</h2>
            <Link href="/scholarships?sort=match" className="draw-underline text-sm font-semibold text-brand-700">See all</Link>
          </div>
          {data.recommended.length
            ? <div data-stagger className="grid gap-4 md:grid-cols-2">{data.recommended.map((s) => <ScholarshipCard key={s.id} s={s} />)}</div>
            : <Empty icon={<Compass className="size-6" />} title="No matches to show yet" action={<ButtonLink href="/scholarships">Browse scholarships</ButtonLink>}>
                We re-check every new scholarship against your profile and will notify you when one fits.
              </Empty>}
        </section>

        <aside className="space-y-10">
          <section aria-labelledby="dl">
            <h2 id="dl" className="mb-4 flex items-center gap-2 text-xl font-bold"><CalendarClock className="size-5 text-warn" />Deadlines</h2>
            {data.deadlines.length ? <DeadlineList items={data.deadlines} /> : <p className="text-[15px] text-muted">No deadlines in the next 45 days among your matches.</p>}
          </section>
          {data.recent.length > 0 && (
            <section aria-labelledby="new">
              <h2 id="new" className="mb-4 text-xl font-bold">Found this fortnight</h2>
              <ul className="space-y-1">
                {data.recent.slice(0, 6).map((s) => (
                  <li key={s.id}>
                    <Link href={`/scholarships/${s.id}`} className="group flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-white">
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold group-hover:text-brand-700">{s.title}</span>
                        <span className="block truncate text-[13px] text-muted">{s.provider ?? "Provider not stated"}</span>
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="rounded-2xl border border-line bg-white p-5">
            <p className="text-sm text-muted">Tracking</p>
            <p className="mt-1 text-[15px]"><span className="tnum font-bold">{data.savedCount}</span> saved · <span className="tnum font-bold">{Object.values(data.applications).reduce((a, b) => a + b, 0)}</span> applications</p>
            <Link href="/my" className="draw-underline mt-3 inline-block text-sm font-semibold text-brand-700">Open tracker</Link>
          </section>
        </aside>
      </div>

      {data.openNow.length > 0 && (
        <section className="mt-14" aria-labelledby="open">
          <h2 id="open" className="mb-4 text-xl font-bold">Open now</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.openNow.map((s) => <ScholarshipCard key={s.id} s={s} />)}</div>
        </section>
      )}
    </div>
  );
}

function DeadlineList({ items }: { items: Card[] }) {
  return (
    <ul className="space-y-2">
      {items.map((s) => {
        const n = daysUntil(s.closesOn);
        const d = s.closesOn ? new Date(s.closesOn + "T00:00:00") : null;
        return (
          <li key={s.id}>
            <Link href={`/scholarships/${s.id}`} className="lift flex items-center gap-3.5 rounded-2xl border border-line bg-white p-3">
              <span className={`grid size-12 shrink-0 place-items-center rounded-xl text-center leading-none ${n !== null && n <= 7 ? "bg-warn-bg text-warn" : "bg-wash text-ink-2"}`}>
                <span><span className="block text-[10px] font-bold uppercase">{d?.toLocaleDateString("en-PH", { month: "short" })}</span><span className="tnum block text-lg font-bold">{d?.getDate()}</span></span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{s.title}</span>
                <span className="mt-0.5 flex items-center gap-2 text-[13px] text-muted"><StatusBadge status={s.status} />{deadlineText(s.closesOn, s.status)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
