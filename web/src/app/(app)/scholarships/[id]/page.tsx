"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Bot, Check, ExternalLink, FlaskConical, Globe, ListChecks, Quote, Search, ShieldCheck } from "lucide-react";
import { EligibilityChecks, MatchRuler, ProvenanceTag, SaveButton, ScholarshipRow, StatusBadge, moneyOf, sourceHost } from "@/components/scholarship";
import { Badge, Button, ButtonLink, ErrorNote, Skeleton } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, DISCLAIMER, LEVEL, MATCH, daysUntil, deadlineText, fmtDate, peso, timeAgo } from "@/lib/format";
import { centerCurrent, lenis } from "@/lib/motion";
import type { Application, Detail } from "@/lib/types";

const SECTIONS = [["funding", "Funding"], ["eligibility", "Eligibility"], ["documents", "Documents"], ["apply", "How to apply"], ["dates", "Dates"], ["source", "Source"]];
const METHOD: Record<string, string> = { ONLINE: "Online form", IN_PERSON: "In person", EMAIL: "By email", MAIL: "By mail", MIXED: "Several ways" };
// resize() first: right after loading, Lenis still has the shorter page's height. The sections' scroll margin clears the header.
const jump = (k: string) => { if (lenis) { lenis.resize(); lenis.scrollTo(`#${k}`); } else document.getElementById(k)?.scrollIntoView(); };

/** Which section is being read: the last one whose top has passed a third of the screen. */
function useSpy(ids: string[]) {
  const [on, setOn] = useState(ids[0]);
  const key = ids.join();
  useEffect(() => {
    const pick = () => {
      const line = window.innerHeight / 3;
      let cur = key.split(",")[0];
      for (const id of key.split(",")) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < line) cur = id; }
      setOn(cur);
    };
    pick();
    window.addEventListener("scroll", pick, { passive: true });
    return () => window.removeEventListener("scroll", pick);
  }, [key]);
  return on;
}

/** Splits instructions into steps when the provider wrote them as lines or a numbered list. */
function steps(text: string) {
  const lines = text.split(/\n+|(?:^|\s)(?=\d+[.)]\s)/).map((l) => l.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, "").trim()).filter(Boolean);
  return lines.length > 1 ? lines : null;
}

export default function ScholarshipPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const { data: s, error, reload, setData } = useApi<Detail>(`/scholarships/${id}`);
  const [starting, setStarting] = useState(false);
  const spy = useSpy(SECTIONS.map(([k]) => k));
  const strip = useRef<HTMLElement>(null);
  useEffect(() => centerCurrent(strip.current), [spy]);

  async function start() {
    if (!user) return router.push(`/login?next=/scholarships/${id}`);
    setStarting(true);
    try {
      const a = await api<Application>("/me/applications", { method: "POST", body: { scholarship_id: Number(id) } });
      toast("Added to your tracker with a document checklist");
      if (s) setData({ ...s, application: a });
    } catch (e) { toast((e as ApiError).message, "error"); }
    setStarting(false);
  }
  async function toggleDoc(docId: number, ready: boolean) {
    if (!s?.application) return;
    try {
      const a = await api<Application>(`/me/applications/${s.application.id}/documents/${docId}`, { method: "PATCH", body: { is_ready: ready } });
      setData({ ...s, application: a });
    } catch (e) { toast((e as ApiError).message, "error"); }
  }

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!s) return <div className="space-y-4"><Skeleton className="h-5 w-40" /><Skeleton className="h-12 w-3/4" /><div className="grid gap-6 lg:grid-cols-[1fr_380px]"><Skeleton className="h-96" /><Skeleton className="h-72" /></div></div>;
  const m = s.match;
  const days = daysUntil(s.closesOn);
  const ask = `Explain the requirements of "${s.title}" and whether it fits me.`;
  const track = s.application
    ? <ButtonLink href="/my" variant="teal" size="lg"><Check className="size-4" />In your tracker</ButtonLink>
    : <Button size="lg" loading={starting} onClick={start} disabled={s.status === "CLOSED"}><ListChecks className="size-4" />Track application</Button>;

  return (
    <article className="pb-24 lg:pb-0">
      <Link href="/scholarships" className="tap group mb-6 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted hover:text-ink"><ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5" />Back to discovery</Link>

      <header className="border-b border-line pb-8">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13.5px]">
          <span className="font-semibold text-ink">{s.provider ?? "Provider not stated"}</span>
          {s.providerInfo?.isOfficial && <Badge tone="green"><ShieldCheck className="size-3.5" />Official source</Badge>}
          <span className="font-mono text-[12px] text-muted">{s.verification === "VERIFIED" ? `Verified by staff ${s.lastVerifiedAt ? timeAgo(s.lastVerifiedAt) : ""}` : "Not yet reviewed by staff"}</span>
        </div>
        <h1 className="mt-4 max-w-[24ch] text-[32px] leading-[1.06] tracking-[-0.015em] md:text-[48px]">{s.title}</h1>
        {s.description && <p className="mt-5 max-w-[68ch] text-[16.5px] leading-relaxed text-ink-2">{s.description}</p>}

        <dl className="mt-7 grid grid-cols-2 gap-y-5 border-t border-line pt-5 md:grid-cols-4">
          {([
            ["Deadline", <><span className={days != null && days >= 0 && days <= 7 ? "text-warn" : ""}>{deadlineText(s.closesOn, s.status)}</span><span className="mt-1.5 block"><StatusBadge status={s.status} /></span></>],
            ["Covers", moneyOf(s).join(", ") || "Not disclosed"],
            ["Open to", s.locations.length ? s.locations.slice(0, 3).join(", ") : "Not stated"],
            ["Level", s.levels.length ? s.levels.map((l) => LEVEL[l] ?? l).join(", ") : "Not stated"],
          ] as const).map(([k, v], i) => (
            <div key={k} className={`min-w-0 pr-4 ${i % 2 ? "border-l border-line pl-4" : ""} ${i === 2 ? "md:border-l md:border-line md:pl-4" : ""}`}>
              <dt className="eyebrow text-muted">{k}</dt>
              <dd className="mt-1.5 text-[15px] font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>

        {/* The source up front: students should check the provider's own post before acting on anything here. */}
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3.5">
          <Globe className="size-5 shrink-0 text-brand-700" />
          <div className="min-w-0 flex-1">
            <p className="eyebrow text-brand-700">Source</p>
            <p className="truncate text-[15px] font-semibold text-ink">{sourceHost(s.announcementUrl ?? s.applicationUrl) ?? "No source link on record"}</p>
            <p className="text-[12.5px] text-ink-2">Found through {s.source ? s.source.name : "a manual submission"}{s.announcementPublishedAt ? ` · posted ${fmtDate(s.announcementPublishedAt)}` : ""}</p>
          </div>
          {s.announcementUrl && <a href={s.announcementUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-10 pointer-coarse:h-11 items-center gap-1.5 rounded-md max-sm:w-full max-sm:justify-center bg-brand-700 px-4 text-[14px] font-semibold text-white transition-colors hover:bg-brand-900">Open original post<ExternalLink className="size-3.5" /></a>}
          {s.applicationUrl && s.applicationUrl !== s.announcementUrl && <a href={s.applicationUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-10 pointer-coarse:h-11 items-center gap-1.5 rounded-md max-sm:w-full max-sm:justify-center border border-brand-200 bg-surface px-4 text-[14px] font-semibold text-brand-700 transition-colors hover:border-brand-500">Application page<ExternalLink className="size-3.5" /></a>}
        </div>
        {!!s.otherSources?.length && (
          <div className="mt-3 rounded-lg border border-line px-4 py-3">
            <p className="eyebrow text-muted">Also posted at</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {s.otherSources.map((o) => (
                <li key={o.url}>
                  <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[13px] font-medium text-ink-2 transition-colors hover:border-brand-500 hover:text-brand-700">
                    {o.host}{o.social ? " · post" : ""}{o.postedAt ? ` · ${fmtDate(o.postedAt)}` : ""}<ExternalLink className="size-3" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 space-y-2">
          {s.isDemo && <Callout tone="neutral" icon={<FlaskConical className="size-4" />} title="Demo data">This record is sample data for trying the app. It is not a real scholarship.</Callout>}
          {s.isLead && s.verification !== "VERIFIED" && <Callout tone="lead" icon={<Search className="size-4" />} title="From a web search · check the post">We found this in a search result and haven&rsquo;t confirmed it with the provider. Open the original post before you apply.</Callout>}
          {s.conflicts.length > 0 && <Callout tone="warn" icon={<AlertTriangle className="size-4" />} title="Sources disagree">
            <ul className="list-disc pl-4">{s.conflicts.map((c) => <li key={c}>{c}</li>)}</ul>Check with the provider before relying on these details.
          </Callout>}
        </div>

        <div className="mt-6 hidden flex-wrap items-center gap-3 lg:flex">
          {track}
          <SaveButton id={s.id} saved={s.saved} onChange={(v) => setData({ ...s, saved: v })} className="size-12" />
          <ButtonLink href={`/assistant?q=${encodeURIComponent(ask)}`} variant="secondary" size="lg"><Bot className="size-4" />Ask the assistant</ButtonLink>
        </div>
      </header>

      {/* Mobile jump tabs */}
      <nav ref={strip} aria-label="On this page" className="scrollbar-none sticky top-14 z-20 -mx-4 mt-4 flex gap-1 overflow-x-auto border-b border-line bg-canvas/95 px-4 py-2 backdrop-blur lg:hidden">
        {(m ? [["assessment", "Assessment"], ...SECTIONS] : SECTIONS).map(([k, l]) => (
          <a key={k} href={`#${k}`} onClick={(e) => { e.preventDefault(); jump(k); }} aria-current={spy === k ? "location" : undefined} className={`shrink-0 rounded-md px-3 py-1.5 pointer-coarse:py-2.5 text-[13px] font-medium ${spy === k ? "bg-wash text-ink" : "text-ink-2 hover:bg-wash"}`}>{l}</a>
        ))}
      </nav>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[176px_minmax(0,1fr)_320px]">
        <nav aria-label="On this page" className="hidden xl:sticky xl:top-24 xl:block xl:self-start">
          <p className="eyebrow mb-3 text-muted">On this page</p>
          <ul className="border-l border-line">
            {SECTIONS.map(([k, l]) => (
              <li key={k}><a href={`#${k}`} onClick={(e) => { e.preventDefault(); jump(k); }} aria-current={spy === k ? "location" : undefined}
                className={`-ml-px block border-l-2 py-1.5 pl-3.5 text-[13.5px] transition-colors ${spy === k ? "border-brand-700 font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`}>{l}</a></li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-12">
          <Section id="funding" title="Funding ledger">
            {s.benefitItems.length ? (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {s.benefitItems.map((b) => (
                  <li key={b.id} className="grid gap-x-4 gap-y-1.5 p-4 sm:grid-cols-[170px_1fr_auto] sm:items-baseline">
                    <span className="font-mono text-[17px] font-medium text-ink">{b.amount ? <>{peso(b.amount)}<span className="text-[12.5px] text-muted">{b.period ? ` / ${b.period.toLowerCase()}` : ""}</span></> : <span className="font-sans text-[14px] text-ink-2">{BENEFIT[b.kind] ?? b.kind}</span>}</span>
                    <span className="text-[15px] text-ink-2">{b.description}</span>
                    <span className="justify-self-start sm:justify-self-end"><ProvenanceTag p={b.provenance} /></span>
                    {b.evidence && <Evidence q={b.evidence} />}
                  </li>
                ))}
              </ul>
            ) : <Missing>The announcement doesn&rsquo;t say what the scholarship covers.</Missing>}
            {(s.duration || s.renewalConditions) && <dl className="mt-4 grid sm:grid-cols-2">
              {s.duration && <Row k="Duration">{s.duration}</Row>}
              {s.renewalConditions && <Row k="To renew">{s.renewalConditions}</Row>}
            </dl>}
          </Section>

          <Section id="eligibility" title={m ? "Rule-by-rule check" : "Eligibility rules"}>
            {m ? <div className="rounded-xl border border-line bg-surface px-4"><EligibilityChecks checks={m.checks} /></div> : <>
              {s.eligibility.length ? (
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {s.eligibility.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 p-4 text-[15px]"><span className="flex-1">{c.description}</span><ProvenanceTag p={c.provenance} />{c.evidence && <Evidence q={c.evidence} />}</li>
                  ))}
                </ul>
              ) : <Missing>The announcement doesn&rsquo;t list eligibility rules.</Missing>}
            </>}
          </Section>

          <Section id="documents" title="Documents checklist">
            {s.application?.documents.length ? (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {s.application.documents.map((d) => (
                  <li key={d.id}><label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-3 text-[15px]">
                    <input type="checkbox" checked={d.isReady} onChange={(e) => toggleDoc(d.id, e.target.checked)} className="size-[18px] accent-brand-700" />
                    <span className={d.isReady ? "text-muted line-through" : ""}>{d.name}</span>
                  </label></li>
                ))}
              </ul>
            ) : s.requirements.length ? (
              <>
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {s.requirements.map((r) => (
                    <li key={r.id} className="flex items-start gap-3 p-4 text-[15px]">
                      <span className="mt-1 size-4 shrink-0 rounded border border-line-2" aria-hidden />
                      <span className="flex-1">{r.name}{r.description && <span className="block text-[13.5px] text-muted">{r.description}</span>}</span>
                      <ProvenanceTag p={r.provenance} />
                    </li>
                  ))}
                </ul>
                {!s.application && <p className="mt-2 text-[13px] text-muted">Track this application to tick documents off as you prepare them.</p>}
              </>
            ) : <Missing>No document list was published.</Missing>}
          </Section>

          <Section id="apply" title="How to apply">
            <dl className="grid sm:grid-cols-2">
              <Row k="Method">{s.applicationMethod ? METHOD[s.applicationMethod] ?? s.applicationMethod : "Not disclosed"}</Row>
              <Row k="Application fee">{s.hasApplicationFee == null ? "Not disclosed" : s.hasApplicationFee ? "Yes" : "None"}</Row>
            </dl>
            {s.applicationInstructions && (steps(s.applicationInstructions)
              ? <ol className="mt-5 space-y-4">{steps(s.applicationInstructions)!.map((st, i) => (
                  <li key={i} className="grid grid-cols-[28px_1fr] gap-3 text-[15px] leading-relaxed text-ink-2">
                    <span className="grid size-7 place-items-center rounded-full border border-line-2 font-mono text-[12px] text-ink">{i + 1}</span><span className="pt-0.5">{st}</span>
                  </li>))}</ol>
              : <p className="mt-5 max-w-[68ch] text-[15px] leading-relaxed whitespace-pre-line text-ink-2">{s.applicationInstructions}</p>)}
            {s.applicationUrl && <a href={s.applicationUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-5 inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-brand-700 hover:underline">Go to the application page<ExternalLink className="size-3.5" /></a>}
            {s.applicationUrlUnconfirmed && <p className="mt-5 max-w-[68ch] text-[14px] text-ink-2">The post gives an application link, but we haven&rsquo;t confirmed it belongs to the provider, so we don&rsquo;t link to it. Ask {s.provider ?? "the provider"} for the right one.</p>}
          </Section>

          <Section id="dates" title="Dates">
            {s.periods.length ? (
              <ol className="space-y-4 border-l border-line pl-5">
                {s.periods.map((p) => (
                  <li key={p.id} className="relative">
                    <span className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-canvas ${p.isCurrent ? "bg-brand-700" : "bg-line-2"}`} aria-hidden />
                    <p className="text-[14.5px] font-semibold">{p.academicYear ?? "Application period"}{p.isCurrent && <span className="ml-1.5 font-normal text-brand-700">· current</span>}</p>
                    <p className="mt-0.5 font-mono text-[13px] text-ink-2">{fmtDate(p.opensOn)} → {fmtDate(p.closesOn)}</p>
                    <div className="mt-1.5"><ProvenanceTag p={p.provenance} /></div>
                    {p.evidence && <Evidence q={p.evidence} />}
                  </li>
                ))}
              </ol>
            ) : <Missing>No application period was published.</Missing>}
            {s.statusReason && <p className="mt-4 text-[13.5px] text-muted">{s.statusReason}</p>}
          </Section>

          <Section id="source" title="Source & provenance">
            <dl className="grid sm:grid-cols-2">
              <Row k="Provider">{s.providerInfo?.name ?? "Not stated"}</Row>
              <Row k="Found through">{s.source ? s.source.name : "Manual submission"}</Row>
              <Row k="Published">{fmtDate(s.announcementPublishedAt)}</Row>
              <Row k="Verification">{s.verification === "VERIFIED" ? `Verified ${s.lastVerifiedAt ? timeAgo(s.lastVerifiedAt) : ""}` : "Awaiting review"}</Row>
              <Row k="Last updated">{timeAgo(s.updatedAt)}</Row>
              <Row k="Coverage">{s.locations.join(", ") || "Not stated"}</Row>
            </dl>
            <p className="mt-3 text-[13px] text-muted">&ldquo;AI interpreted&rdquo; marks details read from unstructured text. We never fill in what an announcement leaves out.</p>
          </Section>
        </div>

        {/* Sticky rail */}
        <aside className="space-y-4 max-lg:order-first lg:sticky lg:top-24 lg:self-start" aria-label="Assessment">
          <div id="assessment" className="scroll-mt-28 rounded-xl border border-line bg-surface p-5 shadow-[var(--shadow-lift)]">
            <p className="eyebrow text-muted">Your assessment</p>
            {m ? <>
              <p className="mt-2 font-display text-[24px] leading-tight font-medium">{MATCH[m.result].label}</p>
              <MatchRuler checks={m.checks} className="mt-4" />
              <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line text-center">
                {([["Met", m.matched.length, "text-ok"], ["Not met", m.unmatched.length, "text-bad"], ["Need info", m.missing.length, "text-ink-2"], ["To verify", m.toVerify.length, "text-warn"]] as const).map(([k, v, c]) => (
                  <div key={k} className="bg-surface py-2.5"><dd className={`font-mono text-[20px] font-medium ${c}`}>{v}</dd><dt className="text-[12px] text-muted">{k}</dt></div>
                ))}
              </dl>
              <p className="mt-4 text-[14px] leading-relaxed text-ink-2">{m.summary}</p>
              {m.missing.length > 0 && <ButtonLink href="/settings" variant="secondary" size="sm" className="mt-4 w-full">Add missing details</ButtonLink>}
              <p className="mt-4 text-[12px] leading-relaxed text-muted">Counts the rules we could check against your profile. It is not your chance of being selected.</p>
            </> : <>
              <p className="mt-2 font-display text-[22px] leading-snug font-medium">Do you qualify?</p>
              <p className="mt-1.5 text-[14px] text-ink-2">{user ? "Finish your profile and every rule here gets checked." : "Create a free profile and every rule here gets checked."}</p>
              <ButtonLink href={user ? "/onboarding" : `/register?next=/scholarships/${s.id}`} className="mt-4 w-full">{user ? "Finish profile" : "Check my eligibility"}</ButtonLink>
            </>}
          </div>

          <p className="px-1 text-[12.5px] leading-relaxed text-muted">{DISCLAIMER} The provider makes the final decision.</p>
        </aside>
      </div>

      {s.related.length > 0 && (
        <section className="mt-16" aria-labelledby="rel">
          <h2 id="rel" className="text-[24px] leading-tight">More from {s.provider}</h2>
          <ul className="mt-5 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{s.related.map((r) => <ScholarshipRow key={r.id} s={r} />)}</ul>
        </section>
      )}

      {/* Mobile sticky action bar, above the bottom tabs */}
      <div className="fixed inset-x-0 bottom-(--tabbar) z-30 flex items-center gap-2 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex-1 [&>*]:w-full">{track}</div>
        <SaveButton id={s.id} saved={s.saved} onChange={(v) => setData({ ...s, saved: v })} className="size-12" />
        <Link href={`/assistant?q=${encodeURIComponent(ask)}`} aria-label="Ask AI about this" className="pressable grid size-12 place-items-center rounded-md border border-line-2"><Bot className="size-5" /></Link>
      </div>
    </article>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-28"><h2 id={`${id}-h`} className="mb-4 text-[24px] leading-tight">{title}</h2>{children}</section>;
}
function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="border-t border-line py-3.5 sm:odd:pr-6"><dt className="text-[12.5px] text-muted">{k}</dt><dd className="mt-0.5 text-[15px]">{children}</dd></div>;
}
function Missing({ children }: { children: React.ReactNode }) {
  return <p className="border-l-2 border-line-2 py-1 pl-4 text-[14.5px] text-muted">{children}</p>;
}
function Evidence({ q }: { q: string }) {
  return (
    <details className="group col-span-full w-full text-[13px]">
      <summary className="tap inline-flex cursor-pointer items-center gap-1 font-semibold text-brand-700 select-none hover:underline"><Quote className="size-3.5" />View source quote</summary>
      <blockquote className="mt-2 border-l-2 border-line-2 pl-3 text-ink-2 italic">&ldquo;{q}&rdquo;</blockquote>
    </details>
  );
}
function Callout({ tone, icon, title, children }: { tone: "lead" | "warn" | "neutral"; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  const c = { lead: "border-lead-line bg-lead-bg text-lead", warn: "border-warn-line bg-warn-bg text-warn", neutral: "border-line-2 bg-wash text-ink-2" }[tone];
  return (
    <div role={tone === "warn" ? "alert" : undefined} className={`flex gap-3 rounded-md border p-3.5 text-[14px] ${c}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div><p className="font-semibold">{title}</p><div className="mt-0.5 text-ink-2">{children}</div></div>
    </div>
  );
}
