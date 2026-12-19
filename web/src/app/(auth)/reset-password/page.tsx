"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, ButtonLink, ErrorNote, Field, Input } from "@/components/ui";
import { ApiError, api, linkToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function ResetPasswordPage() {
  const { refresh } = useAuth();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [fe, setFe] = useState<{ password?: string; again?: string }>({});
  const [err, setErr] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const bad = { password: password.length < 8 ? "Use at least 8 characters." : undefined, again: again !== password ? "The two passwords don't match." : undefined };
    setFe(bad);
    if (bad.password || bad.again) return;
    setBusy(true);
    setErr(null);
    try {
      await api("/auth/reset-password", { method: "POST", body: { token: linkToken(), password } });
      setDone(true);
      refresh();  // every old session just ended, this browser's included
    } catch (x) { if ((x as ApiError).fields?.password) setFe({ password: (x as ApiError).fields!.password }); else setErr(x as Error); }
    finally { setBusy(false); }
  }
  return (
    <>
      <p className="eyebrow text-brand-700">Reset password</p>
      <h1 className="mt-3 text-[34px] leading-[1.08] md:text-[40px]">{done ? "Password changed." : "Choose a new password."}</h1>
      <p role="status" className="mt-3 mb-8 border-b border-line pb-6 text-ink-2">{done ? "You were signed out everywhere. Sign in with your new password." : "This signs you out on every device."}</p>
      {done ? <ButtonLink href="/login" size="lg" className="w-full">Sign in</ButtonLink> : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <ErrorNote error={err} />
          <Field label="New password" error={fe.password} hint="At least 8 characters. A short sentence works well.">{(id) => <Input id={id} type="password" autoComplete="new-password" required value={password} aria-invalid={!!fe.password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <Field label="Repeat the new password" error={fe.again}>{(id) => <Input id={id} type="password" autoComplete="new-password" required value={again} aria-invalid={!!fe.again} onChange={(e) => setAgain(e.target.value)} />}</Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>Change password</Button>
        </form>
      )}
      {!done && <p className="mt-6 text-sm text-muted">Link expired? <Link href="/forgot-password" className="font-semibold text-brand-700 hover:underline">Get a new one</Link></p>}
    </>
  );
}
