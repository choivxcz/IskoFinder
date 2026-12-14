"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Minus, Plus, Search, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Badge, ButtonLink } from "@/components/ui";
import { CardSkeleton, EligibilityChecks, MatchRuler, ScholarshipCard, StatusBadge } from "@/components/scholarship";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { deadlineText, timeAgo } from "@/lib/format";
import { gsap, lenis, useGSAP } from "@/lib/motion";
import type { Activity, Card, Check } from "@/lib/types";

interface Stats { total: number; open: number; upcoming: number; closingSoon: number; discoveredThisWeek: number; providers: number }

const WRAP = "mx-auto w-full max-w-[1200px] px-5 md:px-8";

function Header() {
  const { user } = useAuth();
  const home = user ? (user.role === "STUDENT" ? "/dashboard" : "/admin") : null;
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/80 backdrop-blur-[10px]">
      <nav className={`${WRAP} flex h-[72px] items-center justify-between`} aria-label="Main">
        <Logo />
        <div className="flex items-center gap-1 sm:gap-2">
          <Link href="/scholarships" className="hidden h-10 items-center rounded-sm px-3 text-[14px] font-medium text-ink-2 hover:bg-wash hover:text-ink sm:inline-flex">Scholarships</Link>
          <button onClick={() => lenis?.scrollTo("#how", { offset: -80 })} className="hidden h-10 items-center rounded-sm px-3 text-[14px] font-medium text-ink-2 hover:bg-wash hover:text-ink md:inline-flex">How it works</button>
          <button onClick={() => lenis?.scrollTo("#faq", { offset: -80 })} className="hidden h-10 items-center rounded-sm px-3 text-[14px] font-medium text-ink-2 hover:bg-wash hover:text-ink md:inline-flex">FAQ</button>
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
          {home
            ? <ButtonLink href={home} size="sm">Open {user!.role === "STUDENT" ? "dashboard" : "console"}</ButtonLink>
            : <>
                <Link href="/login" className="inline-flex h-10 items-center rounded-sm px-3 text-[14px] font-medium text-ink-2 hover:text-ink">Sign in</Link>
                <ButtonLink href="/register" size="sm">Get started</ButtonLink>
              </>}
        </div>
      </nav>
    </header>
  );
}

function Hero() {
  const { user } = useAuth();
  const { data: stats } = useApi<Stats>("/stats");
  const [q, setQ] = useState("");
  const router = useRouter();
  return (
    <section className={`${WRAP} grid items-center gap-12 pt-14 pb-20 md:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16`}>
      <div>
        <p data-enter className="eyebrow inline-flex items-center gap-2 text-brand-700"><span className="live-dot size-1.5 rounded-full bg-brand-700" />AI-powered scholarship discovery</p>
        <h1 data-enter className="mt-5 text-[36px] leading-[1.04] tracking-[-0.025em] md:text-[56px]">
          Your next scholarship is <em className="text-brand-700">closer than you think.</em>
        </h1>
        <p data-enter className="mt-5 max-w-[52ch] text-[16px] leading-[1.6] text-ink-2">
          Discover scholarships that match your education, qualifications and location. IskolarFinder reads announcements from
          agencies, schools, LGUs and foundations, checks each rule against your profile, and shows you where every detail came from.
        </p>
        <div data-enter className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href={user ? "/dashboard" : "/register"} size="lg">Find my scholarships <ArrowRight className="size-4" /></ButtonLink>
          <ButtonLink href="/scholarships" size="lg" variant="secondary">Explore opportunities</ButtonLink>
        </div>
        <form data-enter role="search" onSubmit={(e) => { e.preventDefault(); router.push(`/scholarships${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); }}
          className="mt-8 flex h-[52px] max-w-[480px] items-center gap-2 rounded-xl border border-line-2 bg-surface pr-1.5 pl-4 shadow-[var(--shadow-card)] focus-within:border-brand-700 focus-within:ring-4 focus-within:ring-brand-50">
          <Search className="size-[18px] shrink-0 text-muted" aria-hidden />
          <label htmlFor="hero-q" className="sr-only">Search scholarships</label>
          <input id="hero-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Course, provider, or grant…" className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] placeholder:text-muted focus:outline-none" />
          <button className="pressable inline-flex h-10 items-center rounded-sm bg-brand-700 px-4 text-[14px] font-semibold text-canvas hover:bg-brand-900">Search</button>
        </form>
        <p data-enter className="mt-5 font-mono text-[12px] text-muted" aria-live="polite">
          {stats ? <><span className="text-ink">{stats.open}</span> open now · <span className="text-ink">{stats.total}</span> tracked · <span className="text-ink">{stats.providers}</span> providers</> : "Loading live counts…"}
        </p>
      </div>
      <div data-enter><LivePreview /></div>
    </section>
  );
}

/** Hero preview built only from live endpoints; it says so, and shows skeletons until data arrives. */
function LivePreview() {
  const { data: feat } = useApi<{ items: Card[] }>("/featured");
  const { data: act } = useApi<Activity>("/activity");
  const top = feat?.items[0];
  return (
    <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-lift)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <p className="eyebrow text-muted">Live from the index</p>
        <p className="flex items-center gap-1.5 text-[12px] text-ink-2"><span className="live-dot size-1.5 rounded-full bg-brand-700" />Real records</p>
      </div>
      <div className="p-5">
        {!feat ? <><div className="skeleton h-4 w-1/3 rounded" /><div className="skeleton mt-3 h-6 w-4/5 rounded" /><div className="skeleton mt-4 h-6 w-1/2 rounded-full" /></> : top ? (
          <Link href={`/scholarships/${top.id}`} className="group block">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink-2">{top.provider ?? "Provider not disclosed"}</span>
              {top.verification === "VERIFIED" && <Badge tone="green"><ShieldCheck className="size-3" />Verified</Badge>}
            </div>
            <p className="mt-2 font-display text-[22px] leading-[1.22] font-medium group-hover:text-brand-700">{top.title}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2"><StatusBadge status={top.status} /><span className="font-mono text-[12px] text-ink-2">{deadlineText(top.closesOn, top.status)}</span></div>
          </Link>
        ) : <p className="text-[14px] text-muted">No open scholarships right now. Sources are read daily.</p>}
      </div>
      <div className="border-t border-line px-5 py-4">
        <p className="eyebrow mb-2 text-muted">Discovery log</p>
        <ul className="divide-y divide-line">
          {!act && Array.from({ length: 3 }, (_, i) => <li key={i} className="py-2.5"><div className="skeleton h-4 w-3/4 rounded" /></li>)}
          {act?.scans.slice(0, 4).map((j, i) => (
            <li key={i} data-row className="flex items-baseline justify-between gap-3 py-2.5 text-[13px]">
              <span className="truncate text-ink">{j.source}</span>
              <span className="shrink-0 font-mono text-[11.5px] text-muted">{j.finishedAt ? timeAgo(j.finishedAt) : "running"} · {j.created} new</span>
            </li>
          ))}
          {act && !act.scans.length && <li className="py-2.5 text-[13px] text-muted">No scans have finished yet.</li>}
        </ul>
      </div>
    </div>
  );
}

function Sources() {
  const { data } = useApi<{ items: Card[] }>("/scholarships?page_size=100&sort=newest");
  const names = [...new Set((data?.items ?? []).map((s) => s.provider).filter((p): p is string => !!p))].filter((n) => n.length < 44).slice(0, 8);
  if (data && !names.length) return null;
  return (
    <section className="border-y border-line bg-wash" aria-label="Sources">
      <div className={`${WRAP} flex flex-col gap-3 py-6 md:flex-row md:items-center md:gap-8`}>
        <p className="eyebrow shrink-0 text-muted">Read from</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {!data && Array.from({ length: 5 }, (_, i) => <li key={i} className="skeleton h-4 w-32 rounded" />)}
          {names.map((n) => <li key={n} className="text-[13.5px] font-medium text-ink-2">{n}</li>)}
        </ul>
      </div>
    </section>
  );
}

function Featured() {
  const { data, loading } = useApi<{ items: Card[] }>("/featured");
  const rail = useRef<HTMLDivElement>(null);
  const nudge = (d: number) => rail.current?.scrollBy({ left: d * 360, behavior: "smooth" });
  return (
    <section className="py-20 md:py-24" aria-labelledby="featured">
      <div className={`${WRAP} flex items-end justify-between gap-6`}>
        <div data-reveal>
          <p className="eyebrow text-muted">Open right now</p>
          <h2 id="featured" className="mt-2 text-[26px] leading-[1.15] md:text-[32px]">Accepting applications</h2>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/scholarships?status=OPEN&status=CLOSING_SOON" className="mr-2 hidden text-[14px] font-semibold text-brand-700 hover:underline sm:block">See all</Link>
          <button onClick={() => nudge(-1)} aria-label="Scroll left" className="pressable grid size-10 place-items-center rounded-sm border border-line bg-surface hover:border-line-2"><ChevronLeft className="size-4" /></button>
          <button onClick={() => nudge(1)} aria-label="Scroll right" className="pressable grid size-10 place-items-center rounded-sm border border-line bg-surface hover:border-line-2"><ChevronRight className="size-4" /></button>
        </div>
      </div>
      <div ref={rail} data-lenis-prevent className="scrollbar-none mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 md:px-[max(2rem,calc((100vw-1200px)/2+2rem))]">
        {loading && !data && Array.from({ length: 3 }, (_, i) => <div key={i} className="w-[320px] shrink-0"><CardSkeleton /></div>)}
        {data?.items.map((s) => <div key={s.id} data-reveal className="w-[320px] shrink-0 snap-start sm:w-[340px]"><ScholarshipCard s={s} /></div>)}
        {data && !data.items.length && <p className="text-[14px] text-muted">No open calls right now. Sources are checked daily.</p>}
      </div>
    </section>
  );
}

const FLOW = [
  ["01", "Build your profile", "Education level, course, grades and location. Income and special categories are optional and encrypted."],
  ["02", "See every rule, not a score", "Each requirement shows whether you meet it, and whether the provider stated it or AI interpreted it."],
  ["03", "Never miss a deadline", "Save scholarships, track documents, and get reminded before applications close."],
];

function How() {
  return (
    <section id="how" className="border-t border-line bg-surface py-20 md:py-24">
      <div className={WRAP}>
        <div data-reveal className="max-w-xl">
          <p className="eyebrow text-muted">How it works</p>
          <h2 className="mt-2 text-[26px] leading-[1.15] md:text-[32px]">From announcement to application, with nothing hidden.</h2>
        </div>
        <ol className="mt-12 grid border-y border-line md:grid-cols-3">
          {FLOW.map(([n, t, b], i) => (
            <li key={n} data-reveal className={`py-8 md:px-8 ${i ? "border-t border-line md:border-t-0 md:border-l" : "md:pl-0"}`}>
              <span className="font-mono text-[12px] text-brand-700">{n}</span>
              <h3 className="mt-4 font-display text-[22px] leading-tight font-medium">{t}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{b}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const SAMPLE: Check[] = [
  { key: "g", label: "Location", requirement: "Resident of Laguna", outcome: "MATCH", explanation: "You live in Santa Cruz, Laguna.", provenance: "EXPLICIT", weight: 3 },
  { key: "e", label: "General weighted average", requirement: "GWA of 1.75 or better", outcome: "MATCH", explanation: "Your GWA is 1.50, within the 1.75 requirement.", provenance: "EXPLICIT", weight: 2 },
  { key: "c", label: "Course", requirement: "Computer Science or Information Technology", outcome: "MATCH", explanation: "Your program is BS Computer Science.", provenance: "VERIFIED", weight: 2 },
  { key: "i", label: "Household income", requirement: "At most ₱25,000 a month", outcome: "VERIFY", explanation: "Appears to match. The limit was converted from an annual figure, so confirm it with the provider.", provenance: "AI_INTERPRETED", weight: 2 },
];

function Transparency() {
  return (
    <section className="py-20 md:py-24">
      <div className={`${WRAP} grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-start`}>
        <div data-reveal className="lg:sticky lg:top-28">
          <p className="eyebrow text-muted">Rule transparency</p>
          <h2 className="mt-2 text-[26px] leading-[1.15] md:text-[32px]">Every answer shows its working.</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-2">The readiness bar counts the requirements you meet, never your odds of winning. Each line is labelled: stated in the source, interpreted by AI, or verified by our team. Missing details are never guessed.</p>
        </div>
        <div data-reveal className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
            <div>
              <Badge tone="gray">Example</Badge>
              <p className="mt-3 font-display text-[20px] leading-tight font-medium">Provincial college scholarship</p>
            </div>
            <div className="w-40 text-right">
              <p className="text-[13px] font-semibold text-ok">Likely qualified</p>
              <MatchRuler checks={SAMPLE} className="mt-2" popover={false} />
              <p className="mt-1.5 font-mono text-[11.5px] text-muted">3/4 rules</p>
            </div>
          </div>
          <EligibilityChecks checks={SAMPLE} />
        </div>
      </div>
    </section>
  );
}

const FAQ = [
  ["Is IskolarFinder free?", "Yes. Searching, matching, saving and reminders are free for students."],
  ["Where does the scholarship information come from?", "From public announcements on government, school, LGU and foundation websites, RSS feeds and web searches. Every record links to the original announcement so you can check it yourself."],
  ["Can I trust what the AI extracted?", "Each value is marked as stated in the source, interpreted by AI, or verified by our team. Anything not written in the announcement is left as not disclosed, never guessed. Always confirm with the provider before you apply."],
  ["Does it read Facebook posts?", "It never logs in to or scrapes Facebook. When a public post shows up in web search results, only the search summary is used, and the record is labelled “From a web search · check the post”."],
  ["What happens to my personal information?", "Your profile is used only for matching. Income and special categories are optional and encrypted. You can export or delete your data at any time, in line with the Data Privacy Act of 2012 (RA 10173)."],
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="border-t border-line py-20 md:py-24">
      <div className={`${WRAP} grid gap-10 lg:grid-cols-[0.8fr_1.2fr]`}>
        <div data-reveal>
          <p className="eyebrow text-muted">Questions</p>
          <h2 className="mt-2 text-[26px] leading-[1.15] md:text-[32px]">Before you start</h2>
        </div>
        <ul data-reveal className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a], i) => {
            const on = open === i;
            return (
              <li key={q}>
                <h3>
                  <button type="button" aria-expanded={on} aria-controls={`faq-${i}`} onClick={() => setOpen(on ? null : i)}
                    className="flex min-h-14 w-full items-center justify-between gap-6 py-4 text-left text-[15.5px] font-semibold transition-colors hover:text-brand-700">
                    {q}{on ? <Minus className="size-4 shrink-0 text-muted" /> : <Plus className="size-4 shrink-0 text-muted" />}
                  </button>
                </h3>
                <div id={`faq-${i}`} role="region" className={`grid transition-[grid-template-rows] duration-[220ms] ease-[var(--ease-out-quint)] ${on ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                  <p className="overflow-hidden pr-10 text-[14.5px] leading-relaxed text-ink-2"><span className="block pb-5">{a}</span></p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Cta() {
  const { user } = useAuth();
  const { data } = useApi<Stats>("/stats");
  return (
    <section className="bg-brand-700 text-canvas">
      <div className={`${WRAP} flex flex-col gap-8 py-16 md:flex-row md:items-center md:justify-between md:py-20`}>
        <div data-reveal>
          <h2 className="text-[30px] leading-[1.1] md:text-[40px]">{data ? `${data.open} ${data.open === 1 ? "scholarship is" : "scholarships are"} open right now.` : "Scholarships are open right now."}</h2>
          <p className="mt-3 max-w-lg text-[15.5px] text-canvas/75">Build your profile in about three minutes and see which ones fit you.</p>
        </div>
        <div data-reveal className="flex flex-wrap gap-3">
          <Link href={user ? "/dashboard" : "/register"} className="pressable inline-flex h-12 items-center gap-2 rounded-sm bg-canvas px-5.5 text-[15px] font-semibold text-brand-700 hover:bg-brand-50">Find my scholarships <ArrowRight className="size-4" /></Link>
          <Link href="/scholarships" className="pressable inline-flex h-12 items-center rounded-sm border border-canvas/30 px-5.5 text-[15px] font-semibold text-canvas hover:bg-canvas/10">Browse without an account</Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line">
      <div className={`${WRAP} flex flex-col gap-6 py-10 md:flex-row md:items-start md:justify-between`}>
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-[13px] leading-relaxed text-muted">Scholarship information comes from public announcements. Always confirm the details with the provider before you apply.</p>
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-ink-2">
          {[["Scholarships", "/scholarships"], ["AI assistant", "/assistant"], ["Create profile", "/register"], ["Sign in", "/login"], ["Privacy notice", "/privacy"]].map(([l, h]) => <li key={h}><Link href={h} className="hover:text-ink hover:underline">{l}</Link></li>)}
        </ul>
      </div>
      <p className={`${WRAP} border-t border-line py-5 font-mono text-[11.5px] text-muted`}>Personal data is processed under the Data Privacy Act of 2012 (RA 10173).</p>
    </footer>
  );
}

export default function Landing() {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-enter]", { y: 10, opacity: 0, duration: 0.6, stagger: 0.06, ease: "power3.out" });
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
        gsap.from(el, { y: 10, opacity: 0, duration: 0.5, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 90%", once: true } });
      });
      gsap.utils.toArray<HTMLElement>("[data-seg]").forEach((el, i) => {
        gsap.from(el, { scaleX: 0, duration: 0.35, delay: (i % 8) * 0.05, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 95%", once: true } });
      });
    });
  }, { scope: ref });
  return (
    <div ref={ref}>
      <Header />
      <main id="main">
        <Hero />
        <Sources />
        <Featured />
        <How />
        <Transparency />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
