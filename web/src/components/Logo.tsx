import Link from "next/link";

/** Brand mark: an open book that reads as an "i", on forest green. */
export function Mark({ className = "size-8", light = false }: { className?: string; light?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill={light ? "#f8f7f2" : "#174c3c"} />
      <circle cx="16" cy="9.6" r="2.3" fill={light ? "#174c3c" : "#e9f1ec"} />
      <path d="M16 14.2v9M8.6 21.6c2.6-1.3 5-1.3 7.4.7 2.4-2 4.8-2 7.4-.7" stroke={light ? "#174c3c" : "#f8f7f2"} strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="pressable inline-flex items-center gap-2.5" aria-label="IskolarFinder home">
      <Mark light={light} />
      <span className={`font-display text-[21px] leading-none font-medium tracking-[-0.02em] ${light ? "text-canvas" : "text-ink"}`}>
        Iskolar<span className={light ? "text-brand-100" : "text-brand-700"}>Finder</span>
      </span>
    </Link>
  );
}
