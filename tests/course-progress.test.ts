import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  buildProgressReport,
  choiceQuery,
  hoursMinutes,
  isOverdue,
  oneDecimal,
  percent,
  readChoice,
  rowTime,
  statusLabel,
  type ProgressRow,
} from "../lib/bespoke/course-progress";
import { formatTimeSpent } from "../lib/org-learner";
import type { ProgressRun } from "../lib/bespoke/course-progress-load";
import { progressSheet, renderProgressXlsx } from "../lib/bespoke/course-progress-xlsx";

/** The sample rows in Ammara's mock-up (issue report 106), run on 17 Dec 2026. */
const RUN_ON = "2026-12-17";
const ORGS = [
  { id: "s", name: "Sunrise Home Care" },
  { id: "o", name: "Oakwood Care Services" },
  { id: "b", name: "Brightpath Support" },
];
const MOCK: [string, string, string, string, string, number, number, number, string | null][] = [
  ["s", "Aisha Khan", "Safeguarding Adults L2", "2026-10-01", "completed", 100, 95, 2, "2026-11-01"],
  ["s", "Aisha Khan", "Medication Awareness", "2026-10-01", "in_progress", 60, 40, 1, "2026-12-10"],
  ["s", "Daniel Hughes", "Safeguarding Adults L2", "2026-10-01", "completed", 100, 110, 1, "2026-11-01"],
  ["s", "Daniel Hughes", "Moving & Handling", "2026-11-05", "not_started", 0, 0, 0, "2027-01-05"],
  ["s", "Grace Owusu", "Infection Control", "2026-09-15", "completed", 100, 70, 3, "2026-10-15"],
  ["s", "Grace Owusu", "Medication Awareness", "2026-10-01", "in_progress", 30, 25, 1, "2027-01-31"],
  ["o", "Tom Barker", "Infection Control", "2026-11-02", "completed", 100, 65, 1, "2026-12-02"],
  ["o", "Tom Barker", "Fire Safety", "2026-11-02", "completed", 100, 50, 2, "2026-12-02"],
  ["o", "Priya Patel", "Fire Safety", "2026-11-02", "in_progress", 80, 45, 1, "2026-12-02"],
  ["o", "Priya Patel", "Dementia Awareness", "2026-11-20", "not_started", 0, 0, 0, "2027-01-20"],
  ["b", "Liam O'Connor", "Safeguarding Adults L2", "2026-08-01", "completed", 100, 130, 4, "2026-09-01"],
  ["b", "Liam O'Connor", "First Aid Awareness", "2026-08-01", "in_progress", 50, 60, 2, "2026-09-30"],
  ["b", "Sofia Rossi", "Safeguarding Adults L2", "2026-08-01", "completed", 100, 100, 2, "2026-09-01"],
  ["b", "Sofia Rossi", "Moving & Handling", "2026-12-01", "in_progress", 20, 15, 1, "2027-02-01"],
  ["b", "Megan Clarke", "First Aid Awareness", "2026-12-01", "completed", 100, 55, 1, "2027-01-01"],
];
const ROWS: ProgressRow[] = MOCK.map(([organisationId, learner, course, assignedOn, status, progress, minutes, attempts, dueOn]) => ({
  organisationId,
  organisation: ORGS.find((o) => o.id === organisationId)!.name,
  userId: learner,
  learner,
  course,
  assignedOn,
  status,
  progress,
  timeSpent: minutes * 60,
  attempts,
  dueOn,
}));
const report = buildProgressReport(ORGS, ROWS, RUN_ON);
const run: ProgressRun = { report, chosen: ORGS, includeInactive: false, runAt: new Date("2026-12-17T10:00:00Z") };

describe("the totals in the spec's mock-up", () => {
  const org = (name: string) => report.organisations.find((o) => o.name === name)!.totals;

  it("works out each organisation's row", () => {
    expect(org("Sunrise Home Care")).toMatchObject({ learners: 3, courses: 6, completeRate: 0.5, attempts: 8, overdue: 1, timeSpent: 340 * 60 });
    expect(org("Sunrise Home Care").averageProgress).toBeCloseTo(65);
    expect(org("Oakwood Care Services")).toMatchObject({ learners: 2, courses: 4, completeRate: 0.5, attempts: 4, overdue: 1 });
    expect(org("Brightpath Support")).toMatchObject({ learners: 3, courses: 5, completeRate: 0.6, attempts: 10, overdue: 1 });
  });

  it("works out the grand total from the rows, not from the organisations' averages", () => {
    expect(report.grand).toMatchObject({ learners: 8, courses: 15, overdue: 3, attemptsToComplete: 2 });
    expect(percent(report.grand.completeRate)).toBe("53%");
    expect(report.grand.averageProgress).toBeCloseTo(1040 / 15);
    expect(hoursMinutes(report.grand.timeSpent)).toBe("14:20");
  });

  it("sorts by organisation, learner, then course", () => {
    expect(report.organisations.map((o) => o.name)).toEqual(["Brightpath Support", "Oakwood Care Services", "Sunrise Home Care"]);
    expect(report.organisations[2].rows.slice(0, 2).map((r) => r.course)).toEqual(["Medication Awareness", "Safeguarding Adults L2"]);
  });
});

describe("the rules", () => {
  it("is overdue only before the run date and not completed", () => {
    expect(isOverdue({ dueOn: "2026-12-16", status: "not_started" }, RUN_ON)).toBe(true);
    expect(isOverdue({ dueOn: RUN_ON, status: "not_started" }, RUN_ON)).toBe(false);
    expect(isOverdue({ dueOn: "2026-12-16", status: "completed" }, RUN_ON)).toBe(false);
    expect(isOverdue({ dueOn: null, status: "not_started" }, RUN_ON)).toBe(false);
  });

  it("counts two people with the same name as two learners, and an empty organisation as nought", () => {
    const twins = ROWS.slice(0, 2).map((r, i) => ({ ...r, userId: String(i) }));
    const r = buildProgressReport([ORGS[0], ORGS[1]], twins, RUN_ON);
    expect(r.grand.learners).toBe(2);
    expect(r.organisations[0].totals).toMatchObject({ learners: 0, courses: 0, completeRate: null, averageProgress: null });
    expect(oneDecimal(r.organisations[0].totals.attemptsToComplete)).toBe("—");
  });

  it("leaves a blank out of an average, and counts it as nought in a sum", () => {
    const [a, b] = ROWS;
    const r = buildProgressReport([ORGS[0]], [{ ...a, progress: null, timeSpent: null, attempts: null }, { ...b }], RUN_ON);
    expect(r.grand.averageProgress).toBe(60);
    expect(r.grand.timeSpent).toBe(40 * 60);
    expect(r.grand.attemptsToComplete).toBeNull();
  });

  it("keeps an expired certificate apart from completed", () => {
    const r = buildProgressReport([ORGS[0]], [{ ...ROWS[0], status: "expired" }], RUN_ON);
    expect(r.grand).toMatchObject({ completed: 0, expired: 1, overdue: 1 });
    expect(statusLabel("expired")).toBe("Expired");
  });

  it("marks an estimate, and says when there is nothing to go on", () => {
    expect(rowTime({ timeSpent: 960, timeEstimated: true })).toBe("0:16 est.");
    expect(rowTime({ timeSpent: 0, timeEstimated: true })).toBe("not known");
    expect(rowTime({ timeSpent: 960, timeEstimated: false })).toBe("0:16");
    expect(formatTimeSpent(960, true)).toBe("about 16 min (estimated)");
    expect(formatTimeSpent(0, true)).toBe("not known");
    expect(formatTimeSpent(960, false)).toBe("16 min");
  });

  it("runs hours past a day", () => expect(hoursMinutes(27 * 3600 + 5 * 60)).toBe("27:05"));
});

describe("the choice in the address", () => {
  const id = "0402eb33-4698-407a-bd72-683d66f04e82";
  it("starts with nothing chosen and active users only", () => {
    expect(readChoice({})).toEqual({ organisations: [], includeInactive: false });
  });
  it("takes ids and all, and drops anything else", () => {
    expect(readChoice({ org: [id, "x'); drop", id], inactive: "1" })).toEqual({ organisations: [id], includeInactive: true });
    expect(readChoice({ org: ["all", id] }).organisations).toBe("all");
    expect(readChoice(Object.fromEntries([["org", choiceQuery({ organisations: [id], includeInactive: false }).slice(4)]])).organisations).toEqual([id]);
  });
});

describe("the Excel download", () => {
  it("has the totals as rows of real numbers under each organisation", () => {
    const { sheet } = progressSheet(run);
    const values = sheet.rows.map((r) => r.map((c) => (c && typeof c === "object" && "value" in c ? c.value : c)));
    expect(values[5]).toContain("Learner");
    expect(values).toHaveLength(6 + 15 + 3 + 1);
    const total = values.find((r) => r[0] === "Total – Sunrise Home Care")!;
    expect(total.slice(1, 3)).toEqual([3, 6]);
    expect(total[7]).toBe(8);
    expect(values.at(-1)!.slice(0, 3)).toEqual(["GRAND TOTAL – all selected organisations", 8, 15]);
    expect(values.at(-1)![7]).toBe(2);
  });

  it("is a workbook that opens, with the headings kept in view and repeated in print", async () => {
    const zip = await JSZip.loadAsync(await renderProgressXlsx(run));
    expect(await zip.file("xl/worksheets/sheet1.xml")!.async("string")).toContain('ySplit="6"');
    expect(await zip.file("xl/workbook.xml")!.async("string")).toContain("'Course progress'!$6:$6");
  });
});
