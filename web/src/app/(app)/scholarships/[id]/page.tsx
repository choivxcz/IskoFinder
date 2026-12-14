"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, BadgeCheck, CalendarDays, ExternalLink, FileText, Gift, Link2, ListChecks, Send } from "lucide-react";
import { EligibilityChecks, MatchBadge, ProvenanceTag, SaveButton, ScholarshipCard, ScoreRing, StatusBadge } from "@/components/scholarship";
import { Badge, Button, ButtonLink, Card, DemoBadge, ErrorNote, Skeleton } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, LEVEL, MATCH, deadlineText, fmtDate, peso, timeAgo } from "@/lib/format";
import { lenis } from "@/lib/motion";
import type { Detail } from "@/lib/types";

const SECTIONS = [["eligibility", "Eligibility"], ["benefits", "Benefits"], ["documents", "Documents"], ["apply", "How to apply"], ["source", "Source"]];
const METHOD: Record<string, string> = { ONLINE: "Online form", IN_PERSON: "In person", EMAIL: "By email", MAIL: "By mail", MIXED: "Several ways" };

export default function ScholarshipPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const { data: s, error, reload, setData } = useApi<Detail>(`/scholarships/${id}`);
  const [starting, setStarting] = useState(false);

  async function start() {
    if (!user) return router.push(`/login?next=/scholarships/${id}`);
    setStarting(true);
    try {
      await api("/me/applications", { method: "POST", body: { scholarship_id: Number(id) } });
      toast("Added to your tracker with a document checklist");
      router.push("/my");
    } catch (e) { toast((e as ApiError).message, "error"); setStarting(false); }
  }

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!s) return <div className="space-y-4"><Skeleton className="h-6 w-40" /><Skeleton className="h-12 w-3/4" /><Skeleton className="h-64" /></div>;
  const m = s.match;
  const money = s.benefitItems.filter((b) => b.amount);
  return (
    <article>
      <Link href="/scholarships" className="draw-underline mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2"><ArrowLeft className="size-4" />All scholarships</Link>

      <header className="mb-8">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={s.status} />
          {s.verification === "VERIFIED" ? <Badge tone="teal"><BadgeCheck className="size-3.5" />Verified</Badge> : <Badge tone="gray" title="Not yet reviewed by a verification officer">Not yet verified</Badge>}
          {s.isDemo && <DemoBadge />}
        </div>
        <p className="text-[15px] font-semibold text-muted">{s.provider ?? "Provider not stated"}</p>
        <h1 className="mt-1 max-w-4xl text-[30px] leading-[1.1] font-bold md:text-[44px]">{s.title}</h1>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] text-ink-2">
          <span className="flex items-center gap-2"><CalendarDays className="size-4 text-muted" />{deadlineText(s.closesOn, s.status)}</span>
          {s.levels.length > 0 && <span>{s.levels.map((l) => LEVEL[l] ?? l).join(" · ")}</span>}
          <span>{s.locations.join(", ")}</span>
          {s.slots && <span className="tnum">{s.slots} slots</span>}
        </div>
        {s.statusReason && <p className="mt-2 text-sm text-muted">{s.statusReason}</p>}
        <div className="mt-6 flex flex-wrap gap-2.5">
          {s.application
            ? <ButtonLink href="/my" variant="teal" size="lg"><ListChecks className="size-4" />In your tracker</ButtonLink>
            : <Button size="lg" loading={starting} onClick={start} disabled={s.status === "CLOSED"}><ListChecks className="size-4" />Track my application</Button>}
          {s.applicationUrl && <ButtonLink href={s.applicationUrl} variant="secondary" size="lg">Provider&rsquo;s application page<ExternalLink className="size-4" /></ButtonLink>}
          <SaveButton id={s.id} saved={s.saved} onChange={(v) => setData({ ...s, saved: v })} className="h-13 w-13" />
        </div>
      </header>

      {s.conflicts.length > 0 && (
        <div role="alert" className="mb-8 flex gap-3 rounded-2xl border border-amber/30 bg-amber-bg p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber" />
          <div className="text-[15px]">
            <p className="font-semibold">Sources disagree about this scholarship</p>
            <ul className="mt-1 list-disc pl-5 text-ink-2">{s.conflicts.map((c) => <li key={c}>{c}</li>)}</ul>
            <p className="mt-1 text-sm text-muted">Check with the provider before you rely on these details.</p>
          </div>
        </div>
      )}

      <nav aria-label="On this page" className="sticky top-16 z-20 -mx-5 mb-8 flex gap-1 overflow-x-auto border-b border-line bg-canvas/90 px-5 py-2 backdrop-blur md:-mx-8 md:px-8">
        {SECTIONS.map(([k, l]) => (
          <a key={k} href={`#${k}`} onClick={(e) => { e.preventDefault(); if (lenis) lenis.scrollTo(`#${k}`, { offset: -130 }); else document.getElementById(k)?.scrollIntoView(); }}
            className="pressable shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-ink-2 hover:bg-wash hover:text-ink">{l}</a>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-12">
          {s.description && <p className="max-w-3xl text-[17px] leading-relaxed text-ink-2">{s.description}</p>}

          <Section id="eligibility" title="Eligibility" icon={<ListChecks className="size-5" />}>
            {m ? <EligibilityChecks checks={m.checks} /> : s.eligibility.length ? (
              <ul className="divide-y divide-line">{s.eligibility.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-[15px]"><span>{c.description}</span><ProvenanceTag p={c.provenance} /></li>
              ))}</ul>
            ) : <Missing>The announcement doesn&rsquo;t list eligibility rules.</Missing>}
            {!user && <p className="mt-4 rounded-xl bg-brand-50 p-4 text-[15px] text-brand-900"><Link href={`/login?next=/scholarships/${s.id}`} className="font-semibold underline underline-offset-2">Sign in</Link> to check each rule against your profile.</p>}
          </Section>

          <Section id="benefits" title="Benefits" icon={<Gift className="size-5" />}>
            {money.length > 0 && (
              <div className="mb-5 grid gap-3 sm:grid-cols-2">
                {money.map((b) => (
                  <div key={b.id} className="rounded-2xl border border-line bg-white p-4">
                    <p className="text-sm text-muted">{BENEFIT[b.kind] ?? b.kind}</p>
                    <p className="tnum mt-1 text-2xl font-bold">{peso(b.amount!)}<span className="text-base font-semibold text-muted">{b.period ? ` / ${b.period.toLowerCase()}` : ""}</span></p>
                  </div>
                ))}
              </div>
            )}
            {s.benefitItems.length ? <ul className="divide-y divide-line">{s.benefitItems.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-[15px]"><span>{b.description}</span><ProvenanceTag p={b.provenance} /></li>
            ))}</ul> : <Missing>Benefits are not disclosed in the announcement.</Missing>}
            {s.duration && <p className="mt-3 text-[15px] text-ink-2"><span className="font-semibold">Duration:</span> {s.duration}</p>}
            {s.renewalConditions && <p className="mt-1 text-[15px] text-ink-2"><span className="font-semibold">To renew:</span> {s.renewalConditions}</p>}
          </Section>

          <Section id="documents" title="Required documents" icon={<FileText className="size-5" />}>
            {s.requirements.length ? <ul className="grid gap-2 sm:grid-cols-2">{s.requirements.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 text-[15px]">
                <span>{r.name}{r.description && <span className="block text-sm text-muted">{r.description}</span>}</span><ProvenanceTag p={r.provenance} />
              </li>
            ))}</ul> : <Missing>No document list was published.</Missing>}
          </Section>

          <Section id="apply" title="How to apply" icon={<Send className="size-5" />}>
            <dl className="grid gap-x-8 gap-y-4 text-[15px] sm:grid-cols-2">
              <Row k="Method">{s.applicationMethod ? METHOD[s.applicationMethod] ?? s.applicationMethod : "Not disclosed"}</Row>
              <Row k="Application fee">{s.hasApplicationFee == null ? "Not disclosed" : s.hasApplicationFee ? "Yes" : "None"}</Row>
              {s.periods.map((p) => (
                <Row key={p.id} k={`${p.academicYear ?? "Application period"}${p.isCurrent ? " (current)" : ""}`}>
                  {fmtDate(p.opensOn)} to {fmtDate(p.closesOn)} <ProvenanceTag p={p.provenance} />
                </Row>
              ))}
            </dl>
            {s.applicationInstructions && <p className="mt-5 max-w-3xl rounded-2xl bg-white p-4 text-[15px] leading-relaxed whitespace-pre-line text-ink-2">{s.applicationInstructions}</p>}
          </Section>

          <Section id="source" title="Where this came from" icon={<Link2 className="size-5" />}>
            <dl className="grid gap-x-8 gap-y-4 text-[15px] sm:grid-cols-2">
              <Row k="Provider">{s.providerInfo?.name ?? "Not stated"}{s.providerInfo?.isOfficial && <Badge tone="teal" className="ml-2">Official source</Badge>}</Row>
              <Row k="Found through">{s.source ? `${s.source.name}` : "Manual submission"}</Row>
              <Row k="Announcement">{s.announcementUrl ? <a href={s.announcementUrl} target="_blank" rel="noopener noreferrer nofollow" className="draw-underline font-semibold break-all text-brand-700">Open original<ExternalLink className="ml-1 inline size-3.5" /></a> : "No link"}</Row>
              <Row k="Published">{fmtDate(s.announcementPublishedAt)}</Row>
              <Row k="Verification">{s.verification === "VERIFIED" ? `Verified ${s.lastVerifiedAt ? timeAgo(s.lastVerifiedAt) : ""}` : "Awaiting review by a verification officer"}</Row>
              <Row k="Last updated">{timeAgo(s.updatedAt)}</Row>
            </dl>
            <p className="mt-4 text-sm text-muted">Details marked AI-interpreted were read from unstructured text. We never fill in details an announcement leaves out.</p>
          </Section>
        </div>

        <aside className="lg:sticky lg:top-36 lg:self-start">
          <Card className="p-6">
            {m ? <>
              <div className="flex items-center gap-4">
                <ScoreRing value={m.score} size={76} stroke={6} tone={MATCH[m.result].tone} />
                <div><MatchBadge match={m} /><p className="mt-1.5 text-sm text-muted">Profile compatibility</p></div>
              </div>
              <p className="mt-5 text-[15px] text-ink-2">{m.summary}</p>
              <dl className="mt-5 grid grid-cols-2 gap-2 text-center">
                {([["Met", m.matched.length, "text-ok"], ["Not met", m.unmatched.length, "text-bad"], ["Need info", m.missing.length, "text-amber"], ["To confirm", m.toVerify.length, "text-teal-700"]] as const).map(([k, v, c]) => (
                  <div key={k} className="rounded-xl bg-wash py-2.5"><dd className={`tnum text-xl font-bold ${c}`}>{v}</dd><dt className="text-xs text-muted">{k}</dt></div>
                ))}
              </dl>
              {m.missing.length > 0 && <ButtonLink href="/settings" variant="secondary" size="sm" className="mt-4 w-full">Add missing details</ButtonLink>}
              <p className="mt-4 text-xs leading-relaxed text-muted">The percentage is how much of your profile matches the rules we could check. It is not your chance of being selected.</p>
            </> : <>
              <p className="font-semibold">Do you qualify?</p>
              <p className="mt-1 text-[15px] text-muted">{user ? "Finish your profile and we'll check each rule for you." : "Create a free profile and we'll check every rule for you."}</p>
              <ButtonLink href={user ? "/onboarding" : `/register`} className="mt-4 w-full">{user ? "Finish profile" : "Check my eligibility"}</ButtonLink>
            </>}
          </Card>
        </aside>
      </div>

      {s.related.length > 0 && (
        <section className="mt-16" aria-labelledby="rel">
          <h2 id="rel" className="mb-4 text-xl font-bold">More from {s.provider}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{s.related.map((r) => <ScholarshipCard key={r.id} s={r} />)}</div>
        </section>
      )}
    </article>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-36">
      <h2 id={`${id}-h`} className="mb-4 flex items-center gap-2.5 text-xl font-bold"><span className="text-brand-600">{icon}</span>{title}</h2>
      {children}
    </section>
  );
}
function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div><dt className="text-sm text-muted">{k}</dt><dd className="mt-0.5 font-medium">{children}</dd></div>;
}
function Missing({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line-2 px-4 py-3 text-[15px] text-muted">{children}</p>;
}
