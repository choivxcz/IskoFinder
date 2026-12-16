"use client";
import { QRCodeSVG } from "qrcode.react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

export default function TwoFactorSetup() {
  const { user, ready, signedIn } = useAuth();
  const router = useRouter();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [done, setDone] = useState<{ user: User; backupCodes: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState<string>();
  const [err, setErr] = useState<{ message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const started = useRef(false);
  const staff = user && user.role !== "STUDENT";

  useEffect(() => {
    if (!ready || done) return;
    if (!user) router.replace("/login?next=/two-factor");
    else if (!staff) router.replace("/dashboard");
    else if (user.twoFactor) router.replace("/admin");
    else if (!started.current) {
      started.current = true;  // one secret per visit: two requests would leave the QR and the server disagreeing
      api<{ secret: string; uri: string }>("/auth/2fa/setup", { method: "POST" }).then(setSetup, setErr);
    }
  }, [ready, user, staff, done, router]);

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) { setCodeErr("Enter the 6-digit code your app shows now."); return; }
    setCodeErr(undefined);
    setBusy(true);
    setErr(null);
    try {
      setDone(await api<{ user: User; backupCodes: string[] }>("/auth/2fa/enable", { method: "POST", body: { code: code.trim() } }));
    } catch (e) {
      setErr(e as Error);
    } finally {
      setBusy(false);
    }
  }

  if (done) return (
    <>
      <p className="eyebrow text-brand-700">Two-step sign-in is on</p>
      <h1 className="mt-3 text-[34px] leading-[1.08] md:text-[40px]">Save your <em className="text-brand-700">backup codes</em>.</h1>
      <p className="mt-3 mb-6 text-ink-2">If you lose your phone, each code signs you in once. Keep them somewhere safe, away from this computer. They won&apos;t be shown again.</p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-line bg-surface p-5 font-mono text-[15px]" aria-label="Backup codes">
        {done.backupCodes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="mt-4 flex gap-3">
        <Button variant="secondary" onClick={() => navigator.clipboard.writeText(done.backupCodes.join("\n"))}>Copy codes</Button>
        <Button variant="secondary" onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([`IskolarFinder backup codes for ${done.user.email}\n\n${done.backupCodes.join("\n")}\n`], { type: "text/plain" }));
          a.download = "iskolarfinder-backup-codes.txt";
          a.click();
          URL.revokeObjectURL(a.href);
        }}>Download</Button>
      </div>
      <label className="mt-6 flex items-center gap-3 text-[15px]">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="size-4 accent-brand-700" />
        I saved my backup codes
      </label>
      <Button size="lg" className="mt-5 w-full" disabled={!saved} onClick={() => { signedIn(done.user); router.push("/admin"); }}>Go to the staff console</Button>
    </>
  );

  return (
    <>
      <p className="eyebrow text-brand-700">Staff account</p>
      <h1 className="mt-3 text-[34px] leading-[1.08] md:text-[40px]">Turn on <em className="text-brand-700">two-step sign-in</em>.</h1>
      <p className="mt-3 mb-6 border-b border-line pb-6 text-ink-2">Staff accounts can change what students see, so they need a code from your phone as well as your password.</p>
      <ErrorNote error={err} />
      <ol className="space-y-6">
        <li>
          <p className="font-semibold">1. Scan this with an authenticator app</p>
          <p className="mt-1 text-sm text-muted">Google Authenticator, Microsoft Authenticator or similar.</p>
          <div className="mt-4 inline-block rounded-lg border border-line bg-white p-3">
            {setup ? <QRCodeSVG value={setup.uri} size={176} marginSize={2} title="QR code for your authenticator app" />
              : <div className="size-[176px] animate-pulse rounded bg-line" aria-label="Loading QR code" />}
          </div>
          {setup && (
            <p className="mt-3 text-sm text-muted">Can&apos;t scan? Enter this key instead:{" "}
              <code className="font-mono text-[13px] break-all text-ink select-all">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code>
            </p>
          )}
        </li>
        <li>
          <form onSubmit={enable} className="space-y-4" noValidate>
            <p className="font-semibold">2. Enter the code it shows</p>
            <Field label="6-digit code" error={codeErr}>{(id) => <Input id={id} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} aria-invalid={!!codeErr} onChange={(e) => setCode(e.target.value)} className="font-mono tracking-[0.2em]" />}</Field>
            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!setup}>Turn on two-step sign-in</Button>
          </form>
        </li>
      </ol>
    </>
  );
}
