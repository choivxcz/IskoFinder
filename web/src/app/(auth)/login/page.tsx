"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import type { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

function LoginForm() {
  const { login, finishLogin } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<{ message: string } | null>(null);
  const [fe, setFe] = useState<{ email?: string; password?: string; code?: string }>({});
  const [busy, setBusy] = useState(false);
  function go(u: User) {
    const safeNext = next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : null;
    router.push(safeNext ?? (u.role === "STUDENT" ? (u.hasProfile ? "/dashboard" : "/onboarding") : "/admin"));
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const bad = { email: /^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : "Enter the email you registered with.", password: password ? undefined : "Enter your password." };
    setFe(bad);
    if (bad.email || bad.password) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await login(email, password);
      if ("mfaToken" in r) { setMfaToken(r.mfaToken); setBusy(false); } else go(r);
    } catch (e) {
      setErr(e as Error);
      setBusy(false);
    }
  }
  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim().length < 6) { setFe({ code: "Enter the 6-digit code from your authenticator app." }); return; }
    setFe({});
    setBusy(true);
    setErr(null);
    try {
      go(await finishLogin(mfaToken!, code));
    } catch (e) {
      // an expired sign-in starts over from the password
      if ((e as ApiError).message.startsWith("Your sign-in expired")) { setMfaToken(null); setCode(""); }
      setErr(e as Error);
      setBusy(false);
    }
  }
  if (mfaToken) return (
    <form onSubmit={submitCode} className="space-y-5" noValidate>
      <ErrorNote error={err} />
      <p className="text-ink-2">Open your authenticator app and enter the 6-digit code for IskoFinder. Lost your phone? Enter one of your backup codes.</p>
      <Field label="Code" error={fe.code}>{(id) => <Input id={id} inputMode="text" autoComplete="one-time-code" autoFocus required value={code} aria-invalid={!!fe.code} onChange={(e) => setCode(e.target.value)} className="font-mono tracking-[0.2em]" />}</Field>
      <Button type="submit" size="lg" className="w-full" loading={busy}>Verify and sign in</Button>
      <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => { setMfaToken(null); setCode(""); setErr(null); }}>Use a different account</button>
    </form>
  );
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <ErrorNote error={err} />
      <Field label="Email" error={fe.email}>{(id) => <Input id={id} type="email" autoComplete="email" required value={email} aria-invalid={!!fe.email} onChange={(e) => setEmail(e.target.value)} />}</Field>
      <Field label="Password" error={fe.password}>{(id) => <Input id={id} type="password" autoComplete="current-password" required value={password} aria-invalid={!!fe.password} onChange={(e) => setPassword(e.target.value)} />}</Field>
      <p className="text-right text-sm"><Link href="/forgot-password" className="font-semibold text-brand-700 hover:underline">Forgot password?</Link></p>
      <Button type="submit" size="lg" className="w-full" loading={busy}>Sign in</Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <>
      <p className="eyebrow text-brand-700">Sign in</p>
      <h1 className="mt-3 text-[34px] leading-[1.08] md:text-[40px]">Welcome <em className="text-brand-700">back</em>.</h1>
      <p className="mt-3 mb-8 border-b border-line pb-6 text-ink-2">Sign in to see your matches and deadlines.</p>
      <Suspense><LoginForm /></Suspense>
      <p className="mt-6 text-sm text-muted">New here? <Link href="/register" className="font-semibold text-brand-700 hover:underline">Create a profile</Link></p>
    </>
  );
}
