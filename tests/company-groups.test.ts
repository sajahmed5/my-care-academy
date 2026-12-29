import { describe, expect, it } from "vitest";
import { completionLabel, figuresFor, groupTotals } from "../lib/company-groups";
import type { OrgLearnerRow } from "../lib/org-learners";

const row = (stats: Partial<OrgLearnerRow["stats"]>, over: Partial<OrgLearnerRow> = {}): OrgLearnerRow => ({
  id: "u", name: "N", email: null, status: "active", latestCompleted: null, lastAssignedAt: null,
  lastSeenAt: "2026-12-01T00:00:00Z", lastRemindedAt: null, timeSpentSeconds: 0, lateCompletions: 0,
  stats: { assigned: 0, notStarted: 0, inProgress: 0, completed: 0, expired: 0, certificates: 0, overdue: 0, dueSoon: 0, expiring: 0, completionPct: 0, overallPct: 0, ...stats },
  ...over,
});

describe("company group figures", () => {
  it("counts current staff only", () => {
    const f = figuresFor([
      row({ assigned: 4, completed: 3, overdue: 1 }),
      row({ assigned: 2, completed: 0, expiring: 1 }, { lastSeenAt: null }),
      row({ assigned: 9, completed: 9 }, { status: "deactivated", lastSeenAt: null }),
    ]);
    expect(f).toEqual({ staff: 2, assigned: 6, completed: 3, overdue: 1, expiring: 1, neverSignedIn: 1 });
  });

  it("weighs the group's percentage by courses, not by company", () => {
    const all = groupTotals([
      { staff: 1, assigned: 1, completed: 1, overdue: 0, expiring: 0, neverSignedIn: 0 },
      { staff: 9, assigned: 9, completed: 0, overdue: 0, expiring: 0, neverSignedIn: 0 },
    ]);
    expect(completionLabel(all)).toBe("10%");
  });

  it("doesn't call a company with nothing assigned 0% complete", () => {
    expect(completionLabel({ assigned: 0, completed: 0 })).toBe("None assigned");
  });
});
