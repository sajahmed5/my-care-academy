"use server";

import { revalidatePath } from "next/cache";
import { isConsoleRole, requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";

/**
 * Setting up company groups (GROUPS.md). Platform admins only; every write
 * goes through the service role, and each one is in the audit trail.
 */
type Result = { ok: boolean; error?: string };
const failed = (error: string): Result => ({ ok: false, error });
const GONE = "That changed while you had the page open. Refresh and try again.";

function cleanName(raw: string): string | null {
  const name = String(raw ?? "").trim();
  return name.length >= 1 && name.length <= 120 ? name : null;
}

export async function createGroupAction(rawName: string): Promise<Result> {
  const context = await requireRole("platform_admin");
  const name = cleanName(rawName);
  if (!name) return failed("Give the group a name, up to 120 characters.");
  const { data, error } = await createAdminClient().from("company_groups").insert({ name }).select("id").single();
  if (error) return failed(error.message);
  await logAudit({ context, action: "company_group.created", entity: "company_group", entityId: data.id, detail: { name } });
  revalidatePath("/platform/groups");
  return { ok: true };
}

export async function updateGroupAction(groupId: string, change: { name?: string; showsNames?: boolean }): Promise<Result> {
  const context = await requireRole("platform_admin");
  const patch: { name?: string; shows_names?: boolean } = {};
  if (change.name !== undefined) {
    const name = cleanName(change.name);
    if (!name) return failed("Give the group a name, up to 120 characters.");
    patch.name = name;
  }
  if (change.showsNames !== undefined) patch.shows_names = change.showsNames === true;
  const { data, error } = await createAdminClient().from("company_groups").update(patch).eq("id", groupId).select("id");
  if (error) return failed(error.message);
  if (!data?.length) return failed(GONE);
  await logAudit({ context, action: "company_group.updated", entity: "company_group", entityId: groupId, detail: patch });
  revalidatePath("/platform/groups");
  return { ok: true };
}

/** Deleting a group lets its companies go; nothing in the companies changes. */
export async function deleteGroupAction(groupId: string): Promise<Result> {
  const context = await requireRole("platform_admin");
  const { data, error } = await createAdminClient().from("company_groups").delete().eq("id", groupId).select("name");
  if (error) return failed(error.message);
  if (!data?.length) return failed(GONE);
  await logAudit({ context, action: "company_group.deleted", entity: "company_group", entityId: groupId, detail: { name: data[0].name } });
  revalidatePath("/platform/groups");
  return { ok: true };
}

export async function addCompanyAction(groupId: string, orgId: string): Promise<Result> {
  const context = await requireRole("platform_admin");
  // Only a company in no group: taking one from another group is two steps, on purpose.
  const { data, error } = await createAdminClient()
    .from("organisations").update({ group_id: groupId }).eq("id", orgId).is("group_id", null).select("id");
  if (error) return failed(error.message);
  if (!data?.length) return failed("That company is already in a group. Take it out of that one first.");
  await logAudit({ context, organisationId: orgId, action: "company_group.company_added", entity: "company_group", entityId: groupId });
  revalidatePath("/platform/groups");
  return { ok: true };
}

export async function removeCompanyAction(groupId: string, orgId: string): Promise<Result> {
  const context = await requireRole("platform_admin");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organisations").update({ group_id: null }).eq("id", orgId).eq("group_id", groupId).select("id");
  if (error) return failed(error.message);
  if (!data?.length) return failed(GONE);
  // Its people lost the view the moment it left (groupFor); their names come
  // off the list too, so putting it back later doesn't quietly restore them.
  const { data: viewers, error: readError } = await admin
    .from("company_group_viewers").select("user_id, users!inner(organisation_id)").eq("group_id", groupId).eq("users.organisation_id", orgId);
  const ids = (viewers ?? []).map((v) => v.user_id as string);
  const { error: clearError } = ids.length
    ? await admin.from("company_group_viewers").delete().eq("group_id", groupId).in("user_id", ids)
    : { error: null };
  await logAudit({ context, organisationId: orgId, action: "company_group.company_removed", entity: "company_group", entityId: groupId });
  revalidatePath("/platform/groups");
  if (readError || clearError) return failed("The company is out of the group, but its people are still listed. Remove them below.");
  return { ok: true };
}

export async function addViewerAction(groupId: string, userId: string): Promise<Result> {
  const context = await requireRole("platform_admin");
  const admin = createAdminClient();
  const { data: user } = await admin
    .from("users").select("role, status, organisation_id, organisations(group_id)").eq("id", userId).maybeSingle();
  const inGroup = (user?.organisations as unknown as { group_id: string | null } | null)?.group_id === groupId;
  if (!user || !inGroup || !isConsoleRole(user.role) || user.status === "deactivated") {
    return failed("Pick a manager or office worker from one of the group's companies.");
  }
  const { error } = await admin.from("company_group_viewers").upsert({ group_id: groupId, user_id: userId });
  if (error) return failed(error.message);
  await logAudit({ context, organisationId: user.organisation_id, action: "company_group.viewer_added", entity: "company_group", entityId: groupId, detail: { user_id: userId } });
  revalidatePath("/platform/groups");
  return { ok: true };
}

export async function removeViewerAction(groupId: string, userId: string): Promise<Result> {
  const context = await requireRole("platform_admin");
  const { data, error } = await createAdminClient()
    .from("company_group_viewers").delete().eq("group_id", groupId).eq("user_id", userId).select("user_id");
  if (error) return failed(error.message);
  if (!data?.length) return failed(GONE);
  await logAudit({ context, action: "company_group.viewer_removed", entity: "company_group", entityId: groupId, detail: { user_id: userId } });
  revalidatePath("/platform/groups");
  return { ok: true };
}
