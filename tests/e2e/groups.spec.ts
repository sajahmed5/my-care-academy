import { test, expect } from "@playwright/test";
import { adminDb, row } from "./db";
import { seeded, session } from "./roles";

// In order: both halves use the one Groups page.
test.describe.configure({ mode: "serial" });

/**
 * Company groups (GROUPS.md), start to finish: a platform admin sets one up,
 * the manager on its list sees both companies' totals, then names once those
 * are switched on, and a manager who isn't on it gets nothing.
 */
test.describe("company groups", () => {
  const GROUP = "QA Group";

  async function tidy() {
    const { error } = await adminDb().from("company_groups").delete().eq("name", GROUP);
    if (error) throw error;
  }
  test.beforeAll(tidy);
  test.afterAll(tidy);

  test("a platform admin sets up a group, and its viewer sees it", async ({ browser }) => {
    const admin = await (await browser.newContext({ storageState: session("platformAdmin") })).newPage();
    await admin.goto("/platform/groups");
    await admin.getByLabel("New group").fill(GROUP);
    await admin.getByRole("button", { name: "Add", exact: true }).first().click();
    await expect(admin.getByText(GROUP, { exact: true })).toBeVisible();
    const add = admin.getByRole("button", { name: "Add", exact: true });
    for (const name of ["QA Empty Care Ltd", "QA Test Care Ltd"]) {
      await admin.getByLabel("Choose a company").selectOption({ label: name });
      await add.nth(1).click();
      await expect(admin.getByRole("link", { name })).toBeVisible();
    }
    const picker = admin.getByLabel("Choose a manager or office worker");
    const { data: me } = await adminDb().from("users").select("id").eq("email", process.env.QA_EMPTY_MANAGER_EMAIL!).single();
    await picker.selectOption(me!.id);
    await add.nth(2).click();
    await expect(admin.getByRole("button", { name: /^Stop .* seeing the group$/ })).toBeVisible();
    if (process.env.SHOTS) await admin.screenshot({ path: `${process.env.SHOTS}/setup.png`, fullPage: true });

    const viewer = await (await browser.newContext({ storageState: session("emptyManager") })).newPage();
    // Not Today: a company on a trial is met there by the welcome pop-up.
    await viewer.goto("/org/courses");
    await viewer.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Group" }).click();
    await expect(viewer.getByRole("heading", { name: GROUP })).toBeVisible();
    await expect(viewer.getByRole("rowheader", { name: "QA Test Care Ltd" })).toBeVisible();
    await expect(viewer.getByRole("rowheader", { name: "QA Empty Care Ltd" })).toBeVisible();
    await expect(viewer.getByRole("rowheader").getByRole("link")).toHaveCount(0);
    if (process.env.SHOTS) await viewer.screenshot({ path: `${process.env.SHOTS}/group.png`, fullPage: true });
    // Totals only: the address of a company's staff list gives nothing yet.
    await viewer.goto(`/org/group/${seeded("QA_TEST_ORG_ID")}`);
    await expect(viewer.getByText(/Fakecarer/)).toHaveCount(0);

    await admin.getByRole("checkbox", { name: /Show staff by name/ }).click();
    await expect(admin.getByRole("checkbox", { name: /Show staff by name/ })).toBeChecked();
    await viewer.goto("/org/group");
    await viewer.getByRole("link", { name: "QA Test Care Ltd" }).click();
    await expect(viewer.getByText(/Fakecarer/).first()).toBeVisible();
    if (process.env.SHOTS) await viewer.screenshot({ path: `${process.env.SHOTS}/staff.png` });
    // A company outside the group stays out of reach.
    await viewer.goto(`/org/group/${seeded("QA_OTHER_ORG_ID")}`);
    await expect(viewer.getByText("QA Other Care Ltd")).toHaveCount(0);
  });

  test("a manager who isn't on the list has no Group page", async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: session("testManager") })).newPage();
    await page.goto("/org");
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Group" })).toHaveCount(0);
    await page.goto("/org/group");
    await expect(page.getByText(GROUP)).toHaveCount(0);
  });
});

/**
 * Moving a carer to another company in the group (GROUPS.md) while they're
 * signed in: their training goes with them, they stay signed in, and what
 * they do next is saved to the new company.
 */
test.describe("moving carers", () => {
  const GROUP = "QA Move Group";
  const EMAIL = "moira@qa-move.example.com";
  const PASSWORD = "Qa-move-Passw0rd!";
  const FROM = "QA Portal Care Ltd";
  const TO = "QA Other Care Ltd";
  let carer = "";
  let group = "";

  async function tidy() {
    const db = adminDb();
    const { data } = await db.from("users").select("id").eq("email", EMAIL);
    for (const u of data ?? []) await db.auth.admin.deleteUser(u.id);
    await db.from("company_groups").delete().eq("name", GROUP);
  }
  test.beforeAll(async () => {
    await tidy();
    const db = adminDb();
    const from = seeded("QA_PORTAL_ORG_ID");
    const { data, error } = await db.auth.admin.createUser({
      email: EMAIL, password: PASSWORD, email_confirm: true,
      user_metadata: { role: "learner", organisation_id: from, full_name: "Moira Movecarer" },
    });
    if (error) throw error;
    carer = data.user.id;
    const course = await row<{ id: string }>("courses", {}, "id");
    await db.from("enrolments").insert({ organisation_id: from, user_id: carer, course_id: course.id, status: "completed", progress: 100 });
    group = (await db.from("company_groups").insert({ name: GROUP }).select("id").single()).data!.id;
    await db.from("organisations").update({ group_id: group }).in("id", [from, seeded("QA_OTHER_ORG_ID")]);
  });
  test.afterAll(tidy);

  test("a signed-in carer is moved with their training and carries on", async ({ browser }) => {
    const theirs = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await theirs.goto("/login");
    await theirs.getByLabel("Email").fill(EMAIL);
    await theirs.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await theirs.getByRole("button", { name: "Sign in" }).click();
    await theirs.waitForURL((u) => u.pathname.startsWith("/learn"));
    await theirs.goto("/learn/modules/all");
    const enrol = theirs.getByRole("main").getByRole("button", { name: "Enrol", exact: true }).first();
    await expect(enrol).toBeVisible();

    const admin = await (await browser.newContext({ storageState: session("platformAdmin") })).newPage();
    await admin.goto("/platform/groups");
    await admin.getByRole("link", { name: "Move carers" }).click();
    await admin.getByLabel("From").selectOption({ label: FROM });
    await admin.getByRole("checkbox", { name: "Choose Moira Movecarer" }).check();
    // Managers aren't carers, so they're not on the list to choose.
    await expect(admin.getByText("Pat Portalmanager")).toHaveCount(0);
    await admin.getByLabel("To", { exact: true }).selectOption({ label: TO });
    await expect(admin.getByRole("note")).toContainText("MyRoster");
    if (process.env.SHOTS) await admin.screenshot({ path: `${process.env.SHOTS}/move.png`, fullPage: true });
    admin.on("dialog", (d) => d.accept());
    await admin.getByRole("button", { name: "Move 1 carer" }).click();
    await expect(admin.getByRole("status").filter({ hasText: `1 carer moved to ${TO}` })).toBeVisible();
    await expect(admin.getByText("Moira Movecarer")).toHaveCount(0);

    // Their page was open all along. The first press only catches them up:
    // nothing may be saved to the company they've left.
    await enrol.click();
    await theirs.waitForURL((u) => u.pathname === "/learn");
    const orgs = async () => new Set((await adminDb().from("enrolments").select("organisation_id").eq("user_id", carer)).data!.map((e) => e.organisation_id));
    expect(await orgs()).toEqual(new Set([seeded("QA_OTHER_ORG_ID")]));
    // Catching up ends in a full page load, which can cut this one short.
    await expect(() => theirs.goto("/learn/modules/all")).toPass();
    await enrol.click();
    await expect.poll(async () => (await adminDb().from("enrolments").select("id").eq("user_id", carer)).data!.length).toBe(2);
    expect(await orgs()).toEqual(new Set([seeded("QA_OTHER_ORG_ID")]));

    // And their new manager has them.
    const manager = await (await browser.newContext({ storageState: session("otherManager") })).newPage();
    await manager.goto(`/org/learners`);
    await expect(manager.getByText("Moira Movecarer").first()).toBeVisible();
  });

  test("someone with a supervision here can't be chosen, and it says why", async ({ browser }) => {
    const db = adminDb();
    const zed = await row<{ id: string }>("users", { email: process.env.QA_PORTAL_STAFF_EMAIL }, "id");
    const { data: sup } = await db.from("supervisions").insert({ organisation_id: seeded("QA_PORTAL_ORG_ID"), user_id: zed.id, held_on: "2026-12-01" }).select("id").single();
    try {
      const admin = await (await browser.newContext({ storageState: session("platformAdmin") })).newPage();
      await admin.goto(`/platform/groups/${group}/move?from=${seeded("QA_PORTAL_ORG_ID")}`);
      await expect(admin.getByRole("checkbox", { name: "Choose Zed Portalstaff" })).toBeDisabled();
      await expect(admin.getByText(/holds other records about them: supervisions/)).toBeVisible();
      if (process.env.SHOTS) await admin.screenshot({ path: `${process.env.SHOTS}/stopped.png`, fullPage: true });
    } finally {
      await db.from("supervisions").delete().eq("id", sup!.id);
    }
  });

  test("nobody but a platform admin opens the page", async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: session("portalManager") })).newPage();
    await page.goto(`/platform/groups/${group}/move`);
    await expect(page.getByLabel("From")).toHaveCount(0);
  });
});
