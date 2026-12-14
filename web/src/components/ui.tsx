"use client";
import Link from "next/link";
import { forwardRef, useId } from "react";
import { Loader2, Search } from "lucide-react";

type BtnVariant = "primary" | "secondary" | "ghost" | "teal" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-brand-700 text-canvas hover:bg-brand-900",
  teal: "bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100",
  secondary: "bg-surface text-ink border border-line-2 hover:border-ink-2/50 hover:bg-wash",
  ghost: "text-ink-2 hover:bg-wash hover:text-ink",
  danger: "bg-surface text-bad border border-bad/30 hover:bg-bad-bg",
};
const SIZE = { sm: "h-9 px-3.5 text-[13.5px] gap-1.5", md: "h-11 px-4.5 text-[14px] gap-2", lg: "h-12 px-5.5 text-[15px] gap-2" };

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: keyof typeof SIZE; loading?: boolean };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "primary", size = "md", loading, className = "", children, disabled, ...p }, ref) {
  return (
    <button ref={ref} disabled={disabled || loading} {...p}
      className={`pressable inline-flex select-none items-center justify-center rounded-sm font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-55 ${BTN[variant]} ${SIZE[size]} ${className}`}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function ButtonLink({ href, variant = "primary", size = "md", className = "", children, ...p }:
  { href: string; variant?: BtnVariant; size?: keyof typeof SIZE; className?: string; children: React.ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const external = href.startsWith("http");
  const cls = `pressable inline-flex select-none items-center justify-center rounded-sm font-semibold whitespace-nowrap ${BTN[variant]} ${SIZE[size]} ${className}`;
  return external
    ? <a href={href} target="_blank" rel="noopener noreferrer" className={cls} {...p}>{children}</a>
    : <Link href={href} className={cls} {...p}>{children}</Link>;
}

// Semantic matrix from the design spec: tinted background, AA ink, 1px border.
const TONE: Record<string, string> = {
  green: "bg-ok-bg text-ok border-ok-line", orange: "bg-warn-bg text-warn border-warn-line", amber: "bg-warn-bg text-warn border-warn-line",
  red: "bg-bad-bg text-bad border-bad-line", blue: "bg-info-bg text-info border-info-line", teal: "bg-info-bg text-info border-info-line",
  gray: "bg-neutral-bg text-neutral border-neutral-line", lead: "bg-lead-bg text-lead border-lead-line", brand: "bg-brand-50 text-brand-700 border-brand-200",
};
export function Badge({ tone = "gray", children, dot, className = "", title }: { tone?: string; children: React.ReactNode; dot?: boolean; className?: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium whitespace-nowrap ${TONE[tone] ?? TONE.gray} ${className}`}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export function Card({ className = "", children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-xl border border-line bg-surface shadow-[var(--shadow-card)] ${className}`} {...p}>{children}</div>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-xl ${className}`} aria-hidden />;
}

export function Field({ label, hint, error, children, className = "" }: { label: string; hint?: string; error?: string; children: (id: string) => React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">{label}</label>
      {children(id)}
      {error ? <p className="mt-1.5 text-sm text-bad" role="alert">{error}</p> : hint ? <p className="mt-1.5 text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}

const INPUT = "w-full h-11 rounded-md border border-line bg-surface px-3.5 text-[14.5px] text-ink placeholder:text-muted transition-[border-color,box-shadow] duration-150 hover:border-line-2 focus:border-brand-700 focus:outline-none focus:ring-4 focus:ring-brand-50 aria-[invalid=true]:border-bad";
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className = "", ...p }, ref) {
  return <input ref={ref} className={`${INPUT} ${className}`} {...p} />;
});
export function Select({ className = "", children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${INPUT} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23666c65%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_12px_center] bg-no-repeat pr-9 ${className}`} {...p}>{children}</select>;
}
export function Textarea({ className = "", ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${INPUT} h-auto min-h-24 py-2.5 ${className}`} {...p} />;
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <label htmlFor={id} className="cursor-pointer">
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-sm text-muted">{description}</span>}
      </label>
      <button type="button" id={id} role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-brand-700" : "bg-line-2"}`}>
        <span className={`absolute top-1 left-1 size-5 rounded-full bg-surface shadow transition-transform duration-300 ease-[var(--ease-out-quint)] ${checked ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line-2 bg-surface/60 px-6 py-14 text-center">
      {icon && <div className="mb-4 grid size-11 place-items-center rounded-full bg-wash text-ink-2">{icon}</div>}
      <h3 className="font-display text-[22px] leading-tight font-medium">{title}</h3>
      {children && <p className="mt-1.5 max-w-md text-[15px] text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: { message: string } | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-center justify-between gap-4 rounded-md border border-bad-line bg-bad-bg px-4 py-3 text-sm text-bad">
      <span>{error.message}</span>
      {onRetry && <button onClick={onRetry} className="pressable font-semibold underline-offset-2 hover:underline">Try again</button>}
    </div>
  );
}

export function LeadBadge() {
  return <Badge tone="lead" title="Found through a web search summary of a post (for example on Facebook). Open the original post and confirm the details before you apply."><Search className="size-3" aria-hidden />From a web search · check the post</Badge>;
}

export function DemoBadge() {
  return <Badge tone="gray" title="Synthetic record used for development and demos. Not a real scholarship." className="border border-dashed border-line-2 bg-surface">Demo data</Badge>;
}
