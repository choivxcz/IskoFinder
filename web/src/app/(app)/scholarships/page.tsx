"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, MapPin, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { CardSkeleton, ScholarshipCard } from "@/components/scholarship";
import { Button, Empty, ErrorNote, Input, Select } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BENEFIT, LEVEL, STATUS } from "@/lib/format";
import { gsap, lenis, useGSAP } from "@/lib/motion";
import type { Card, Region, Status } from "@/lib/types";

type List = { items: Card[]; total: number; page: number; pageSize: number };
const STATUSES: Status[] = ["OPEN", "CLOSING_SOON", "UPCOMING", "ONGOING", "RENEWAL", "UNVERIFIED", "UNKNOWN", "CLOSED"];
const SCOPES = [["", "Anywhere"], ["nearby", "My town"], ["province", "My province"], ["region", "My region"], ["national", "Nationwide only"]];

export default function DiscoverPage() {
  return <Suspense fallback={<Grid loading />}><Discover /></Suspense>;
}

function Discover() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { user } = useAuth();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [panel, setPanel] = useState(false);
  const { data, error, loading, reload } = useApi<List>(`/scholarships?${sp.toString()}`);
  const { data: geo } = useApi<{ regions: Region[] }>("/reference/geo");

  const spQ = sp.get("q") ?? "";
  const [prevQ, setPrevQ] = useState(spQ);
  if (spQ !== prevQ) { setPrevQ(spQ); setQ(spQ); }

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
  const region = sp.get("region") ?? "";
  const provinces = geo?.regions.find((r) => r.code === region)?.provinces ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const page = Number(sp.get("page") ?? 1);

  const filters = (
    <div className="space-y-7">
      <FilterGroup title="Status">
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => <Chip key={s} on={sp.getAll("status").includes(s)} onClick={() => multi("status", s)}>{STATUS[s].label}</Chip>)}
        </div>
      </FilterGroup>
      {user && <FilterGroup title="Near you">
        <div className="flex flex-wrap gap-1.5">
          {SCOPES.map(([v, l]) => <Chip key={v} on={(sp.get("scope") ?? "") === v} onClick={() => update({ scope: v || null })}>{l}</Chip>)}
        </div>
      </FilterGroup>}
      <FilterGroup title="Location">
        <div className="space-y-2">
          <Select aria-label="Region" value={region} onChange={(e) => update({ region: e.target.value || null, province: null })}>
            <option value="">All regions</option>
            {geo?.regions.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
          </Select>
          <Select aria-label="Province" value={sp.get("province") ?? ""} disabled={!provinces.length} onChange={(e) => update({ province: e.target.value || null })}>
            <option value="">All provinces</option>
            {provinces.map((p) => <option key={p}>{p}</option>)}
          </Select>
        </div>
      </FilterGroup>
      <FilterGroup title="Level">
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(LEVEL).map(([k, l]) => <Chip key={k} on={sp.get("level") === k} onClick={() => update({ level: sp.get("level") === k ? null : k })}>{l}</Chip>)}
        </div>
      </FilterGroup>
      <FilterGroup title="Benefits">
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(BENEFIT).filter(([k]) => k !== "OTHER").map(([k, l]) => <Chip key={k} on={sp.getAll("benefit").includes(k)} onClick={() => multi("benefit", k)}>{l}</Chip>)}
        </div>
      </FilterGroup>
      <FilterGroup title="Other">
        <div className="flex flex-wrap gap-1.5">
          <Chip on={sp.get("fully_funded") === "true"} onClick={() => update({ fully_funded: sp.get("fully_funded") ? null : "true" })}>Fully funded</Chip>
          <Chip on={sp.get("no_fee") === "true"} onClick={() => update({ no_fee: sp.get("no_fee") ? null : "true" })}>No application fee</Chip>
          {user && <Chip on={sp.get("eligible_only") === "true"} onClick={() => update({ eligible_only: sp.get("eligible_only") ? null : "true" })}>I&rsquo;m eligible</Chip>}
        </div>
      </FilterGroup>
      {active > 0 && <button onClick={() => update(Object.fromEntries([...sp.keys()].filter((k) => k !== "q" && k !== "sort").map((k) => [k, null])))} className="draw-underline text-sm font-semibold text-brand-700">Clear filters</button>}
    </div>
  );

  return (
    <>
      <PageHeader title="Discover scholarships" sub="Every record shows where it came from and how sure we are about it." />
      <form role="search" onSubmit={(e) => { e.preventDefault(); update({ q: q.trim() || null }); }} className="mb-6 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <Input aria-label="Search scholarships" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try “engineering Cebu” or “monthly allowance senior high”" className="h-12 pl-11" />
        </div>
        <Button type="submit" size="lg" className="h-12">Search</Button>
      </form>

      <TownSearch provinces={geo?.regions.flatMap((r) => r.provinces).sort() ?? []} signedIn={!!user}
        onPick={(municipality, province) => update({ municipality, province, region: null, scope: null })} onDone={reload} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="hidden lg:block" aria-label="Filters"><div className="sticky top-24">{filters}</div></aside>
        <div className="min-w-0">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-[15px] text-muted" aria-live="polite">{data ? <><span className="tnum font-semibold text-ink">{data.total}</span> {data.total === 1 ? "scholarship" : "scholarships"}</> : "Loading…"}</p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setPanel(true)}><SlidersHorizontal className="size-4" />Filters{active > 0 && ` · ${active}`}</Button>
              <Select aria-label="Sort" className="h-9 w-auto text-sm" value={sp.get("sort") ?? "relevance"} onChange={(e) => update({ sort: e.target.value })}>
                <option value="relevance">Best match</option>
                <option value="deadline">Deadline soonest</option>
                <option value="newest">Newest</option>
                {user && <option value="match">My eligibility</option>}
                <option value="title">A–Z</option>
              </Select>
            </div>
          </div>
          {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Grid loading /> : data.items.length === 0 ? (
            sp.get("municipality")
              ? <Empty icon={<MapPin className="size-6" />} title={`No scholarships saved for ${sp.get("municipality")} yet`}>Results from Facebook posts appear after our team checks them against the original post. Remove the town to see province and nationwide programs.</Empty>
              : <Empty icon={<SearchX className="size-6" />} title="Nothing matches those filters">Try a broader search or remove a filter. New scholarships are added as we find them.</Empty>
          ) : <Grid items={data.items} stale={loading} />}
          {data && pages > 1 && (
            <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => { update({ page: String(page - 1) }, true); lenis?.scrollTo(0); }} aria-label="Previous page"><ChevronLeft className="size-4" /></Button>
              <span className="tnum px-3 text-sm text-muted">Page {page} of {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => { update({ page: String(page + 1) }, true); lenis?.scrollTo(0); }} aria-label="Next page"><ChevronRight className="size-4" /></Button>
            </nav>
          )}
        </div>
      </div>

      {panel && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal aria-label="Filters">
          <div className="animate-[fade_.2s] absolute inset-0 bg-ink/40" onClick={() => setPanel(false)} />
          <div className="animate-rise absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-canvas p-5 pb-[calc(env(safe-area-inset-bottom)+20px)]" data-lenis-prevent>
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold">Filters</h2>
              <button onClick={() => setPanel(false)} aria-label="Close filters" className="pressable grid size-10 place-items-center rounded-xl hover:bg-wash"><X className="size-5" /></button>
            </div>
            {filters}
            <Button className="mt-8 w-full" size="lg" onClick={() => setPanel(false)}>Show {data?.total ?? ""} results</Button>
          </div>
        </div>
      )}
    </>
  );
}

type TownStatus = { state: "new" | "searching" | "cached" | "failed" | "unavailable"; town: string; province: string; found: number; lastSearchedAt: string | null; error?: string | null };

/** Town search: the first person to ask for a town spends one AI web search; everyone after sees the saved results. */
function TownSearch({ provinces, signedIn, onPick, onDone }: { provinces: string[]; signedIn: boolean; onPick: (m: string, p: string) => void; onDone: () => void }) {
  const sp = useSearchParams();
  const router = useRouter();
  const mun = sp.get("municipality") ?? "";
  const prov = sp.get("province") ?? "";
  const [town, setTown] = useState(mun);
  const [province, setProvince] = useState(prov);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: st, reload: poll } = useApi<TownStatus>(mun && prov ? `/town-search?municipality=${encodeURIComponent(mun)}&province=${encodeURIComponent(prov)}` : null);
  const searching = st?.state === "searching";
  const wasSearching = useRef(false);
  useEffect(() => {
    if (wasSearching.current && !searching) onDone(); // search finished: show what it saved
    wasSearching.current = searching;
    if (!searching) return;
    const t = setInterval(poll, 15000);
    return () => clearInterval(t);
  }, [searching, poll, onDone]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!signedIn) { router.push("/login?next=/scholarships"); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api<TownStatus>("/town-search", { method: "POST", body: { municipality: town.trim(), province } });
      if (r.state === "unavailable") setErr("We can't search new towns right now (search limit reached). Showing saved results only.");
      onPick(town.trim(), province);
      poll();
    } catch (x) { setErr(x instanceof Error ? x.message : "Search failed"); } finally { setBusy(false); }
  }

  const when = st?.lastSearchedAt ? new Date(st.lastSearchedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" }) : null;
  return (
    <section aria-label="Scholarships in your town" className="mb-8 rounded-2xl border border-line bg-white p-4 sm:p-5">
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex-1 text-sm font-semibold text-ink-2">Town or city
          <Input value={town} onChange={(e) => setTown(e.target.value)} placeholder="e.g. Pagsanjan" required minLength={2} maxLength={60} className="mt-1.5" />
        </label>
        <label className="text-sm font-semibold text-ink-2 sm:w-56">Province
          <Select value={province} onChange={(e) => setProvince(e.target.value)} required className="mt-1.5">
            <option value="">Choose…</option>
            {provinces.map((p) => <option key={p}>{p}</option>)}
          </Select>
        </label>
        <Button type="submit" disabled={busy || searching} className="sm:h-11"><MapPin className="size-4" />{signedIn ? "Find town scholarships" : "Sign in to search a town"}</Button>
      </form>
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
      {mun && st && st.town.toLowerCase() === mun.trim().toLowerCase() && (
        <p aria-live="polite" className="mt-3 flex items-center gap-2 text-sm text-muted">
          {searching ? <><Loader2 className="size-4 animate-spin text-brand-700" aria-hidden />Searching the web for scholarships in {st.town}. This takes a few minutes; results appear here automatically.</>
            : st.state === "cached" ? <>Showing what we saved from the web for {st.town}{when ? ` (searched ${when})` : ""}. We search again once these deadlines pass.</>
            : st.state === "failed" ? <>The web search for {st.town} didn&rsquo;t finish. We&rsquo;ll retry within a day.</>
            : null}
        </p>
      )}
    </section>
  );
}

function Grid({ items, loading, stale }: { items?: Card[]; loading?: boolean; stale?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const ids = items?.map((s) => s.id).join(",");
  useGSAP(() => {
    if (!items?.length) return;
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(ref.current!.children, { opacity: 0, y: 10, duration: 0.45, ease: "power3.out", stagger: 0.035 });
    });
  }, { scope: ref, dependencies: [ids] });
  return (
    <div ref={ref} className={`grid gap-4 md:grid-cols-2 2xl:grid-cols-3 transition-opacity duration-200 ${stale ? "opacity-60" : ""}`}>
      {loading ? Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />) : items!.map((s) => <ScholarshipCard key={s.id} s={s} />)}
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return <fieldset><legend className="mb-2.5 text-[13px] font-bold tracking-wide text-muted uppercase">{title}</legend>{children}</fieldset>;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`pressable h-9 rounded-full border px-3.5 text-sm font-semibold transition-colors ${on ? "border-brand-700 bg-brand-700 text-white" : "border-line-2 bg-white text-ink-2 hover:border-ink-2/30 hover:text-ink"}`}>
      {children}
    </button>
  );
}
