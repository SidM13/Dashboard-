import { readFileSync } from "node:fs";
import { card, errors, expect, open, other, signIn, stat, test } from "./setup";

test.beforeEach(async ({ page, sheet }) => {
  void sheet;
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await signIn(page);
  await expect(card(page, "Maya Okafor")).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));

test("1: a card opens that employee's details", async ({ page }) => {
  const d = await open(page, "Maya Okafor");
  await expect(d).toContainText("Marketing Lead");
  await expect(d).toContainText("Reporting to:Arjun Mehta");
  await expect(d).toContainText("Next Deadline:");
  await expect(d).toContainText("Great work on the landing page!");
  await d.getByRole("button", { name: "View Activity Log" }).click();
  await expect(d).toContainText("Task created by Arjun Mehta");
  await d.getByRole("button", { name: "Close" }).first().click();
  await expect(d).toBeHidden();
});

test("2, 3, 5, 6, 9: manage, add, edit, delete, persist", async ({ page }) => {
  const total = await stat(page, "Total assigned");
  const d = await open(page, "Noah Tremblay");
  await expect(d.getByRole("button", { name: /^Edit/ })).toHaveCount(0);
  await d.getByRole("button", { name: "Manage Tasks" }).click();
  await d.getByRole("button", { name: "Add New Task" }).click();
  await expect(d.getByLabel("Assignee").locator("option:checked")).toHaveText("Noah Tremblay");
  await d.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Enter a task name.")).toBeVisible();
  await d.getByLabel("Task / deliverable").fill("Stock count");
  await d.getByRole("button", { name: "Add task" }).click();
  await expect(d).toContainText("0 / 1 Tasks Done");
  await expect(page.locator('[data-stat="Total assigned"]')).toHaveText(String(total + 1));

  await d.getByRole("button", { name: "Edit Stock count" }).click();
  await d.getByLabel("Task / deliverable").fill("Stock count v2");
  await d.getByLabel("Priority").selectOption("Critical");
  await d.getByLabel("Delivery link").fill("example.com/stock");
  await d.getByRole("button", { name: "Save changes" }).click();
  await expect(d.getByRole("paragraph").filter({ hasText: "Stock count v2" })).toBeVisible();

  await page.reload();
  await expect(card(page, "Noah Tremblay")).toContainText("Stock count v2");
  const d2 = await open(page, "Noah Tremblay");
  await expect(d2.getByRole("link", { name: "Open delivery" })).toHaveAttribute("href", "https://example.com/stock");
  await d2.getByRole("button", { name: "Manage Tasks" }).click();
  await d2.getByRole("button", { name: "Delete Stock count v2" }).click();
  const c = page.getByRole("alertdialog");
  await c.getByRole("button", { name: "Cancel" }).click();
  await expect(d2.getByRole("paragraph").filter({ hasText: "Stock count v2" })).toBeVisible();
  await d2.getByRole("button", { name: "Delete Stock count v2" }).click();
  await c.getByRole("button", { name: "Confirm Delete" }).click();
  await expect(d2.getByRole("heading", { name: "No Tasks Assigned" })).toBeVisible();
  await d2.getByRole("button", { name: "Close" }).first().click();
  await expect(page.locator('[data-stat="Total assigned"]')).toHaveText(String(total));

  await page.getByRole("link", { name: "Historical Archive" }).click();
  await page.getByLabel("Records to show").selectOption("archived");
  await expect(page.getByText("Stock count v2")).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("No archived tasks this month")).toBeVisible();
});

test("4: completing a task recalculates everywhere", async ({ page }) => {
  const done = await stat(page, "Completed");
  const d = await open(page, "Maya Okafor");
  await d.getByRole("button", { name: "Update Status" }).click();
  await d.getByLabel("Status of Influencer Outreach").selectOption("Completed");
  await expect(d).toContainText("100% Completed");
  await d.getByRole("button", { name: "Close" }).first().click();
  await expect(card(page, "Maya Okafor")).toContainText("100% Complete");
  await expect(page.locator('[data-stat="Completed"]')).toHaveText(String(done + 1));
});

test("comments are posted with author and time", async ({ page }) => {
  const d = await open(page, "Lena Hoffmann");
  await d.getByLabel("Comment", { exact: true }).fill("Lovely article");
  await d.getByRole("button", { name: "Post" }).click();
  await expect(d.getByText("Arjun Mehta: Lovely article")).toBeVisible();
});

test("7: months and years switch the data", async ({ page }) => {
  const h = page.getByRole("heading", { level: 1 });
  const start = await h.innerText();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(h).not.toHaveText(start);
  await expect(card(page, "Noah Tremblay")).toContainText("Tasks Done");
  await page.getByRole("button", { name: "2032" }).click();
  await expect(h).toContainText("2032");
  await expect(page.getByText("No tasks recorded")).toBeVisible();
  await page.getByLabel("Month", { exact: true }).selectOption("December");
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled();
  await page.getByRole("button", { name: "Current Month" }).click();
  await expect(h).toHaveText(start);
});

test("8: a new employee gets a card; deactivating keeps history", async ({ page }) => {
  await page.getByRole("link", { name: "Add Employee" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Full name").fill("Zoe Park");
  await d.getByLabel("Job title").fill("Designer");
  await d.locator('input[type="file"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await expect(d.locator("img")).toBeVisible();
  await d.getByRole("button", { name: "Add employee" }).click();
  await expect(d).toBeHidden();
  await page.getByRole("button", { name: "Deactivate Lena Hoffmann" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(card(page, "Zoe Park")).toContainText("No Tasks Assigned");
  await expect(card(page, "Lena Hoffmann")).toContainText("Inactive");
});

test("10: an employee sees and changes only their own work", async ({ page, browser, baseURL, sheet }) => {
  const { c, p } = await other(browser, baseURL);
  await signIn(p, "sofia@demo.test");
  await expect(p.locator("[data-employee]")).toHaveCount(1);
  await expect(p.getByRole("link", { name: "Employee Management" })).toHaveCount(0);
  await expect(p.getByRole("button", { name: "Sync Now" })).toHaveCount(0);
  const d = await open(p, "Sofia Lindqvist");
  await expect(d).toContainText("Reporting to:Arjun Mehta");
  await expect(d.getByRole("button", { name: "Manage Tasks" })).toHaveCount(0);
  await d.getByRole("button", { name: "Update Status" }).click();
  await d.getByLabel("Status of Graphic Asset Sorting").selectOption("In Progress");
  await d.locator("li", { hasText: "Graphic Asset Sorting" }).getByRole("button", { name: "Notes & link" }).click();
  await d.getByLabel("Notes").fill("Access granted");
  await d.getByRole("button", { name: "Save changes" }).click();
  await expect(d.getByText("Access granted")).toBeVisible();
  await expect.poll(async () => (await sheet.row("Graphic Asset Sorting"))!.slice(5)).toEqual(["In Progress", expect.any(Number), "Access granted"]);
  await p.goto("./employees");
  await expect(p.getByText("This page is for managers")).toBeVisible();

  // The manager hears about it, and deactivating ends access at once.
  await page.reload();
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await page.getByRole("menuitem", { name: /Sofia Lindqvist: In Progress/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Sofia Lindqvist");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).first().click();
  await page.reload();
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(page.getByRole("menuitem", { name: /Sofia Lindqvist: In Progress/ }).first()).not.toContainText("(unread)");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Employee Management" }).click();
  await page.getByRole("button", { name: "Deactivate Sofia Lindqvist" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.locator('[data-person="Sofia Lindqvist"]')).toHaveCount(0);
  await p.reload();
  await expect(p.getByText("You don't have access")).toBeVisible();
  await p.getByRole("button", { name: "Use a different account" }).click();
  await expect(p.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await c.close();
});

test("12: every report downloads as PDF, Excel and CSV", async ({ page }) => {
  await page.getByRole("link", { name: "Reports", exact: true }).click();
  for (const type of ["Employee progress", "Monthly company progress", "Completed tasks", "Outstanding tasks", "Overdue tasks", "Annual summary"]) {
    await page.getByRole("button", { name: type }).click();
    for (const [fmt, sig] of [["PDF", "%PDF"], ["Excel", "PK"], ["CSV", "\uFEFF\""]]) {
      await page.getByRole("button", { name: "Download" }).click();
      const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: fmt }).click()]);
      expect(readFileSync(await dl.path(), "utf8").startsWith(sig)).toBe(true);
      await expect(page.getByRole("button", { name: "Download" })).toBeEnabled();
    }
  }
});

test("14: navigation, manual sync, theme, task menu", async ({ page }) => {
  await page.getByRole("button", { name: "Sync Now" }).click();
  await expect(page.getByText("Up to date with the spreadsheet")).toBeVisible();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("link", { name: "Employee Progress" }).click();
  await expect(page.getByRole("heading", { name: /Monthly completion trend/ })).toBeVisible();
  await page.getByRole("link", { name: "Monthly Tasks" }).click();
  await page.getByRole("button", { name: "Actions for CRM Pipeline Cleanup" }).first().click();
  await page.getByRole("menuitem", { name: "Reassign" }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByLabel("Assignee")).toBeFocused();
  await d.getByLabel("Assignee").selectOption({ label: "Noah Tremblay" });
  await d.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("tr", { hasText: "CRM Pipeline Cleanup" })).toContainText("Noah Tremblay");
});

test("15: a lost connection is explained", async ({ page }) => {
  if (test.info().project.name === "local") await expect(page.getByText("Demonstration data.")).toBeVisible();
  const block = (r: import("@playwright/test").Route) => (r.request().method() === "POST" ? r.abort() : r.continue());
  await page.route("**/*", block);
  await page.reload();
  await expect(page.getByText("The dashboard couldn't load")).toBeVisible();
  await page.unroute("**/*", block);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(card(page, "Maya Okafor")).toBeVisible();
  errors.length = 0; // the failed requests above were deliberate
});

test("keyboard focus returns to where a window was opened from", async ({ page }) => {
  const opener = card(page, "Maya Okafor").getByRole("button", { name: "Maya Okafor" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "Manage Tasks" }).click();
  await d.getByRole("button", { name: "Delete Competitor Analysis" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(d.getByRole("button", { name: "Delete Competitor Analysis" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});

test("the task table sorts by any column, both ways", async ({ page }) => {
  await page.getByRole("link", { name: "Monthly Tasks" }).click();
  const names = () => page.locator("tr[data-task] td:nth-child(2) button").allInnerTexts();
  await page.getByRole("columnheader", { name: "Task" }).getByRole("button").click();
  const up = await names();
  expect(up).toEqual([...up].sort((a, b) => a.localeCompare(b)));
  await page.getByRole("columnheader", { name: "Task" }).getByRole("button").click();
  await expect(page.getByRole("columnheader", { name: "Task" })).toHaveAttribute("aria-sort", "descending");
  expect(await names()).toEqual(up.reverse());
  await page.getByRole("columnheader", { name: "Priority" }).getByRole("button").click();
  await expect(page.locator("tr[data-task]").first()).toContainText("Critical");
});

for (const [name, width, height] of [["mobile", 390, 844], ["tablet", 820, 1180], ["desktop", 1440, 950]] as const)
  test(`13: ${name} has no sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of ["/", "/tasks", "/progress", "/employees", "/archive", "/reports", "/settings"]) {
      await page.goto(`.${path}`);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
    await page.goto("./");
    if (width < 1024) { await page.getByRole("button", { name: "Open navigation" }).click(); await page.getByRole("link", { name: "Monthly Tasks" }).click(); await expect(page).toHaveURL(/tasks/); await page.goto("./"); }
    const d = await open(page, "Daniel Reyes");
    await d.getByRole("button", { name: "Manage Tasks" }).click();
    const box = (await d.boundingBox())!;
    expect(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height).toBe(true);
  });
