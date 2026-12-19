"use client";
import Link from "next/link";
import { useRef } from "react";
import { ArrowRight, Check, Compass, MapPin } from "lucide-react";
import { MatchMeta, SaveButton, StatusBadge } from "@/components/scholarship";
import { ButtonLink, Empty, ErrorNote, LeadBadge, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, daysUntil, deadlineText, peso, timeAgo } from "@/lib/format";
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
  const { data: local } = useApi<{ items: Card[]; total: number }>("/scholarships?scope=nearby&sort=newest&page_size=5");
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

  const steps: { text: React.ReactNode; href: string; cta: string; tone?: "warn" }[] = [];
  if (!data.profileComplete) steps.push({ text: "Add your province and education level so every rule can be checked.", href: "/onboarding", cta: "Finish profile" });
  if (urgentDeadlines.length) steps.push({ text: <><strong className="font-semibold">{urgentDeadlines[0].title}</strong> {deadlineText(urgentDeadlines[0].closesOn, urgentDeadlines[0].status).toLowerCase()}{urgentDeadlines.length > 1 && `, and ${urgentDeadlines.length - 1} more close this week`}.</>, href: `/scholarships/${urgentDeadlines[0].id}`, cta: "Review", tone: "warn" });
  if (unfinished.length) steps.push({ text: <>{unfinished.length} tracked {unfinished.length === 1 ? "application has" : "applications have"} documents still to prepare.</>, href: "/my", cta: "Open checklist" });
  if (!steps.length && matches.length) steps.push({ text: <>Read the rules of your top match, <strong className="font-semibold">{matches[0].title}</strong>, and start its checklist.</>, href: `/scholarships/${matches[0].id}`, cta: "Open" });
  const figures: [string, number, string][] = [
    ["Fit your profile", h.qualified, "/scholarships?sort=match"],
    ["Open now", h.open, "/scholarships?status=OPEN&status=CLOSING_SOON"],
    ["Saved", data.savedCount, "/my"],
    ["Tracked", apps?.items.length ?? 0, "/my"],
  ];

  return (
    <div ref={root}>
      <header data-in className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow text-muted">{new Date().toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="mt-2.5 text-[30px] leading-[1.08] tracking-[-0.01em] md:text-[40px]">{greet}, {first}.</h1>
          <p className="mt-2.5 max-w-2xl text-[15.5px] leading-relaxed text-ink-2" aria-live="polite">
            {h.qualified > 0
              ? <>You fit <strong className="font-semibold text-ink">{h.qualified}</strong> {h.qualified === 1 ? "scholarship" : "scholarships"} in your area, and <strong className="font-semibold text-ink">{h.open}</strong> {h.open === 1 ? "is" : "are"} open for applications.</>
              : <>No full matches yet. Here are the closest ones, and what would change that.</>}
          </p>
        </div>
        <ButtonLink href="/scholarships" variant="secondary"><Compass className="size-4" />Discover scholarships</ButtonLink>
      </header>

      <dl data-in className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-4">
        {figures.map(([k, v, href]) => (
          <Link key={k} href={href} className="group bg-surface px-5 py-4 transition-colors hover:bg-wash">
            <dt className="text-[12.5px] text-muted">{k}</dt>
            <dd className="mt-1 flex items-baseline justify-between font-display text-[30px] leading-none font-medium tnum">{v}<ArrowRight className="size-4 text-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden /></dd>
          </Link>
        ))}
      </dl>

      {steps.length > 0 && (
        <section data-in aria-labelledby="next" className="mt-8">
          <h2 id="next" className="eyebrow text-muted">Next steps</h2>
          <ol className="mt-3 divide-y divide-line border-y border-line">
            {steps.map((s, i) => (
              <li key={i} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:gap-4">
                <span className={`grid size-6 shrink-0 place-items-center rounded-full font-mono text-[11px] ${s.tone === "warn" ? "bg-warn-bg text-warn" : "bg-brand-50 text-brand-700"}`}>{i + 1}</span>
                <p className="min-w-0 flex-1 text-[14.5px] text-ink">{s.text}</p>
                <Link href={s.href} className="tap link-draw inline-flex shrink-0 items-center gap-1 self-start text-[13.5px] font-semibold text-brand-700 sm:self-auto">{s.cta}<ArrowRight className="size-3.5" /></Link>
              </li>
            ))}
          </ol>
        </section>
      )}
      {!steps.length && <p data-in className="mt-8 flex items-center gap-2 text-[14px] text-ink-2"><Check className="size-4 text-ok" />Nothing urgent. Your profile is complete and no deadline is this week.</p>}

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section data-in aria-labelledby="top" className="min-w-0">
          <div className="mb-3 flex items-end justify-between">
            <h2 id="top" className="text-[22px] leading-tight md:text-[26px]">{matches.length ? "Your strongest matches" : "Closest matches"}</h2>
            <Link href="/scholarships?sort=match" className="tap text-[13.5px] font-semibold text-brand-700 hover:underline">See all</Link>
          </div>
          {shown.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {shown.slice(0, 6).map((s) => <MatchRow key={s.id} s={s} />)}
            </ul>
          ) : (
            <Empty icon={<Compass className="size-5" />} title="No matches to show yet" action={<ButtonLink href="/scholarships">Browse scholarships</ButtonLink>}>
              Every new scholarship is checked against your profile. You&rsquo;ll be notified when one fits.
            </Empty>
          )}
        </section>

        <aside className="space-y-10">
          <Panel title="Your applications" href="/my" link="Open tracker">
            {!apps ? <Skeleton className="h-20" /> : apps.items.length ? (
              <ul className="divide-y divide-line">
                {apps.items.slice(0, 4).map((a) => {
                  const ready = a.documents.filter((d) => d.isReady).length;
                  return (
                    <li key={a.id}>
                      <Link href="/my" className="block py-3 hover:bg-wash/60">
                        <div className="flex items-center justify-between gap-3">
                          <span className="truncate text-[14px] font-semibold">{a.scholarship?.title ?? "Scholarship"}</span>
                          <span className="shrink-0 rounded-[5px] border border-line px-1.5 py-0.5 text-[11.5px] text-ink-2">{a.status.replace("_", " ").toLowerCase()}</span>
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
                      <span className={`absolute top-[18px] -left-[4.5px] size-2 rounded-full ${hot ? "bg-warn-fill" : "bg-line-2"}`} aria-hidden />
                      <Link href={`/scholarships/${s.id}`} className="flex items-baseline gap-3 py-2.5 pointer-coarse:py-3">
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
            <Panel title="Near you" href="/scholarships?scope=nearby" link="See all near you">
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
    <section data-in className="border-t border-ink pt-3">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] leading-tight font-semibold font-sans">{title}</h2>
        <Link href={href} className="tap link-draw text-[12.5px] font-semibold text-brand-700">{link}</Link>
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
    <li className="grid gap-4 p-5 sm:grid-cols-[1fr_200px] sm:items-start">
      <div className="min-w-0">
        <p className="truncate text-[12.5px] font-medium text-ink-2">{s.provider ?? "Provider not disclosed"}</p>
        <Link href={`/scholarships/${s.id}`} className="mt-1 block font-display text-[19px] leading-[1.25] font-medium hover:text-brand-700">{s.title}</Link>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <StatusBadge status={s.status} />
          <span className={`inline-flex h-[22px] items-center rounded-[5px] border px-2 font-mono text-[11.5px] ${hot ? "border-warn-line bg-warn-bg text-warn" : "border-line text-ink-2"}`}>{deadlineText(s.closesOn, s.status)}</span>
          {money.length > 0 && <span className="font-mono text-[12px] text-ink">{money.join(" · ")}</span>}
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:items-stretch">
        {m && <MatchMeta m={m} short />}
        <div className="mt-1 flex items-center gap-2">
          <Link href={`/scholarships/${s.id}#eligibility`} className="pressable inline-flex h-10 pointer-coarse:h-11 flex-1 items-center justify-center gap-1 rounded-md border border-line bg-surface text-[13px] font-semibold hover:border-line-2 hover:bg-wash">Inspect rules<ArrowRight className="size-3.5" /></Link>
          <SaveButton id={s.id} saved={s.saved} />
        </div>
      </div>
    </li>
  );
}
