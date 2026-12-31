/**
 * The Learner Course Progress Report (issue report 106, Ammara's spec of
 * 17 Dec 2026): every course a learner has been assigned, across the
 * organisations chosen, with a total for each organisation and a grand
 * total. For the platform's admins only: it reads across companies.
 *
 * This file is the rules, with nothing read from anywhere, so the screen,
 * the PDF and the Excel download all show the same figures.
 */

export const COURSE_PROGRESS_TITLE = "Learner Course Progress Report";
export const COURSE_PROGRESS_PATH = "/platform/bespoke-reports/course-progress";

/** One course assigned to one learner, as the database has it. */
export interface ProgressRow {
  organisationId: string;
  organisation: string;
  userId: string;
  learner: string;
  course: string;
  /** The UK day it was assigned. */
  assignedOn: string | null;
  status: string;
  /** 0 to 100. */
  progress: number | null;
  /** Seconds: the spec assumed minutes, but enrolments.time_spent is seconds. */
  timeSpent: number | null;
  /** The time is an estimate: the timer's own figure was wrong. */
  timeEstimated?: boolean;
  attempts: number | null;
  dueOn: string | null;
}

export interface DetailRow extends ProgressRow {
  overdue: boolean;
}

export interface Totals {
  learners: number;
  courses: number;
  completed: number;
  /** Passed once, but the certificate has run out: not counted as completed. */
  expired: number;
  /** Share of rows completed, 0 to 1; null with no rows. */
  completeRate: number | null;
  /** Mean progress over the rows that have one, 0 to 100. */
  averageProgress: number | null;
  timeSpent: number;
  attempts: number;
  /** Mean attempts over completed courses: how many it takes to pass. */
  attemptsToComplete: number | null;
  overdue: number;
}

export interface OrganisationBlock {
  id: string;
  name: string;
  rows: DetailRow[];
  totals: Totals;
}

export interface ProgressReport {
  organisations: OrganisationBlock[];
  grand: Totals;
}

const STATUS_LABELS: Record<string, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  completed: "Completed",
  expired: "Expired",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Past its due date on the day the report is run, and not completed. */
export function isOverdue(row: Pick<ProgressRow, "dueOn" | "status">, runOn: string): boolean {
  return row.dueOn !== null && row.dueOn < runOn && row.status !== "completed";
}

/** The mean of what is there: a blank is left out, not counted as nought. */
function mean(values: (number | null)[]): number | null {
  const there = values.filter((v): v is number => v !== null);
  return there.length ? there.reduce((a, b) => a + b, 0) / there.length : null;
}

const sum = (values: (number | null)[]): number => values.reduce<number>((a, b) => a + (b ?? 0), 0);

/** Totals are always worked out from the detail rows, never from other totals. */
export function totalsOf(rows: DetailRow[]): Totals {
  const count = (status: string) => rows.filter((r) => r.status === status).length;
  const completed = count("completed");
  return {
    learners: new Set(rows.map((r) => r.userId)).size,
    courses: rows.length,
    completed,
    expired: count("expired"),
    completeRate: rows.length ? completed / rows.length : null,
    averageProgress: mean(rows.map((r) => r.progress)),
    timeSpent: sum(rows.map((r) => r.timeSpent)),
    attempts: sum(rows.map((r) => r.attempts)),
    attemptsToComplete: mean(rows.filter((r) => r.status === "completed").map((r) => r.attempts)),
    overdue: rows.filter((r) => r.overdue).length,
  };
}

const by = (a: string, b: string) => a.localeCompare(b, "en-GB", { sensitivity: "base" });

/**
 * The report: the chosen organisations in name order (one with nothing
 * assigned still shows, with a total of nought), learners and their courses
 * in order inside each.
 */
export function buildProgressReport(chosen: { id: string; name: string }[], rows: ProgressRow[], runOn: string): ProgressReport {
  const byOrg = new Map<string, DetailRow[]>(chosen.map((o) => [o.id, []]));
  for (const r of rows) byOrg.get(r.organisationId)?.push({ ...r, overdue: isOverdue(r, runOn) });
  const organisations = [...chosen]
    .sort((a, b) => by(a.name, b.name))
    .map((o) => {
      const own = byOrg.get(o.id)!.sort((a, b) => by(a.learner, b.learner) || a.userId.localeCompare(b.userId) || by(a.course, b.course));
      return { id: o.id, name: o.name, rows: own, totals: totalsOf(own) };
    });
  return { organisations, grand: totalsOf(organisations.flatMap((o) => o.rows)) };
}

/** Seconds as hours and minutes, the hours running past 24: "27:05". */
export function hoursMinutes(seconds: number): string {
  const minutes = Math.round(Math.max(0, seconds) / 60);
  return `${Math.floor(minutes / 60).toLocaleString("en-GB")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** One row's time, an estimate marked as one: "0:16 est.", or "not known" where there was nothing to go on. */
export function rowTime(r: Pick<ProgressRow, "timeSpent" | "timeEstimated">): string {
  if (r.timeSpent === null) return "";
  if (!r.timeEstimated) return hoursMinutes(r.timeSpent);
  return r.timeSpent > 0 ? `${hoursMinutes(r.timeSpent)} est.` : "not known";
}

export const percent = (share: number | null): string => (share === null ? "—" : `${Math.round(share * 100)}%`);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
export const oneDecimal = (n: number | null): string => (n === null ? "—" : n.toFixed(1));

// ─── What was asked for, in the address ─────────────────────────────────────

export interface ProgressChoice {
  /** "all", or the organisations ticked. Empty until someone chooses. */
  organisations: "all" | string[];
  includeInactive: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readChoice(params: { org?: string | string[]; inactive?: string | string[] }): ProgressChoice {
  const orgs = [params.org ?? []].flat();
  return {
    organisations: orgs.includes("all") ? "all" : [...new Set(orgs.filter((o) => UUID.test(o)))],
    includeInactive: [params.inactive ?? []].flat().includes("1"),
  };
}

export function choiceQuery(choice: ProgressChoice): string {
  const q = new URLSearchParams();
  for (const id of choice.organisations === "all" ? ["all"] : choice.organisations) q.append("org", id);
  if (choice.includeInactive) q.set("inactive", "1");
  return q.toString();
}

export const usersLabel = (includeInactive: boolean): string => (includeInactive ? "All users, inactive included" : "Active users only");
