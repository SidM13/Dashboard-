import { expect, test as base, type Browser, type Page } from "@playwright/test";
import { sampleBook, type Cell, type Tab } from "../../src/demo/sample";

export interface Doc { title: string; tabs: Tab[]; shared?: "none" | "read" | "write"; drop?: "before" | "after"; writes?: number }
const now = new Date();
export const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
/** The row for a task this month. Sample task names repeat every month. */
const thisMonth = (rows: Cell[][], task: string) => { const same = rows.filter((r) => r[2] === task); return same.find((r) => typeof r[6] === "number" && new Date(Date.UTC(1899, 11, 30) + r[6] * 864e5).toISOString().startsWith(today.slice(0, 7))) ?? same[0]; };
export const errors: string[] = [];
/** The spreadsheet as a person with it open would see and edit it. */
export class Sheet {
  constructor(readonly url: string) {}
  put = async (d: Doc) => { await fetch(this.url, { method: "PUT", body: JSON.stringify(d) }); };
  get = async () => (await (await fetch(this.url)).json()) as Doc;
  edit = async (change: (d: Doc) => void) => { const d = await this.get(); change(d); await this.put(d); };
  rows = async (title = "To Do's") => (await this.get()).tabs.find((t) => t.title === title)!.rows;
  row = async (task: string) => thisMonth(await this.rows(), task);
  set = (task: string, column: number, v: Cell) => this.edit((d) => { thisMonth(d.tabs.find((t) => t.title === "To Do's")!.rows, task)[column] = v; });
}
export const test = base.extend<{ first: number; sheet: Sheet }>({
  first: [0, { option: true }],
  baseURL: async ({ first }, provide, info) => { await provide(`http://localhost:${3100 + first + info.parallelIndex}/Dashboard-/`); },
  sheet: async ({ first }, provide, info) => { const s = new Sheet(`http://127.0.0.1:54330/test/test-spreadsheet-${first + info.parallelIndex}`); await s.put(sampleBook(today)); await provide(s); },
});
export const card = (p: Page, n: string) => p.locator(`[data-employee="${n}"]`);
export const stat = async (p: Page, n: string) => Number(await p.locator(`[data-stat="${n}"]`).innerText());
export const open = async (p: Page, n: string) => { await card(p, n).getByRole("button", { name: n }).click(); const d = p.getByRole("dialog"); await expect(d.getByRole("heading", { name: n })).toBeVisible(); return d; };
/** Signs in through the page, with the stand-in answering as `email` the way Google's button would. */
export async function signIn(p: Page, email = "arjun@demo.test") {
  await p.goto("./login/");
  await expect(p.getByRole("heading", { name: "Choose a sample account" })).toBeVisible();
  await p.evaluate((e) => (window as unknown as { standInSignIn(e: string): void }).standInSignIn(e), email);
}
export const other = async (browser: Browser, baseURL: string | undefined) => { const c = await browser.newContext({ baseURL }); return { c, p: await c.newPage() }; };
export { expect };
