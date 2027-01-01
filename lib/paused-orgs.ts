import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { isPausedCompany } from "@/lib/trial";

/**
 * The companies no automatic email is sent to, or to us about: suspended, or
 * their free trial has ended. For the jobs that don't load the engine's data
 * (which carries the same set). Throws if it can't be read, so a job stops
 * rather than emailing people it shouldn't.
 */
export async function pausedOrgIds(admin: SupabaseClient, now: Date): Promise<Set<string>> {
  const orgs = await fetchAll((f, t) =>
    admin.from("organisations").select("id, status, trial_ends_at").order("id").range(f, t),
  );
  return new Set(
    orgs.filter((o) => isPausedCompany(o.status as string | null, o.trial_ends_at as string | null, now)).map((o) => o.id as string),
  );
}
