import { CONSOLE_ROLES, requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/fetch-all";
import { DashboardShell } from "@/components/dashboard-shell";
import { GroupCard, NewGroup, type GroupPerson } from "./group-card";

interface Company { id: string; name: string; group_id: string | null }
interface Person { id: string; full_name: string | null; email: string; organisation_id: string | null }

/** Which companies are seen together, and by whom (GROUPS.md). */
export default async function GroupsPage() {
  const context = await requireRole("platform_admin");
  const supabase = await createClient();
  const [groups, companies, people, viewers] = await Promise.all([
    fetchAll<{ id: string; name: string; shows_names: boolean }>((f, t) =>
      supabase.from("company_groups").select("id, name, shows_names").order("name").order("id").range(f, t)),
    fetchAll<Company>((f, t) =>
      supabase.from("organisations").select("id, name, group_id").order("name").order("id").range(f, t)),
    fetchAll<Person>((f, t) =>
      supabase.from("users").select("id, full_name, email, organisation_id").in("role", CONSOLE_ROLES).neq("status", "deactivated").order("full_name").order("id").range(f, t)),
    fetchAll<{ group_id: string; user_id: string }>((f, t) =>
      supabase.from("company_group_viewers").select("group_id, user_id").order("group_id").order("user_id").range(f, t)),
  ]);
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  const free = companies.filter((c) => !c.group_id).map(({ id, name }) => ({ id, name }));

  return (
    <DashboardShell title="Company groups" context={context}>
      <div className="space-y-6">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Companies seen together on one page, such as the regions of one company or the franchises under one name. Each
          company keeps its own staff, managers and bill.
        </p>
        <NewGroup />
        {groups.map((g) => {
          const members = companies.filter((c) => c.group_id === g.id);
          const ids = new Set(members.map((c) => c.id));
          const seeing = new Set(viewers.filter((v) => v.group_id === g.id).map((v) => v.user_id));
          const candidates: GroupPerson[] = people
            .filter((p) => p.organisation_id && ids.has(p.organisation_id))
            .map((p) => ({ id: p.id, name: p.full_name || p.email, company: companyName.get(p.organisation_id!) ?? "" }));
          return (
            <GroupCard
              key={g.id}
              group={{ id: g.id, name: g.name, showsNames: g.shows_names }}
              companies={members.map(({ id, name }) => ({ id, name }))}
              freeCompanies={free}
              viewers={candidates.filter((p) => seeing.has(p.id))}
              otherPeople={candidates.filter((p) => !seeing.has(p.id))}
            />
          );
        })}
      </div>
    </DashboardShell>
  );
}
