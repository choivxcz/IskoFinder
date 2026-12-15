"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, Bell, Lock, MapPin, Minus, Plus, Search, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Badge, ButtonLink } from "@/components/ui";
import { DeadlineChip, EligibilityChecks, MatchRuler, ProvenanceTag, RowSkeleton, ScholarshipRow, StatusBadge, ruleSummary } from "@/components/scholarship";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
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
  const figures: [string, number | undefined][] = [["Open now", stats?.open], ["Closing soon", stats?.closingSoon], ["Providers read", stats?.providers]];
  return (
    <section className={`${WRAP} grid items-start gap-14 pt-14 pb-20 md:pt-20 lg:grid-cols-[1fr_minmax(0,500px)] lg:gap-16 lg:pt-24`}>
      <div>
        <p data-enter className="eyebrow text-brand-700">Free for Filipino students</p>
        <h1 data-enter className="mt-5 max-w-[13ch] text-[44px] leading-[1.0] tracking-[-0.03em] md:text-[68px]">
          Find scholarships that <em className="text-brand-700">fit your future.</em>
        </h1>
        <p data-enter className="mt-6 max-w-[50ch] text-[16.5px] leading-[1.6] text-ink-2">
          Discover opportunities across the Philippines, understand your eligibility rule by rule, and stay ahead of every deadline.
        </p>
        <div data-enter className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href={user ? "/dashboard" : "/register"} size="lg">Find my scholarship <ArrowRight className="size-4" /></ButtonLink>
          <ButtonLink href="/scholarships" size="lg" variant="secondary">Explore scholarships</ButtonLink>
        </div>
        <form data-enter role="search" onSubmit={(e) => { e.preventDefault(); router.push(`/scholarships${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); }}
          className="mt-10 flex h-12 max-w-[460px] items-center gap-2 border-b border-line-2 transition-colors focus-within:border-brand-700">
          <Search className="size-[18px] shrink-0 text-muted" aria-hidden />
          <label htmlFor="hero-q" className="sr-only">Search scholarships</label>
          <input id="hero-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try “nursing”, “CHED” or “Iloilo”" className="h-full min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-muted focus:outline-none" />
          <button className="pressable inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[14px] font-semibold text-brand-700 hover:bg-brand-50">Search <ArrowRight className="size-3.5" /></button>
        </form>
        <dl data-enter className="mt-12 grid max-w-[460px] grid-cols-3 border-t border-line" aria-live="polite">
          {figures.map(([k, v], i) => (
            <div key={k} className={`pt-4 ${i ? "border-l border-line pl-4" : ""}`}>
              <dd className="font-display text-[30px] leading-none font-medium tnum">{v ?? <span className="skeleton inline-block h-7 w-10 rounded" />}</dd>
              <dt className="mt-2 text-[12.5px] text-muted">{k}</dt>
            </div>
          ))}
        </dl>
      </div>
      <div data-enter><LivePreview /></div>
    </section>
  );
}

/** Hero preview: a slice of the real directory, built only from live endpoints. */
function LivePreview() {
  const { data: feat } = useApi<{ items: Card[] }>("/featured");
  const { data: act } = useApi<Activity>("/activity");
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-lift)]">
      <div className="flex items-center gap-3 border-b border-line bg-wash/60 px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-line-2" />)}</span>
        <span className="flex-1 truncate rounded-md border border-line bg-surface px-2.5 py-1 font-mono text-[11px] text-muted">iskolarfinder / discover / open now</span>
      </div>
      <ul className="divide-y divide-line">
        {!feat && Array.from({ length: 3 }, (_, i) => <li key={i} className="px-5 py-4"><div className="skeleton h-3 w-1/3 rounded" /><div className="skeleton mt-2.5 h-5 w-4/5 rounded" /></li>)}
        {feat?.items.slice(0, 3).map((s) => (
          <li key={s.id}>
            <Link href={`/scholarships/${s.id}`} className="group flex items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-wash/60">
              <div className="min-w-0">
                <p className="truncate text-[12px] text-muted">{s.provider ?? "Provider not disclosed"}</p>
                <p className="mt-1 line-clamp-2 font-display text-[17px] leading-snug font-medium group-hover:text-brand-700">{s.title}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={s.status} />
                  {s.verification === "VERIFIED" && <Badge tone="green"><ShieldCheck className="size-3" />Verified</Badge>}
                </div>
              </div>
              <DeadlineChip s={s} />
            </Link>
          </li>
        ))}
        {feat && !feat.items.length && <li className="px-5 py-6 text-[14px] text-muted">No open scholarships right now. Sources are read daily.</li>}
      </ul>
      <div className="border-t border-line bg-wash/40 px-5 py-3.5">
        <p className="eyebrow mb-1.5 flex items-center gap-2 text-muted"><span className="live-dot size-1.5 rounded-full bg-brand-700" />Latest scans</p>
        <ul>
          {!act && <li className="skeleton mt-2 h-4 w-2/3 rounded" />}
          {act?.scans.slice(0, 2).map((j, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 py-1 text-[12.5px]">
              <span className="truncate text-ink-2">{j.source}</span>
              <span className="shrink-0 font-mono text-[11px] text-muted">{j.finishedAt ? timeAgo(j.finishedAt) : "running"} · {j.created} new</span>
            </li>
          ))}
          {act && !act.scans.length && <li className="py-1 text-[12.5px] text-muted">No scans have finished yet.</li>}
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

const FLOW = [
  ["Found", "Agency, school, LGU and foundation pages are scanned on a schedule, plus web searches for your area."],
  ["Read", "AI reads each announcement and pulls out dates, benefits, rules and documents, quoting where each came from."],
  ["Checked", "Records it can't confirm go to a staff review queue. Missing details stay “not disclosed”, never guessed."],
  ["Matched", "Each rule is compared with your profile. You see what you meet, what's missing, and what to confirm."],
];

function How() {
  return (
    <section id="how" className="border-t border-line bg-surface py-20 md:py-28">
      <div className={WRAP}>
        <div className="grid gap-6 md:grid-cols-[1fr_1fr] md:items-end">
          <h2 className="text-[30px] leading-[1.1] md:text-[40px]">From a public announcement to a list made for you.</h2>
          <p className="max-w-md text-[15px] leading-relaxed text-ink-2 md:justify-self-end">Four steps run every day. You only see the last one, but each record keeps a trail back to its source.</p>
        </div>
        <ol className="relative mt-14 grid gap-10 md:grid-cols-4 md:gap-8">
          <span aria-hidden className="absolute top-[5px] right-0 left-0 hidden h-px bg-line md:block" />
          <span aria-hidden data-draw className="absolute top-[5px] right-0 left-0 hidden h-px origin-left bg-brand-700 md:block" />
          {FLOW.map(([t, b], i) => (
            <li key={t} className="relative">
              <span aria-hidden className="relative block size-[11px] rounded-full border-2 border-brand-700 bg-surface" />
              <p className="mt-5 font-mono text-[12px] text-muted">0{i + 1}</p>
              <h3 className="mt-1 font-display text-[24px] leading-tight font-medium">{t}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{b}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Featured() {
  const { data, loading } = useApi<{ items: Card[] }>("/featured");
  return (
    <section className="py-20 md:py-28" aria-labelledby="featured">
      <div className={`${WRAP} grid gap-10 lg:grid-cols-[320px_1fr] lg:gap-16`}>
        <div>
          <p className="eyebrow text-muted">Open right now</p>
          <h2 id="featured" className="mt-3 text-[30px] leading-[1.1] md:text-[36px]">Accepting applications</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-2">Real records from the index, closest deadline first. Sign in to see how each one fits your profile.</p>
          <Link href="/scholarships?status=OPEN&status=CLOSING_SOON" className="link-draw mt-6 inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-brand-700">See every open scholarship <ArrowRight className="size-4" /></Link>
        </div>
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {loading && !data && Array.from({ length: 4 }, (_, i) => <RowSkeleton key={i} />)}
          {data?.items.slice(0, 6).map((s) => <ScholarshipRow key={s.id} s={s} />)}
          {data && !data.items.length && <li className="px-6 py-10 text-[14.5px] text-muted">No open calls right now. Sources are checked daily.</li>}
        </ul>
      </div>
    </section>
  );
}

const BENEFITS = [
  [MapPin, "Only what's open to you", "Your list shows nationwide programs plus those for your region, province, town and barangay. Search any other place when you need it."],
  [Bell, "Deadlines you won't miss", "Save a scholarship and get a reminder before it closes. Track each application and its documents in one place."],
  [Sparkles, "An assistant that cites", "Ask in plain words. Answers come from records in the index and link back to them, never from guesses."],
  [Lock, "Your data stays yours", "Income and special categories are optional and encrypted. Export or delete everything at any time."],
] as const;

function Benefits() {
  return (
    <section className="border-t border-line py-20 md:py-28">
      <div className={WRAP}>
        <h2 className="max-w-[22ch] text-[30px] leading-[1.1] md:text-[40px]">Built for the way students actually search.</h2>
        <ul className="mt-12 grid border-t border-line sm:grid-cols-2">
          {BENEFITS.map(([Icon, t, b], i) => (
            <li key={t} className={`border-b border-line py-8 sm:py-10 ${i % 2 ? "sm:border-l sm:pl-10" : "sm:pr-10"}`}>
              <Icon className="size-5 text-brand-700" strokeWidth={1.8} aria-hidden />
              <h3 className="mt-4 text-[17px] font-semibold">{t}</h3>
              <p className="mt-2 max-w-[46ch] text-[14.5px] leading-relaxed text-ink-2">{b}</p>
            </li>
          ))}
        </ul>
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
    <section className="border-t border-line bg-surface py-20 md:py-28">
      <div className={`${WRAP} grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-start`}>
        <div className="lg:sticky lg:top-28">
          <p className="eyebrow text-muted">Eligibility, rule by rule</p>
          <h2 className="mt-3 text-[30px] leading-[1.1] md:text-[40px]">Every answer shows its working.</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-2">The bar counts the requirements you meet, never your odds of winning. Missing details are never guessed. Every line carries one of three labels:</p>
          <ul className="mt-6 grid gap-3 border-t border-line pt-5 text-[14px] text-ink-2">
            <li className="flex items-center gap-3"><ProvenanceTag p="EXPLICIT" /> written in the announcement</li>
            <li className="flex items-center gap-3"><ProvenanceTag p="AI_INTERPRETED" /> read by AI, worth confirming</li>
            <li className="flex items-center gap-3"><ProvenanceTag p="VERIFIED" /> checked by our staff</li>
          </ul>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5 shadow-[var(--shadow-lift)] md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
            <div>
              <Badge tone="gray">Example</Badge>
              <p className="mt-3 font-display text-[20px] leading-tight font-medium">Provincial college scholarship</p>
            </div>
            <div className="w-40 text-right">
              <p className="text-[13px] font-semibold text-ok">Likely qualified</p>
              <MatchRuler checks={SAMPLE} className="mt-2" popover={false} />
              <p className="mt-1.5 font-mono text-[11.5px] text-muted">{ruleSummary(SAMPLE)}</p>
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
    <section id="faq" className="border-t border-line py-20 md:py-28">
      <div className={`${WRAP} grid gap-10 lg:grid-cols-[0.8fr_1.2fr]`}>
        <div>
          <p className="eyebrow text-muted">Questions</p>
          <h2 className="mt-3 text-[30px] leading-[1.1] md:text-[40px]">Before you start</h2>
        </div>
        <ul className="divide-y divide-line border-y border-line">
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
        <div>
          <h2 className="text-[30px] leading-[1.1] md:text-[40px]">{data ? `${data.open} ${data.open === 1 ? "scholarship is" : "scholarships are"} open right now.` : "Scholarships are open right now."}</h2>
          <p className="mt-3 max-w-lg text-[15.5px] text-canvas/75">Build your profile in about three minutes and see which ones fit you.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href={user ? "/dashboard" : "/register"} className="pressable inline-flex h-12 items-center gap-2 rounded-md bg-canvas px-5.5 text-[15px] font-semibold text-brand-700 hover:bg-brand-50">Find my scholarship <ArrowRight className="size-4" /></Link>
          <Link href="/scholarships" className="pressable inline-flex h-12 items-center rounded-md border border-canvas/30 px-5.5 text-[15px] font-semibold text-canvas hover:bg-canvas/10">Browse without an account</Link>
        </div>
      </div>
    </section>
  );
}

const FOOT = [
  ["Product", [["Discover scholarships", "/scholarships"], ["AI assistant", "/assistant"], ["Knowledge graph", "/graph"]]],
  ["Account", [["Create profile", "/register"], ["Sign in", "/login"], ["My scholarships", "/my"]]],
  ["Trust", [["Privacy notice", "/privacy"], ["How it works", "/#how"], ["Questions", "/#faq"]]],
] as const;

function Footer() {
  return (
    <footer className="bg-canvas">
      <div className={`${WRAP} grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]`}>
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-[13.5px] leading-relaxed text-muted">Scholarship information comes from public announcements. Always confirm the details with the provider before you apply.</p>
        </div>
        {FOOT.map(([h, links]) => (
          <div key={h}>
            <p className="eyebrow text-muted">{h}</p>
            <ul className="mt-4 grid gap-2.5 text-[14px] text-ink-2">
              {links.map(([l, href]) => <li key={href}><Link href={href} className="hover:text-ink hover:underline">{l}</Link></li>)}
            </ul>
          </div>
        ))}
      </div>
      <p className={`${WRAP} border-t border-line py-5 font-mono text-[11.5px] text-muted`}>Personal data is processed under the Data Privacy Act of 2012 (RA 10173).</p>
    </footer>
  );
}

export default function Landing() {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      // One entrance on load. Sections below never fade in on scroll: content is always there.
      gsap.from("[data-enter]", { y: 10, opacity: 0, duration: 0.6, stagger: 0.06, ease: "power3.out" });
      // The one scroll moment: the process line draws as its section passes. Content never hides.
      gsap.fromTo("[data-draw]", { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: "#how", start: "top 75%", end: "bottom 60%", scrub: 0.4 } });
    });
  }, { scope: ref });
  return (
    <div ref={ref}>
      <Header />
      <main id="main">
        <Hero />
        <Sources />
        <How />
        <Featured />
        <Transparency />
        <Benefits />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
