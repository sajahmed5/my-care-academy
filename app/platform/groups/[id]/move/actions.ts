"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Move carers, with their training, to another company in the same group
 * (GROUPS.md). move_people checks everything itself and writes both
 * companies' audit trails, in the one transaction.
 */
export async function movePeopleAction(
  from: string,
  to: string,
  userIds: string[],
): Promise<{ ok: boolean; moved?: number; error?: string }> {
  const context = await requireRole("platform_admin");
  if (!Array.isArray(userIds) || userIds.length === 0) return { ok: false, error: "Choose at least one carer." };
  const { data, error } = await createAdminClient().rpc("move_people", {
    p_users: userIds, p_from: from, p_to: to, p_actor: context.userId,
  });
  if (error) {
    // P0001 is the function's own refusal, written to be read.
    if (error.code === "P0001") return { ok: false, error: error.message };
    console.error("move_people failed:", error);
    return { ok: false, error: "Nobody was moved. Refresh and try again." };
  }
  revalidatePath("/platform/groups", "layout");
  revalidatePath("/platform/organisations", "layout");
  return { ok: true, moved: data as number };
}
