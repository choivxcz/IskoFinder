import Link from "next/link";
import { Logo } from "@/components/Logo";

// Set both before a public launch: the Data Privacy Act requires a named controller and a way to reach them.
export const CONTROLLER = process.env.NEXT_PUBLIC_PRIVACY_CONTROLLER;
export const CONTACT = process.env.NEXT_PUBLIC_PRIVACY_EMAIL;

export const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="font-semibold text-brand-700 hover:underline">{children}</Link>
);

export const S = ({ h, children }: { h: string; children: React.ReactNode }) => (
  <section className="mt-10"><h2 className="text-xl font-semibold">{h}</h2><div className="mt-3 space-y-3 text-[15.5px] leading-relaxed text-ink-2">{children}</div></section>
);

export function LegalPage({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10">
      <Logo />
      <main id="main" className="mt-12">
        <h1 className="text-[32px] leading-tight md:text-[40px]">{title}</h1>
        <p className="mt-3 text-muted">{intro}</p>
        {children}
        <p className="mt-12"><A href="/">Back to IskoFinder</A></p>
      </main>
    </div>
  );
}
