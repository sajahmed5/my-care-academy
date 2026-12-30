import { describe, expect, it } from "vitest";
import { keptOf, PRIVATE_SUBJECT, redactSignInLinks, REMOVED_LINK_TEXT } from "@/lib/email-record";
import { emailButton, emailLayout, emailLinkFallback } from "@/lib/email-layout";

const SETUP = "https://www.mycareacademy.co.uk/auth/setup?t=0402eb33-4698-407a-bd72-683d66f04e82.1795000000.AbCdEf_-123";
const CONFIRM = "https://training.hgcare.co.uk/auth/confirm?token_hash=pkce_abc123&type=recovery&next=/auth/set-password";

describe("the stored copy of an account email", () => {
  it("keeps no sign-in link: the button is switched off and the pasted link is replaced", () => {
    for (const url of [SETUP, CONFIRM]) {
      const html = emailLayout({
        heading: "You've been invited",
        body: `<p>Hello</p>${emailButton(url, "Accept invitation")}${emailLinkFallback(url)}`,
      });
      const copy = redactSignInLinks(html);
      expect(copy).not.toContain("token_hash");
      expect(copy).not.toContain("/auth/setup?t=");
      expect(copy).toContain(REMOVED_LINK_TEXT);
      expect(copy).toContain('aria-disabled="true"');
      expect(copy).toContain("Accept invitation");
      expect(copy).not.toMatch(/<a[^>]*href=/);
    }
  });

  it("also catches a link written with &amp; and Supabase's own verify link", () => {
    const html = `<a href="https://x.supabase.co/auth/v1/verify?token=abc&amp;type=invite">Go</a> https://x.supabase.co/auth/v1/verify?token=abc&type=invite`;
    const copy = redactSignInLinks(html);
    expect(copy).not.toContain("verify?token");
    expect(copy).toContain(REMOVED_LINK_TEXT);
  });

  it("leaves every other link alone", () => {
    const html = `${emailButton("https://www.mycareacademy.co.uk/org/billing#change", "Choose a package")}<a href="https://www.mycareacademy.co.uk/privacy">Privacy</a>`;
    expect(redactSignInLinks(html)).toBe(html);
  });
});

describe("how much of each kind is kept", () => {
  const html = `<p>Hello</p>${emailButton(SETUP, "Go")}`;

  it("keeps account emails and ours to the company in full, less sign-in links", () => {
    for (const type of ["invitation", "demo_requested", "platform_nudge"] as const) {
      const kept = keptOf(type, "The subject", html);
      expect(kept.subject).toBe("The subject");
      expect(kept.html).toContain("Hello");
      expect(kept.html).not.toContain("/auth/setup?t=");
    }
  });

  it("keeps only the subject line of a company's everyday emails", () => {
    expect(keptOf("staff_welcome", "Welcome to HG Care", html)).toEqual({ subject: "Welcome to HG Care", html: null });
  });

  it("keeps neither subject nor wording of HR and recruitment decisions", () => {
    for (const type of ["hr_email", "recruitment_letter", "reference_request"] as const) {
      expect(keptOf(type, "Priya Shah has reported sick", html)).toEqual({ subject: PRIVATE_SUBJECT, html: null });
    }
  });
});
