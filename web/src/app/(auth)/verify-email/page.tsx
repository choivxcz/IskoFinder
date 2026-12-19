"use client";
import { useState } from "react";
import { Button, ButtonLink, ErrorNote } from "@/components/ui";
import { api, linkToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** A button, not an automatic request: mail scanners open links, and only the owner should confirm the address. */
export default function VerifyEmailPage() {
  const { user, refresh } = useAuth();
  const [err, setErr] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function confirm() {
    setBusy(true);
    setErr(null);
    try { await api("/auth/verify-email", { method: "POST", body: { token: linkToken() } }); setDone(true); refresh(); }
    catch (x) { setErr(x as Error); }
    finally { setBusy(false); }
  }
  return (
    <>
      <p className="eyebrow text-brand-700">Confirm email</p>
      <h1 className="mt-3 text-[34px] leading-[1.08] md:text-[40px]">{done ? "Email confirmed." : "Is this your email?"}</h1>
      <p role="status" className="mt-3 mb-8 border-b border-line pb-6 text-ink-2">{done ? "You can now get deadline reminders by email if you switch them on in settings." : "Confirm that you created this IskoFinder account. If you didn't, close this page."}</p>
      <div className="space-y-5">
        <ErrorNote error={err} />
        {done ? <ButtonLink href={user ? "/dashboard" : "/login"} size="lg" className="w-full">{user ? "Go to dashboard" : "Sign in"}</ButtonLink>
          : <Button size="lg" className="w-full" loading={busy} onClick={confirm}>Confirm my email</Button>}
      </div>
    </>
  );
}
