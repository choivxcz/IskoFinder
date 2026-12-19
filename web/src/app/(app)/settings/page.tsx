"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, Lock, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { FinancialFields, LocationFields, SchoolFields, financialBody, profileBody, toFinancial, toForm, type FinancialForm, type ProfileForm } from "@/components/profile";
import { Button, ErrorNote, Field, Input, Select, Skeleton, Toggle } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ApiError, api, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import type { Profile } from "@/lib/types";

type Prefs = { notify_new_match: boolean; notify_deadlines: boolean; notify_status_changes: boolean; notify_nearby: boolean; channel_email: boolean; channel_push: boolean; deadline_reminder_days: number; pushDevices: number };

const PARTS = [["profile", "Profile"], ["financial", "Financial details"], ["notifications", "Notifications"], ["data", "Your data"]];

export default function SettingsPage() {
  const { data: p, error, reload, setData } = useApi<Profile>("/me/profile");
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  return (
    <div>
      <PageHeader kicker="Your account" title="Profile & settings" sub="Changes to your profile re-check every match straight away." />
      <nav aria-label="Settings sections" className="scrollbar-none -mx-4 -mt-2 mb-8 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        {PARTS.map(([k, l]) => <a key={k} href={`#${k}`} className="shrink-0 rounded-md px-3 py-1.5 text-[13.5px] font-medium pointer-coarse:py-3 text-ink-2 hover:bg-wash hover:text-ink">{l}</a>)}
      </nav>
      {!p ? <Skeleton className="h-96" /> : <div>
        <ProfileCard p={p} onSaved={setData} />
        <FinancialCard p={p} onSaved={setData} />
        <PrefsCard />
        <DataCard email={p.email} />
      </div>}
    </div>
  );
}

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid scroll-mt-24 gap-6 border-t border-line py-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-12">
      <div>
        <h2 id={`${id}-h`} className="text-[20px] leading-tight">{title}</h2>
        {sub && <p className="mt-2 text-[14px] leading-relaxed text-muted">{sub}</p>}
      </div>
      <div className="max-w-[640px]">{children}</div>
    </section>
  );
}

function ProfileCard({ p, onSaved }: { p: Profile; onSaved: (p: Profile) => void }) {
  const toast = useToast();
  const [f, setF] = useState<ProfileForm>(toForm(p));
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<ProfileForm>) => setF((o) => ({ ...o, ...x }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { onSaved(await api<Profile>("/me/profile", { method: "PUT", body: profileBody(f) })); toast("Profile saved. Matches updated."); }
    catch (e) { setErr(e as ApiError); } finally { setBusy(false); }
  }
  const fe = err?.fields ?? {};
  return (
    <Section id="profile" title="Profile" sub="Your location, school and grades decide which rules you meet. Birth date is used for age limits only.">
      <form onSubmit={save} className="space-y-8">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" error={fe.full_name} className="sm:col-span-2">{(id) => <Input id={id} value={f.full_name} onChange={(e) => set({ full_name: e.target.value })} />}</Field>
          <Field label="Birth date" error={fe.birth_date} hint="Used for age limits.">{(id) => <Input id={id} type="date" value={f.birth_date} onChange={(e) => set({ birth_date: e.target.value })} />}</Field>
          <Field label="Citizenship" error={fe.citizenship}>{(id) => (
            <Select id={id} value={f.citizenship} onChange={(e) => set({ citizenship: e.target.value })}><option>Filipino</option><option>Dual citizen</option><option>Other</option></Select>)}
          </Field>
        </div>
        <LocationFields f={f} set={set} err={fe} />
        <SchoolFields f={f} set={set} err={fe} />
        {err && !err.fields && <ErrorNote error={err} />}
        <Button type="submit" loading={busy}>Save profile</Button>
      </form>
    </Section>
  );
}

function FinancialCard({ p, onSaved }: { p: Profile; onSaved: (p: Profile) => void }) {
  const toast = useToast();
  const [f, setF] = useState<FinancialForm>(toFinancial(p));
  const [busy, setBusy] = useState(false);
  const consented = !!p.sensitiveConsentAt;
  const [open, setOpen] = useState(consented);
  async function save() {
    setBusy(true);
    try { await api("/me/financial", { method: "PUT", body: financialBody(f) }); onSaved(await api<Profile>("/me/profile")); toast("Saved and encrypted"); }
    catch (e) { toast((e as ApiError).message, "error"); } finally { setBusy(false); }
  }
  async function withdraw() {
    if (!confirm("Delete your financial details and withdraw consent? Needs-based matches will show as “needs more info”.")) return;
    setBusy(true);
    try { await api("/me/financial", { method: "DELETE" }); onSaved(await api<Profile>("/me/profile")); setF(toFinancial(undefined)); setOpen(false); toast("Financial details deleted"); }
    catch (e) { toast((e as ApiError).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Section id="financial" title="Financial details" sub="Optional. Stored encrypted and used only to check income limits and special categories. Never shared with providers or sent to the assistant.">
      {consented && <p className="mb-5 flex items-center gap-2 text-sm text-ok"><Lock className="size-4" />Consent given {fmtDate(p.sensitiveConsentAt)}</p>}
      {!open ? <Button variant="secondary" onClick={() => setOpen(true)}>Add financial details</Button> : <>
        {!consented && <p className="mb-5 border-l-2 border-brand-200 pl-4 text-sm leading-relaxed text-ink-2">Saving this means you agree to let IskoFinder process it for matching. It is never shared with providers or sent to the AI assistant.</p>}
        <FinancialFields f={f} set={(x) => setF((o) => ({ ...o, ...x }))} />
        <div className="mt-6 flex flex-wrap gap-2">
          <Button loading={busy} onClick={save}>{consented ? "Save changes" : "Agree and save"}</Button>
          {consented && <Button variant="danger" disabled={busy} onClick={withdraw}>Delete and withdraw consent</Button>}
        </div>
      </>}
    </Section>
  );
}

function PrefsCard() {
  const toast = useToast();
  const { data, setData } = useApi<Prefs>("/me/preferences");
  async function put(patch: Partial<Prefs>) {
    if (!data) return;
    const prev = data;
    setData({ ...data, ...patch });
    try { setData(await api<Prefs>("/me/preferences", { method: "PUT", body: patch })); }
    catch (e) { setData(prev); toast((e as ApiError).message, "error"); }
  }
  if (!data) return <Skeleton className="h-64" />;
  return (
    <Section id="notifications" title="Notifications" sub="Choose what reaches you, and how early deadline reminders come.">
      <div className="divide-y divide-line">
        <Toggle label="New matches" description="A scholarship you qualify for is found." checked={data.notify_new_match} onChange={(v) => put({ notify_new_match: v })} />
        <Toggle label="Nearby scholarships" description="New programs for your town or province, even partial matches." checked={data.notify_nearby} onChange={(v) => put({ notify_nearby: v })} />
        <Toggle label="Deadline reminders" description="For scholarships you saved or are tracking." checked={data.notify_deadlines} onChange={(v) => put({ notify_deadlines: v })} />
        <Toggle label="Status changes" description="Opens, closes, or requirements change." checked={data.notify_status_changes} onChange={(v) => put({ notify_status_changes: v })} />
        <Toggle label="Email" description="Also send these by email." checked={data.channel_email} onChange={(v) => put({ channel_email: v })} />
        <Toggle label="Phone push" description={data.pushDevices ? `${data.pushDevices} device${data.pushDevices > 1 ? "s" : ""} connected.` : "Install the mobile app to connect a phone."} checked={data.channel_push} onChange={(v) => put({ channel_push: v })} />
      </div>
      <Field label="Remind me this many days before a deadline" className="mt-4 max-w-xs">{(id) => (
        <Select id={id} value={data.deadline_reminder_days} onChange={(e) => put({ deadline_reminder_days: Number(e.target.value) })}>
          {[3, 5, 7, 14, 30].map((d) => <option key={d} value={d}>{d} days</option>)}
        </Select>)}
      </Field>
    </Section>
  );
}

function DataCard({ email }: { email: string }) {
  const { logout } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  async function exportData() {
    const d = await api("/me/export").catch((e) => { toast(e.message, "error"); return null; });
    if (!d) return;
    const u = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    setUrl(u);
    Object.assign(document.createElement("a"), { href: u, download: "iskofinder-my-data.json" }).click();
  }
  async function del() {
    setBusy(true);
    try { await api("/me", { method: "DELETE" }); await logout(); router.replace("/?deleted=1"); }
    catch (e) { toast((e as ApiError).message, "error"); setBusy(false); }
  }
  return (
    <Section id="data" title="Your data" sub="Your rights under the Data Privacy Act of 2012: get a copy of everything, or delete it.">
      <Button variant="secondary" onClick={exportData}><Download className="size-4" />Download my data</Button>
      <div className="mt-8 rounded-xl border border-bad-line bg-bad-bg/40 p-5">
        <p className="font-semibold text-bad">Delete account</p>
        <p className="mt-1 text-sm text-muted">Removes your profile, financial details, saved scholarships, applications and notifications. This can&rsquo;t be undone.</p>
        <Field label={`Type ${email} to confirm`} className="mt-4">{(id) => <Input id={id} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />}</Field>
        <Button variant="danger" className="mt-3" loading={busy} disabled={confirmText.trim().toLowerCase() !== email.toLowerCase()} onClick={del}><Trash2 className="size-4" />Delete my account</Button>
      </div>
    </Section>
  );
}
