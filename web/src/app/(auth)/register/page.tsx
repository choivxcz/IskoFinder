"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const { refresh } = useAuth();
  const router = useRouter();
  const [f, setF] = useState({ full_name: "", email: "", password: "", accept_privacy: false });
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const strength = f.password.length >= 12 ? 3 : f.password.length >= 10 ? 2 : f.password.length >= 8 ? 1 : 0;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/auth/register", { method: "POST", body: f });
      await refresh();
      router.push("/onboarding");
    } catch (e) {
      setErr(e as ApiError);
      setBusy(false);
    }
  }
  const fe = err?.fields ?? {};
  return (
    <>
      <p className="eyebrow text-brand-700">Create profile · free</p>
      <h1 className="mt-3 text-[34px] leading-[1.08] md:text-[40px]">Create your <em className="text-brand-700">profile</em>.</h1>
      <p className="mt-3 mb-8 border-b border-line pb-6 text-ink-2">Free for students. Takes about three minutes.</p>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {err && !err.fields && <ErrorNote error={err} />}
        <Field label="Full name" error={fe.full_name}>{(id) => <Input id={id} autoComplete="name" required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} aria-invalid={!!fe.full_name} />}</Field>
        <Field label="Email" error={fe.email}>{(id) => <Input id={id} type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-invalid={!!fe.email} />}</Field>
        <Field label="Password" error={fe.password} hint="At least 8 characters. A short sentence works well.">
          {(id) => (
            <>
              <Input id={id} type="password" autoComplete="new-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} aria-invalid={!!fe.password} />
              <div className="mt-2 flex items-center gap-3">
                <div className="grid flex-1 grid-cols-3 gap-1.5" aria-hidden>
                  {[1, 2, 3].map((n) => <span key={n} className={`h-1 rounded-full transition-colors duration-300 ${strength >= n ? ["", "bg-warn-fill", "bg-brand-500", "bg-ok-fill"][strength] : "bg-line"}`} />)}
                </div>
                <span className="w-16 text-right font-mono text-[11.5px] text-muted" aria-live="polite">{f.password ? ["Too short", "Fair", "Good", "Strong"][strength] : ""}</span>
              </div>
            </>
          )}
        </Field>
        <label className="flex cursor-pointer gap-3 rounded-lg border border-line bg-surface p-3.5 text-sm text-ink-2">
          <input type="checkbox" className="mt-0.5 size-4 accent-brand-700" checked={f.accept_privacy} onChange={(e) => setF({ ...f, accept_privacy: e.target.checked })} />
          <span>I agree to the <Link href="/terms" target="_blank" className="font-semibold text-brand-700 underline-offset-2 hover:underline">terms of use</Link>, have read the <Link href="/privacy" target="_blank" className="font-semibold text-brand-700 underline-offset-2 hover:underline">privacy notice</Link>, and agree to IskoFinder processing my profile to match me with scholarships.</span>
        </label>
        {fe.accept_privacy && <p className="text-sm text-bad">{fe.accept_privacy}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!f.accept_privacy}>Create account</Button>
      </form>
      <p className="mt-6 text-sm text-muted">Already have an account? <Link href="/login" className="font-semibold text-brand-700 hover:underline">Sign in</Link></p>
    </>
  );
}
