import { Logo } from "@/components/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
        <Logo />
        <main id="main" className="flex flex-1 items-center py-10">
          <div className="animate-rise mx-auto w-full max-w-[400px]">{children}</div>
        </main>
      </div>
      <aside className="relative hidden overflow-hidden bg-ink lg:block" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_70%_30%,#1a46a3_0%,transparent_70%),radial-gradient(50%_50%_at_20%_90%,#0b6e68_0%,transparent_70%)]" />
        <div className="relative flex h-full flex-col justify-end p-16 text-white">
          <div className="max-w-md space-y-3">
            {[["Open", "Provincial academic grant", "Deadline tracked"], ["Opens soon", "National science scholarship", "Reminder set"], ["Closing soon", "City educational assistance", "Documents checklist"]].map(([s, t, d], i) => (
              <div key={t} className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.06] px-5 py-4" style={{ transform: `translateX(${i * 24}px)` }}>
                <div><p className="text-xs font-semibold text-teal-100">{s}</p><p className="mt-0.5 font-display text-lg font-semibold">{t}</p></div>
                <p className="text-sm text-white/60">{d}</p>
              </div>
            ))}
          </div>
          <p className="mt-12 max-w-md font-display text-3xl leading-tight font-semibold">One profile. Every scholarship checked against it.</p>
        </div>
      </aside>
    </div>
  );
}
