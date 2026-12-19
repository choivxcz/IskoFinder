"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { ArrowRight, Lightbulb, Maximize2, Minus, Plus, Search, X } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/scholarship";
import { ButtonLink, ErrorNote, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Status } from "@/lib/types";

type N = SimulationNodeDatum & { id: string; type: string; label: string; degree: number; status?: Status; scholarshipId?: number };
type E = SimulationLinkDatum<N> & { type: string; source: string | N; target: string | N };
type Insight = { kind: string; title: string; description: string; scholarshipIds: number[]; path: string[] };
type G = { nodes: N[]; edges: E[]; insights: Insight[] };

const TYPES: Record<string, { label: string; color: string }> = {
  student: { label: "You", color: "#202923" },
  scholarship: { label: "Scholarship", color: "#174c3c" },
  provider: { label: "Provider", color: "#c58b32" },
  region: { label: "Region", color: "#2a4f63" },
  province: { label: "Province", color: "#4f7d91" },
  municipality: { label: "Town", color: "#8fb0bd" },
  course: { label: "Course", color: "#9c5a3c" },
  level: { label: "Level", color: "#737c73" },
};
const radius = (n: N) => n.type === "student" ? 16 : n.type === "scholarship" ? 7 + Math.min(n.degree, 8) * 0.6 : 5 + Math.min(n.degree, 12) * 0.5;
const end = (x: string | N) => (typeof x === "string" ? x : x.id);

export default function GraphPage() {
  const { user } = useAuth();
  const { data, error, reload } = useApi<G>("/graph");
  return (
    <>
      <PageHeader kicker="Connections" title="Scholarship knowledge graph"
        sub="How scholarships connect to places, courses and providers. It finds programs a keyword search misses, like a region-wide grant that never names your province." />
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Skeleton className="h-[560px]" /> : <Graph g={data} signedIn={!!user} />}
    </>
  );
}

function Graph({ g, signedIn }: { g: G; signedIn: boolean }) {
  const [, tick] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [picked, setPicked] = useState<N | null>(null);
  const [insight, setInsight] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(matchMedia("(max-width: 639px)").matches ? ["course"] : []));
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const svg = useRef<SVGSVGElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Only ever rendered in the browser (it waits for data). A phone gets an upright canvas, so dots and labels stay readable.
  const [phone] = useState(() => matchMedia("(max-width: 639px)").matches);
  const W = phone ? 600 : 1000, H = phone ? 800 : 680;
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; x: number; y: number; v: typeof view } | null>(null);
  const drag = useRef<{ node?: N; pan?: { x: number; y: number; vx: number; vy: number } } | null>(null);

  const { nodes, edges, sim } = useMemo(() => {
    const nodes: N[] = g.nodes.map((n) => ({ ...n }));
    const edges: E[] = g.edges.map((e) => ({ ...e }));
    const me = nodes.find((n) => n.type === "student");
    if (me) { me.fx = W / 2; me.fy = H / 2; }
    const sim = forceSimulation(nodes)
      .force("link", forceLink<N, E>(edges).id((d) => d.id).distance((e) => (e.type === "MATCHES" ? 120 : 60)).strength(0.5))
      .force("charge", forceManyBody().strength(phone ? -90 : -220))
      .force("center", forceCenter(W / 2, H / 2))
      .force("collide", forceCollide<N>().radius((n) => radius(n) + 10))
      .force("x", forceX(W / 2).strength(0.035))
      .force("y", forceY(H / 2).strength(0.05))
      .on("tick", () => { for (const n of nodes) { n.x = Math.max(40, Math.min(W - 40, n.x!)); n.y = Math.max(phone ? 24 : 70, Math.min(H - 30, n.y!)); } })
      .stop();
    if (typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) sim.tick(300);
    return { nodes, edges, sim };
  }, [g, W, H, phone]);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    sim.on("tick.render", () => tick((t) => t + 1)).alpha(1).restart();
    return () => { sim.stop(); };
  }, [sim]);

  // On a phone the details open below the canvas; bring them into view.
  useEffect(() => { if (picked && phone) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [picked, phone]);

  const neighbors = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of edges) {
      const a = end(e.source), b = end(e.target);
      (m.get(a) ?? m.set(a, new Set()).get(a)!).add(b);
      (m.get(b) ?? m.set(b, new Set()).get(b)!).add(a);
    }
    return m;
  }, [edges]);

  // What to emphasise: an insight's path + its scholarships, else the hovered node and its neighbours.
  const focus = useMemo(() => {
    if (insight != null) {
      const ins = g.insights[insight];
      const s = new Set<string>([...ins.path, ...ins.scholarshipIds.map((id) => `s${id}`)]);
      return s;
    }
    const id = hover ?? picked?.id;
    if (!id) return null;
    return new Set([id, ...(neighbors.get(id) ?? [])]);
  }, [insight, hover, picked, neighbors, g.insights]);

  const visible = (n: N) => !hidden.has(n.type);
  const pt = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const toWorld = (p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k });

  function onWheel(e: React.WheelEvent) {
    const r = svg.current!.getBoundingClientRect();
    const p = { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
    const k = Math.min(3, Math.max(0.5, view.k * (e.deltaY < 0 ? 1.12 : 0.89)));
    setView({ k, x: p.x - ((p.x - view.x) / view.k) * k, y: p.y - ((p.y - view.y) / view.k) * k });
  }
  function down(e: React.PointerEvent, node?: N) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = pt(e);
    touches.current.set(e.pointerId, p);
    if (touches.current.size === 2) {
      release();
      const [a, b] = [...touches.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: view };
      return;
    }
    drag.current = node ? { node } : { pan: { x: p.x, y: p.y, vx: view.x, vy: view.y } };
    if (node) sim.alphaTarget(0.25).restart();
  }
  function move(e: React.PointerEvent) {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, pt(e));
    const z = pinch.current;
    if (z && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      const k = Math.min(4, Math.max(0.4, (z.v.k * Math.hypot(a.x - b.x, a.y - b.y)) / z.d));
      setView({ k, x: (a.x + b.x) / 2 - ((z.x - z.v.x) / z.v.k) * k, y: (a.y + b.y) / 2 - ((z.y - z.v.y) / z.v.k) * k });
      return;
    }
    const d = drag.current;
    if (!d) return;
    const p = pt(e);
    if (d.node) { const w = toWorld(p); d.node.fx = w.x; d.node.fy = w.y; tick((t) => t + 1); }
    else if (d.pan) setView((v) => ({ ...v, x: d.pan!.vx + p.x - d.pan!.x, y: d.pan!.vy + p.y - d.pan!.y }));
  }
  function up(e: React.PointerEvent) {
    touches.current.delete(e.pointerId);
    pinch.current = null;
    release();
  }
  function release() {
    const d = drag.current;
    if (d?.node && d.node.type !== "student") { d.node.fx = null; d.node.fy = null; }
    sim.alphaTarget(0);
    drag.current = null;
  }

  const counts = Object.fromEntries(Object.keys(TYPES).map((t) => [t, nodes.filter((n) => n.type === t).length]));
  const zoom = (f: number) => setView((v) => {
    const k = Math.min(4, Math.max(0.4, v.k * f));
    return { k, x: W / 2 - ((W / 2 - v.x) * k) / v.k, y: H / 2 - ((H / 2 - v.y) * k) / v.k }; // zoom about the centre
  });
  const links = picked ? edges.flatMap((e) => {
    const a = e.source as N, b = e.target as N;
    return a.id === picked.id ? [[b, e.type] as const] : b.id === picked.id ? [[a, e.type] as const] : [];
  }) : [];
  function find(q: string) {
    const n = nodes.find((x) => x.label.toLowerCase().includes(q.trim().toLowerCase()));
    if (!n) return false;
    setInsight(null); setPicked(n);
    if (n.x != null) setView((v) => ({ ...v, x: W / 2 - n.x! * v.k, y: H / 2 - n.y! * v.k }));
    return true;
  }
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
      <div className="relative overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap gap-1.5 p-3 sm:absolute sm:top-0 sm:left-0 sm:z-10">
          {Object.entries(TYPES).filter(([t]) => counts[t]).map(([t, v]) => (
            <button key={t} aria-pressed={!hidden.has(t)} onClick={() => setHidden((h) => { const n = new Set(h); if (!n.delete(t)) n.add(t); return n; })}
              className={`pressable inline-flex h-8 pointer-coarse:h-10 items-center gap-1.5 rounded-md border border-line bg-surface/95 px-2.5 text-xs font-semibold backdrop-blur transition-opacity ${hidden.has(t) ? "opacity-45 line-through" : ""}`}>
              <span className="size-2.5 rounded-full" style={{ background: v.color }} />{v.label}<span className="tnum text-muted">{counts[t]}</span>
            </button>
          ))}
        </div>
        <div className="absolute right-3 bottom-14 sm:bottom-3 z-10 flex flex-col overflow-hidden rounded-md border border-line bg-surface">
          <button onClick={() => zoom(1.25)} aria-label="Zoom in" className="grid size-9 pointer-coarse:size-11 place-items-center text-ink-2 hover:bg-wash hover:text-ink"><Plus className="size-4" /></button>
          <button onClick={() => zoom(0.8)} aria-label="Zoom out" className="grid size-9 pointer-coarse:size-11 place-items-center border-y border-line text-ink-2 hover:bg-wash hover:text-ink"><Minus className="size-4" /></button>
          <button onClick={() => setView({ x: 0, y: 0, k: 1 })} aria-label="Reset view" className="grid size-9 pointer-coarse:size-11 place-items-center text-ink-2 hover:bg-wash hover:text-ink"><Maximize2 className="size-4" /></button>
        </div>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="block w-full cursor-grab touch-pan-y max-sm:aspect-[3/4] sm:h-[min(70dvh,680px)] select-none active:cursor-grabbing" data-lenis-prevent
          role="img" aria-label={`Graph of ${nodes.length} connected items`} onWheel={onWheel} onPointerDown={(e) => down(e)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
          onClick={() => { setPicked(null); setInsight(null); }}>
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {edges.map((e, i) => {
              const a = e.source as N, b = e.target as N;
              if (!visible(a) || !visible(b) || a.x == null) return null;
              const on = focus ? focus.has(a.id) && focus.has(b.id) : false;
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={e.type === "MATCHES" ? "#25845a" : on ? "#46504a" : "#d5d9cf"}
                strokeWidth={e.type === "MATCHES" || on ? 1.6 : 1} strokeDasharray={e.type === "MATCHES" ? "4 3" : undefined}
                style={{ opacity: focus && !on ? 0.12 : 1, transition: "opacity 300ms" }} />;
            })}
            {nodes.filter(visible).map((n) => {
              const r = radius(n), dim = focus && !focus.has(n.id);
              const showLabel = focus ? focus.has(n.id) : ["student", "region", "province"].includes(n.type) || view.k > 1.6;
              return (
                <g key={n.id} transform={`translate(${n.x ?? 0},${n.y ?? 0})`} style={{ opacity: dim ? 0.15 : 1, transition: "opacity 300ms" }}
                  className="cursor-pointer" onPointerDown={(e) => down(e, n)} onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover(null)}
                  onClick={(e) => { e.stopPropagation(); setInsight(null); setPicked(n); }}>
                  {n.type === "student" && <circle r={r + 7} fill="#202923" opacity={0.12} className="live-dot" />}
                  {phone && <circle r={r + 12} fill="transparent" />}
                  <circle r={r} fill={TYPES[n.type]?.color ?? "#a3aba3"} stroke="#fff" strokeWidth={2} />
                  {showLabel && <text y={r + (phone ? 19 : 13)} textAnchor={phone && n.x! < 130 ? "start" : phone && n.x! > W - 130 ? "end" : "middle"} className="pointer-events-none fill-ink font-semibold" style={{ fontSize: phone ? 18 : 11, paintOrder: "stroke", stroke: "#fff", strokeWidth: 3 }}>
                    {n.label.length > 26 ? n.label.slice(0, 25) + "…" : n.label}</text>}
                </g>
              );
            })}
          </g>
        </svg>
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted"><span className="pointer-coarse:hidden">Drag to move, scroll to zoom, click a dot to see its connections.</span><span className="hidden pointer-coarse:inline">Pinch to zoom, use two fingers to move, tap a dot to see its connections.</span></p>
      </div>

      <aside className="space-y-6">
        <form role="search" onSubmit={(e) => { e.preventDefault(); const q = new FormData(e.currentTarget).get("q") as string; const box = e.currentTarget.querySelector("input")!; if (q && !find(q)) { box.setCustomValidity("No node with that name"); box.reportValidity(); } }} className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input name="q" enterKeyHint="search" aria-label="Find a node" placeholder="Find a scholarship, place or course" onInput={(e) => e.currentTarget.setCustomValidity("")}
            className="h-10 pointer-coarse:h-11 w-full rounded-md border border-line bg-surface pr-3 pl-9 text-[14px] placeholder:text-muted focus:border-brand-700 focus:ring-4 focus:ring-brand-50 focus:outline-none" />
        </form>
        {picked ? (
          <div ref={panel} className="animate-rise scroll-mb-20 rounded-xl border border-line bg-surface p-5">
            <div className="flex items-start justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted"><span className="size-2.5 rounded-full" style={{ background: TYPES[picked.type]?.color }} />{TYPES[picked.type]?.label}</span>
              <button onClick={() => setPicked(null)} aria-label="Close" className="pressable -m-1 grid size-8 pointer-coarse:size-11 place-items-center rounded-lg hover:bg-wash"><X className="size-4" /></button>
            </div>
            <p className="mt-1.5 text-lg font-semibold">{picked.label}</p>
            {picked.status && <div className="mt-2"><StatusBadge status={picked.status} /></div>}
            <p className="mt-2 text-sm text-muted"><span className="tnum">{neighbors.get(picked.id)?.size ?? 0}</span> direct connections</p>
            {links.length > 0 && (
              <ul className="mt-3 max-h-56 divide-y divide-line overflow-y-auto border-y border-line" data-lenis-prevent>
                {links.slice(0, 30).map(([n, rel], i) => (
                  <li key={i}><button onClick={() => find(n.label)} className="flex w-full items-center justify-between gap-3 py-2 text-left text-[13px] pointer-coarse:py-3 hover:text-brand-700">
                    <span className="flex min-w-0 items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ background: TYPES[n.type]?.color }} /><span className="truncate">{n.label}</span></span>
                    <span className="shrink-0 font-mono text-[10.5px] text-muted">{rel.toLowerCase().replace(/_/g, " ")}</span>
                  </button></li>
                ))}
              </ul>
            )}
            {picked.scholarshipId && <ButtonLink href={`/scholarships/${picked.scholarshipId}`} size="sm" className="mt-4 w-full">Open scholarship<ArrowRight className="size-4" /></ButtonLink>}
          </div>
        ) : null}
        <div>
          <h2 className="mb-3 flex items-center gap-2 text-[22px] leading-tight"><Lightbulb className="size-5 text-warn" />What the graph found</h2>
          {!signedIn ? (
            <p className="rounded-xl border border-line bg-surface p-5 text-[15px] text-muted"><Link href="/login?next=/graph" className="font-semibold text-brand-700 underline underline-offset-2">Sign in</Link> to place yourself on the graph and see paths to scholarships you&rsquo;d otherwise miss.</p>
          ) : g.insights.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-5 text-[15px] text-muted">No hidden connections yet. Add your province and course in your profile to find more.</p>
          ) : (
            <ul className="space-y-2">
              {g.insights.map((ins, i) => (
                <li key={ins.kind}>
                  <button onClick={() => { setPicked(null); setInsight(insight === i ? null : i); }} aria-pressed={insight === i}
                    className={`pressable w-full rounded-xl border p-4 text-left transition-colors ${insight === i ? "border-brand-600 bg-brand-50" : "border-line bg-surface hover:border-line-2"}`}>
                    <span className="flex items-center justify-between gap-2"><span className="font-semibold">{ins.title}</span><span className="tnum rounded-[5px] bg-surface px-2 font-mono text-[13px] font-semibold text-brand-700">{ins.scholarshipIds.length}</span></span>
                    <span className="mt-1 block text-sm text-muted">{ins.description}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
