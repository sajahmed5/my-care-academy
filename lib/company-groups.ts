import { isActiveLearner, isNeverActive, type OrgLearnerRow } from "@/lib/org-learners";

/**
 * Company groups (GROUPS.md): the figures, worked out the same way as each
 * company's own Today page, so a manager and the group read the same number.
 */
export interface GroupFigures {
  staff: number;
  assigned: number;
  completed: number;
  overdue: number;
  expiring: number;
  neverSignedIn: number;
}

export interface GroupCompany extends GroupFigures {
  id: string;
  name: string;
  suspended: boolean;
}

/** One company's figures, current staff only. */
export function figuresFor(rows: OrgLearnerRow[]): GroupFigures {
  const current = rows.filter(isActiveLearner);
  const sum = (pick: (r: OrgLearnerRow) => number) => current.reduce((n, r) => n + pick(r), 0);
  return {
    staff: current.length,
    assigned: sum((r) => r.stats.assigned),
    completed: sum((r) => r.stats.completed),
    overdue: sum((r) => r.stats.overdue),
    expiring: sum((r) => r.stats.expiring),
    neverSignedIn: current.filter(isNeverActive).length,
  };
}

/** The group as a whole: every company's figures added up. */
export function groupTotals(companies: GroupFigures[]): GroupFigures {
  const sum = (key: keyof GroupFigures) => companies.reduce((n, c) => n + c[key], 0);
  return {
    staff: sum("staff"),
    assigned: sum("assigned"),
    completed: sum("completed"),
    overdue: sum("overdue"),
    expiring: sum("expiring"),
    neverSignedIn: sum("neverSignedIn"),
  };
}

/** "72%", or "None assigned": 0% would read as nobody having done theirs. */
export function completionLabel(f: Pick<GroupFigures, "assigned" | "completed">): string {
  return f.assigned > 0 ? `${Math.round((f.completed / f.assigned) * 100)}%` : "None assigned";
}
