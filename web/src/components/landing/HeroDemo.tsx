"use client";
import { useRef } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { gsap, useGSAP } from "@/lib/motion";
import { ScoreRing } from "../scholarship";

// The product's own UI at true size: a public post becomes a structured, matched record.
const RING_C = 2 * Math.PI * 20; // ScoreRing size 44, stroke 4
const FIELDS = [
  { k: "program", label: "Program", value: "Bulacan Iskolar ng Bayan Program" },
  { k: "where", label: "Open to", value: "Residents of Bulacan" },
  { k: "level", label: "Level", value: "College, 1st to 4th year" },
  { k: "grade", label: "Grade", value: "GWA 2.25 or better" },
  { k: "deadline", label: "Deadline", value: "January 9 · 26 days left" },
  { k: "docs", label: "Documents", value: "School ID, grades, barangay certificate" },
];

const Mark = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <mark data-k={k} className="rounded-[5px] bg-transparent px-0.5 text-inherit [box-decoration-break:clone]">{children}</mark>
);

export default function HeroDemo() {
  const root = useRef<HTMLDivElement>(null);
  const tl = useRef<gsap.core.Timeline | null>(null);

  useGSAP(() => {
    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const t = gsap.timeline({ delay: 0.9 });
      t.set(q("[data-row]"), { opacity: 0, y: 10 })
        .set(q("[data-result]"), { opacity: 0, y: 14 })
        .set(q("mark"), { backgroundColor: "rgba(0,0,0,0)" })
        .to(q("[data-scan]"), { opacity: 1, duration: 0.2 });
      FIELDS.forEach((f) => {
        t.to(q(`mark[data-k=${f.k}]`), { backgroundColor: "#d3e1ff", duration: 0.28, ease: "power2.out" })
          .to(q(`[data-row=${f.k}]`), { opacity: 1, y: 0, duration: 0.5, ease: "expo.out" }, "<0.08")
          .to(q(`mark[data-k=${f.k}]`), { backgroundColor: "#dff3f0", duration: 0.5 }, "+=0.15");
      });
      t.to(q("[data-scan]"), { opacity: 0, duration: 0.3 })
        .to(q("[data-result]"), { opacity: 1, y: 0, duration: 0.7, ease: "expo.out" }, "<")
        .fromTo(q("[data-ring] circle:last-child"), { strokeDashoffset: RING_C }, { strokeDashoffset: RING_C * 0.12, duration: 1.1, ease: "expo.out" }, "<0.1");
      tl.current = t;
    });
  }, { scope: root });

  return (
    <div ref={root} className="relative">
      <div className="overflow-hidden rounded-[22px] border border-line bg-white shadow-[var(--shadow-pop)]">
        <div className="flex items-center justify-between border-b border-line bg-[#fbfcfd] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
            <span className="live-dot size-2 rounded-full bg-teal-500" />Discovery engine
          </div>
          <button onClick={() => tl.current?.restart()} className="pressable inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:bg-wash hover:text-ink" aria-label="Replay extraction">
            <RotateCcw className="size-3.5" />Replay
          </button>
        </div>
        <div className="grid md:grid-cols-[1fr_1.08fr]">
          <div className="relative border-b border-line p-5 md:border-r md:border-b-0">
            <p className="mb-2.5 text-[11px] font-bold tracking-[0.08em] text-muted uppercase">Public post · 2h ago</p>
            <p className="text-[14.5px] leading-[1.7] text-ink-2">
              📢 The <Mark k="program">Bulacan Iskolar ng Bayan Program</Mark> is now open for new applicants!
              Open to <Mark k="where">bona fide residents of Bulacan</Mark>, <Mark k="level">college students (1st to 4th year)</Mark> with
              a <Mark k="grade">GWA of 2.25 or better</Mark>. <Mark k="deadline">Deadline of submission: January 9</Mark>.
              Requirements: <Mark k="docs">photocopy of school ID, certificate of grades, barangay certificate</Mark>.
            </p>
            <span data-scan className="pointer-events-none absolute top-5 right-5 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-[11px] font-bold text-brand-700 opacity-0">
              <Sparkles className="size-3" />Reading
            </span>
          </div>
          <div className="p-5">
            <p className="mb-2.5 text-[11px] font-bold tracking-[0.08em] text-muted uppercase">Structured record</p>
            <dl className="space-y-2">
              {FIELDS.map((f) => (
                <div key={f.k} data-row={f.k} className="grid grid-cols-[84px_1fr] items-baseline gap-3 rounded-lg px-2 py-1.5 even:bg-[#f8f9fb]">
                  <dt className="text-xs font-semibold text-muted">{f.label}</dt>
                  <dd className="text-[13.5px] font-semibold text-ink">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <div data-result className="flex items-center gap-4 border-t border-line bg-[#f7fbfa] px-5 py-4">
          <div data-ring><ScoreRing value={88} size={44} label={false} /></div>
          <div className="min-w-0">
            <p className="font-display text-[15px] font-bold text-ink">Likely qualified for your profile</p>
            <p className="text-[13px] text-muted">Location, level and grade match. Confirm your year level with the office.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
