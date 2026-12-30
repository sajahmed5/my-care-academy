import { brandEmailHtml, emailButton, emailLayout, emailLinkFallback, esc, pointLinksAt } from "./email-layout";
import { SETUP_LINK_DAYS } from "./account-setup";
import { recordEmails, type EmailRecord } from "./email-record";

const DEFAULT_FROM = "My Care Academy <onboarding@resend.dev>";

/** The From line with another name in front of our sending address. */
export function fromAs(from: string, name: string): string {
  const address = from.match(/<([^>]+)>/)?.[1] ?? from.trim();
  const clean = name.replace(/["\\<>\r\n]/g, "").trim().slice(0, 80);
  return clean ? `"${clean}" <${address}>` : from;
}

type CompanyEmail = import("./email-brand").CompanyEmail;
type CompanyLookup = (organisationId: string) => Promise<CompanyEmail | null>;

/** The company's email dress, looked up afresh (React's cache() when there is a request). */
const lookUpCompany: CompanyLookup = async (organisationId) => {
  const { companyEmail } = await import("./email-brand");
  return companyEmail(organisationId);
};

/**
 * One lookup per company for a whole batch. React's cache() only works inside
 * a request render, so in a cron route every message asked the database again
 * — about four queries each — for the same handful of companies.
 */
export function companyLookupOnce(lookup: CompanyLookup = lookUpCompany): CompanyLookup {
  const seen = new Map<string, Promise<CompanyEmail | null>>();
  return (organisationId) => {
    let found = seen.get(organisationId);
    if (!found) {
      found = lookup(organisationId);
      seen.set(organisationId, found);
    }
    return found;
  };
}

/**
 * A company's emails go out as the company, with white label
 * (lib/email-brand): its logo and colour, its name as the sender, replies to
 * its own address unless the caller names someone. Loaded only when asked,
 * so this file stays free of the database for its tests.
 */
async function asCompany(
  organisationId: string | null | undefined,
  html: string,
  replyTo: string | undefined,
  lookup: CompanyLookup = lookUpCompany,
): Promise<{ html: string; from: string; replyTo?: string }> {
  const from = process.env.EMAIL_FROM ?? DEFAULT_FROM;
  if (!organisationId) return { html, from, replyTo };
  try {
    const company = await lookup(organisationId);
    if (!company) return { html, from, replyTo };
    let branded = brandEmailHtml(html, company.brand);
    if (company.origin) {
      // Links built for our address — the request's, or the live site's —
      // open on the company's own.
      const { siteOrigin } = await import("./site-url");
      const here = await siteOrigin().catch(() => null);
      branded = pointLinksAt(branded, [here, process.env.NEXT_PUBLIC_SITE_URL, "https://www.mycareacademy.co.uk", "https://mycareacademy.co.uk"], company.origin);
    }
    return {
      html: branded,
      from: fromAs(from, company.senderName),
      replyTo: replyTo ?? company.replyTo ?? undefined,
    };
  } catch (err) {
    console.error("Company email branding failed:", err);
    return { html, from, replyTo };
  }
}

/**
 * Send an email via Resend. Returns true if dispatched.
 *
 * `replyTo` exists for mail we send on someone else's behalf — a website
 * enquiry lands in the team inbox from our own sending domain, so without it
 * hitting Reply answers us rather than the person who asked.
 *
 * `organisationId` is the company the email is for: pass it wherever there is
 * one, and with white label the email goes out in its name and dress.
 */
/**
 * The key to send with, or null when sending is off: no key, or
 * EMAIL_SENDING=off (the QA harness, a preview that must never write to a
 * real inbox). Every send goes through here.
 */
export function emailApiKey(): string | null {
  if (process.env.EMAIL_SENDING === "off") return null;
  return process.env.RESEND_API_KEY || null;
}

export async function sendEmail({
  to,
  subject,
  html,
  replyTo,
  attachments,
  organisationId,
  record,
}: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  /** Files to attach, as base64 (Resend's limit is 40MB for the whole email). */
  attachments?: { filename: string; content: string }[];
  organisationId?: string | null;
  /**
   * Puts it on the company's Emails tab (lib/email-record): its kind says
   * how much is kept. Pass it for every email to a company's people; only
   * emails to our own inbox go without (tests/email-sends.test.ts checks).
   * Recorded as "not sent" when sending is off.
   */
  record?: EmailRecord;
}): Promise<boolean> {
  const apiKey = emailApiKey();
  if (!apiKey && !record) return false;
  const company = await asCompany(organisationId, html, replyTo);
  const sent = apiKey ? await dispatch(apiKey, to, subject, company, attachments) : false;
  if (record) await recordEmails([{ to, subject, html: company.html, organisationId, sent, record }]);
  return sent;
}

async function dispatch(
  apiKey: string,
  to: string,
  subject: string,
  company: { html: string; from: string; replyTo?: string },
  attachments: { filename: string; content: string }[] | undefined,
): Promise<boolean> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: company.from,
        to,
        subject,
        html: company.html,
        ...(company.replyTo ? { reply_to: company.replyTo } : {}),
        ...(attachments?.length ? { attachments } : {}),
      }),
    });
    if (!res.ok) console.error("Resend send failed:", res.status);
    return res.ok;
  } catch (err) {
    console.error("Resend send error:", err);
    return false;
  }
}

/** Resend accepts at most this many emails per batch request. */
const BATCH_MAX = 100;

/**
 * Send many emails in as few requests as Resend allows, returning one
 * delivered/failed flag per message in the order given.
 *
 * The scheduled jobs used to send one at a time, each waiting for the last,
 * inside a 60-second limit. After a bulk assignment every learner falls due
 * the same morning, so a large organisation could not finish in time — and
 * whoever wasn't reached simply wasn't told. Batched, 260 learners is three
 * requests instead of 260.
 *
 * Resend rejects a batch as a whole if any message in it is invalid, so a
 * failed request marks its whole chunk as not sent. That is recorded in the
 * email log rather than retried here.
 */
export async function sendEmailBatch(
  messages: { to: string; subject: string; html: string; organisationId?: string | null; record?: EmailRecord }[],
): Promise<boolean[]> {
  const sent = await dispatchBatch(messages);
  // As sendEmail's `record`; callers that keep their own log leave it out.
  await recordEmails(messages.flatMap((m, i) => (m.record ? [{ ...m, record: m.record, sent: sent[i] }] : [])));
  return sent;
}

async function dispatchBatch(
  messages: { to: string; subject: string; html: string; organisationId?: string | null }[],
): Promise<boolean[]> {
  const apiKey = emailApiKey();
  if (!apiKey) return messages.map(() => false);
  const lookup = companyLookupOnce();
  const ready = await Promise.all(
    messages.map(async ({ to, subject, html, organisationId }) => {
      const company = await asCompany(organisationId, html, undefined, lookup);
      return {
        from: company.from,
        to,
        subject,
        html: company.html,
        ...(company.replyTo ? { reply_to: company.replyTo } : {}),
      };
    }),
  );

  const results: boolean[] = [];
  for (let i = 0; i < ready.length; i += BATCH_MAX) {
    const chunk = ready.slice(i, i + BATCH_MAX);
    let ok = false;
    try {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(chunk),
      });
      ok = res.ok;
      if (!ok) console.error("Resend batch failed:", res.status, await res.text());
    } catch (err) {
      console.error("Resend batch error:", err);
    }
    results.push(...chunk.map(() => ok));
  }
  return results;
}

interface InviteEmailOptions {
  to: string;
  inviteUrl: string;
  /** e.g. "organisation administrator", "learner". */
  roleLabel: string;
  /** Organisation the invitee is joining, if any. */
  orgName?: string | null;
  /** The same organisation, for its own name and dress with white label. */
  organisationId?: string | null;
  /** The new account, and who invited them, for the copy (lib/email-record). */
  userId?: string | null;
  sentBy?: string | null;
}

export interface SendResult {
  /** True if an email was actually dispatched via Resend. */
  sent: boolean;
  /** The invite URL — returned so the UI can show a copyable link fallback. */
  link: string;
}

/**
 * The name an account email speaks in: the company's, with white label, and
 * ours otherwise. An invitation to "My Care Academy" under a company's own
 * logo would read as if from someone else.
 */
async function accountName(organisationId: string | null | undefined): Promise<string | null> {
  if (!organisationId) return null;
  try {
    const { companyEmail } = await import("./email-brand");
    return (await companyEmail(organisationId))?.brand.name ?? null;
  } catch {
    return null;
  }
}

/**
 * Sends a branded invite email via Resend. If RESEND_API_KEY is not configured
 * (or the send fails), returns sent:false with the link so the caller can show
 * a copyable invite link instead — invites still work without email set up.
 */
export async function sendInviteEmail({
  to,
  inviteUrl,
  roleLabel,
  orgName,
  organisationId,
  userId,
  sentBy,
}: InviteEmailOptions): Promise<SendResult> {
  // Built and recorded even when sending is off, so the copy shows on the
  // company's Emails tab; the caller shows the link to pass on instead.
  const company = await accountName(organisationId);
  const joining = orgName && !company ? ` for <strong>${esc(orgName)}</strong>` : "";
  const html = emailLayout({
    heading: company ? `You've been invited to ${esc(company)}'s training` : "You've been invited to My Care Academy",
    body: `<p>You've been invited as ${esc(roleLabel)}${joining}. Click below to set your
      password and get started.</p>
      ${emailButton(inviteUrl, "Accept invitation")}
      <p style="color:#587070;font-size:13px">The button keeps working for ${SETUP_LINK_DAYS} days, until you've signed in.</p>
      ${emailLinkFallback(inviteUrl)}`,
    footer: "My Care Academy — you're receiving this because someone invited you.",
  });
  const sent = await sendEmail({
    to,
    subject: company ? `Your invitation from ${company}` : "Your My Care Academy invitation",
    html,
    organisationId,
    record: { type: "invitation", userId, sentBy },
  });
  return { sent, link: inviteUrl };
}

/**
 * Sends a password-reset email via Resend. Like invites, if email isn't
 * configured it returns sent:false with the link so the flow still works
 * (the caller decides whether to surface it — never to a public visitor).
 */
export async function sendPasswordResetEmail({
  to,
  resetUrl,
  organisationId,
  userId,
}: {
  to: string;
  resetUrl: string;
  /** The account's company, for its own name and dress with white label. */
  organisationId?: string | null;
  /** The account, for the copy (lib/email-record). */
  userId?: string | null;
}): Promise<SendResult> {
  const company = await accountName(organisationId);
  const html = emailLayout({
    heading: company ? `Reset your ${esc(company)} training password` : "Reset your My Care Academy password",
    body: `<p>We received a request to reset your password. Click below to choose a
      new one. If you didn't ask for this, you can safely ignore this email.</p>
      ${emailButton(resetUrl, "Reset password")}
      ${emailLinkFallback(resetUrl)}`,
    footer: "My Care Academy — sent because a password reset was asked for on your account.",
  });
  const sent = await sendEmail({
    to,
    subject: company ? `Reset your ${company} training password` : "Reset your My Care Academy password",
    html,
    organisationId,
    record: { type: "password_reset", userId },
  });
  return { sent, link: resetUrl };
}
