import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunked, fetchAll } from "@/lib/fetch-all";
import { buildProgressReport, type ProgressChoice, type ProgressReport, type ProgressRow } from "./course-progress";
import { ukToday } from "./working-days";

/**
 * Reads the Learner Course Progress Report. It crosses companies, so callers
 * must have checked the platform role first; RLS holds as well, since it's
 * read as the person signed in.
 */

export interface ProgressRun {
  report: ProgressReport;
  chosen: { id: string; name: string }[];
  includeInactive: boolean;
  runAt: Date;
}

/** Every organisation, for the picker. */
export function progressOrganisations(db: SupabaseClient): Promise<{ id: string; name: string }[]> {
  return fetchAll((from, to) => db.from("organisations").select("id, name").order("name").order("id").range(from, to));
}

interface EnrolmentRow {
  organisation_id: string;
  user_id: string;
  status: string;
  progress: number | null;
  time_spent: number | null;
  time_spent_original: number | null;
  attempt_count: number | null;
  assigned_at: string | null;
  due_date: string | null;
  users: { full_name: string | null; email: string } | null;
  courses: { title: string } | null;
}

/** Null when no organisation has been chosen: the report never runs by itself. */
export async function runCourseProgress(
  db: SupabaseClient,
  organisations: { id: string; name: string }[],
  choice: ProgressChoice,
  runAt = new Date(),
): Promise<ProgressRun | null> {
  const wanted = choice.organisations;
  const chosen = wanted === "all" ? organisations : organisations.filter((o) => wanted.includes(o.id));
  if (chosen.length === 0) return null;
  const nameOf = new Map(chosen.map((o) => [o.id, o.name]));
  const rows: ProgressRow[] = [];
  for (const ids of chunked(chosen.map((o) => o.id))) {
    const got = await fetchAll<EnrolmentRow>((from, to) => {
      let q = db
        .from("enrolments")
        .select(
          "organisation_id, user_id, status, progress, time_spent, time_spent_original, attempt_count, assigned_at, due_date, users!inner(full_name, email, status), courses!inner(title)",
        )
        .in("organisation_id", ids);
      if (!choice.includeInactive) q = q.eq("users.status", "active");
      return q.order("id").range(from, to) as unknown as PromiseLike<{ data: EnrolmentRow[] | null; error: { message: string } | null }>;
    });
    for (const e of got) {
      rows.push({
        organisationId: e.organisation_id,
        organisation: nameOf.get(e.organisation_id)!,
        userId: e.user_id,
        learner: e.users?.full_name?.trim() || e.users?.email || "No name",
        course: e.courses?.title ?? "",
        assignedOn: e.assigned_at ? ukToday(new Date(e.assigned_at)) : null,
        status: e.status,
        progress: e.progress,
        timeSpent: e.time_spent,
        timeEstimated: e.time_spent_original !== null,
        attempts: e.attempt_count,
        dueOn: e.due_date,
      });
    }
  }
  return { report: buildProgressReport(chosen, rows, ukToday(runAt)), chosen, includeInactive: choice.includeInactive, runAt };
}
