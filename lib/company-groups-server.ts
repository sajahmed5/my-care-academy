import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { isConsoleRole, requireConsole, type UserContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { figuresFor, type GroupCompany } from "@/lib/company-groups";
import { loadOrgLearners, type OrgLearnerRow } from "@/lib/org-learners";

export interface ViewedGroup {
  id: string;
  name: string;
  showsNames: boolean;
  companies: { id: string; name: string; suspended: boolean }[];
}

/**
 * The group this person may look at, or null. THE check for every group
 * page: the reads after it use the service role, which skips row-level
 * security, so nothing about another company is read until this has passed.
 *
 * Their own company has to be in the group as well as their name on its list,
 * both read now rather than from the session: a company taken out of a group
 * takes its people's view with it at once.
 */
export const groupFor = cache(async (userId: string): Promise<ViewedGroup | null> => {
  const admin = createAdminClient();
  const { data: me } = await admin
    .from("users")
    .select("role, status, organisations(group_id)")
    .eq("id", userId)
    .maybeSingle();
  const groupId = (me?.organisations as unknown as { group_id: string | null } | null)?.group_id;
  if (!me || !groupId || !isConsoleRole(me.role) || me.status === "deactivated") return null;

  const { data: viewer } = await admin
    .from("company_group_viewers")
    .select("group_id")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!viewer) return null;

  const [{ data: group }, { data: companies, error }] = await Promise.all([
    admin.from("company_groups").select("id, name, shows_names").eq("id", groupId).maybeSingle(),
    admin.from("organisations").select("id, name, status").eq("group_id", groupId).order("name").order("id"),
  ]);
  if (error) throw new Error(`The group's companies could not be read: ${error.message}`);
  if (!group) return null;
  return {
    id: group.id as string,
    name: group.name as string,
    showsNames: group.shows_names as boolean,
    companies: (companies ?? []).map((c) => ({
      id: c.id as string,
      name: c.name as string,
      suspended: c.status === "suspended",
    })),
  };
});

/** Require someone who can see a group; anyone else gets page not found. */
export async function requireGroupViewer(): Promise<{ context: UserContext; group: ViewedGroup }> {
  const context = await requireConsole();
  const group = await groupFor(context.userId);
  if (!group) notFound();
  return { context, group };
}

/** Every company in the group with its figures. No names leave this function. */
export async function loadGroupCompanies(group: ViewedGroup): Promise<GroupCompany[]> {
  const admin = createAdminClient();
  return Promise.all(
    group.companies.map(async (c) => ({ ...c, ...figuresFor(await loadOrgLearners(admin, c.id)) })),
  );
}

/** One company's staff, by name: only in this group, and only if it shows names. */
export async function loadGroupStaff(
  group: ViewedGroup,
  companyId: string,
): Promise<{ name: string; rows: OrgLearnerRow[] } | null> {
  const company = group.companies.find((c) => c.id === companyId);
  if (!company || !group.showsNames) return null;
  const rows = await loadOrgLearners(createAdminClient(), company.id);
  // Names and training only: their email addresses stay with their company.
  return { name: company.name, rows: rows.map((r) => ({ ...r, email: null })) };
}
