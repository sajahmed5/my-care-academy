import { test, expect } from "@playwright/test";
import { adminDb } from "./db";
import { seeded, session } from "./roles";

/**
 * Company groups (GROUPS.md), start to finish: a platform admin sets one up,
 * the manager on its list sees both companies' totals, then names once those
 * are switched on, and a manager who isn't on it gets nothing.
 */
const GROUP = "QA Group";

test.describe.configure({ mode: "serial" });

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
