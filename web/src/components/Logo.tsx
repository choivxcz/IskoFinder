import Link from "next/link";

export function Mark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#133487" />
      <path d="M16 13.5v10" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="16" cy="8.4" r="2.6" fill="#3ccfc2" />
      <path d="M7.5 23.5c2.6-1.6 5.4-2.4 8.5-2.4s5.9.8 8.5 2.4" stroke="#7ea2f2" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="pressable inline-flex items-center gap-2.5" aria-label="IskolarFinder home">
      <Mark />
      <span className={`font-display text-[19px] font-bold tracking-tight ${light ? "text-white" : "text-ink"}`}>
        Iskolar<span className={light ? "text-teal-100" : "text-teal-600"}>Finder</span>
      </span>
    </Link>
  );
}
