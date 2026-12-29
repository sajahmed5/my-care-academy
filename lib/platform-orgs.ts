import { STAFF_ROLES } from "@/lib/roles";
import type { SupabaseClient } from "@supabase/supabase-js";
import { staffOverAllowance } from "@/lib/organisations";
import { fetchAll } from "@/lib/fetch-all";

/** One organisation's platform-level engagement rollup. */
export interface OrgEngagementRow {
  id: string;
  name: string;
  tier: string;
  status: string; // active | suspended
  learners: number;
  assigned: number;
  completed: number;
  completionPct: number;
  overdue: number;
  /** Most recent learner activity on the site (max last_seen_at), or null. */
  lastActive: string | null;
  /** No learner active in the last 30 days (or never active). */
  dormant: boolean;
  /** How many staff its price covers, or null if none has been set. */
  staffAllowance: number | null;
  /**
   * Current staff (leavers excluded) have grown past the allowance — the
   * signal to look at its price. Nothing changes on its own.
   */
  overAllowance: boolean;
  /** When its free trial ends, or null if it isn't on one (lib/trial.ts). */
  trialEndsAt: string | null;
  createdAt: string;
}

export interface PlatformEngagement {
  orgs: OrgEngagementRow[];
  totals: {
    orgs: number;
    activeOrgs: number; // not dormant, not suspended
    dormantOrgs: number;
    suspendedOrgs: number;
    /** Active organisations that have more staff than their allowance. */
    overAllowanceOrgs: number;
    learners: number;
    completions: number;
    completionPct: number;
  };
}

const DORMANT_DAYS = 30;

/** One organisation as the engagement query returns it. */
interface OrgRecord {
  id: string;
  name: string;
  package_tier: string | null;
  status: string | null;
  staff_allowance: number | null;
  trial_ends_at: string | null;
  created_at: string;
  learners: unknown;
  staff: unknown;
  seen: { last_seen_at: string }[] | null;
  assigned: unknown;
  overdue: unknown;
  completed: unknown;
}

/** An embedded `table(count)` — PostgREST returns it as `[{ count }]`. */
const embeddedCount = (v: unknown): number =>
  (v as { count?: number }[] | null)?.[0]?.count ?? 0;

/**
 * Platform-wide engagement across every organisation, one row each.
 *
 * Every figure is counted by the database in a single request: the learner
 * and staff counts, assigned / overdue / completed, and the most recent
 * sign-in. It used to download every learner, enrolment and certificate on
 * the platform and tally them here — three whole tables on every visit to
 * the console, each silently cut off at 1,000 rows, so the numbers would have
 * stopped adding up long before anyone noticed.
 *
 * The organisations themselves are read in full, a page at a time (fetchAll):
 * one request answers at most 1,000 rows and drops the rest silently.
 */
export async function loadOrgEngagement(
  supabase: SupabaseClient,
): Promise<PlatformEngagement> {
  const today = new Date().toISOString().slice(0, 10);
  const nowMs = new Date().getTime();
  const dormantCutoff = nowMs - DORMANT_DAYS * 86_400_000;

  // Each alias is its own embedded read, filtered on its own: the filters
  // narrow what is counted, never which organisations come back.
  const orgs = await fetchAll<OrgRecord>((from, to) =>
    supabase
      .from("organisations")
      .select(
        "id, name, package_tier, status, staff_allowance, trial_ends_at, created_at, learners:users(count), staff:users(count), seen:users(last_seen_at), assigned:enrolments(count), overdue:enrolments(count), completed:certificates(count)",
      )
      .in("learners.role", STAFF_ROLES)
      // Allowances are measured against current staff, as on the organisation's own
      // page — a leaver kept for their training history is not a seat.
      .in("staff.role", STAFF_ROLES)
      .neq("staff.status", "deactivated")
      // Most recent learner sign-in: the newest one only.
      .in("seen.role", STAFF_ROLES)
      .not("seen.last_seen_at", "is", null)
      .order("last_seen_at", { referencedTable: "seen", ascending: false })
      .limit(1, { referencedTable: "seen" })
      .neq("overdue.status", "completed")
      .lte("overdue.due_date", today)
      // Two organisations can share a name; the id keeps the pages apart.
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );

  const rows: OrgEngagementRow[] = orgs.map((o) => {
    const staffAllowance = o.staff_allowance ?? null;
    const asg = embeddedCount(o.assigned);
    const cmp = embeddedCount(o.completed);
    const seen = (o.seen as { last_seen_at: string }[] | null)?.[0]?.last_seen_at;
    const activeMs = seen ? new Date(seen).getTime() : null;
    return {
      id: o.id as string,
      name: o.name as string,
      tier: (o.package_tier as string | null) ?? "core",
      status: (o.status as string | null) ?? "active",
      learners: embeddedCount(o.learners),
      assigned: asg,
      completed: cmp,
      completionPct: asg > 0 ? Math.round((cmp / asg) * 100) : 0,
      overdue: embeddedCount(o.overdue),
      lastActive: activeMs ? new Date(activeMs).toISOString() : null,
      dormant: !activeMs || activeMs < dormantCutoff,
      staffAllowance,
      overAllowance: staffOverAllowance(staffAllowance, embeddedCount(o.staff)) > 0,
      trialEndsAt: (o.trial_ends_at as string | null) ?? null,
      createdAt: o.created_at as string,
    };
  });

  const totalAssigned = rows.reduce((n, r) => n + r.assigned, 0);
  const totalCompleted = rows.reduce((n, r) => n + r.completed, 0);
  return {
    orgs: rows,
    totals: {
      orgs: rows.length,
      activeOrgs: rows.filter((r) => r.status !== "suspended" && !r.dormant).length,
      dormantOrgs: rows.filter((r) => r.status !== "suspended" && r.dormant).length,
      suspendedOrgs: rows.filter((r) => r.status === "suspended").length,
      overAllowanceOrgs: rows.filter((r) => r.overAllowance && r.status !== "suspended").length,
      learners: rows.reduce((n, r) => n + r.learners, 0),
      completions: totalCompleted,
      completionPct:
        totalAssigned > 0 ? Math.round((totalCompleted / totalAssigned) * 100) : 0,
    },
  };
}
