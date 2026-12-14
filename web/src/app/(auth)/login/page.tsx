"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth";

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<{ message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const u = await login(email, password);
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
      router.push(safeNext ?? (u.role === "STUDENT" ? (u.hasProfile ? "/dashboard" : "/onboarding") : "/admin"));
    } catch (e) {
      setErr(e as Error);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <ErrorNote error={err} />
      <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
      <Field label="Password">{(id) => <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
      <Button type="submit" size="lg" className="w-full" loading={busy}>Sign in</Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <>
      <p className="eyebrow text-muted">Sign in</p>
      <h1 className="mt-2 text-[32px] leading-tight md:text-[36px]">Welcome <em>back</em>.</h1>
      <p className="mt-3 mb-8 border-b border-line pb-6 text-ink-2">Sign in to see your matches and deadlines.</p>
      <Suspense><LoginForm /></Suspense>
      <p className="mt-6 text-sm text-muted">New here? <Link href="/register" className="font-semibold text-brand-700 hover:underline">Create a profile</Link></p>
    </>
  );
}
