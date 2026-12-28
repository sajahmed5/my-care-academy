/**
 * What happened to each person in an invite, in words a manager can act on
 * (issue report 107). Pure: safe in client components.
 *
 * An email address has one account across every company. Supabase refuses to
 * invite one that has been used, but quietly accepts one whose owner never
 * finished setting up: it answers with the old account, in whichever company
 * made it. That read as "invited" while the person stayed where they were
 * (Liverpool and Coventry, Dec 2026), so the account is looked up first.
 */

export interface ExistingAccount {
  organisation_id: string | null;
  role: string | null;
  status: string | null;
}

export type InUseReason = "here" | "leaver" | "elsewhere";

/** Every message keeps the word "already": callers match on it. */
export const IN_USE_MESSAGE: Record<InUseReason, string> = {
  here: "Already on your staff list",
  leaver: "Already on your staff list, but deactivated. Reactivate them there instead",
  elsewhere: "Already has an account with another company, so they weren't invited or moved",
};

/** The email address has an account that this invite can't be for. */
export class AccountInUseError extends Error {
  readonly reason: InUseReason;
  constructor(reason: InUseReason) {
    super(IN_USE_MESSAGE[reason]);
    this.name = "AccountInUseError";
    this.reason = reason;
  }
}

/**
 * Why an existing account can't be invited, or null when it can be: the same
 * person, in the same company and role, being sent their invitation again.
 * (Supabase still refuses if they've finished setting up.) A staff account
 * that somehow has no company is let through, for the bulk import to repair.
 */
export function inviteBlocked(
  existing: ExistingAccount | null,
  invite: { organisationId: string | null; role: string },
): InUseReason | null {
  if (!existing) return null;
  if (existing.organisation_id === null) return existing.role === invite.role ? null : "elsewhere";
  if (existing.organisation_id !== invite.organisationId) return "elsewhere";
  if (existing.status === "deactivated") return "leaver";
  return existing.role === invite.role ? null : "here";
}

export type InviteOutcome = "invited" | "again" | "here" | "elsewhere" | "failed";

export interface InvitedPerson {
  name: string;
  email: string;
  outcome: InviteOutcome;
  /** Why, where the group's heading doesn't already say. */
  note?: string;
}

/** The lists shown after a bulk import, in this order; empty ones are left out. */
export const OUTCOME_GROUPS: { outcome: InviteOutcome; title: string; hint?: string }[] = [
  { outcome: "invited", title: "Invited" },
  { outcome: "again", title: "Invitation sent again", hint: "Already on your staff list, but they haven't set up their account yet." },
  { outcome: "here", title: "Already on your staff list", hint: "Not invited again." },
  {
    outcome: "elsewhere",
    title: "Already with another company",
    hint: "Not invited or moved. Their account and training record are still with the other company.",
  },
  { outcome: "failed", title: "Couldn't be invited" },
];

export function groupOutcomes(people: InvitedPerson[]) {
  return OUTCOME_GROUPS.map((g) => ({ ...g, people: people.filter((p) => p.outcome === g.outcome) })).filter(
    (g) => g.people.length > 0,
  );
}
