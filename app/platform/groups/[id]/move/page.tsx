import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/fetch-all";
import { loadOrgLearners } from "@/lib/org-learners";
import { DashboardShell } from "@/components/dashboard-shell";
import { MoveCarers, type Mover } from "./move-carers";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Move carers from one of a group's companies to another (GROUPS.md). */
export default async function MovePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const context = await requireRole("platform_admin");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const admin = createAdminClient();
  const [{ data: group }, { data: companies, error }] = await Promise.all([
    admin.from("company_groups").select("id, name").eq("id", id).maybeSingle(),
    admin.from("organisations").select("id, name, integration_keys(system, revoked_at)").eq("group_id", id).order("name").order("id"),
  ]);
  if (error) throw new Error(error.message);
  if (!group) notFound();
  const asked = (await searchParams).from;
  const from = companies.find((c) => c.id === asked) ?? null;

  let movers: Mover[] = [];
  if (from) {
    // Carers only: loadOrgLearners has everyone with training, managers too.
    const [rows, carers] = await Promise.all([
      loadOrgLearners(admin, from.id),
      fetchAll<{ id: string }>((f, t) =>
        admin.from("users").select("id").eq("organisation_id", from.id).eq("role", "learner").order("id").range(f, t)),
    ]);
    const carerIds = new Set(carers.map((c) => c.id));
    const { data: stopped, error: stoppedError } = await admin.rpc("records_that_stop_a_move", { p_users: [...carerIds] });
    if (stoppedError) throw new Error(stoppedError.message);
    const stoppedBy = new Map((stopped as { user_id: string; records: string[] }[]).map((p) => [p.user_id, p.records]));
    movers = rows
      .filter((r) => carerIds.has(r.id))
      .map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        left: r.status === "deactivated",
        courses: r.stats.assigned,
        completed: r.stats.completed,
        stoppedBy: (stoppedBy.get(r.id) ?? []).map((t) => t.replaceAll("_", " ")),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  return (
    <DashboardShell title="Move carers" context={context}>
      <div className="space-y-6">
        <p className="max-w-3xl text-sm text-muted-foreground">
          <Link href="/platform/groups" className="underline">{group.name}</Link>. Carers move with their login, courses,
          certificates and quiz results. Their old company&apos;s managers stop seeing them, and the new one&apos;s start.
        </p>
        <MoveCarers
          key={from?.id ?? "none"}
          companies={companies.map((c) => ({
            id: c.id as string,
            name: c.name as string,
            myRoster: (c.integration_keys as { system: string; revoked_at: string | null }[]).some((k) => k.system === "myroster" && !k.revoked_at),
          }))}
          from={from?.id ?? ""}
          movers={movers}
        />
      </div>
    </DashboardShell>
  );
}
