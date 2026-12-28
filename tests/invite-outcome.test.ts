import { describe, expect, it } from "vitest";
import { groupOutcomes, inviteBlocked, IN_USE_MESSAGE } from "@/lib/invite-outcome";

const invite = { organisationId: "coventry", role: "learner" };
const account = (over: Partial<{ organisation_id: string | null; role: string; status: string }> = {}) => ({
  organisation_id: "coventry",
  role: "learner",
  status: "active",
  ...over,
});

describe("who can be invited (issue report 107)", () => {
  it("lets through a new address, and this company's own person again", () => {
    expect(inviteBlocked(null, invite)).toBeNull();
    expect(inviteBlocked(account(), invite)).toBeNull();
  });

  it("refuses anyone with another company, leavers there included", () => {
    expect(inviteBlocked(account({ organisation_id: "hg" }), invite)).toBe("elsewhere");
    expect(inviteBlocked(account({ organisation_id: "hg", status: "deactivated" }), invite)).toBe("elsewhere");
  });

  it("refuses this company's leaver, and a change of role by invitation", () => {
    expect(inviteBlocked(account({ status: "deactivated" }), invite)).toBe("leaver");
    expect(inviteBlocked(account(), { ...invite, role: "org_admin" })).toBe("here");
  });

  it("with no company: a stray staff account is let through, a candidate isn't", () => {
    expect(inviteBlocked(account({ organisation_id: null }), invite)).toBeNull();
    expect(inviteBlocked(account({ organisation_id: null, role: "candidate" }), invite)).toBe("elsewhere");
  });

  it("every message says already, which callers match on", () => {
    for (const m of Object.values(IN_USE_MESSAGE)) expect(m).toMatch(/already/i);
  });
});

it("groups people in a fixed order and leaves out empty lists", () => {
  const groups = groupOutcomes([
    { name: "C", email: "c@x", outcome: "failed" },
    { name: "A", email: "a@x", outcome: "elsewhere" },
    { name: "B", email: "b@x", outcome: "invited" },
  ]);
  expect(groups.map((g) => g.outcome)).toEqual(["invited", "elsewhere", "failed"]);
});
