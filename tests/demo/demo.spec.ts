import { expect, test, type Page } from "@playwright/test";

const problems: string[] = [], outside: string[] = [];
test.beforeEach(({ page, baseURL }) => {
  problems.length = outside.length = 0;
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  page.on("request", (r) => { if (/^http/.test(r.url()) && new URL(r.url()).origin !== new URL(baseURL!).origin) outside.push(r.url()); });
});
// Nothing breaks, and nothing is sent anywhere else.
test.afterEach(() => { expect(problems).toEqual([]); expect(outside).toEqual([]); });

const card = (p: Page, n: string) => p.locator(`[data-employee="${n}"]`);
const enter = async (p: Page, who = "Arjun Mehta") => { await p.goto("./"); await expect(p).toHaveURL(/login\/$/); await p.getByRole("button", { name: who }).click(); await expect(p.locator("[data-employee]").first()).toBeVisible(); };
const open = async (p: Page, n: string) => { await card(p, n).getByRole("button", { name: n }).click(); return p.getByRole("dialog"); };

test("a manager adds, completes and keeps a task, then starts over", async ({ page }) => {
  await enter(page);
  await expect(page.getByText("Demonstration data.")).toBeVisible();
  await expect(page.locator("[data-employee]")).toHaveCount(6);
  let d = await open(page, "Noah Tremblay");
  await d.getByRole("button", { name: "Manage Tasks" }).click(); await d.getByRole("button", { name: "Add New Task" }).click();
  await d.getByLabel("Task / deliverable").fill("Shown in the demo"); await d.getByRole("button", { name: "Add task" }).click();
  await expect(d).toContainText("0 / 1 Tasks Done");
  await d.getByRole("button", { name: "Mark Shown in the demo complete" }).click(); await expect(d).toContainText("1 / 1 Tasks Done");
  await page.reload(); await expect(card(page, "Noah Tremblay")).toContainText("100% Complete");
  d = await open(page, "Noah Tremblay"); await expect(d).toContainText("Shown in the demo"); await d.getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(card(page, "Noah Tremblay")).toContainText("No Tasks Assigned");
});

test("an employee sees only their own work, and can update it", async ({ page }) => {
  await enter(page, "Sofia Lindqvist");
  await expect(page.locator("[data-employee]")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Employee Management" })).toHaveCount(0);
  const d = await open(page, "Sofia Lindqvist");
  await d.getByRole("button", { name: "Update Status" }).click(); await d.getByLabel("Status of Graphic Asset Sorting").selectOption("In Progress");
  await expect.poll(() => page.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith("nex3-demo-") && /Graphic Asset Sorting[^\]]*"In Progress"/.test(v)))).toBe(true);
  await page.reload(); await expect(card(page, "Sofia Lindqvist")).toContainText("Graphic Asset Sorting (In Progress)");
  await page.getByRole("button", { name: /profile menu/ }).click(); await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Try the demo" })).toBeVisible();
});

for (const [name, width, height] of [["computer", 1440, 950], ["phone", 390, 844]] as const) test(`every page opens, refreshes and fits: ${name}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await enter(page);
  for (const x of ["", "tasks/", "progress/", "employees/", "archive/", "reports/", "settings/"]) {
    await page.goto(`./${x}`); await page.reload();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), x).toBeLessThanOrEqual(0);
  }
  await page.getByRole("button", { name: "Switch to dark mode" }).click(); await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("reports download", async ({ page }) => {
  await enter(page); await page.goto("./reports/");
  for (const f of ["PDF", "Excel", "CSV"]) { await page.getByRole("button", { name: "Download" }).click(); const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: f }).click()]); expect(await dl.failure()).toBeNull(); }
});
