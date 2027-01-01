import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string }[] = [];
vi.mock("server-only", () => ({}));
vi.mock("@/lib/email", () => ({
  sendEmailBatch: async (m: { to: string; subject: string }[]) => (sent.push(...m), m.map(() => true)),
  sendEmail: async () => true,
}));
vi.mock("@/lib/site-url", () => ({ siteOrigin: async () => "https://example.test" }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    // No alerts this week; anything logged is accepted.
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "gte", "order"]) q[k] = () => q;
    q.range = async () => ({ data: [], error: null });
    q.insert = async () => ({ error: null });
    return { from: () => q };
  },
}));

import { processEngagement, type EngineRefs } from "../lib/engine";
import { isPausedCompany } from "../lib/trial";

const now = new Date("2027-01-01T07:00:00Z");

describe("a paused company", () => {
  it("is suspended, or past the end of its trial", () => {
    expect(isPausedCompany("active", "2026-12-02T23:59:59.999Z", now)).toBe(true);
    expect(isPausedCompany("suspended", null, now)).toBe(true);
    expect(isPausedCompany("active", "2027-01-16T23:59:59.999Z", now)).toBe(false);
    expect(isPausedCompany("active", null, now)).toBe(false);
  });
});

describe("low-engagement alerts", () => {
  beforeEach(() => void sent.splice(0));

  it("come to us about a company that's running, not one that's paused", async () => {
    const enrolments = ["live", "ended"].flatMap((org) =>
      [1, 2, 3].map((n) => ({ id: `${org}${n}`, user_id: "u", course_id: "c", organisation_id: org, status: "not_started", due_date: null, last_reminder_at: null })),
    );
    const refs: EngineRefs = {
      users: new Map([["a", { email: "us@example.test", name: "Us", org: null, role: "platform_admin", status: "active", signedIn: true }]]),
      courses: new Map(),
      retired: new Set(),
      orgs: new Map([["live", "Live Care"], ["ended", "Ended Care"]]),
      paused: new Set(["ended"]),
      enrolments,
    };
    const out = await processEngagement({ engagementThreshold: 50, renewalWindows: [], reminderRepeatDays: 7 }, now, false, refs);
    expect(out).toEqual({ engagementAlertsSent: 1 });
    expect(sent.map((m) => m.subject)).toEqual(["Low engagement: Live Care (0%)"]);
  });
});
