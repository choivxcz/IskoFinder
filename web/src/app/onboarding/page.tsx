"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import Counter from "@/components/Counter/Counter";
import { Logo } from "@/components/Logo";
import { FinancialFields, LocationFields, SchoolFields, financialBody, profileBody, toFinancial, toForm, type FinancialForm, type ProfileForm } from "@/components/profile";
import { ScholarshipCard } from "@/components/scholarship";
import { Button, ButtonLink, ErrorNote } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { gsap, useGSAP } from "@/lib/motion";
import type { Card, Profile } from "@/lib/types";

const STEPS = ["Where you live", "What you study", "Financial details", "Your matches"];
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
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(panel.current!.children, { opacity: 0, x: 24 * dir.current, duration: 0.5, ease: "power3.out", stagger: 0.05 });
    });
  }, { scope: panel, dependencies: [step] });

  const go = (n: number) => { dir.current = n > step ? 1 : -1; setErr(null); setStep(n); window.scrollTo({ top: 0 }); };
  const set = (p: Partial<ProfileForm>) => setF((x) => ({ ...x, ...p }));

  async function saveProfile(next: number) {
    if (step === 0 && !f.province) return setErr(new ApiError(0, "Pick your province so we can check location rules."));
    if (step === 1 && !f.education_level) return setErr(new ApiError(0, "Choose your education level."));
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
      go(3);
    } catch (e) { setErr(e as ApiError); } finally { setBusy(false); }
  }

  if (!user) return null;
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
        <Logo href="/dashboard" />
        {step < 3 && <span className="text-sm text-muted">Step {step + 1} of 3</span>}
      </header>
      <div className="mx-auto max-w-3xl px-5 pb-16">
        <div className="mb-10 grid grid-cols-3 gap-1.5" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500 ease-[var(--ease-out-quint)]" style={{ width: step > i ? "100%" : step === i ? "40%" : "0%" }} />
            </div>
          ))}
        </div>

        <div ref={panel} key={step}>
          {step === 0 && <>
            <h1 className="text-[30px] font-bold md:text-[38px]">{STEPS[0]}</h1>
            <p className="mt-2 mb-8 text-muted">Many scholarships are limited to a province, city or region. This is how we check those rules for you.</p>
            <LocationFields f={f} set={set} err={err?.fields} />
          </>}
          {step === 1 && <>
            <h1 className="text-[30px] font-bold md:text-[38px]">{STEPS[1]}</h1>
            <p className="mt-2 mb-8 text-muted">Course, year level and grades decide most academic scholarships.</p>
            <SchoolFields f={f} set={set} err={err?.fields} />
          </>}
          {step === 2 && <>
            <h1 className="text-[30px] font-bold md:text-[38px]">{STEPS[2]} <span className="text-muted">(optional)</span></h1>
            <p className="mt-2 mb-6 text-muted">Needs-based programs set an income limit. Without this, we&rsquo;ll mark them as &ldquo;needs more info&rdquo; instead of guessing.</p>
            <label className="mb-6 flex cursor-pointer gap-3 rounded-2xl border border-line bg-white p-4">
              <input type="checkbox" className="mt-1 size-4 accent-teal-600" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span className="text-[15px]">
                <span className="flex items-center gap-1.5 font-semibold"><Lock className="size-4 text-teal-600" />I agree to let IskolarFinder use this to match me</span>
                <span className="mt-1 block text-sm text-muted">Stored encrypted, never shown to providers or sent to the AI assistant. You can delete it any time in Settings.</span>
              </span>
            </label>
            <fieldset disabled={!consent} className={`transition-opacity ${consent ? "" : "opacity-45"}`}>
              <FinancialFields f={fin} set={(p) => setFin((x) => ({ ...x, ...p }))} />
            </fieldset>
          </>}
          {step === 3 && dash && <Reveal dash={dash} />}
        </div>

        {step < 3 && <>
          {err && !err.fields && <div className="mt-6"><ErrorNote error={err} /></div>}
          <div className="mt-10 flex items-center justify-between">
            {step > 0 ? <Button variant="ghost" onClick={() => go(step - 1)}><ArrowLeft className="size-4" />Back</Button> : <span />}
            {step < 2 && <Button size="lg" loading={busy} onClick={() => saveProfile(step + 1)}>Continue<ArrowRight className="size-4" /></Button>}
            {step === 2 && <div className="flex gap-2">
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
      <p className="text-sm font-semibold tracking-wide text-teal-700 uppercase">Profile saved</p>
      <h1 className="mt-3 flex flex-wrap items-baseline gap-x-3 text-[34px] leading-tight font-bold md:text-[46px]">
        <Counter value={qualified} fontSize="1em" fontWeight={700} textColor="var(--color-brand-700)" padding={0} gap={0} />
        <span>{qualified === 1 ? "scholarship fits" : "scholarships fit"} your profile</span>
      </h1>
      <p className="mt-3 max-w-xl text-muted">
        Out of {total} we&rsquo;re tracking. &ldquo;Fits&rdquo; means you meet every rule we could check; some still need you to confirm details with the provider.
      </p>
      {top.length > 0 && <div className="mt-8 grid gap-4">{top.map((s) => <ScholarshipCard key={s.id} s={s} />)}</div>}
      <div className="mt-10 flex flex-wrap gap-3">
        <ButtonLink href="/dashboard" size="lg">Open my dashboard<ArrowRight className="size-4" /></ButtonLink>
        <ButtonLink href="/scholarships" variant="secondary" size="lg">Browse everything</ButtonLink>
      </div>
    </div>
  );
}
