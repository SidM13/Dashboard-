import type { Page } from "@playwright/test";
import { card, expect, open, other, signIn, test } from "./setup";

const side = (p: Page) => p.getByRole("complementary");
const LANDING = "Event Landing Page";
const manage = async (p: Page, who: string) => { const d = await open(p, who); await d.getByRole("button", { name: "Manage Tasks" }).click(); return d; };

test("the app only reads until its tabs are approved, then saves", async ({ page, sheet }) => {
  const mine = [["Team tasks"], ["Task ID", "Category", "Task / Deliverable", "Assignee", "Priority", "Status", "Due Date", "Delivery Link / Notes"], ["BQ-1", "Content", "Launch video", "Priya", "High", "In progress", null, "first cut"], ["", "Data", "Lead list", "Priya", "Low", "Done", null, null]];
  await sheet.put({ title: "Test copy", tabs: [{ sheetId: 355974980, title: "To Do's", rows: mine }] });
  await signIn(page);
  await expect(card(page, "Priya")).toBeVisible();
  await expect(side(page)).toContainText("read-only");
  const d = await manage(page, "Priya");
  await d.getByRole("button", { name: "Mark Launch video complete" }).click();
  await expect(page.getByText(/can only read the spreadsheet until a manager approves/)).toBeVisible();
  await d.getByRole("button", { name: "Close" }).first().click();
  expect((await sheet.get()).tabs).toHaveLength(1);

  await side(page).getByRole("link", { name: "2 items need your review" }).click();
  await expect(page.getByText("Nex3 Comments")).toBeVisible();
  await page.getByRole("button", { name: "Approve and add tabs" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add tabs" }).click();
  await expect(page.getByText("Approve the app's extra tabs")).toBeHidden();
  expect((await sheet.get()).tabs.map((t) => t.title)).toEqual(["To Do's", "Nex3 Employees", "Nex3 Task Details", "Nex3 Comments", "Nex3 Activity", "Nex3 Settings"]);
  expect(await sheet.rows()).toEqual(mine);
  await page.getByRole("button", { name: "Give 1 row a Task ID" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add Task IDs" }).click();
  await expect(page.getByText("Rows that need attention")).toBeHidden();
  expect((await sheet.row("Lead list"))![0]).toBe("BQ-2");
  await side(page).getByRole("link", { name: "Dashboard" }).click();
  const e = await manage(page, "Priya");
  await e.getByRole("button", { name: "Mark Launch video complete" }).click();
  await expect.poll(async () => (await sheet.row("Launch video"))![5]).toBe("Done"); // the word this sheet already uses
});

test("changes go both ways, and text is never run as a formula", async ({ page, sheet }) => {
  await signIn(page);
  await sheet.set(LANDING, 2, "Renamed in the sheet");
  await side(page).getByRole("button", { name: "Sync Now" }).click();
  await expect(card(page, "Maya Okafor")).toContainText("Renamed in the sheet");
  const d = await manage(page, "Noah Tremblay"), before = (await sheet.rows()).length;
  await d.getByRole("button", { name: "Add New Task" }).click();
  await d.getByLabel("Task / deliverable").fill("=SUM(1,2)");
  await d.getByRole("button", { name: "Add task" }).dblclick();
  await expect(d).toContainText("0 / 1 Tasks Done");
  const rows = await sheet.rows();
  expect(rows).toHaveLength(before + 1);
  expect(rows.at(-1)!.slice(2, 6)).toEqual(["=SUM(1,2)", "Noah Tremblay", "Medium", "Not Started"]);
});

test("the same detail changed in both places waits for a choice", async ({ page, sheet }) => {
  await signIn(page);
  const d = await manage(page, "Maya Okafor"), box = page.getByRole("dialog", { name: "Changed in both places" });
  const edit = async (from: string, to: string) => { await d.getByRole("button", { name: `Edit ${from}` }).click(); await d.getByLabel("Task / deliverable").fill(to); };
  await edit(LANDING, "From the app");
  await sheet.set(LANDING, 2, "From the sheet");
  await d.getByRole("button", { name: "Save changes" }).click();
  await expect(box).toContainText("Yours: From the app");
  await expect(box).toContainText("In the sheet: From the sheet");
  expect(await sheet.row("From the sheet")).toBeTruthy();
  await box.getByRole("button", { name: "Keep mine" }).click();
  await expect(d.getByRole("button", { name: "Edit From the app" })).toBeVisible();
  expect(await sheet.row("From the app")).toBeTruthy();

  await edit("From the app", "Second try");
  await d.getByLabel("Priority").selectOption("Critical");
  await sheet.set("From the app", 2, "Sheet wins");
  await d.getByRole("button", { name: "Save changes" }).click();
  await box.getByRole("button", { name: "Keep the sheet's" }).click();
  await expect(d.getByRole("button", { name: "Edit Sheet wins" })).toBeVisible();
  expect((await sheet.row("Sheet wins"))![4]).toBe("Critical"); // the detail that didn't clash is still saved
});

test("a dropped connection never saves twice or loses a change silently", async ({ page, sheet }) => {
  await signIn(page);
  const d = await manage(page, "Noah Tremblay"), count = async (t: string) => (await sheet.rows()).filter((r) => r[2] === t).length;
  const add = async (t: string) => { await d.getByLabel("Task / deliverable").fill(t); await d.getByRole("button", { name: "Add task" }).click(); };
  await d.getByRole("button", { name: "Add New Task" }).click();
  await sheet.edit((x) => { x.drop = "after"; });
  await add("Saved without an answer");
  await expect(d).toContainText("0 / 1 Tasks Done");
  expect(await count("Saved without an answer")).toBe(1);
  await d.getByRole("button", { name: "Add New Task" }).click();
  await sheet.edit((x) => { x.drop = "before"; });
  await add("Lost on the way");
  await expect(page.getByText(/Google Sheets couldn't be reached/)).toBeVisible();
  expect(await count("Lost on the way")).toBe(0);
  await d.getByRole("button", { name: "Add task" }).click();
  await expect(d).toContainText("0 / 2 Tasks Done");
  expect(await count("Lost on the way")).toBe(1);
});

test("two people adding tasks at once get different Task IDs", async ({ page, browser, baseURL, sheet }) => {
  await signIn(page);
  const { c, p } = await other(browser, baseURL);
  await signIn(p);
  await Promise.all([page, p].map(async (x, i) => { const d = await manage(x, "Noah Tremblay"); await d.getByRole("button", { name: "Add New Task" }).click(); await d.getByLabel("Task / deliverable").fill(`At once ${i}`); await d.getByRole("button", { name: "Add task" }).click(); }));
  await expect.poll(async () => (await sheet.rows()).filter((r) => String(r[2]).startsWith("At once")).length).toBe(2);
  const ids = (await sheet.rows()).slice(2).map((r) => r[0]);
  expect(new Set(ids).size).toBe(ids.length);
  await c.close();
});

test("losing access to the sheet is shown as a problem", async ({ page, sheet }) => {
  await signIn(page);
  await expect(side(page)).toContainText(/Sample data|Connected/);
  await sheet.edit((d) => { d.shared = "none"; });
  await side(page).getByRole("button", { name: "Sync Now" }).click();
  await expect(side(page)).toContainText("Sync problem");
  await expect(page.getByText(/Share it with (app@stand-in.test|the Google account that runs this script) as an Editor/).first()).toBeVisible();
  await expect(card(page, "Maya Okafor")).toBeVisible(); // the last good copy stays on screen
  await sheet.edit((d) => { d.shared = "read"; });
  await side(page).getByRole("button", { name: "Sync Now" }).click();
  await expect(side(page)).not.toContainText("Sync problem");
  const d = await manage(page, "Maya Okafor");
  await d.getByRole("button", { name: "Mark Influencer Outreach complete" }).click();
  await expect(page.getByText(/isn't allowed to change this spreadsheet/)).toBeVisible();
});

test("sign-in: strangers, forged and stale sign-ins are refused", async ({ page, browser, baseURL, sheet }) => {
  void sheet;
  for (const path of ["./", "./employees/", "./reports/"]) { await page.goto(path); await expect(page).toHaveURL(/\/Dashboard-\/login\/$/); }
  for (const who of ["unverified@demo.test", "wrongapp@demo.test"]) { await signIn(page, who); await expect(page.getByText("Google couldn't confirm your account.")).toBeVisible(); }
  await signIn(page, "old@demo.test");
  await expect(page.getByText("That sign-in took too long")).toBeVisible();
  await signIn(page, "stranger@demo.test");
  await expect(page.getByText("You don't have access")).toBeVisible();
  await expect(page.locator("[data-employee]")).toHaveCount(0);
  await expect(page).toHaveURL(/no-access\/$/); await expect(page.getByText("stranger@demo.test")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("nex3-session"))).toBeNull();
  await page.getByRole("button", { name: "Use a different account" }).click();

  await signIn(page);
  await expect(card(page, "Maya Okafor")).toBeVisible();
  await page.reload();
  await expect(card(page, "Maya Okafor")).toBeVisible();
  const { c, p } = await other(browser, baseURL);
  await p.goto("./");
  await expect(p).toHaveURL(/login/);
  await c.close();
  await page.evaluate(() => { const [, mac] = localStorage.getItem("nex3-session")!.split(/\.(?=[^.]*$)/); localStorage.setItem("nex3-session", `${encodeURIComponent(JSON.stringify({ email: "arjun@demo.test", exp: 9e9 }))}.${mac}`); });
  await page.reload();
  await expect(page).toHaveURL(/login/);
});

test("a session outlives the tab, and signing out ends it everywhere", async ({ page, context, sheet }) => {
  void sheet;
  await signIn(page);
  await expect(card(page, "Maya Okafor")).toBeVisible();
  const second = await context.newPage();
  await second.goto("./");
  await expect(card(second, "Maya Okafor")).toBeVisible();
  const sent = page.waitForRequest((r) => (r.postData() ?? "").includes('"signOut"')), kept = (await page.evaluate(() => localStorage.getItem("nex3-session")))!;
  await page.getByRole("button", { name: /profile menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/login\/$/);
  await expect(second).toHaveURL(/login\/$/);
  // A copy of the session taken before signing out no longer works.
  const api = (await sent).url();
  await expect.poll(() => page.evaluate(async ({ api, kept }) => (await fetch(api, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ action: "loadWorkspace", session: kept, args: [] }) })).text(), { api, kept })).toContain("signed-out");
  await second.close(); // it would notice the old session too, and send both tabs to sign-in while this one is loading
  await page.evaluate((k) => localStorage.setItem("nex3-session", k), kept);
  await page.goto("./");
  await expect(page).toHaveURL(/login\/$/);
  await expect(page.getByText("Your session has ended.")).toBeVisible();
});

test("a manager protects older tabs, and the history shows who did what", async ({ page, sheet }) => {
  await sheet.edit((d) => { for (const t of d.tabs) { delete t.locked; if (t.title === "Nex3 Activity") { t.rows = t.rows.map((r) => r.slice(0, 9)); t.columns = 9; } } });
  await signIn(page);
  await expect(card(page, "Maya Okafor")).toBeVisible();
  await page.goto("./settings/");
  await page.getByRole("button", { name: "Protect these tabs" }).click();
  await expect(page.getByRole("button", { name: "Protect these tabs" })).toHaveCount(0);
  const d = await sheet.get();
  expect(d.tabs.filter((t) => t.locked).map((t) => t.title)).toEqual(["Nex3 Employees", "Nex3 Activity"]);
  await page.getByLabel("Remind before deadline").fill("5");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  const line = (await sheet.rows("Nex3 Activity")).at(-1)!;
  expect(line[9]).toBe("arjun@demo.test");
  await page.getByRole("button", { name: "View activity history" }).click();
  const history = page.getByRole("region", { name: "Activity history" });
  await expect(history).toContainText("(arjun@demo.test)");
  await expect(history).toContainText("Reminder Days: 3 → 5");
});

test("the server refuses an employee's hand-made requests", async ({ page, sheet }) => {
  await signIn(page);
  await expect(card(page, "Maya Okafor")).toBeVisible();
  // Record the manager's own save request, then replay it as an employee.
  const saved = page.waitForRequest((r) => r.method() === "POST" && (r.postData() ?? "").includes("Blocked"));
  const d = await open(page, "Maya Okafor");
  await d.getByRole("button", { name: "Update Status" }).click();
  await d.getByLabel("Status of Influencer Outreach").selectOption("Blocked");
  const req = await saved, before = await sheet.row(LANDING), url = req.url(), body = JSON.parse(req.postData()!) as Record<string, unknown>;
  await expect.poll(async () => (await sheet.row("Influencer Outreach"))![5]).toBe("Blocked");
  const send = (o: Record<string, unknown>) => page.evaluate(async ({ url, body }) => (await fetch(url, { method: "POST", headers: { "content-type": "text/plain" }, body })).text(), { url, body: JSON.stringify(o) });
  const change = { ...body, args: [(body.args as unknown[])[0], { status: "Completed" }, {}], requestId: "" };
  expect(await send({ ...change, session: "" })).toContain("signed-out");
  await page.evaluate(() => localStorage.clear());
  await signIn(page, "sofia@demo.test");
  await expect(card(page, "Sofia Lindqvist")).toBeVisible();
  const session = await page.evaluate(() => localStorage.getItem("nex3-session"));
  expect(await send({ ...change, session })).toContain("isn't available to you");
  const seen = await send({ action: "loadWorkspace", session, args: [] });
  expect(seen).not.toContain("Maya Okafor"); expect(seen).not.toContain("maya@");
  for (const action of ["__proto__", "constructor", "nothing"]) expect(await send({ action, session, args: [] })).toContain("wasn't understood");
  expect((await sheet.row("Influencer Outreach"))![5]).toBe("Blocked");
  expect(await sheet.row(LANDING)).toEqual(before);
});

test("a repeated request is saved once", async ({ page, sheet }) => {
  await signIn(page);
  const d = await manage(page, "Noah Tremblay");
  let lost = 0;
  // The first answer never reaches the browser, although the backend saved the task.
  await page.route("http://127.0.0.1:87*/**", async (r) => { if ((r.request().postData() ?? "").includes("createTask") && !lost++) { await r.fetch(); await r.abort(); } else await r.continue(); });
  await d.getByRole("button", { name: "Add New Task" }).click();
  await d.getByLabel("Task / deliverable").fill("Answer lost");
  await d.getByRole("button", { name: "Add task" }).click();
  await expect(d).toContainText("0 / 1 Tasks Done");
  expect(lost).toBe(2);
  expect((await sheet.rows()).filter((r) => r[2] === "Answer lost")).toHaveLength(1);
});

test("any page opens directly under the site's folder", async ({ page, baseURL }) => {
  await signIn(page);
  await expect(card(page, "Maya Okafor")).toBeVisible();
  await page.goto("./tasks/?show=late");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(side(page).getByRole("link", { name: "Monthly Tasks" })).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const lost = await page.goto("./no-such-page/");
  expect(lost!.status()).toBe(404);
  await page.getByRole("link", { name: "Go to the dashboard" }).click();
  await expect(page).toHaveURL(baseURL!);
});

test("a spreadsheet with a tab for each month", async ({ page, sheet }) => {
  const now = new Date(), year = now.getFullYear(), name = (d: number) => new Date(year, now.getMonth() + d, 1).toLocaleString("en", { month: "short" }).toUpperCase();
  const HEAD = ["", "Task ID", "Category", "Task / Deliverable", "Assignee", "Priority", "Status", "Due Date", "Deliverable Link / Notes"];
  const tab = (sheetId: number, d: number, ...rows: (string | null)[][]) => ({ sheetId, title: `${name(d)} Tasks & Deliverables ${new Date(year, now.getMonth() + d, 1).getFullYear()}`, rows: [["", "Tracker"], HEAD, ...rows] });
  await sheet.put({ title: "Months", tabs: [tab(355974980, 0, ["", "TSK-01", "Website", "This month", "Alex", "High", "In Progress"], ["", "TSK-02"]), tab(5, -1, ["", "TSK-01", "Blog", "Last month", "Alex", "High", "Completed"]), { sheetId: 6, title: "Private Logs", rows: [["private"]] }] });
  await signIn(page);
  await expect(card(page, "Alex")).toContainText("This month");
  await expect(card(page, "Alex")).toContainText("0 / 1 Tasks Done");
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(card(page, "Alex")).toContainText("Last month");
  await expect(card(page, "Alex")).toContainText("1 / 1 Tasks Done");
  await page.getByRole("button", { name: "Current Month" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText("2 monthly tabs")).toBeVisible();
  await page.getByRole("button", { name: "Approve and add tabs" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add tabs" }).click();
  await expect(page.getByText("Approve the app's extra tabs")).toBeHidden();
  await page.getByRole("link", { name: "Dashboard" }).click();
  const d = await manage(page, "Alex");
  await d.getByRole("button", { name: "Add New Task" }).click();
  await d.getByLabel("Task / deliverable").fill("Fills the blank row");
  await d.getByLabel("Due date").fill("");
  await d.getByRole("button", { name: "Add task" }).click();
  await expect(d).toContainText("0 / 2 Tasks Done");
  expect((await sheet.get()).tabs[0].rows[3].slice(1, 5)).toEqual(["TSK-02", expect.any(String), "Fills the blank row", "Alex"]);
  expect((await sheet.get()).tabs.find((t) => t.title === "Private Logs")!.rows).toEqual([["private"]]);
});
