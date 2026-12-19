"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [bad, setBad] = useState(false);
  const [err, setErr] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok = /^\S+@\S+\.\S+$/.test(email.trim());
    setBad(!ok);
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try { await api("/auth/forgot-password", { method: "POST", body: { email: email.trim() } }); setSent(true); }
    catch (x) { setErr(x as Error); }
    finally { setBusy(false); }
  }
  return (
    <>
      <p className="eyebrow text-brand-700">Forgot password</p>
      <h1 className="mt-3 text-[34px] leading-[1.08] md:text-[40px]">{sent ? "Check your email." : "Reset your password."}</h1>
      {sent ? (
        <p role="status" className="mt-3 border-b border-line pb-6 text-ink-2">If <strong className="font-semibold break-words text-ink">{email.trim()}</strong> has an account, we sent a link to set a new password. It works for 30 minutes. If you don&rsquo;t see it, check your spam folder.</p>
      ) : <>
        <p className="mt-3 mb-8 border-b border-line pb-6 text-ink-2">Enter the email you registered with and we&rsquo;ll send you a link to set a new one.</p>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <ErrorNote error={err} />
          <Field label="Email" error={bad ? "Enter the email you registered with." : undefined}>{(id) => <Input id={id} type="email" autoComplete="email" required value={email} aria-invalid={bad} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      </>}
      <p className="mt-6 text-sm text-muted"><Link href="/login" className="font-semibold text-brand-700 hover:underline">Back to sign in</Link></p>
    </>
  );
}
