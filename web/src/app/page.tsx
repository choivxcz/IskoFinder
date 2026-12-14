"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, Building2, FileSearch, GraduationCap, Landmark, Megaphone, Search, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import SplitText from "@/components/SplitText/SplitText";
import CountUp from "@/components/CountUp/CountUp";
import HeroDemo from "@/components/landing/HeroDemo";
import { Logo } from "@/components/Logo";
import { ButtonLink, DemoBadge } from "@/components/ui";
import { CardSkeleton, EligibilityChecks, ScholarshipCard } from "@/components/scholarship";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { gsap, lenis, useGSAP } from "@/lib/motion";
import type { Card, Check } from "@/lib/types";

interface Stats { total: number; open: number; upcoming: number; closingSoon: number; discoveredThisWeek: number; providers: number; demoRecords: number }

function Nav() {
  const { user } = useAuth();
  return (
    <header className="absolute inset-x-0 top-0 z-30">
      <nav className="mx-auto flex h-20 max-w-[1240px] items-center justify-between px-5 md:px-8" aria-label="Main">
        <Logo />
        <div className="flex items-center gap-1 sm:gap-2">
          <Link href="/scholarships" className="pressable hidden h-10 items-center rounded-xl px-3.5 text-[15px] font-semibold text-ink-2 hover:bg-white/70 hover:text-ink sm:inline-flex">Browse</Link>
          <button onClick={() => lenis?.scrollTo("#how", { offset: -20 })} className="pressable hidden h-10 items-center rounded-xl px-3.5 text-[15px] font-semibold text-ink-2 hover:bg-white/70 hover:text-ink sm:inline-flex">How it works</button>
          {user
            ? <ButtonLink href={user.role === "STUDENT" ? "/dashboard" : "/admin"} size="sm">Open {user.role === "STUDENT" ? "dashboard" : "console"}</ButtonLink>
            : <>
                <Link href="/login" className="pressable inline-flex h-10 items-center rounded-xl px-3.5 text-[15px] font-semibold text-ink-2 hover:bg-white/70 hover:text-ink">Sign in</Link>
                <ButtonLink href="/register" size="sm">Create profile</ButtonLink>
              </>}
        </div>
      </nav>
    </header>
  );
}

function HeroSearch() {
  const [q, setQ] = useState("");
  const router = useRouter();
  return (
    <form onSubmit={(e) => { e.preventDefault(); router.push(`/scholarships${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); }}
      className="group mt-8 flex max-w-[520px] items-center gap-2 rounded-2xl border border-line-2 bg-white p-1.5 pl-4 shadow-[var(--shadow-card)] transition-[box-shadow,border-color] focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100" role="search">
      <Search className="size-5 shrink-0 text-muted" aria-hidden />
      <label htmlFor="hero-q" className="sr-only">Search scholarships</label>
      <input id="hero-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try “engineering Laguna” or “monthly allowance”"
        className="h-11 min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-muted/80 focus:outline-none" />
      <button className="pressable h-11 rounded-xl bg-brand-700 px-4 text-[15px] font-semibold text-white hover:bg-brand-900">Search</button>
    </form>
  );
}

function Hero() {
  const ref = useRef<HTMLElement>(null);
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-enter]", { opacity: 0, y: 18, duration: 0.9, ease: "expo.out", stagger: 0.08, delay: 0.25 });
    });
  }, { scope: ref });
  return (
    <section ref={ref} className="relative flex min-h-[100svh] items-center overflow-hidden pt-24 pb-14">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_85%_20%,#dfe9ff_0%,transparent_60%),radial-gradient(50%_40%_at_10%_90%,#dff3ef_0%,transparent_70%)]" />
      <div className="relative mx-auto grid w-full max-w-[1240px] items-center gap-12 px-5 md:px-8 lg:grid-cols-[1.02fr_1fr] lg:gap-16">
        <div>
          <p data-enter className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-white/80 px-3 py-1.5 text-[13px] font-semibold text-ink-2">
            <GraduationCap className="size-4 text-teal-600" />For Filipino students, senior high to grad school
          </p>
          <SplitText tag="h1" text="Scholarships you qualify for, found before you go looking."
            className="mt-6 text-[clamp(2.5rem,5.4vw,4.4rem)] leading-[1.02] font-bold text-ink"
            splitType="words" effect="rise" trigger="load" delay={40} duration={0.9} textAlign="left" />
          <p data-enter className="mt-6 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            IskolarFinder reads public announcements from government offices, schools and foundations, checks every requirement
            against your profile, and tells you what to apply for and by when.
          </p>
          <div data-enter className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/register" size="lg">Find my scholarships <ArrowRight className="size-4" /></ButtonLink>
            <ButtonLink href="/scholarships" size="lg" variant="secondary">Browse all</ButtonLink>
          </div>
          <div data-enter><HeroSearch /></div>
        </div>
        <div data-enter><HeroDemo /></div>
      </div>
    </section>
  );
}

function Numbers() {
  const { data } = useApi<Stats>("/stats");
  const items = [
    { n: data?.total, label: "scholarships tracked" },
    { n: data?.open, label: "accepting applications" },
    { n: data?.closingSoon, label: "closing within a week" },
    { n: data?.providers, label: "providers" },
  ];
  return (
    <section className="border-y border-line bg-white">
      <div className="mx-auto grid max-w-[1240px] grid-cols-2 gap-y-8 px-5 py-12 md:grid-cols-4 md:px-8">
        {items.map((it) => (
          <div key={it.label} className="border-line md:border-l md:pl-8 md:first:border-l-0 md:first:pl-0">
            <p className="tnum font-display text-[44px] leading-none font-bold text-brand-700">
              {it.n === undefined ? "–" : <CountUp to={it.n} duration={1.4} trigger="view" />}
            </p>
            <p className="mt-2 text-[15px] text-muted">{it.label}</p>
          </div>
        ))}
        {!!data?.demoRecords && <div className="col-span-full"><DemoBadge /></div>}
      </div>
    </section>
  );
}

const STEPS = [
  { icon: Megaphone, title: "Discover", body: "Scheduled scans of agency sites, school pages, RSS feeds and approved public pages. New posts are picked up within a day." },
  { icon: FileSearch, title: "Extract", body: "Dates, grade cut-offs, income limits, eligible courses and documents become a structured record, each value tied to the sentence it came from." },
  { icon: ShieldCheck, title: "Verify", body: "Duplicates merge, closed calls drop out, and conflicting dates go to a verification officer instead of being guessed." },
  { icon: UserCheck, title: "Match", body: "Your profile is checked rule by rule. You see what you meet, what you don't, and what still needs confirming." },
];

function Pipeline() {
  const sources = [{ icon: Landmark, label: "Agencies" }, { icon: Building2, label: "Schools & LGUs" }, { icon: GraduationCap, label: "Foundations" }, { icon: Megaphone, label: "Public pages" }];
  return (
    <div className="relative overflow-hidden rounded-3xl border border-line bg-white p-6 md:p-8" aria-hidden>
      <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-3">
        <div className="space-y-2.5">
          {sources.map((s) => (
            <div key={s.label} className="flex items-center gap-2 rounded-xl border border-line bg-[#fbfcfd] px-3 py-2 text-[13px] font-semibold text-ink-2">
              <s.icon className="size-4 text-brand-600" />{s.label}
            </div>
          ))}
        </div>
        <div className="relative h-40">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="absolute inset-x-0 h-px bg-line-2" style={{ top: `${12 + i * 25}%` }}>
              <span className="absolute -top-[3px] size-[7px] rounded-full bg-brand-500" style={{ animation: `flow 3.2s ${i * 0.7}s linear infinite` }} />
            </div>
          ))}
        </div>
        <div className="grid size-20 place-items-center rounded-2xl bg-brand-700 text-white shadow-[var(--shadow-lift)]">
          <Sparkles className="size-7" />
        </div>
        <div className="relative h-40">
          {[0, 1, 2].map((i) => (
            <div key={i} className="absolute inset-x-0 h-px bg-line-2" style={{ top: `${20 + i * 30}%` }}>
              <span className="absolute -top-[3px] size-[7px] rounded-full bg-teal-500" style={{ animation: `flow 3.2s ${0.4 + i * 0.9}s linear infinite` }} />
            </div>
          ))}
        </div>
        <div className="space-y-2.5">
          {["Open now", "Opens soon", "Needs review"].map((l, i) => (
            <div key={l} className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${["bg-ok-bg text-ok", "bg-info-bg text-info", "bg-amber-bg text-amber"][i]}`}>{l}</div>
          ))}
        </div>
      </div>
      <style>{`@keyframes flow{from{left:0;opacity:0}10%{opacity:1}90%{opacity:1}to{left:calc(100% - 7px);opacity:0}}@media (prefers-reduced-motion:reduce){[style*="flow"]{animation:none!important;opacity:0}}`}</style>
    </div>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-[1240px] px-5 py-24 md:px-8 md:py-32">
      <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        <div>
          <h2 className="text-[clamp(2rem,3.6vw,3rem)] leading-[1.05] font-bold">How the discovery engine works</h2>
          <p className="mt-4 max-w-md text-[17px] text-ink-2">Four steps run on a schedule, so the list you see stays current without anyone retyping posters.</p>
          <ol className="mt-10 space-y-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="tnum grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 font-display text-sm font-bold text-brand-700">{i + 1}</span>
                <div>
                  <h3 className="text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1 text-[15px] text-muted">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <Pipeline />
      </div>
    </section>
  );
}

function Featured() {
  const { data, loading } = useApi<{ items: Card[] }>("/featured");
  return (
    <section className="bg-white py-24 md:py-32">
      <div className="mx-auto max-w-[1240px] px-5 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[clamp(2rem,3.6vw,3rem)] leading-[1.05] font-bold">Open and opening scholarships</h2>
            <p className="mt-3 text-[17px] text-ink-2">Pulled live from the directory, most complete records first.</p>
          </div>
          <ButtonLink href="/scholarships" variant="secondary">See every scholarship <ArrowRight className="size-4" /></ButtonLink>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {loading && !data && Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
          {data?.items.map((s) => <ScholarshipCard key={s.id} s={s} />)}
          {data && !data.items.length && <p className="col-span-full rounded-2xl border border-dashed border-line-2 p-10 text-center text-muted">No open calls in the directory right now. The engine checks sources daily.</p>}
        </div>
      </div>
    </section>
  );
}

const SAMPLE: Check[] = [
  { key: "g", label: "Location", requirement: "Resident of Laguna", outcome: "MATCH", explanation: "You live in Santa Cruz, Laguna.", provenance: "EXPLICIT", weight: 3 },
  { key: "e", label: "Academic grade (GWA)", requirement: "GWA of 1.75 or better", outcome: "MATCH", explanation: "Your GWA is 1.50, within the 1.75 requirement.", provenance: "EXPLICIT", weight: 2 },
  { key: "c", label: "Course / program", requirement: "Program: Computer Science, Information Technology", outcome: "MATCH", explanation: "Your program is BS Computer Science.", provenance: "EXPLICIT", weight: 2 },
  { key: "i", label: "Household income", requirement: "Monthly household income of at most ₱25,000", outcome: "VERIFY", explanation: "Appears to match. This limit was converted from an annual figure, so confirm it with the provider.", provenance: "AI_INTERPRETED", weight: 2 },
];

function Transparency() {
  return (
    <section className="mx-auto max-w-[1240px] px-5 py-24 md:px-8 md:py-32">
      <div className="grid gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
        <div className="order-2 rounded-3xl border border-line bg-white p-5 shadow-[var(--shadow-lift)] md:p-7 lg:order-1">
          <div className="mb-1 flex items-center justify-between">
            <p className="font-display text-lg font-bold">Why this result</p>
            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700">Likely qualified</span>
          </div>
          <EligibilityChecks checks={SAMPLE} />
        </div>
        <div className="order-1 lg:order-2">
          <h2 className="text-[clamp(2rem,3.6vw,3rem)] leading-[1.05] font-bold">Every eligibility answer shows its working</h2>
          <p className="mt-4 max-w-md text-[17px] text-ink-2">
            A percentage tells you how many checkable requirements you meet, never your odds of winning. Each line says whether it was
            stated by the provider, interpreted by AI, or confirmed by our team.
          </p>
          <ul className="mt-8 space-y-3 text-[15px] text-ink-2">
            <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-500" />Missing details stay marked as not disclosed. Nothing is filled in.</li>
            <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-500" />Income and special categories are optional, encrypted, and used only for matching.</li>
            <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal-500" />Every record links to the original announcement.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="relative overflow-hidden bg-ink text-white">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_80%_100%,#14408f_0%,transparent_65%)]" />
      <div className="relative mx-auto max-w-[1240px] px-5 py-28 md:px-8 md:py-36">
        <h2 className="max-w-4xl text-[clamp(2.4rem,5.5vw,4.6rem)] leading-[1.02] font-bold">Your next scholarship is probably posted already.</h2>
        <p className="mt-6 max-w-xl text-[17px] text-white/70">Build a profile in about three minutes and see which programs you meet, which ones open soon, and what to prepare.</p>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/register" size="lg" variant="teal">Create my profile <ArrowRight className="size-4" /></ButtonLink>
          <ButtonLink href="/scholarships" size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">Browse without an account</ButtonLink>
        </div>
      </div>
      <footer className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-5 py-8 text-sm text-white/60 md:flex-row md:items-center md:justify-between md:px-8">
          <Logo light />
          <p>Information comes from public announcements. Always confirm with the provider before applying.</p>
          <div className="flex gap-5">
            <Link href="/privacy" className="draw-underline hover:text-white">Privacy</Link>
            <Link href="/login" className="draw-underline hover:text-white">Staff sign in</Link>
          </div>
        </div>
      </footer>
    </section>
  );
}

export default function Landing() {
  return (
    <>
      <Nav />
      <main id="main">
        <Hero />
        <Numbers />
        <HowItWorks />
        <Featured />
        <Transparency />
        <Close />
      </main>
    </>
  );
}
