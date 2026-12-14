"use client";
import Link from "next/link";
import { useRef } from "react";
import { AlertTriangle, ArrowRight, Compass, MapPin } from "lucide-react";
import { MatchRuler, SaveButton, StatusBadge } from "@/components/scholarship";
import { ButtonLink, Empty, ErrorNote, LeadBadge, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, MATCH, daysUntil, deadlineText, peso, timeAgo } from "@/lib/format";
import { gsap, useGSAP } from "@/lib/motion";
import type { Application, Card, MatchResult } from "@/lib/types";

type Dash = {
  headline: { total: number; open: number; upcoming: number; needsVerification: number; qualified: number };
  profileComplete: boolean; recommended: Card[]; openNow: Card[]; deadlines: Card[]; recent: Card[];
  matchCounts: Partial<Record<MatchResult, number>>; savedCount: number; applications: Record<string, number>;
};

export default function Dashboard() {
  const { user } = useAuth();
  const { data, error, reload } = useApi<Dash>("/me/dashboard");
  const { data: apps } = useApi<{ items: Application[] }>("/me/applications");
  const { data: local } = useApi<{ items: Card[]; total: number }>("/scholarships?scope=province&sort=newest&page_size=5");
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (!data) return;
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-in]", { y: 10, opacity: 0, duration: 0.32, stagger: 0.04, ease: "power3.out" });
      gsap.from("[data-seg]", { scaleX: 0, duration: 0.35, stagger: 0.03, delay: 0.15, ease: "power2.out" });
    });
  }, { scope: root, dependencies: [!!data] });

  const first = user?.fullName.split(/\s+/)[0];
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return (
    <div className="space-y-8"><Skeleton className="h-16 w-2/3" />
      <div className="grid gap-8 lg:grid-cols-[62fr_38fr]"><Skeleton className="h-[480px]" /><Skeleton className="h-[480px]" /></div></div>
  );
  const h = data.headline;
  const urgentDeadlines = data.deadlines.filter((s) => { const d = daysUntil(s.closesOn); return d !== null && d >= 0 && d <= 7; });
  const unfinished = (apps?.items ?? []).filter((a) => a.documents.some((d) => !d.isReady) && !["SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "REJECTED", "WITHDRAWN"].includes(a.status));
  const matches = data.recommended.filter((s) => s.match && ["QUALIFIED", "LIKELY_QUALIFIED"].includes(s.match.result));
  const shown = matches.length ? matches : data.recommended;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Magandang umaga" : hour < 18 ? "Magandang hapon" : "Magandang gabi";

  return (
    <div ref={root}>
      <header data-in className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow text-muted">{new Date().toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="mt-2 text-[26px] leading-[1.15] md:text-[32px]">{greet}, {first}.</h1>
          <p className="mt-2 max-w-2xl text-[15.5px] text-ink-2" aria-live="polite">
            {h.qualified > 0
              ? <>You fit <strong className="font-semibold text-ink">{h.qualified}</strong> {h.qualified === 1 ? "scholarship" : "scholarships"}, and <strong className="font-semibold text-ink">{h.open}</strong> {h.open === 1 ? "is" : "are"} open for applications{urgentDeadlines.length ? <> — <span className="text-warn">{urgentDeadlines.length} {urgentDeadlines.length === 1 ? "closes" : "close"} within 7 days</span></> : null}.</>
              : <>No full matches yet. Here are the closest ones, and what would change that.</>}
          </p>
        </div>
        <ButtonLink href="/scholarships"><Compass className="size-4" />Discover scholarships</ButtonLink>
      </header>

      {(urgentDeadlines.length > 0 || unfinished.length > 0) && (
        <div data-in role="status" className="mt-6 flex flex-col gap-3 rounded-xl border border-warn-line bg-warn-bg px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2.5 text-[14px] text-warn">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              {urgentDeadlines.length > 0 && <>{urgentDeadlines[0].title} closes {deadlineText(urgentDeadlines[0].closesOn, urgentDeadlines[0].status).toLowerCase()}{urgentDeadlines.length > 1 && ` (+${urgentDeadlines.length - 1} more)`}. </>}
              {unfinished.length > 0 && <>{unfinished.length} {unfinished.length === 1 ? "application has" : "applications have"} documents still to prepare.</>}
            </span>
          </p>
          <Link href={unfinished.length ? "/my" : `/scholarships/${urgentDeadlines[0].id}`} className="shrink-0 text-[14px] font-semibold text-warn underline underline-offset-2">{unfinished.length ? "Open checklist" : "Open scholarship"}</Link>
        </div>
      )}

      {!data.profileComplete && (
        <div data-in className="mt-4 flex flex-col gap-3 rounded-xl border border-info-line bg-info-bg px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[14px] text-info">Your profile is missing your province or education level, so many rules can&rsquo;t be checked yet.</p>
          <Link href="/onboarding" className="shrink-0 text-[14px] font-semibold text-info underline underline-offset-2">Finish profile</Link>
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[62fr_38fr]">
        <section data-in aria-labelledby="top" className="min-w-0">
          <div className="mb-3 flex items-end justify-between">
            <h2 id="top" className="text-[20px] leading-tight md:text-[24px]">{matches.length ? "Your strongest matches" : "Closest matches"}</h2>
            <Link href="/scholarships?sort=match" className="text-[13.5px] font-semibold text-brand-700 hover:underline">See all</Link>
          </div>
          {shown.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-card)]">
              {shown.slice(0, 6).map((s) => <MatchRow key={s.id} s={s} />)}
            </ul>
          ) : (
            <Empty icon={<Compass className="size-5" />} title="No matches to show yet" action={<ButtonLink href="/scholarships">Browse scholarships</ButtonLink>}>
              Every new scholarship is checked against your profile. You&rsquo;ll be notified when one fits.
            </Empty>
          )}
        </section>

        <aside className="space-y-6">
          <Panel title="Application momentum" href="/my" link="Open tracker">
            {!apps ? <Skeleton className="h-20" /> : apps.items.length ? (
              <ul className="divide-y divide-line">
                {apps.items.slice(0, 4).map((a) => {
                  const ready = a.documents.filter((d) => d.isReady).length;
                  return (
                    <li key={a.id}>
                      <Link href="/my" className="block py-3 hover:bg-wash/60">
                        <div className="flex items-center justify-between gap-3">
                          <span className="truncate text-[14px] font-semibold">{a.scholarship?.title ?? "Scholarship"}</span>
                          <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11.5px] text-ink-2">{a.status.replace("_", " ").toLowerCase()}</span>
                        </div>
                        <div className="mt-2 h-1 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-brand-700" style={{ width: `${a.documents.length ? (ready / a.documents.length) * 100 : 0}%` }} /></div>
                        <p className="mt-1.5 font-mono text-[11.5px] text-muted">{ready} of {a.documents.length} documents ready</p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="py-2 text-[13.5px] text-muted">Nothing tracked yet. Press &ldquo;Track my application&rdquo; on a scholarship to get a document checklist.</p>}
          </Panel>

          <Panel title="Deadlines" href="/scholarships?sort=deadline" link="By deadline">
            {data.deadlines.length ? (
              <ol className="relative ml-1 border-l border-line">
                {data.deadlines.slice(0, 5).map((s) => {
                  const d = daysUntil(s.closesOn);
                  const hot = d !== null && d >= 0 && d <= 7;
                  return (
                    <li key={s.id} className="relative pl-4">
                      <span className={`absolute top-[18px] -left-[4.5px] size-2 rounded-full ${hot ? "bg-warn" : "bg-line-2"}`} aria-hidden />
                      <Link href={`/scholarships/${s.id}`} className="flex items-baseline gap-3 py-2.5">
                        <span className={`w-14 shrink-0 font-mono text-[12px] ${hot ? "text-warn" : "text-ink-2"}`}>{s.closesOn ? new Date(s.closesOn + "T00:00:00").toLocaleDateString("en-PH", { month: "short", day: "2-digit" }) : "—"}</span>
                        <span className="truncate text-[13.5px] hover:underline">{s.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="py-2 text-[13.5px] text-muted">No deadlines in the next 45 days among your matches.</p>}
          </Panel>

          {local && local.items.length > 0 && (
            <Panel title="Near you" href="/scholarships?scope=province" link="All in your province">
              <ul className="divide-y divide-line">
                {local.items.map((s) => (
                  <li key={s.id}>
                    <Link href={`/scholarships/${s.id}`} className="block py-3">
                      <span className="line-clamp-2 text-[13.5px] font-semibold hover:underline">{s.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted"><MapPin className="size-3" />{s.locations.slice(0, 2).join(", ")} · found {timeAgo(s.discoveredAt)}</span>
                      {s.isLead && s.verification !== "VERIFIED" && <span className="mt-1.5 block"><LeadBadge /></span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}

function Panel({ title, href, link, children }: { title: string; href: string; link: string; children: React.ReactNode }) {
  return (
    <section data-in className="rounded-xl border border-line bg-surface px-5 pt-4 pb-3 shadow-[var(--shadow-card)]">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="text-[18px] leading-tight">{title}</h2>
        <Link href={href} className="text-[12.5px] font-semibold text-brand-700 hover:underline">{link}</Link>
      </div>
      {children}
    </section>
  );
}

function MatchRow({ s }: { s: Card }) {
  const d = daysUntil(s.closesOn);
  const hot = d !== null && d >= 0 && d <= 7;
  const m = s.match;
  const money = [s.monthlyAllowance ? `${peso(s.monthlyAllowance)}/mo` : null, ...s.benefits.filter((b) => b !== "OTHER" && b !== "MONTHLY_ALLOWANCE").map((b) => BENEFIT[b])].filter(Boolean).slice(0, 2);
  return (
    <li className="grid gap-4 p-5 sm:grid-cols-[1fr_168px] sm:items-start">
      <div className="min-w-0">
        <p className="truncate text-[12.5px] font-medium text-ink-2">{s.provider ?? "Provider not disclosed"}</p>
        <Link href={`/scholarships/${s.id}`} className="mt-1 block font-display text-[19px] leading-[1.25] font-medium hover:text-brand-700">{s.title}</Link>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <StatusBadge status={s.status} />
          <span className={`inline-flex h-6 items-center rounded-full border px-2.5 font-mono text-[11.5px] ${hot ? "border-warn-line bg-warn-bg text-warn" : "border-line text-ink-2"}`}>{deadlineText(s.closesOn, s.status)}</span>
          {money.length > 0 && <span className="font-mono text-[12px] text-ink">{money.join(" · ")}</span>}
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:items-stretch">
        {m && <>
          <div className="flex items-baseline justify-between text-[12.5px]"><span className={`font-semibold ${m.result === "NOT_QUALIFIED" ? "text-bad" : m.result === "QUALIFIED" || m.result === "LIKELY_QUALIFIED" ? "text-ok" : "text-warn"}`}>{MATCH[m.result].short}</span><span className="font-mono text-muted">{m.checks.filter((c) => c.outcome === "MATCH").length}/{m.checks.length}</span></div>
          <MatchRuler checks={m.checks} />
        </>}
        <div className="mt-1 flex items-center gap-2">
          <Link href={`/scholarships/${s.id}#eligibility`} className="pressable inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-sm border border-line bg-surface text-[13px] font-semibold hover:border-line-2">Inspect rules<ArrowRight className="size-3.5" /></Link>
          <SaveButton id={s.id} saved={s.saved} />
        </div>
      </div>
    </li>
  );
}
