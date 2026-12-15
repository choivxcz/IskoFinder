"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Lock } from "lucide-react";
import Counter from "@/components/Counter/Counter";
import { Logo } from "@/components/Logo";
import { FinancialFields, LocationFields, SchoolFields, financialBody, profileBody, toFinancial, toForm, type FinancialForm, type ProfileForm } from "@/components/profile";
import { ScholarshipRow } from "@/components/scholarship";
import { Button, ButtonLink, ErrorNote, Field, Input, Select } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { gsap, useGSAP } from "@/lib/motion";
import type { Card, Profile } from "@/lib/types";

const STEPS: [string, string][] = [
  ["About you", "Age limits and citizenship rules are common. Your birth date is used for nothing else."],
  ["Where you live", "Many programs are only for one region, province, town or barangay. This decides which ones you see."],
  ["What you study", "Level, course, year and grades decide most academic scholarships."],
  ["Financial details", "Optional and encrypted. Without it, income-based programs show as “needs more info” instead of a guess."],
];
const LAST = STEPS.length; // the matches screen
type Dash = { headline: { total: number; qualified: number; open: number }; recommended: Card[] };

export default function Onboarding() {
  const { user, ready, refresh } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [f, setF] = useState<ProfileForm>(toForm(undefined));
  const [fin, setFin] = useState<FinancialForm>(toFinancial(undefined));
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [dash, setDash] = useState<Dash | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ready && !user) router.replace("/login?next=/onboarding");
    if (user) api<Profile>("/me/profile").then((p) => { setF(toForm(p)); setFin(toFinancial(p)); setConsent(!!p.sensitiveConsentAt); }).catch(() => {});
  }, [ready, user, router]);

  // Each step slides in from the direction of travel.
  const dir = useRef(1);
  useGSAP(() => {
    const el = panel.current;
    if (!el) return; // not mounted until auth resolves
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(el.children, { opacity: 0, x: 24 * dir.current, duration: 0.5, ease: "power3.out", stagger: 0.05 });
    });
  }, { scope: panel, dependencies: [step, !!user] });

  const go = (n: number) => { dir.current = n > step ? 1 : -1; setErr(null); setStep(n); window.scrollTo({ top: 0 }); };
  const set = (p: Partial<ProfileForm>) => setF((x) => ({ ...x, ...p }));

  async function saveProfile(next: number) {
    if (step === 0 && f.full_name.trim().length < 2) return setErr(new ApiError(0, "Enter your full name."));
    if (step === 1 && !f.province) return setErr(new ApiError(0, "Pick your province so we can check location rules."));
    if (step === 2 && !f.education_level) return setErr(new ApiError(0, "Choose your education level."));
    setBusy(true);
    try {
      await api("/me/profile", { method: "PUT", body: profileBody(f) });
      go(next);
    } catch (e) { setErr(e as ApiError); } finally { setBusy(false); }
  }

  async function finish(withFinancial: boolean) {
    setBusy(true);
    try {
      if (withFinancial) await api("/me/financial", { method: "PUT", body: financialBody(fin) });
      const d = await api<Dash>("/me/dashboard");
      await refresh();
      setDash(d);
      go(LAST);
    } catch (e) { setErr(e as ApiError); } finally { setBusy(false); }
  }

  if (!user) return null;
  const fe = err?.fields ?? {};
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[340px_1fr]">
      <aside className="border-b border-line bg-wash/60 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex h-16 items-center justify-between px-6"><Logo href="/dashboard" />{step < LAST && <span className="font-mono text-[12px] text-muted lg:hidden">{step + 1} / {LAST}</span>}</div>
        <div className="h-1 bg-line lg:hidden" aria-hidden><div className="h-full bg-brand-700 transition-[width] duration-500 ease-[var(--ease-out)]" style={{ width: `${(Math.min(step, LAST) / LAST) * 100}%` }} /></div>
        <ol className="hidden px-6 pt-10 lg:block" aria-label="Steps">
          {STEPS.map(([name, why], i) => {
            const done = step > i, on = step === i;
            return (
              <li key={name} className="relative grid grid-cols-[24px_1fr] gap-3 pb-7 last:pb-0">
                {i < STEPS.length - 1 && <span aria-hidden className={`absolute top-7 bottom-1 left-[11px] w-px ${done ? "bg-brand-700" : "bg-line-2"}`} />}
                <span className={`relative grid size-6 place-items-center rounded-full border font-mono text-[11px] transition-colors ${done ? "border-brand-700 bg-brand-700 text-canvas" : on ? "border-brand-700 bg-surface text-brand-700" : "border-line-2 bg-surface text-muted"}`}>
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <div>
                  <p className={`text-[14.5px] ${on ? "font-semibold text-ink" : done ? "text-ink" : "text-muted"}`} aria-current={on ? "step" : undefined}>{name}</p>
                  {on && <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{why}</p>}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="mt-auto hidden px-6 pb-6 text-[12.5px] leading-relaxed text-muted lg:block"><Lock className="mr-1 inline size-3.5" />Your profile is used only for matching. Export or delete it any time.</p>
      </aside>

      <div className="mx-auto w-full max-w-[680px] px-5 pt-10 pb-16 md:px-8 lg:pt-20">
        <div ref={panel} key={step}>
          {step < LAST && <>
            <p className="eyebrow text-brand-700">Step {step + 1} of {LAST}{step === 3 && " · optional"}</p>
            <h1 className="mt-3 text-[32px] leading-[1.08] md:text-[42px]">{STEPS[step][0]}</h1>
            <p className="mt-3 mb-9 max-w-[52ch] text-[15px] leading-relaxed text-ink-2 lg:hidden">{STEPS[step][1]}</p>
            <div className="hidden h-9 lg:block" />
          </>}
          {step === 0 && <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Full name" error={fe.full_name} className="sm:col-span-2">{(id) => <Input id={id} value={f.full_name} onChange={(e) => set({ full_name: e.target.value })} autoComplete="name" />}</Field>
            <Field label="Birth date" error={fe.birth_date} hint="Optional. Checks age limits.">{(id) => <Input id={id} type="date" value={f.birth_date} onChange={(e) => set({ birth_date: e.target.value })} />}</Field>
            <Field label="Citizenship" error={fe.citizenship}>{(id) => (
              <Select id={id} value={f.citizenship} onChange={(e) => set({ citizenship: e.target.value })}><option>Filipino</option><option>Dual citizen</option><option>Other</option></Select>)}
            </Field>
          </div>}
          {step === 1 && <LocationFields f={f} set={set} err={err?.fields} />}
          {step === 2 && <SchoolFields f={f} set={set} err={err?.fields} />}
          {step === 3 && <>
            <label className="mb-6 flex cursor-pointer gap-3 rounded-xl border border-line bg-surface p-4">
              <input type="checkbox" className="mt-1 size-4 accent-brand-700" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span className="text-[15px]">
                <span className="flex items-center gap-1.5 font-semibold"><Lock className="size-4 text-brand-700" />I agree to let IskolarFinder use this to match me</span>
                <span className="mt-1 block text-sm text-muted">Stored encrypted, never shown to providers or sent to the AI assistant. You can delete it any time in Settings.</span>
              </span>
            </label>
            <fieldset disabled={!consent} className={`transition-opacity ${consent ? "" : "opacity-45"}`}>
              <FinancialFields f={fin} set={(p) => setFin((x) => ({ ...x, ...p }))} />
            </fieldset>
          </>}
          {step === LAST && dash && <Reveal dash={dash} />}
        </div>

        {step < LAST && <>
          {err && !err.fields && <div className="mt-6"><ErrorNote error={err} /></div>}
          <div className="mt-10 flex items-center justify-between border-t border-line pt-6">
            {step > 0 ? <Button variant="ghost" onClick={() => go(step - 1)}><ArrowLeft className="size-4" />Back</Button> : <span />}
            {step < 3 && <Button size="lg" loading={busy} onClick={() => saveProfile(step + 1)}>Continue<ArrowRight className="size-4" /></Button>}
            {step === 3 && <div className="flex gap-2">
              <Button variant="secondary" size="lg" disabled={busy} onClick={() => finish(false)}>Skip</Button>
              <Button size="lg" loading={busy} disabled={!consent} onClick={() => finish(true)}>Show my matches<ArrowRight className="size-4" /></Button>
            </div>}
          </div>
        </>}
      </div>
    </div>
  );
}

function Reveal({ dash }: { dash: Dash }) {
  const { qualified, total } = dash.headline;
  const top = dash.recommended.slice(0, 3);
  return (
    <div>
      <p className="eyebrow text-ok">Profile saved</p>
      <h1 className="mt-3 flex flex-wrap items-baseline gap-x-3 text-[30px] leading-[1.1] md:text-[40px]">
        <Counter value={qualified} fontSize="1em" fontWeight={700} textColor="var(--color-brand-700)" padding={0} gap={0} />
        <span>{qualified === 1 ? "scholarship fits" : "scholarships fit"} your profile</span>
      </h1>
      <p className="mt-3 max-w-xl text-muted">
        Out of {total} we&rsquo;re tracking. &ldquo;Fits&rdquo; means you meet every rule we could check; some still need you to confirm details with the provider.
      </p>
      {top.length > 0 && <ul className="mt-8 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{top.map((s) => <ScholarshipRow key={s.id} s={s} />)}</ul>}
      <div className="mt-10 flex flex-wrap gap-3">
        <ButtonLink href="/dashboard" size="lg">Open my dashboard<ArrowRight className="size-4" /></ButtonLink>
        <ButtonLink href="/scholarships" variant="secondary" size="lg">Browse everything</ButtonLink>
      </div>
    </div>
  );
}
