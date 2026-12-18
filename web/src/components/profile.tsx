"use client";
import { useState } from "react";
import { useApi } from "@/lib/api";
import { LEVEL } from "@/lib/format";
import type { Profile, Region } from "@/lib/types";
import { Field, Input, Select } from "./ui";

export type ProfileForm = {
  full_name: string; birth_date: string; citizenship: string; region: string; province: string; municipality: string;
  education_level: string; school: string; course: string; year_level: string; gwa: string;
};
export type FinancialForm = { income: string; members: string; dependents: string; employment: string; categories: string[] };

export const CATEGORIES = [
  { v: "4PS", label: "4Ps beneficiary household" }, { v: "PWD", label: "Person with disability" },
  { v: "IP", label: "Indigenous Peoples member" }, { v: "SOLO_PARENT", label: "Child of a solo parent" },
];

export function toForm(p: Profile | undefined): ProfileForm {
  const s = (v: unknown) => (v == null ? "" : String(v));
  return {
    full_name: s(p?.fullName), birth_date: s(p?.birthDate), citizenship: p?.citizenship ?? "Filipino", region: s(p?.region),
    province: s(p?.province), municipality: s(p?.municipality), education_level: s(p?.educationLevel), school: s(p?.school),
    course: s(p?.course), year_level: s(p?.yearLevel), gwa: s(p?.gwa),
  };
}
export function toFinancial(p: Profile | undefined): FinancialForm {
  const f = p?.financial;
  return { income: f?.monthlyHouseholdIncome?.toString() ?? "", members: f?.householdMembers?.toString() ?? "",
    dependents: f?.dependents?.toString() ?? "", employment: f?.parentEmployment ?? "", categories: f?.specialCategories ?? [] };
}

/** Empty strings become null so the API clears or skips them; numbers are parsed. */
export function profileBody(f: ProfileForm) {
  const n = (v: string) => (v.trim() ? v.trim() : null);
  return {
    full_name: n(f.full_name) ?? undefined, birth_date: n(f.birth_date), citizenship: n(f.citizenship), region: n(f.region),
    province: n(f.province), municipality: n(f.municipality), education_level: n(f.education_level), school: n(f.school),
    course: n(f.course), degree_program: n(f.course), year_level: f.year_level ? Number(f.year_level) : null, gwa: f.gwa ? Number(f.gwa) : null,
  };
}
export function financialBody(f: FinancialForm) {
  const num = (v: string) => (v.trim() ? Number(v) : null);
  return { consent: true, monthly_household_income: num(f.income), household_members: num(f.members), dependents: num(f.dependents),
    parent_employment: f.employment.trim() || null, special_categories: f.categories };
}

type Set<T> = (patch: Partial<T>) => void;
type Errs = Record<string, string>;

const OTHER = "\u0000other";

/** Cities and towns of one province (PSGC). A name the list lacks (a new city, an older spelling) can still be typed. */
export function TownSelect({ id, towns, value, onChange, className, placeholder = "City / town" }:
  { id?: string; towns: string[]; value: string; onChange: (v: string) => void; className?: string; placeholder?: string }) {
  const [typing, setTyping] = useState(false);
  const listed = !value || towns.includes(value);
  if (typing || (!listed && towns.length === 0)) {
    const In = className === undefined ? Input : "input";  // no className: the form's own field style
    return <In id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={60} autoFocus={typing} className={className} />;
  }
  const Sel = className === undefined ? Select : "select";
  return (
    <Sel id={id} value={value} disabled={!towns.length} className={className}
      onChange={(e) => { if (e.target.value === OTHER) { setTyping(true); onChange(""); } else onChange(e.target.value); }}>
      <option value="">{towns.length ? "Any city / town" : "Pick a province first"}</option>
      {!listed && <option value={value}>{value}</option>}
      {towns.map((t) => <option key={t}>{t}</option>)}
      {towns.length > 0 && <option value={OTHER}>Not listed? Type it…</option>}
    </Sel>
  );
}

export function LocationFields({ f, set, err = {} }: { f: ProfileForm; set: Set<ProfileForm>; err?: Errs }) {
  const { data } = useApi<{ regions: Region[]; towns: Record<string, string[]> }>("/reference/geo");
  const regions = data?.regions ?? [];
  const provinces = regions.find((r) => r.code === f.region)?.provinces ?? [];
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Region" error={err.region}>{(id) => (
        <Select id={id} value={f.region} onChange={(e) => set({ region: e.target.value, province: "" })}>
          <option value="">Select region</option>
          {regions.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
        </Select>)}
      </Field>
      <Field label="Province" error={err.province} hint={f.region === "NCR" ? "Metro Manila counts as one province here." : undefined}>{(id) => (
        <Select id={id} value={f.province} disabled={!provinces.length} onChange={(e) => set({ province: e.target.value, municipality: "" })}>
          <option value="">{f.region ? "Select province" : "Pick a region first"}</option>
          {provinces.map((p) => <option key={p}>{p}</option>)}
        </Select>)}
      </Field>
      <Field label="City or municipality" error={err.municipality} hint="Local government scholarships often limit by town." className="sm:col-span-2">
        {(id) => <TownSelect id={id} towns={data?.towns?.[f.province] ?? []} value={f.municipality} onChange={(v) => set({ municipality: v })}
          placeholder="e.g. Santa Cruz" />}
      </Field>
    </div>
  );
}

export function LevelPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Education level" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {Object.entries(LEVEL).map(([k, label]) => (
        <button type="button" key={k} role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={`pressable h-12 rounded-xl border text-[15px] font-semibold transition-colors ${value === k ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line-2 bg-surface text-ink-2 hover:border-ink-2/30"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function SchoolFields({ f, set, err = {} }: { f: ProfileForm; set: Set<ProfileForm>; err?: Errs }) {
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-semibold">Education level</p>
        <LevelPicker value={f.education_level} onChange={(v) => set({ education_level: v })} />
        {err.education_level && <p className="mt-1.5 text-sm text-bad">{err.education_level}</p>}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="School" error={err.school} className="sm:col-span-2">{(id) => <Input id={id} value={f.school} onChange={(e) => set({ school: e.target.value })} placeholder="Where you study or will enrol" />}</Field>
        <Field label={f.education_level === "SENIOR_HIGH" ? "Strand" : "Course or program"} error={err.course} className="sm:col-span-2">
          {(id) => <Input id={id} value={f.course} onChange={(e) => set({ course: e.target.value })} placeholder={f.education_level === "SENIOR_HIGH" ? "e.g. STEM" : "e.g. BS Computer Science"} />}
        </Field>
        <Field label="Year level" error={err.year_level}>{(id) => (
          <Select id={id} value={f.year_level} onChange={(e) => set({ year_level: e.target.value })}>
            <option value="">Incoming / not yet</option>
            {(f.education_level === "SENIOR_HIGH" ? [11, 12] : [1, 2, 3, 4, 5]).map((y) => <option key={y} value={y}>{f.education_level === "SENIOR_HIGH" ? `Grade ${y}` : `Year ${y}`}</option>)}
          </Select>)}
        </Field>
        <Field label="GWA" error={err.gwa} hint="1.00 is highest. Leave blank if you use percentages.">
          {(id) => <Input id={id} inputMode="decimal" value={f.gwa} onChange={(e) => set({ gwa: e.target.value.replace(/[^\d.]/g, "") })} placeholder="e.g. 1.75" />}
        </Field>
      </div>
    </div>
  );
}

export function FinancialFields({ f, set }: { f: FinancialForm; set: Set<FinancialForm> }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Monthly household income (₱)" hint="Total of everyone in the household, before deductions." className="sm:col-span-2">
        {(id) => <Input id={id} inputMode="numeric" value={f.income} onChange={(e) => set({ income: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 15000" />}
      </Field>
      <Field label="People in household">{(id) => <Input id={id} inputMode="numeric" value={f.members} onChange={(e) => set({ members: e.target.value.replace(/\D/g, "") })} />}</Field>
      <Field label="Dependents">{(id) => <Input id={id} inputMode="numeric" value={f.dependents} onChange={(e) => set({ dependents: e.target.value.replace(/\D/g, "") })} />}</Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold">Any of these apply? <span className="font-normal text-muted">Only used to match special-category programs.</span></legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {CATEGORIES.map((c) => {
            const on = f.categories.includes(c.v);
            return (
              <label key={c.v} className={`pressable flex h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-[15px] transition-colors ${on ? "border-teal-600 bg-teal-50 font-semibold text-teal-700" : "border-line-2 bg-surface text-ink-2"}`}>
                <input type="checkbox" className="size-4 accent-teal-600" checked={on}
                  onChange={() => set({ categories: on ? f.categories.filter((x) => x !== c.v) : [...f.categories, c.v] })} />
                {c.label}
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
