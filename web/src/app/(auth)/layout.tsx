import { Logo } from "@/components/Logo";

const PROMISES = [
  ["Scanned on a schedule", "Agency, school, LGU and foundation announcements, read daily."],
  ["Checked rule by rule", "Each requirement is matched against your profile, with its source shown."],
  ["Never guessed", "What an announcement leaves out stays marked as not disclosed."],
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
        <Logo />
        <main id="main" className="flex flex-1 items-center py-10">
          <div className="animate-rise mx-auto w-full max-w-[420px]">{children}</div>
        </main>
      </div>
      <aside className="relative m-3 hidden flex-col justify-between overflow-hidden rounded-xl bg-brand-900 p-12 text-canvas lg:flex" aria-hidden>
        <p className="font-mono text-[11px] tracking-[0.07em] text-canvas/60 uppercase">IskolarFinder · for Filipino students</p>
        <div>
          <p className="max-w-[15ch] font-display text-[52px] leading-[1.02] font-medium tracking-[-0.02em]">One profile. <em className="text-brand-200">Every scholarship checked against it.</em></p>
          <ol className="mt-14 grid grid-cols-3 gap-8 border-t border-canvas/15 pt-6">
            {PROMISES.map(([t, b], i) => (
              <li key={t}>
                <span className="font-mono text-[12px] text-canvas/50">0{i + 1}</span>
                <p className="mt-2 text-[15px] font-semibold text-canvas">{t}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-canvas/65">{b}</p>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  );
}
