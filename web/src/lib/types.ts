export type Status = "UPCOMING" | "OPEN" | "CLOSING_SOON" | "ONGOING" | "RENEWAL" | "CLOSED" | "SUSPENDED" | "UNKNOWN" | "UNVERIFIED";
export type Verification = "PENDING" | "VERIFIED" | "REJECTED" | "FLAGGED";
export type MatchResult = "QUALIFIED" | "LIKELY_QUALIFIED" | "NEEDS_MORE_INFORMATION" | "UNVERIFIED_REQUIREMENTS" | "NOT_QUALIFIED";
export type Outcome = "MATCH" | "NO_MATCH" | "MISSING" | "VERIFY";
export type Provenance = "EXPLICIT" | "AI_INTERPRETED" | "VERIFIED";

export interface Check { key: string; label: string; requirement: string; outcome: Outcome; explanation: string; provenance: Provenance; weight: number }
export interface Match {
  result: MatchResult; score: number; summary: string; checks: Check[];
  matched: string[]; unmatched: string[]; missing: string[]; toVerify: string[]; computedAt: string;
}

export interface Card {
  id: number; title: string; provider: string | null; providerType: string; description: string | null;
  status: Status; statusReason: string | null; verification: Verification; opensOn: string | null; closesOn: string | null;
  locations: string[]; levels: string[]; benefits: string[]; monthlyAllowance: number | null; slots: number | null;
  isFullyFunded: boolean | null; completeness: number; isDemo: boolean; isLead?: boolean; sourceUrl?: string | null; discoveredAt: string; match: Match | null; saved: boolean;
}

export interface Detail extends Card {
  scope: string | null; duration: string | null; renewalConditions: string | null; applicationMethod: string | null;
  applicationInstructions: string | null; applicationUrl: string | null; applicationUrlUnconfirmed?: boolean; announcementUrl: string | null;
  announcementPublishedAt: string | null; lastVerifiedAt: string | null; updatedAt: string; hasApplicationFee: boolean | null;
  isRenewalOnly: boolean; conflicts: string[];
  otherSources?: { url: string; host: string; social: boolean; postedAt: string | null }[];
  source: { name: string; kind: string; category: string } | null;
  providerInfo: { name: string; type: string; website: string | null; isOfficial: boolean; description: string | null } | null;
  eligibility: { id: number; kind: string; value: string | null; numericValue: number | null; description: string; provenance: Provenance; evidence: string | null }[];
  benefitItems: { id: number; kind: string; amount: number | null; period: string | null; description: string; provenance: Provenance; evidence: string | null }[];
  requirements: { id: number; name: string; description: string | null; provenance: Provenance }[];
  periods: { id: number; academicYear: string | null; opensOn: string | null; closesOn: string | null; isCurrent: boolean; provenance: Provenance; evidence: string | null }[];
  fieldProvenance: Record<string, { provenance: Provenance; evidence: string | null }>;
  application: Application | null;
  related: Card[];
}

export interface Application {
  id: number; scholarshipId: number; status: string; notes: string | null; submittedAt: string | null; updatedAt: string;
  documents: { id: number; name: string; isReady: boolean; requirementId: number | null }[];
  scholarship?: Card;
}

export interface User { id: number; email: string; fullName: string; role: "STUDENT" | "ADMIN" | "VERIFIER"; isActive: boolean; createdAt: string; hasProfile: boolean; twoFactor: boolean; confirmEmail?: boolean }

export interface Profile {
  fullName: string; email: string; birthDate: string | null; citizenship: string | null; region: string | null; province: string | null;
  municipality: string | null; barangay: string | null; educationLevel: string | null; school: string | null; degreeProgram: string | null;
  course: string | null; yearLevel: number | null; gwa: number | null; achievements: string | null; previousScholarships: string | null;
  sensitiveConsentAt: string | null;
  financial: { monthlyHouseholdIncome: number | null; householdMembers: number | null; dependents: number | null; parentEmployment: string | null; specialCategories: string[]; otherCircumstances: string | null } | null;
}

export interface Notification { id: number; kind: string; title: string; body: string; scholarshipId: number | null; readAt: string | null; createdAt: string }
export interface Region { code: string; name: string; provinces: string[] }

/** /activity: real discovery runs and newest records. */
export interface Activity {
  scans: { source: string; finishedAt: string | null; read: number; created: number; updated: number }[];
  newest: { id: number; title: string; provider: string | null; status: Status; discoveredAt: string }[];
}
