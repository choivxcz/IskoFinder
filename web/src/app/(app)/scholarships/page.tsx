"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Bot, ChevronLeft, ChevronRight, MapPin, Search, SearchX, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { TownSelect } from "@/components/profile";
import { RowSkeleton, ScholarshipRow } from "@/components/scholarship";
import { Button, Empty, ErrorNote } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, LEVEL, STATUS } from "@/lib/format";
import { gsap, lenis, useGSAP } from "@/lib/motion";
import type { Card, Profile, Region, Status } from "@/lib/types";

type List = { items: Card[]; total: number; page: number; pageSize: number };
type TownStatus = { state: "new" | "queued" | "searching" | "cached" | "failed" | "unavailable"; town: string; province: string; found: number; lastSearchedAt: string | null; error?: string | null };
const STATUSES: Status[] = ["CLOSING_SOON", "OPEN", "ONGOING", "UPCOMING", "RENEWAL", "UNVERIFIED", "UNKNOWN", "CLOSED"];
const SCOPES = [["", "My area + nationwide"], ["nearby", "My town"], ["province", "My province"], ["region", "My region"], ["national", "Nationwide only"]];
const SORTS = [["relevance", "Best match"], ["deadline", "Deadline soonest"], ["newest", "Newest"], ["match", "My eligibility"], ["title", "A–Z"]];

export default function DiscoverPage() {
  return <Suspense fallback={<Results loading />}><Discover /></Suspense>;
}

function Discover() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { user } = useAuth();
  const [panel, setPanel] = useState(false);
  const { data, error, loading, reload } = useApi<List>(`/scholarships?${sp.toString()}`);
  const { data: geo } = useApi<{ regions: Region[]; towns: Record<string, string[]> }>("/reference/geo");
  const { data: popular } = useApi<{ items: string[] }>("/reference/popular");

  function update(patch: Record<string, string | string[] | null>, keepPage = false) {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      n.delete(k);
      if (Array.isArray(v)) v.forEach((x) => n.append(k, x));
      else if (v) n.set(k, v);
    }
    if (!keepPage) n.delete("page");
    router.replace(`${path}?${n.toString()}`, { scroll: false });
  }
  const multi = (k: string, v: string) => {
    const cur = sp.getAll(k);
    update({ [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };
  const active = [...sp.keys()].filter((k) => !["q", "sort", "page"].includes(k)).length;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const page = Number(sp.get("page") ?? 1);

  // Escape closes the filter sheet; "/" jumps to search when not typing.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanel(false);
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) { e.preventDefault(); document.getElementById("cmd-q")?.focus(); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // The page behind the filter sheet stays put.
  useEffect(() => {
    if (!panel) return;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = ""; };
  }, [panel]);

  const filters = (
    <div className="space-y-6">
      {user && <Facet title="Eligibility fit">
        <Seg options={[["", "Show all"], ["true", "Qualified & likely"]]} value={sp.get("eligible_only") ?? ""} onChange={(v) => update({ eligible_only: v || null })} />
      </Facet>}
      <Facet title="Status & window">
        {STATUSES.map((s) => <Check key={s} on={sp.getAll("status").includes(s)} onChange={() => multi("status", s)}>{STATUS[s].label}</Check>)}
      </Facet>
      {user && <Facet title="Near you">
        <div className="flex flex-wrap gap-1.5">{SCOPES.map(([v, l]) => <Chip key={v} on={(sp.get("scope") ?? "") === v} onClick={() => update({ scope: v || null })}>{!v && (sp.get("q") || sp.get("region") || sp.get("province")) ? "All places searched" : l}</Chip>)}</div>
      </Facet>}
      <Facet title="Education level">
        <div className="flex flex-wrap gap-1.5">{Object.entries(LEVEL).map(([k, l]) => <Chip key={k} on={sp.get("level") === k} onClick={() => update({ level: sp.get("level") === k ? null : k })}>{l}</Chip>)}</div>
      </Facet>
      <Facet title="Funding coverage">
        <Check on={sp.get("fully_funded") === "true"} onChange={() => update({ fully_funded: sp.get("fully_funded") ? null : "true" })}>Fully funded</Check>
        <Check on={sp.get("no_fee") === "true"} onChange={() => update({ no_fee: sp.get("no_fee") ? null : "true" })}>No application fee</Check>
        {Object.entries(BENEFIT).filter(([k]) => k !== "OTHER").map(([k, l]) => <Check key={k} on={sp.getAll("benefit").includes(k)} onChange={() => multi("benefit", k)}>{l}</Check>)}
      </Facet>
      {active > 0 && <button onClick={() => update(Object.fromEntries([...sp.keys()].filter((k) => k !== "q" && k !== "sort").map((k) => [k, null])))} className="tap text-[13.5px] font-semibold text-brand-700 hover:underline">Clear all filters</button>}
    </div>
  );

  const quick: [string, boolean, () => void][] = [
    ["Closing ≤ 7 days", sp.getAll("status").includes("CLOSING_SOON"), () => multi("status", "CLOSING_SOON")],
    ["Open", sp.getAll("status").includes("OPEN"), () => multi("status", "OPEN")],
    ...(user ? [["I qualify", sp.get("eligible_only") === "true", () => update({ eligible_only: sp.get("eligible_only") ? null : "true" })] as [string, boolean, () => void]] : []),
    ["Monthly stipend", sp.getAll("benefit").includes("MONTHLY_ALLOWANCE"), () => multi("benefit", "MONTHLY_ALLOWANCE")],
    ["Full tuition", sp.getAll("benefit").includes("TUITION"), () => multi("benefit", "TUITION")],
  ];

  return (
    <>
      <div className="mb-5">
        <p className="eyebrow text-muted">Scholarship discovery</p>
        <h1 className="mt-2 text-[26px] leading-[1.15] md:text-[32px]">Find scholarships you can actually apply to</h1>
      </div>

      <CommandBar regions={geo?.regions ?? []} towns={geo?.towns ?? {}} signedIn={!!user} update={update} />
      <GeoBanner onDone={reload} signedIn={!!user} />
      <PlaceNote regions={geo?.regions ?? []} signedIn={!!user} />
      {!sp.get("q") && !!popular?.items.length && (
        <div className="mt-3 flex items-center gap-3">
          <span className="shrink-0 text-[13px] text-muted">Popular</span>
          <div className="scrollbar-none flex min-w-0 flex-1 gap-1.5 overflow-x-auto [mask-image:linear-gradient(to_right,black_92%,transparent)] pr-8" data-lenis-prevent>
            {popular.items.map((n) => <Chip key={n} on={false} small onClick={() => update({ q: n })}>{n}</Chip>)}
          </div>
        </div>
      )}

      <div className="scrollbar-none -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 lg:hidden">
        <button onClick={() => setPanel(true)} className="pressable inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center gap-1.5 rounded-full border border-line-2 bg-surface px-3.5 text-[13px] font-semibold"><SlidersHorizontal className="size-3.5" />Filters{active > 0 && ` (${active})`}</button>
        {quick.map(([l, on, fn]) => <Chip key={l} on={on} onClick={fn}>{l}</Chip>)}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[232px_1fr] xl:gap-10">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto pr-1 pb-6" data-lenis-prevent>{filters}</div>
        </aside>

        <div className="flex min-w-0 flex-col">
          <Lens items={data?.items} signedIn={!!user} />
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-ink-2" aria-live="polite">{data ? <><span className="font-mono font-medium text-ink">{data.total}</span> {data.total === 1 ? "scholarship" : "scholarships"}{sp.get("q") && <> for &ldquo;{sp.get("q")}&rdquo;</>}</> : "Loading…"}</p>
            <label className="flex items-center gap-2 text-[13px] text-muted">Sort
              <select value={sp.get("sort") ?? "relevance"} onChange={(e) => update({ sort: e.target.value })}
                className="h-9 pointer-coarse:h-11 rounded-sm border border-line bg-surface px-2.5 text-[13.5px] text-ink focus:border-brand-700 focus:outline-none">
                {SORTS.filter(([v]) => v !== "match" || user).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </div>
          <div className="relative">
            {loading && data && <div className="absolute -top-2 right-0 left-0 h-px overflow-hidden bg-line" aria-hidden><div className="h-full w-1/3 animate-[desk_1.1s_var(--ease-in-out-quart)_infinite] bg-brand-700" /></div>}
            {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Results loading /> : data.items.length === 0 ? (
              sp.get("q") ? <NameSearch key={sp.get("q")} q={sp.get("q")!} signedIn={!!user} onDone={reload} />
              : sp.get("municipality")
                ? <Empty icon={<MapPin className="size-5" />} title={`Nothing saved for ${sp.get("municipality")} yet`}>Run a live search above, or remove the town to see province and nationwide programs.</Empty>
                : <Empty icon={<SearchX className="size-5" />} title="Nothing matches those filters">Try a broader search or remove a filter. New scholarships are added as they&rsquo;re found.</Empty>
            ) : <>
              <Results items={data.items} stale={loading} />
              {sp.get("q") && data.total < 3 && <NameSearch key={`more-${sp.get("q")}`} q={sp.get("q")!} signedIn={!!user} onDone={reload} compact />}
            </>}
          </div>
          {data && pages > 1 && (
            <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => { update({ page: String(page - 1) }, true); lenis?.scrollTo(0); }} aria-label="Previous page"><ChevronLeft className="size-4" /></Button>
              <span className="px-3 font-mono text-[12.5px] text-muted">Page {page} of {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => { update({ page: String(page + 1) }, true); lenis?.scrollTo(0); }} aria-label="Next page"><ChevronRight className="size-4" /></Button>
            </nav>
          )}
        </div>

      </div>

      {panel && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal aria-label="Filters">
          <div className="absolute inset-0 animate-[fade_.2s] bg-ink/40" onClick={() => setPanel(false)} />
          <div className="animate-rise absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-2xl bg-canvas">
            <div className="flex items-center justify-between border-b border-line py-2 pr-3 pl-5">
              <h2 className="text-[22px] leading-none">Filters</h2>
              <button autoFocus onClick={() => setPanel(false)} aria-label="Close filters" className="pressable grid size-11 place-items-center rounded-sm hover:bg-wash"><X className="size-5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5" data-lenis-prevent>{filters}</div>
            <div className="border-t border-line px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)]"><Button className="w-full" size="lg" onClick={() => setPanel(false)}>Show {data?.total ?? ""} results</Button></div>
          </div>
        </div>
      )}
    </>
  );
}

/** Keyword search and the Philippine location selector in one bar. A town plus province runs (or reuses) a web search. */
function CommandBar({ regions, towns, signedIn, update }: { regions: Region[]; towns: Record<string, string[]>; signedIn: boolean; update: (p: Record<string, string | string[] | null>) => void }) {
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [region, setRegion] = useState(sp.get("region") ?? "");
  const [province, setProvince] = useState(sp.get("province") ?? "");
  const [town, setTown] = useState(sp.get("municipality") ?? "");
  const [err, setErr] = useState<string | null>(null);
  const key = sp.toString();
  const [prevKey, setPrevKey] = useState(key);
  if (key !== prevKey) { setPrevKey(key); setQ(sp.get("q") ?? ""); setProvince(sp.get("province") ?? ""); setTown(sp.get("municipality") ?? ""); setRegion(sp.get("region") ?? ""); }
  const provinces = region ? regions.find((r) => r.code === region)?.provinces ?? [] : regions.flatMap((r) => r.provinces).sort();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const t = town.trim();
    if (t && !province) { setErr("Choose the province for this town."); return; }
    if (t && !signedIn) { router.push("/login?next=/scholarships"); return; }
    if (t) {
      try { await api("/town-search", { method: "POST", body: { municipality: t, province } }); }
      catch (x) { setErr(x instanceof Error ? x.message : "Town search failed"); }
    } else if (province && signedIn && !q.trim()) {  // the province government's own programs; a failure just means saved results
      api("/town-search", { method: "POST", body: { province } }).catch(() => {});
    }
    update({ q: q.trim() || null, region: t ? null : region || null, province: province || null, municipality: t || null, scope: null });
  }
  const field = "h-full min-w-0 bg-transparent text-[14px] focus:outline-none";
  return (
    <form role="search" onSubmit={submit}>
      <div className="flex flex-col overflow-hidden rounded-xl border border-line-2 bg-surface shadow-[var(--shadow-card)] focus-within:border-brand-700 focus-within:ring-4 focus-within:ring-brand-50 md:h-[52px] md:flex-row md:items-stretch">
        <label className="flex h-[52px] shrink-0 items-center gap-2.5 px-4 md:h-auto md:min-w-0 md:flex-1 md:shrink">
          <Search className="size-[18px] shrink-0 text-muted" aria-hidden /><span className="sr-only">Keyword</span>
          <input id="cmd-q" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Course, provider, or grant…" className={`${field} flex-1`} />
          <kbd className="hidden rounded border border-line px-1.5 font-mono text-[11px] text-muted lg:block">/</kbd>
        </label>
        <div className="grid grid-cols-2 border-t border-line md:flex md:border-t-0 md:border-l">
          <label className="flex h-12 items-center border-r border-line px-3 md:h-auto md:w-32 lg:w-40"><span className="sr-only">Region</span>
            <select value={region} onChange={(e) => { setRegion(e.target.value); setProvince(""); setTown(""); }} className={`${field} w-full`}>
              <option value="">Region</option>{regions.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
            </select>
          </label>
          <label className="flex h-12 items-center border-line px-3 md:h-auto md:w-32 md:border-r lg:w-40"><span className="sr-only">Province</span>
            <select value={province} onChange={(e) => { setProvince(e.target.value); setTown(""); }} className={`${field} w-full`}>
              <option value="">Province</option>{provinces.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <div className="col-span-2 flex border-t border-line md:contents">
          <label className="flex min-w-0 flex-1 items-center gap-2 px-3 md:h-auto md:w-40 md:flex-none lg:w-44"><MapPin className="size-4 shrink-0 text-muted" aria-hidden /><span className="sr-only">City or municipality</span>
            <TownSelect key={province} towns={towns[province] ?? []} value={town} onChange={setTown} className={`${field} w-full disabled:opacity-60`} />
          </label>
          <div className="p-1.5"><button className="pressable h-11 rounded-sm bg-brand-700 px-5 text-[14px] font-semibold text-canvas hover:bg-brand-900 md:h-full">Search</button></div>
          </div>
        </div>
      </div>
      {err && <p role="alert" className="mt-2 text-[13px] text-bad">{err}</p>}
    </form>
  );
}

/** Status of the web search for the chosen town: saved, running (polled), failed, or not yet run. */
function GeoBanner({ onDone, signedIn }: { onDone: () => void; signedIn: boolean }) {
  const sp = useSearchParams();
  const mun = sp.get("municipality") ?? "";
  const prov = sp.get("province") ?? "";
  const { data: st, reload: poll } = useApi<TownStatus>(prov && !sp.get("q") ? `/town-search?province=${encodeURIComponent(prov)}${mun ? `&municipality=${encodeURIComponent(mun)}` : ""}` : null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const searching = busy || st?.state === "searching";
  const waiting = searching || st?.state === "queued";
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !waiting) onDone();
    was.current = waiting;
    if (!waiting || busy) return;
    const t = setInterval(poll, 15000);
    return () => clearInterval(t);
  }, [waiting, busy, poll, onDone]);
  if (!prov || !st) return null;
  async function run() {
    setBusy(true);
    setFailed(null);
    try { await api("/town-search", { method: "POST", body: mun ? { municipality: mun, province: prov } : { province: prov } }); poll(); }
    catch (x) { setFailed(x instanceof Error ? x.message : "The search couldn't start. Try again in a minute."); }
    finally { setBusy(false); }
  }
  const when = st.lastSearchedAt ? new Date(st.lastSearchedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" }) : null;
  return (
    <div aria-live="polite" className="mt-3 flex flex-col gap-2 rounded-xl border border-info-line bg-info-bg px-4 py-3 text-[13.5px] text-info sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-center gap-2.5">
        <span className={`size-2 shrink-0 rounded-full bg-brand-700 ${searching ? "live-dot" : ""}`} aria-hidden />
        {failed && !searching ? <span role="alert">{failed}</span>
          : searching ? <>Searching the web for scholarships in {st.town}… results appear here automatically.</>
          : st.state === "queued" ? <>A web search for {st.town} is waiting for our next scheduled scan.</>
          : st.state === "cached" ? <><strong className="font-semibold">{st.town}</strong>&nbsp;scanned {when ?? "recently"} · {st.found} {mun ? "local" : "provincial"} {st.found === 1 ? "program" : "programs"} saved</>
          : st.state === "failed" ? <>The web search for {st.town} didn&rsquo;t finish. It retries within a day.</>
          : st.state === "unavailable" ? <>New town searches are paused (search limit reached). Showing saved results.</>
          : !mun ? <>{st.town}&rsquo;s provincial government programs haven&rsquo;t been searched yet.</>
          : <>{st.town} hasn&rsquo;t been searched yet.</>}
      </p>
      {(st.state === "new" || st.state === "queued") && !busy && signedIn && <button onClick={run} disabled={busy} className="tap shrink-0 text-left font-semibold underline underline-offset-2">Run live search for {st.town}</button>}
    </div>
  );
}

/** A place picked with no keyword: say exactly what the list holds, and when the place isn't the student's own,
 *  that programs limited to it are usually for its residents. Wording mirrors the API's place filter. */
function PlaceNote({ regions, signedIn }: { regions: Region[]; signedIn: boolean }) {
  const sp = useSearchParams();
  const { data: me } = useApi<Profile>(signedIn ? "/me/profile" : null);
  const region = sp.get("region"), prov = sp.get("province"), mun = sp.get("municipality");
  if (sp.get("q")) return null;
  const home = me && (me.municipality && me.province ? `${me.municipality}, ${me.province}` : me.province);
  if (!(region || prov || mun)) {
    if (!me || sp.get("scope")) return null;
    return (
      <div role="note" className="mt-3 flex items-start gap-2.5 rounded-xl border border-line bg-wash px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
        <MapPin className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
        {home ? <span>Showing programs open to residents of <strong className="font-semibold text-ink">{home}</strong>, then nationwide ones. To see programs from other places, search a name or pick a place above.</span>
          : <span>You haven&rsquo;t set where you live, so programs from every place are listed. <Link href="/settings" className="font-semibold text-brand-700 hover:underline">Add your province and town</Link> to see only the ones open to you.</span>}
      </div>
    );
  }
  const regionName = regions.find((r) => r.code === region)?.name ?? region;
  const place = mun ? `${mun}, ${prov}` : prov ?? regionName ?? "";
  const shows = mun ? <>programs found for {mun} and programs limited to {prov}. Nationwide programs are hidden while a town is set; remove the town to see them.</>
    : prov ? <>nationwide programs, programs limited to {prov} or its region, and the provincial government&rsquo;s own programs found by its search.</>
    : <>nationwide programs plus programs limited to {regionName} or one of its provinces.</>;
  const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  const away = !!me && !!home && (mun ? !(same(mun, me.municipality) && same(prov, me.province)) : prov ? !same(prov, me.province) : false);
  return (
    <div role="note" className="mt-3 rounded-xl border border-line bg-wash px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
      <p className="flex items-start gap-2.5"><MapPin className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
        <span>Showing scholarships for <strong className="font-semibold text-ink">{place}</strong>: {shows}
          {away && <> You live in {home}: a program limited to {mun ?? prov} usually accepts only its residents, so check each one&rsquo;s rules.</>}
          {" "}Looking for a particular program? Type its name or a course in the search box.</span>
      </p>
    </div>
  );
}

type NameStatus = { state: "new" | "queued" | "searching" | "cached" | "failed" | "unavailable"; query: string; found: number; lastSearchedAt: string | null; error?: string | null };

/** Web search for a name (DOST, OWWA, a company…). Full: nothing on file, so it starts by itself for signed-in users.
 *  Compact: a few results on file; the student chooses to search for more (each search uses quota). */
function NameSearch({ q, signedIn, onDone, compact = false }: { q: string; signedIn: boolean; onDone: () => void; compact?: boolean }) {
  const { data: st, reload: poll, setData } = useApi<NameStatus>(`/web-search?query=${encodeURIComponent(q)}`);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const searching = busy || st?.state === "searching";
  const waiting = searching || st?.state === "queued";
  const canStart = signedIn && !!st && (st.state === "new" || st.state === "queued");
  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    setBusy(true);  // on serverless the request itself runs the search, so it can take a minute or two
    api<NameStatus>("/web-search", { method: "POST", body: { query: q } })
      .then(setData, () => setData((s) => s && { ...s, state: "failed" }))
      .finally(() => setBusy(false));
  }, [q, setData]);
  useEffect(() => { if (!compact && canStart) start(); }, [compact, canStart, start]);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !waiting) onDone();
    was.current = waiting;
    if (!waiting || busy) return;
    const t = setInterval(poll, 10000);
    return () => clearInterval(t);
  }, [waiting, busy, poll, onDone]);

  const when = st?.lastSearchedAt ? new Date(st.lastSearchedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" }) : null;
  if (compact) {
    if (!st) return null;
    const btn = "tap shrink-0 text-left font-semibold text-brand-700 underline-offset-2 hover:underline";
    return (
      <div aria-live="polite" className="mt-4 flex flex-col gap-2 rounded-md border border-line bg-wash px-4 py-3 text-[13.5px] text-ink-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2.5">
          {searching && <span className="live-dot size-2 shrink-0 rounded-full bg-brand-700" aria-hidden />}
          <span>{searching ? <>Searching the web for more on &ldquo;{q}&rdquo;. New results appear here automatically.</>
            : st.state === "cached" ? <>We last searched the web for &ldquo;{q}&rdquo; on {when ?? "a recent day"}. Everything still open from that search is listed here.</>
            : st.state === "failed" ? <>The last web search for &ldquo;{q}&rdquo; didn&rsquo;t finish. It can be retried tomorrow.</>
            : st.state === "unavailable" ? <>New web searches are paused (search limit reached).</>
            : st.state === "queued" && !signedIn ? <>A web search for &ldquo;{q}&rdquo; is waiting for our next scheduled scan.</>
            : <>Only a few programs on file match &ldquo;{q}&rdquo;. There may be more online.</>}</span>
        </p>
        {canStart && !searching && <button type="button" onClick={start} className={btn}>Search the web for more</button>}
        {!signedIn && (st.state === "new" || st.state === "queued") && <Link href={`/login?next=${encodeURIComponent(`/scholarships?q=${q}`)}`} className={btn}>Sign in to search the web</Link>}
      </div>
    );
  }

  const msg = !st ? "Checking…"
    : searching ? <>Nothing on file for &ldquo;{q}&rdquo; yet, so we&rsquo;re searching the web for it. Results appear here automatically, usually within a minute or two.</>
    : st.state === "queued" ? <>A web search for &ldquo;{q}&rdquo; is waiting for our next scheduled scan.</>
    : st.state === "cached" ? (st.found ? <>The web search found {st.found} {st.found === 1 ? "program" : "programs"} for &ldquo;{q}&rdquo;, but none match your other filters.</> : <>We searched the web for &ldquo;{q}&rdquo; on {when ?? "a recent day"} and found no open scholarship announcements.</>)
    : st.state === "failed" ? <>The web search for &ldquo;{q}&rdquo; didn&rsquo;t finish. It can be retried tomorrow.</>
    : st.state === "unavailable" ? <>New web searches are paused (search limit reached).</>
    : signedIn ? "Starting a web search…" : null;
  return (
    <div className="rounded-xl border border-dashed border-line-2 p-8 text-center">
      <span className="mx-auto grid size-11 place-items-center rounded-full bg-wash text-muted"><SearchX className="size-5" /></span>
      <p className="mt-4 font-display text-[22px] leading-tight font-medium">No scholarships on file for &ldquo;{q}&rdquo;</p>
      {msg && <p aria-live="polite" className="mx-auto mt-2 flex max-w-lg items-start justify-center gap-2 text-[14px] text-ink-2">
        {searching && <span className="live-dot mt-1.5 size-2 shrink-0 rounded-full bg-brand-700" aria-hidden />}<span>{msg}</span></p>}
      {!signedIn && <p className="mt-3 text-[14px] text-ink-2"><Link href={`/login?next=${encodeURIComponent(`/scholarships?q=${q}`)}`} className="font-semibold text-brand-700 hover:underline">Sign in</Link> and we&rsquo;ll search the web for it.</p>}
      <p className="mt-4 text-[12.5px] text-muted">Web results are marked &ldquo;From a web search · check the post&rdquo; until a verifier confirms them. Always check the provider&rsquo;s own page.</p>
    </div>
  );
}

/** Profile lens: one strip of insight computed from the results on screen, never invented. Hidden when there is nothing to say. */
function Lens({ items, signedIn }: { items?: Card[]; signedIn: boolean }) {
  if (!items) return null;
  const strip = "mb-4 max-md:order-last max-md:mt-4 max-md:mb-0 flex flex-col gap-2 rounded-md border border-line bg-wash px-4 py-3 text-[13.5px] text-ink-2 md:flex-row md:items-center md:gap-5";
  const link = "tap inline-flex shrink-0 items-center gap-1 font-semibold text-brand-700 hover:underline";
  if (!signedIn) {
    return (
      <div className={strip}>
        <p className="min-w-0 flex-1">Create a free profile and every result shows which of its rules you meet.</p>
        <Link href="/register" className={link}>Create profile <ArrowRight className="size-3.5" /></Link>
      </div>
    );
  }
  const counts = new Map<string, number>();
  for (const s of items) for (const k of s.match?.missing ?? []) counts.set(k, (counts.get(k) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const fit = items.filter((s) => s.match && ["QUALIFIED", "LIKELY_QUALIFIED"].includes(s.match.result)).length;
  if (!top && !fit) return null;
  const ask = `Which of these scholarships fit me best, and what should I prepare?`;
  return (
    <div className={strip}>
      <p className="flex min-w-0 flex-1 items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
        <span><span className="font-mono font-medium text-ink">{fit}</span> of {items.length} on this page fit your profile.
          {top && <> Add your <strong className="font-semibold text-ink">{top[0].toLowerCase()}</strong> to check {top[1]} more.</>}</span>
      </p>
      <div className="flex gap-5 pl-6 md:pl-0">
        {top && <Link href="/settings" className={link}>Update profile</Link>}
        <Link href={`/assistant?q=${encodeURIComponent(ask)}`} className={link}><Bot className="size-4" />Ask about these</Link>
      </div>
    </div>
  );
}

function Results({ items, loading, stale }: { items?: Card[]; loading?: boolean; stale?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const ids = items?.map((s) => s.id).join(",");
  useGSAP(() => {
    if (!items?.length) return;
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from([...ref.current!.children].slice(0, 6), { opacity: 0, y: 10, duration: 0.32, ease: "power3.out", stagger: 0.04 });
    });
  }, { scope: ref, dependencies: [ids] });
  return (
    <ul ref={ref} className={`divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface transition-opacity duration-150 ${stale ? "opacity-60" : ""}`}>
      {loading ? Array.from({ length: 5 }, (_, i) => <RowSkeleton key={i} />) : items!.map((s) => <ScholarshipRow key={s.id} s={s} />)}
    </ul>
  );
}

function Facet({ title, children }: { title: string; children: React.ReactNode }) {
  return <fieldset className="border-b border-line pb-5"><legend className="eyebrow mb-3 text-muted">{title}</legend><div className="space-y-1">{children}</div></fieldset>;
}

function Check({ on, onChange, children }: { on: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-sm px-1 pointer-coarse:min-h-11 pointer-coarse:text-[15px] text-[13.5px] text-ink-2 hover:text-ink">
      <input type="checkbox" checked={on} onChange={onChange} className="size-4 rounded accent-brand-700 pointer-coarse:size-5" />{children}
    </label>
  );
}

function Seg({ options, value, onChange }: { options: string[][]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" className="grid grid-cols-2 rounded-sm border border-line bg-surface p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`h-9 pointer-coarse:h-11 rounded-[6px] text-[12.5px] font-semibold transition-colors ${value === v ? "bg-brand-700 text-canvas" : "text-ink-2 hover:text-ink"}`}>{l}</button>
      ))}
    </div>
  );
}

function Chip({ on, onClick, children, small }: { on: boolean; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`pressable ${small ? "h-8 px-3 text-[12.5px] pointer-coarse:h-10" : "h-9 px-3.5 text-[13px] pointer-coarse:h-11"} shrink-0 rounded-full border font-medium whitespace-nowrap transition-colors ${on ? "border-brand-700 bg-brand-700 text-canvas" : "border-line-2 bg-surface text-ink-2 hover:text-ink"}`}>
      {children}
    </button>
  );
}
