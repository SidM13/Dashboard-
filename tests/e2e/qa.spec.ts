import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { card, expect, open, signIn, stat, test, today } from "./setup";

const AXE = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
const PAGES = ["", "tasks/", "progress/", "employees/", "archive/", "reports/", "settings/"];
const start = async (p: Page, who?: string) => { await signIn(p, who); await expect(p.locator("[data-employee]").first()).toBeVisible(); };
/** WCAG A and AA problems on the page, as short lines. */
async function problems(p: Page) {
  // A page fading in is measured once it has settled.
  await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
  if (!(await p.evaluate(() => "axe" in window))) await p.evaluate(AXE);
  return p.evaluate(async () => { const r = await (window as unknown as { axe: { run(d: Document, o: object): Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }); return r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(" | ")}`); });
}
const setDark = (p: Page) => p.addInitScript(() => localStorage.setItem("nex3-theme", "dark"));

for (const theme of ["light", "dark"]) test(`accessibility: every page and window, ${theme}`, async ({ page, sheet }) => {
  void sheet; test.slow();
  if (theme === "dark") await setDark(page);
  await page.goto("./login/"); await expect(page.getByRole("heading", { name: "Choose a sample account" })).toBeVisible();
  const found: Record<string, string[]> = { login: await problems(page) };
  await page.goto("./no-access/"); found.noAccess = await problems(page);
  await start(page);
  for (const x of PAGES) { await page.goto(`./${x}`); await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible(); found[x || "dashboard"] = await problems(page); }
  await page.goto("./");
  const d = await open(page, "Maya Okafor"); found.card = await problems(page);
  await d.getByRole("button", { name: "Manage Tasks" }).click(); await d.getByRole("button", { name: "Add New Task" }).click(); found.form = await problems(page);
  expect(Object.fromEntries(Object.entries(found).filter(([, v]) => v.length))).toEqual({});
});

for (const [name, width, height] of [["small phone", 360, 740], ["phone", 390, 844], ["tablet", 768, 1024], ["small laptop", 1024, 768], ["laptop", 1366, 768], ["large desktop", 1920, 1080]] as const) test(`layout: ${name}`, async ({ page, sheet }) => {
  void sheet; await page.setViewportSize({ width, height });
  await start(page);
  const bad: string[] = [];
  for (const x of PAGES) {
    await page.goto(`./${x}`); await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    bad.push(...(await page.evaluate(() => {
      const out: string[] = [], seen = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.clipPath === "none"; };
      if (document.documentElement.scrollWidth > innerWidth) out.push("sideways scrolling");
      for (const e of document.querySelectorAll("button, a, h1, h2, h3, select, input:not(.sr-only), dd, dt")) {
        if (!seen(e) || e.closest(".sr-only")) continue;
        const r = e.getBoundingClientRect(), label = `${e.tagName} "${(e.textContent ?? "").slice(0, 40)}"`;
        if (!e.closest("[class*=overflow]") && (r.left < -1 || r.right > innerWidth + 1)) out.push(`${label} is off the screen`);
        if (e.tagName === "BUTTON" && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== "ellipsis") out.push(`${label} has text outside it`);
      }
      const hit = [...document.querySelectorAll("main button, main a, main select, main input:not([type=file])")].filter((e) => seen(e) && !e.closest("[data-employee]")).map((e) => [e, e.getBoundingClientRect()] as const);
      for (let i = 0; i < hit.length; i++) for (let j = i + 1; j < hit.length; j++) { const [a, p] = hit[i], [b, q] = hit[j]; if (!a.contains(b) && !b.contains(a) && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) out.push(`"${a.textContent?.slice(0, 30)}" overlaps "${b.textContent?.slice(0, 30)}"`); }
      return out;
    })).map((e) => `${x || "dashboard"}: ${e}`));
  }
  expect(bad).toEqual([]);
});

test("every month from January 2026 to December 2032 opens", async ({ page, sheet }) => {
  void sheet; await start(page);
  await page.getByRole("button", { name: "2026", exact: true }).click(); await page.getByLabel("Month", { exact: true }).selectOption("January");
  await expect(page.getByRole("button", { name: "Previous month" })).toBeDisabled();
  const h = page.getByRole("heading", { level: 1 }), next = page.getByRole("button", { name: "Next month" }), names = "January February March April May June July August September October November December".split(" ");
  for (let i = 0; i < 84; i++) { await expect(h).toContainText(names[i % 12]); await expect(h).toContainText(String(2026 + Math.floor(i / 12))); if (i < 83) await next.click(); }
  await expect(next).toBeDisabled();
});

test("every card and total matches the spreadsheet's own rows", async ({ page, sheet }) => {
  await start(page);
  const month = today.slice(0, 7), day = (n: unknown) => (typeof n === "number" ? new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10) : "");
  const rows = (await sheet.rows()).slice(2).filter((r) => day(r[6]).startsWith(month)), done = (r: unknown[]) => r[5] === "Completed", late = (r: unknown[]) => !done(r) && day(r[6]) < today;
  expect(await stat(page, "Total assigned")).toBe(rows.length); expect(await stat(page, "Completed")).toBe(rows.filter(done).length); expect(await stat(page, "Overdue")).toBe(rows.filter(late).length);
  for (const who of new Set(rows.map((r) => String(r[3])))) {
    const mine = rows.filter((r) => r[3] === who), n = mine.filter(done).length, rate = n === mine.length ? 100 : Math.min(99, Math.round((n / mine.length) * 100));
    await expect(card(page, who)).toContainText(`${n} / ${mine.length} Tasks Done`); await expect(card(page, who)).toContainText(`${rate}% Complete`);
    await expect(card(page, who).getByRole("progressbar")).toHaveAttribute("aria-valuenow", String(rate));
  }
});

test("search and filters narrow the lists, and empty results say so", async ({ page, sheet }) => {
  void sheet; await start(page);
  await page.getByLabel("Find an employee").fill("maya"); await expect(page.locator("[data-employee]")).toHaveCount(1);
  await page.getByLabel("Find an employee").fill("zzz"); await expect(page.getByText("No employee matches “zzz”")).toBeVisible();
  await page.goto("./tasks/");
  const rows = page.locator("tr[data-task]"); await expect(rows.first()).toBeVisible(); const all = await rows.count();
  await page.getByLabel("Employee", { exact: true }).selectOption({ label: "Maya Okafor" });
  await expect.poll(() => rows.count()).toBeLessThan(all); for (const t of await rows.allInnerTexts()) expect(t).toContain("Maya Okafor");
  await page.getByRole("group", { name: "Filter by progress" }).getByRole("button", { name: /^Completed/ }).click(); for (const t of await rows.allInnerTexts()) expect(t).toContain("Completed");
  await page.getByLabel("Search tasks").fill("no such task"); await expect(page.getByText("No tasks to show")).toBeVisible();
  await page.goto("./employees/"); await page.getByLabel("Show").selectOption("inactive"); await expect(page.getByText("No inactive employees")).toBeVisible();
});

test("editing a profile saves it, and a new name follows the person's tasks", async ({ page, sheet }) => {
  await start(page); await page.goto("./employees/");
  await page.getByRole("button", { name: "Edit Lena Hoffmann" }).click();
  const d = page.getByRole("dialog"), before = (await sheet.rows()).filter((r) => r[3] === "Lena Hoffmann").length;
  await d.getByLabel("Full name").fill("Lena Vogel"); await d.getByLabel("Job title").fill("Lead Writer"); await d.getByRole("button", { name: "Save changes" }).click();
  await expect(d).toBeHidden(); await expect(page.locator('[data-person="Lena Vogel"]')).toContainText("Lead Writer");
  const rows = await sheet.rows(); expect(rows.filter((r) => r[3] === "Lena Hoffmann")).toHaveLength(0); expect(rows.filter((r) => r[3] === "Lena Vogel")).toHaveLength(before);
});

test("the CSV holds exactly this month's tasks", async ({ page, sheet }) => {
  await sheet.set("Event Landing Page", 7, "Größe, “quotes” → ünïcode"); await start(page); await page.goto("./reports/");
  await page.getByRole("button", { name: "Download" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "CSV" }).click()]), csv = readFileSync(await dl.path(), "utf8"), month = today.slice(0, 7);
  const ids = (await sheet.rows()).slice(2).filter((r) => typeof r[6] === "number" && new Date(Date.UTC(1899, 11, 30) + r[6] * 864e5).toISOString().startsWith(month)).map((r) => String(r[0]));
  const lines = csv.split("\r\n"), from = lines.findIndex((l) => l.startsWith('"Task ID"')); expect(lines.slice(from + 1).filter(Boolean).map((l) => l.split('"')[1]).sort()).toEqual(ids.sort());
  expect(csv).toContain("Größe, “quotes” → ünïcode");
});

test("the page refreshes by itself, but not again straight after a refresh", async ({ page, sheet }) => {
  await page.clock.install(); await start(page);
  let reads = 0; page.on("request", (r) => { if ((r.postData() ?? "").includes('"loadWorkspace"')) reads++; });
  await sheet.set("Event Landing Page", 2, "Changed by a colleague");
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); }); expect(reads).toBe(0);
  await page.clock.runFor(46_000); await expect(card(page, "Maya Okafor")).toContainText("Changed by a colleague"); expect(reads).toBe(1);
});

test("a session that ends while the page is open returns to sign-in", async ({ page, sheet }) => {
  void sheet; await page.clock.install(); await start(page);
  await page.evaluate(() => { localStorage.setItem("nex3-session", `${localStorage.getItem("nex3-session")}x`); });
  await page.clock.runFor(46_000); await expect(page).toHaveURL(/login\/$/); await expect(page.getByText("Your session has ended.")).toBeVisible();
});

test("slow answers show a loading state, and reduced motion is respected", async ({ page, sheet }) => {
  void sheet; await start(page); await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("http://127.0.0.1:87*/**", async (r) => { await new Promise((f) => setTimeout(f, 1200)); await r.continue(); });
  await page.goto("./"); await expect(page.getByText("Loading your dashboard")).toBeAttached();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(card(page, "Maya Okafor")).toBeVisible();
});
