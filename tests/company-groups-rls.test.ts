import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient, cleanup, createOrg, createUser, signIn } from "./helpers";
import { groupFor, loadGroupCompanies, loadGroupStaff } from "../lib/company-groups-server";

/**
 * Company groups (GROUPS.md): a viewer sees the companies in their group and
 * no others, names only when the group shows them, and being in a group opens
 * nothing through the Data API.
 */
const RUN = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const PW = "Test-Passw0rd!";
const email = (l: string) => `groups-${l}-${RUN}@example.test`;
const admin = adminClient();
let a: string, b: string, outside: string, group: string;
let viewer: string, colleague: string, carer: string, carerB: string;
let viewerClient: SupabaseClient;

beforeAll(async () => {
  [a, b, outside] = await Promise.all(["A", "B", "Outside"].map((n) => createOrg(`Groups ${n} ${RUN}`)));
  const { data, error } = await admin.from("company_groups").insert({ name: `Group ${RUN}` }).select("id").single();
  if (error) throw error;
  group = data.id;
  await admin.from("organisations").update({ group_id: group }).in("id", [a, b]);
  viewer = await createUser({ email: email("viewer"), password: PW, role: "org_admin", organisationId: a });
  colleague = await createUser({ email: email("colleague"), password: PW, role: "org_admin", organisationId: a });
  carer = await createUser({ email: email("carer"), password: PW, role: "learner", organisationId: a });
  carerB = await createUser({ email: email("carer-b"), password: PW, role: "learner", organisationId: b, fullName: "Bea Carer" });
  await admin.from("company_group_viewers").insert([{ group_id: group, user_id: viewer }, { group_id: group, user_id: carer }]);
  viewerClient = await signIn(email("viewer"), PW);
}, 60_000);

afterAll(async () => {
  await cleanup([viewer, colleague, carer, carerB], [a, b, outside]);
  await admin.from("company_groups").delete().eq("id", group);
});

describe("who can see a group", () => {
  it("someone on its list sees its companies and no others", async () => {
    const g = await groupFor(viewer);
    expect(g?.companies.map((c) => c.id).sort()).toEqual([a, b].sort());
    expect((await loadGroupCompanies(g!)).find((c) => c.id === b)?.staff).toBe(1);
  });

  it("a manager who isn't on the list, and a carer who is, see nothing", async () => {
    expect(await groupFor(colleague)).toBeNull();
    expect(await groupFor(carer)).toBeNull();
  });

  it("names only when the group shows them, and never outside it", async () => {
    expect(await loadGroupStaff((await groupFor(viewer))!, b)).toBeNull();
    await admin.from("company_groups").update({ shows_names: true }).eq("id", group);
    const g = (await groupFor(viewer))!;
    expect((await loadGroupStaff(g, b))?.rows.map((r) => r.name)).toEqual(["Bea Carer"]);
    expect((await loadGroupStaff(g, b))?.rows[0].email).toBeNull();
    expect(await loadGroupStaff(g, outside)).toBeNull();
  });

  it("loses the view when their company leaves the group, or they do", async () => {
    await admin.from("organisations").update({ group_id: null }).eq("id", a);
    expect(await groupFor(viewer)).toBeNull();
    await admin.from("organisations").update({ group_id: group }).eq("id", a);
    await admin.from("users").update({ status: "deactivated" }).eq("id", viewer);
    expect(await groupFor(viewer)).toBeNull();
    await admin.from("users").update({ status: "active" }).eq("id", viewer);
    expect(await groupFor(viewer)).not.toBeNull();
  });
});

describe("the Data API", () => {
  it("still shows a viewer only their own company", async () => {
    const { data: orgs } = await viewerClient.from("organisations").select("id");
    expect(orgs?.map((o) => o.id)).toEqual([a]);
    const { data: people } = await viewerClient.from("users").select("id").eq("organisation_id", b);
    expect(people).toEqual([]);
  });

  it("lets nobody read or change a group, or put their company in one", async () => {
    expect((await viewerClient.from("company_groups").select("id")).data).toEqual([]);
    expect((await viewerClient.from("company_group_viewers").select("user_id")).data).toEqual([]);
    expect((await viewerClient.from("company_group_viewers").insert({ group_id: group, user_id: colleague })).error).not.toBeNull();
    expect((await viewerClient.from("company_groups").update({ shows_names: false }).eq("id", group)).error).not.toBeNull();
    await viewerClient.from("organisations").update({ group_id: null }).eq("id", a);
    const { data } = await admin.from("organisations").select("group_id").eq("id", a).single();
    expect(data?.group_id).toBe(group);
  });
});
