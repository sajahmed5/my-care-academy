/**
 * Package tiers a platform admin can assign. Stripe wires these to flags in
 * Phase 9. Labels are the domiciliary-care package names (issue #10).
 */
export const PACKAGE_TIERS = [
  // Four-tier model (Saj, 9 Sept 2026: a bronze/silver/gold/platinum ladder
  // "with more professional names"), renamed to these on 23 Oct 2026. The
  // labels are the public names; the keys below are internal and unchanged.
  // The keys' old meanings no longer match since the 29 Oct 2026 regroup:
  // core is Training only (called Starter until 9 Nov 2026: online training,
  // priced per carer — lib/pricing.ts), core_forms is Growth (the HR pack,
  // Staff Audits and the client list), core_recruitment is Pro (complaints,
  // audits, forms and policies). Stripe's price env vars use the keys, so
  // they stay.
  { value: "core", label: "Training only" },
  { value: "core_forms", label: "Growth" },
  { value: "core_recruitment", label: "Pro" },
  { value: "full", label: "Enterprise" },
] as const;

export type PackageTier = (typeof PACKAGE_TIERS)[number]["value"];

export function tierLabel(value: string): string {
  return PACKAGE_TIERS.find((t) => t.value === value)?.label ?? value;
}

/** What a company on a trial of this package has, mid-sentence. */
export function trialContents(tier: string): string {
  return tier === "core" ? "all our online training" : `everything in ${tierLabel(tier)}`;
}

/**
 * What each package includes, shown on the org Account page and the public
 * pricing page, from Saj's package sheet (29 Oct 2026, PACKAGES.md).
 *
 * The packages are a ladder: each one includes everything in the one below,
 * so the bullets say "Everything in X" rather than repeating it. That is a
 * claim about tier_features, not just copy — 20261029120000 ticks the rows
 * that make it true, and unticking one on the Packages screen makes this copy
 * a lie.
 */
export const TIER_DETAILS: Record<
  PackageTier,
  { tagline: string; features: string[] }
> = {
  // Regrouped 29 Oct 2026 (PACKAGES.md). Each line describes what is built
  // today: as the HR pack, Staff Audits and the rest grow, so does this copy.
  core: {
    // Online training only (Saj's package spreadsheet, 30 Oct 2026), priced
    // per carer since 9 Nov 2026: managers and office workers are free.
    tagline: "Train your whole team, and pay only for your carers.",
    features: [
      "Full CQC-aligned course library and induction programmes",
      "Pay per carer, less for each one as your team grows; managers and admin users free",
      "Certificates with verification and expiry tracking",
      "Training matrix and CSV exports",
      "Automated reminders and weekly digest emails",
    ],
  },
  core_forms: {
    tagline: "Hire, check and support your staff.",
    features: [
      "Everything in Training only, with unlimited carers for one flat price",
      "HR pack: recruitment to leaving: documents, probation, sickness, holidays, disciplinary and grievance",
      "Supervisions and appraisals, with agreed actions tracked",
      "Spot checks and competency assessments",
      "Performance plans, raised when a check isn't met, with reviews and an outcome",
      "A client list, uploaded from a spreadsheet and linked to checks, audits and concerns",
    ],
  },
  core_recruitment: {
    tagline: "Run your whole compliance in one place.",
    features: [
      "Everything in Growth",
      "Complaints, accidents and safeguarding",
      "Client QAs; medication, care plan, infection control, staff file and training audits",
      "A monthly governance report for CQC's well-led question",
      "Forms, and feedback surveys for families and staff",
      "CQC policies and procedures, with who has read each one",
    ],
  },
  full: {
    tagline: "For larger and growing providers.",
    features: [
      "Everything in Pro",
      "Face-to-face training at our Stockport office, with unlimited places",
      "Care Certificate workplace assessment",
      "Your own classroom sessions, with QR sign-in, on the training matrix",
      "White label: your own web address, logo and colour on every page, email and PDF",
      "Rostering integration: MyRoster, or any system through our API, with alerts",
      "Bespoke reports, built for you within 10 working days",
      "Priority support",
    ],
  },
};

export const ORG_STATUSES = [
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
] as const;

export type OrgStatus = (typeof ORG_STATUSES)[number]["value"];

/**
 * What an organisation is, which decides which documents and forms it sees.
 * Not courses — the whole library is available to everyone.
 */
export const SERVICE_TYPES = [
  { value: "homecare", label: "Homecare" },
  { value: "care_home", label: "Care home" },
  { value: "both", label: "Both" },
] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number]["value"];

export function serviceTypeLabel(value: string | null): string {
  if (!value) return "Not set";
  return SERVICE_TYPES.find((t) => t.value === value)?.label ?? value;
}

/**
 * Staff allowance: how many current staff the agreed price covers, typed in
 * as a number (issue report 105; it was a size band). Learners are unlimited
 * on every package and no invite is ever blocked. When an organisation grows
 * past its allowance, the platform admin sees that and decides when to
 * re-price; a customer's price never moves on its own.
 */
export const MAX_STAFF_ALLOWANCE = 100_000;

/** What was typed in the box: a whole number, or null when left empty. */
export function parseStaffAllowance(value: unknown): { allowance: number | null; error?: string } {
  const text = String(value ?? "").trim();
  if (!text) return { allowance: null };
  const n = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!(n >= 1 && n <= MAX_STAFF_ALLOWANCE)) {
    return { allowance: null, error: "The staff allowance must be a whole number, 1 or more. Leave it empty if it isn't agreed yet." };
  }
  return { allowance: n };
}

/** How many current staff are over the allowance: 0 within it, or with none set. */
export function staffOverAllowance(allowance: number | null, staff: number): number {
  return allowance === null ? 0 : Math.max(0, staff - allowance);
}
