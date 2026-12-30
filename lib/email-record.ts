/**
 * The record of what a company's people were emailed (ACCOUNT-ACCESS.md),
 * for the platform's Emails tab. Every email to them is recorded in
 * email_log (Ammara, 30 Dec 2026); how much is kept depends on its kind:
 * account emails and ours to a company's managers keep the email as it was
 * sent, a company's own emails to its people keep the subject line, and HR
 * and recruitment decisions keep neither, only that one went.
 *
 * A copy must never be a way in. Every sign-in link in it is removed before
 * it's stored: the button points nowhere and is greyed, and the "paste this
 * link" text says the link was removed.
 */

/** Emails about getting in: full copies, which can be sent again with a fresh link. */
export type AccountEmailType =
  | "invitation"
  | "password_reset"
  | "candidate_invitation"
  | "trial_welcome"
  | "trial_ending";

export const ACCOUNT_EMAIL_TYPES: readonly AccountEmailType[] = [
  "invitation",
  "password_reset",
  "candidate_invitation",
  "trial_welcome",
  "trial_ending",
];

export const ACCOUNT_EMAIL_LABELS: Record<AccountEmailType, string> = {
  invitation: "Invitation",
  password_reset: "Password reset",
  candidate_invitation: "Candidate login",
  trial_welcome: "Welcome to your free trial",
  trial_ending: "Trial ending",
};

/**
 * Every other kind recorded through sendEmail's `record`.
 *
 *   copy     the email as sent, as account emails keep
 *   subject  its subject line only
 *   private  a neutral line in place of the subject: that a hearing, a
 *            sickness report or a rejection was emailed is the company's
 *            business, and the subject alone would give it away
 */
export const OTHER_EMAIL_KINDS = {
  demo_requested: { label: "Demo booking", keep: "copy" },
  platform_nudge: { label: "Nudge from us", keep: "copy" },
  domain_live: { label: "Web address is live", keep: "copy" },
  report_request_update: { label: "Bespoke report update", keep: "copy" },
  report_request_message: { label: "Bespoke report message", keep: "copy" },
  issue_report_received: { label: "Issue received", keep: "copy" },
  issue_report_update: { label: "Issue update", keep: "copy" },
  feature_asked: { label: "Asked about a feature", keep: "subject" },
  bespoke_report: { label: "Bespoke report", keep: "subject" },
  application_link: { label: "Application form link", keep: "subject" },
  application_sent_back: { label: "Application: something to change", keep: "subject" },
  literacy_test: { label: "Reading and writing test", keep: "subject" },
  documents_to_sign: { label: "Documents to sign", keep: "subject" },
  staff_welcome: { label: "Welcome to the team", keep: "subject" },
  recruitment_letter: { label: "Recruitment letter", keep: "private" },
  reference_request: { label: "Reference request", keep: "private" },
  hr_email: { label: "HR email", keep: "private" },
} as const satisfies Record<string, { label: string; keep: "copy" | "subject" | "private" }>;

export type OtherEmailType = keyof typeof OTHER_EMAIL_KINDS;
export type RecordedEmailType = AccountEmailType | OtherEmailType;

/** What the record says in place of a private email's subject. */
export const PRIVATE_SUBJECT = "Private to the company, so its subject and wording aren't kept here";

/** What email_log stores of an email of this kind. */
export function keptOf(type: RecordedEmailType, subject: string, html: string): { subject: string; html: string | null } {
  const keep = type in OTHER_EMAIL_KINDS ? OTHER_EMAIL_KINDS[type as OtherEmailType].keep : "copy";
  if (keep === "private") return { subject: PRIVATE_SUBJECT, html: null };
  return { subject, html: keep === "copy" ? redactSignInLinks(html) : null };
}

/** How long a copy is kept before the daily job clears it. */
export const COPY_KEEP_DAYS = 365;

export interface EmailRecord {
  type: RecordedEmailType;
  /**
   * The company whose Emails tab it belongs on, when the email itself goes
   * out as us rather than in the company's name (sendEmail's organisationId).
   */
  organisationId?: string | null;
  /** The account the email was about, where there is one. */
  userId?: string | null;
  /** Who caused it to be sent; null for the daily jobs. */
  sentBy?: string | null;
}

/** A sign-in link: the set-up button, a confirm link, or Supabase's own verify link. */
const SIGN_IN_LINK =
  /https?:\/\/[^\s"'<>]*?(?:\/auth\/setup\?t=|\/auth\/confirm\?token_hash=|\/auth\/v1\/verify\?)[^\s"'<>]*/gi;

export const REMOVED_LINK_TEXT = "[sign-in link removed from this copy]";

/** The email with every sign-in link taken out, for storing. */
export function redactSignInLinks(html: string): string {
  return html
    .replace(
      /<a\b([^>]*?)href="([^"]*)"([^>]*)>/gi,
      (tag, before: string, href: string, after: string) => {
        SIGN_IN_LINK.lastIndex = 0;
        if (!SIGN_IN_LINK.test(href.replace(/&amp;/g, "&"))) return tag;
        const rest = `${before}${after}`.replace(/background:#[0-9a-f]{3,8}/i, "background:#9fb7b4");
        return `<a${rest} aria-disabled="true" title="Switched off in this copy">`;
      },
    )
    .replace(SIGN_IN_LINK, REMOVED_LINK_TEXT);
}

export interface EmailToRecord {
  to: string;
  subject: string;
  html: string;
  organisationId?: string | null;
  sent: boolean;
  record: EmailRecord;
}

/** Record what was sent. Never throws: a failed record mustn't fail the send. */
export async function recordEmails(emails: EmailToRecord[]): Promise<void> {
  if (emails.length === 0) return;
  try {
    const { createAdminClient } = await import("./supabase/admin");
    const { error } = await createAdminClient()
      .from("email_log")
      .insert(
        emails.map((e) => ({
          organisation_id: e.record.organisationId ?? e.organisationId ?? null,
          to_email: e.to,
          type: e.record.type,
          sent: e.sent,
          ...keptOf(e.record.type, e.subject, e.html),
          user_id: e.record.userId ?? null,
          sent_by: e.record.sentBy ?? null,
        })),
      );
    if (error) console.error("Email record not stored:", error.message);
  } catch (err) {
    console.error("Email record not stored:", err);
  }
}

/**
 * The daily job: clear copies older than COPY_KEEP_DAYS. The row stays, as a
 * reminder's does, with its subject line; only the copy goes.
 */
export async function pruneAccountEmailCopies(
  admin: ReturnType<typeof import("./supabase/admin").createAdminClient>,
  now: Date,
  dryRun: boolean,
): Promise<{ emailCopiesCleared: number }> {
  const before = new Date(now.getTime() - COPY_KEEP_DAYS * 86_400_000).toISOString();
  if (dryRun) {
    const { count, error } = await admin
      .from("email_log")
      .select("id", { count: "exact", head: true })
      .not("html", "is", null)
      .lt("created_at", before);
    if (error) throw new Error(`Email copies couldn't be counted: ${error.message}`);
    return { emailCopiesCleared: count ?? 0 };
  }
  const { data, error } = await admin
    .from("email_log")
    .update({ html: null })
    .not("html", "is", null)
    .lt("created_at", before)
    .select("id");
  if (error) throw new Error(`Email copies couldn't be cleared: ${error.message}`);
  return { emailCopiesCleared: data?.length ?? 0 };
}
