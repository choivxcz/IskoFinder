"use client";
import Link from "next/link";
import { forwardRef, useId } from "react";
import { Loader2 } from "lucide-react";

type BtnVariant = "primary" | "secondary" | "ghost" | "teal" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-900 shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]",
  teal: "bg-teal-600 text-white hover:bg-teal-700",
  secondary: "bg-white text-ink border border-line-2 hover:border-ink-2/40 hover:bg-wash",
  ghost: "text-ink-2 hover:bg-wash hover:text-ink",
  danger: "bg-white text-bad border border-bad/30 hover:bg-bad-bg",
};
const SIZE = { sm: "h-9 px-3 text-sm gap-1.5", md: "h-11 px-4.5 text-[15px] gap-2", lg: "h-13 px-6 text-base gap-2.5" };

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: keyof typeof SIZE; loading?: boolean };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "primary", size = "md", loading, className = "", children, disabled, ...p }, ref) {
  return (
    <button ref={ref} disabled={disabled || loading} {...p}
      className={`pressable inline-flex select-none items-center justify-center rounded-xl font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-55 ${BTN[variant]} ${SIZE[size]} ${className}`}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function ButtonLink({ href, variant = "primary", size = "md", className = "", children, ...p }:
  { href: string; variant?: BtnVariant; size?: keyof typeof SIZE; className?: string; children: React.ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const external = href.startsWith("http");
  const cls = `pressable inline-flex select-none items-center justify-center rounded-xl font-semibold whitespace-nowrap ${BTN[variant]} ${SIZE[size]} ${className}`;
  return external
    ? <a href={href} target="_blank" rel="noopener noreferrer" className={cls} {...p}>{children}</a>
    : <Link href={href} className={cls} {...p}>{children}</Link>;
}

const TONE: Record<string, string> = {
  green: "bg-ok-bg text-ok", orange: "bg-warn-bg text-warn", red: "bg-bad-bg text-bad", blue: "bg-info-bg text-info",
  teal: "bg-teal-50 text-teal-700", amber: "bg-amber-bg text-amber", gray: "bg-wash text-ink-2", brand: "bg-brand-50 text-brand-700",
};
export function Badge({ tone = "gray", children, dot, className = "", title }: { tone?: string; children: React.ReactNode; dot?: boolean; className?: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap ${TONE[tone]} ${className}`}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export function Card({ className = "", children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] ${className}`} {...p}>{children}</div>;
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

const INPUT = "w-full h-11 rounded-xl border border-line-2 bg-white px-3.5 text-[15px] text-ink placeholder:text-muted/70 transition-[border-color,box-shadow] duration-150 hover:border-ink-2/30 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 aria-[invalid=true]:border-bad";
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className = "", ...p }, ref) {
  return <input ref={ref} className={`${INPUT} ${className}`} {...p} />;
});
export function Select({ className = "", children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${INPUT} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2366728a%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_12px_center] bg-no-repeat pr-9 ${className}`} {...p}>{children}</select>;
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
        className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-teal-600" : "bg-line-2"}`}>
        <span className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform duration-300 ease-[var(--ease-out-quint)] ${checked ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-2 bg-white/60 px-6 py-14 text-center">
      {icon && <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-wash text-ink-2">{icon}</div>}
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <p className="mt-1.5 max-w-md text-[15px] text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: { message: string } | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-center justify-between gap-4 rounded-xl border border-bad/20 bg-bad-bg px-4 py-3 text-sm text-bad">
      <span>{error.message}</span>
      {onRetry && <button onClick={onRetry} className="pressable font-semibold underline-offset-2 hover:underline">Try again</button>}
    </div>
  );
}

export function LeadBadge() {
  return <Badge tone="amber" title="Built only from a web search summary (e.g. a Facebook post seen through Google). Open the source link and confirm every detail before approving.">Search lead: check source</Badge>;
}

export function DemoBadge() {
  return <Badge tone="gray" title="Synthetic record used for development and demos. Not a real scholarship." className="border border-dashed border-line-2 bg-white">Demo data</Badge>;
}
