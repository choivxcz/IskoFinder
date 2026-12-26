import type { MatchResult, Status } from "./types";

export const STATUS: Record<Status, { label: string; tone: string }> = {
  OPEN: { label: "Open", tone: "blue" },
  CLOSING_SOON: { label: "Closing soon", tone: "orange" },
  UPCOMING: { label: "Opens soon", tone: "gray" },
  ONGOING: { label: "Ongoing", tone: "gray" },
  RENEWAL: { label: "Renewal only", tone: "gray" },
  CLOSED: { label: "Closed", tone: "gray" },
  SUSPENDED: { label: "Suspended", tone: "red" },
  UNKNOWN: { label: "Dates unknown", tone: "gray" },
  UNVERIFIED: { label: "Needs verification", tone: "lead" },
};

export const MATCH: Record<MatchResult, { label: string; short: string; tone: string }> = {
  QUALIFIED: { label: "You qualify", short: "Qualified", tone: "green" },
  LIKELY_QUALIFIED: { label: "Likely qualified", short: "Likely", tone: "green" },
  NEEDS_MORE_INFORMATION: { label: "Needs more info", short: "Need info", tone: "amber" },
  UNVERIFIED_REQUIREMENTS: { label: "Requirements unclear", short: "Unclear", tone: "gray" },
  NOT_QUALIFIED: { label: "Not eligible", short: "Not eligible", tone: "red" },
};

export const LEVEL: Record<string, string> = { SENIOR_HIGH: "Senior high", COLLEGE: "College", GRADUATE: "Graduate", VOCATIONAL: "Tech-voc" };
export const BENEFIT: Record<string, string> = {
  TUITION: "Tuition", MONTHLY_ALLOWANCE: "Monthly allowance", BOOK_ALLOWANCE: "Book allowance",
  TRANSPORTATION: "Transport", LODGING: "Lodging", OTHER: "Other",
};

const DAY = 86_400_000;
export function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso + "T23:59:59");
  return Math.ceil((d.getTime() - Date.now()) / DAY);
}

export function fmtDate(iso: string | null, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) {
  if (!iso) return "Not disclosed";
  return new Date(iso.length === 10 ? iso + "T00:00:00" : iso).toLocaleDateString("en-PH", opts);
}

export function deadlineText(closesOn: string | null, status: Status): string {
  if (!closesOn) return status === "OPEN" ? "No deadline stated" : "Deadline not disclosed";
  const n = daysUntil(closesOn)!;
  if (n < 0 && status === "ONGOING") return `Last round closed ${fmtDate(closesOn, { month: "short", day: "numeric", year: "numeric" })}`;
  if (n < 0) return `Closed ${fmtDate(closesOn, { month: "short", day: "numeric", year: "numeric" })}`;
  if (n === 0) return "Closes today";
  if (n === 1) return "1 day left";
  if (n <= 45) return `${n} days left`;
  return `Due ${fmtDate(closesOn, { month: "short", day: "numeric" })}`;
}

export const DISCLAIMER = "IskoFinder is an independent directory, not affiliated with, endorsed by or acting for any scholarship provider or government agency. Details come from public announcements and can be outdated: always confirm with the official source before you apply. An eligibility check never guarantees selection.";

export const peso = (n: number) => `₱${n.toLocaleString("en-PH", { maximumFractionDigits: 0 })}`;

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(iso);
}
