import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, cleanup, createOrg, createUser, signIn } from "./helpers";

/**
 * Moving carers between a group's companies (GROUPS.md): everything of theirs
 * goes or nothing does, and only the service role can do it.
 */
const RUN = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const PW = "Test-Passw0rd!";
const email = (l: string) => `move-${l}-${RUN}@example.test`;
const admin = adminClient();
const TRAINING = ["enrolments", "quiz_attempts", "certificates", "content_question_stars", "care_cert_observations", "care_cert_signoffs"];
let a: string, b: string, outside: string, group: string, course: string;
let manager: string, managerB: string, mover: string, stayer: string, held: string;

const move = (users: string[], from = a, to = b) =>
  admin.rpc("move_people", { p_users: users, p_from: from, p_to: to, p_actor: null });
async function must(q: PromiseLike<{ error: unknown }>) {
  const { error } = await q;
  if (error) throw error;
}
async function orgsOf(table: string, user: string) {
  const { data, error } = await admin.from(table).select("organisation_id").eq("user_id", user);
  if (error) throw error;
  return data.map((r) => r.organisation_id);
}
const orgOf = async (user: string) => (await admin.from("users").select("organisation_id").eq("id", user).single()).data?.organisation_id;

beforeAll(async () => {
  [a, b, outside] = await Promise.all(["A", "B", "Outside"].map((n) => createOrg(`Move ${n} ${RUN}`)));
  group = (await admin.from("company_groups").insert({ name: `Move ${RUN}` }).select("id").single()).data!.id;
  await must(admin.from("organisations").update({ group_id: group }).in("id", [a, b]));
  const person = (l: string, role: "org_admin" | "learner", org: string) =>
    createUser({ email: email(l), password: PW, role, organisationId: org, fullName: l });
  [manager, managerB, mover, stayer, held] = await Promise.all([
    person("manager", "org_admin", a), person("manager-b", "org_admin", b),
    person("mover", "learner", a), person("stayer", "learner", a), person("held", "learner", a),
  ]);
  course = (await admin.from("courses").select("id").limit(1).single()).data!.id;
  await must(admin.from("users").update({ external_ref: "ref-1" }).eq("id", mover));
  for (const u of [mover, stayer]) {
    const own = { organisation_id: a, user_id: u };
    await must(admin.from("enrolments").insert({ ...own, course_id: course, status: "completed", progress: 100, due_date: "2027-01-31" }));
    await must(admin.from("quiz_attempts").insert({ ...own, course_id: course, question_ids: [], score: 90, passed: true }));
    await must(admin.from("certificates").insert({ ...own, course_id: course, certificate_number: `MOVE-${u}` }));
    await must(admin.from("content_question_stars").insert({ ...own, course_id: course, question_key: "q1" }));
    await must(admin.from("care_cert_observations").insert({ ...own, standard_no: 1 }));
    await must(admin.from("care_cert_signoffs").insert({ ...own, signed_by: manager }));
  }
  await must(admin.from("supervisions").insert({ organisation_id: a, user_id: held, supervisor_id: manager, held_on: "2026-12-01" }));
}, 60_000);

afterAll(async () => {
  await cleanup([manager, managerB, mover, stayer, held], [a, b, outside]);
  await admin.from("company_groups").delete().eq("id", group);
});

describe("a move that isn't allowed changes nothing", () => {
  it("out of the group, a manager, someone from elsewhere, or nobody", async () => {
    expect((await move([mover], a, outside)).error?.message).toMatch(/same group/);
    expect((await move([mover], a, a)).error?.message).toMatch(/two different/);
    expect((await move([mover, manager])).error?.message).toMatch(/isn't a carer/);
    expect((await move([mover, managerB])).error?.message).toMatch(/isn't a carer/);
    expect((await move([])).error?.message).toMatch(/at least one/);
    expect(await orgOf(mover)).toBe(a);
  });

  it("someone the company holds other records about, and everyone chosen with them", async () => {
    const { data } = await admin.rpc("records_that_stop_a_move", { p_users: [mover, held] });
    expect(data).toEqual([{ user_id: held, records: ["supervisions"] }]);
    expect((await move([mover, held])).error?.message).toMatch(/other records/);
    expect([await orgOf(mover), await orgOf(held)]).toEqual([a, a]);
  });

  it("to a company that's suspended, or where they already are", async () => {
    await must(admin.from("organisations").update({ status: "suspended" }).eq("id", b));
    expect((await move([mover])).error?.message).toMatch(/suspended/);
    await must(admin.from("organisations").update({ status: "active" }).eq("id", b));
    await must(admin.from("users").update({ external_ref: "ref-1" }).eq("id", managerB));
    expect((await move([mover])).error?.message).toMatch(/same MyRoster carer/);
    await must(admin.from("users").update({ external_ref: null }).eq("id", managerB));
  });

  it("asked for by anyone but the service role", async () => {
    const client = await signIn(email("manager"), PW);
    expect((await client.rpc("move_people", { p_users: [mover], p_from: a, p_to: b, p_actor: manager })).error).not.toBeNull();
    expect((await client.rpc("records_that_stop_a_move", { p_users: [mover] })).error).not.toBeNull();
    expect(await orgOf(mover)).toBe(a);
  });
});

describe("a move", () => {
  it("takes the carer and all their training, and nobody else's", async () => {
    const before = (await admin.from("enrolments").select("status, progress, due_date, assigned_at").eq("user_id", mover).single()).data;
    const { data, error } = await move([mover, mover]);
    expect(error).toBeNull();
    expect(data).toBe(1);
    expect([await orgOf(mover), await orgOf(stayer)]).toEqual([b, a]);
    for (const t of TRAINING) {
      expect(await orgsOf(t, mover), t).toEqual([b]);
      expect(await orgsOf(t, stayer), t).toEqual([a]);
    }
    expect((await admin.from("enrolments").select("status, progress, due_date, assigned_at").eq("user_id", mover).single()).data).toEqual(before);
    expect((await admin.from("users").select("external_ref").eq("id", mover).single()).data?.external_ref).toBe("ref-1");
  });

  it("is seen by the new company's manager and not the old one's", async () => {
    const [old, now] = await Promise.all([signIn(email("manager"), PW), signIn(email("manager-b"), PW)]);
    for (const t of ["certificates", "enrolments"]) {
      expect((await old.from(t).select("id").eq("user_id", mover)).data).toEqual([]);
      expect((await now.from(t).select("id").eq("user_id", mover)).data).toHaveLength(1);
    }
  });

  it("is in both companies' audit trails", async () => {
    const { data } = await admin.from("audit_logs").select("organisation_id, action").eq("entity_id", mover).like("action", "user.moved%");
    expect(data).toHaveLength(2);
    expect(data).toEqual(expect.arrayContaining([
      { organisation_id: a, action: "user.moved_out" }, { organisation_id: b, action: "user.moved_in" },
    ]));
  });
});

it("can be moved back", async () => {
  expect((await move([mover], b, a)).error).toBeNull();
  for (const t of TRAINING) expect(await orgsOf(t, mover), t).toEqual([a]);
});
