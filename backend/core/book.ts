/**
 * Turns the spreadsheet into employees, tasks, comments and history. Pure functions: no network, no clock.
 * The task tab keeps its own headings and wording. Everything it has no column for lives in the app's own tabs.
 */
import { isDateStr, MONTHS } from "../../src/lib/dates";
import type { AccessRole, Activity, Comment, Employee, Priority, Settings, Status, Task } from "../../src/lib/types";

/** A problem with a plain-language explanation that is safe to show. */
export class SheetError extends Error {
  /** True when Google may have saved the change even though no answer arrived. */
  constructor(message: string, readonly unsure = false) { super(message); }
}

export interface Cell { text: string; number?: number; link?: string; formula?: boolean }
export type Grid = Cell[][];
export interface RawTab { sheetId: number; title: string; grid: Grid }
/** `mains` are the task tabs: one, or one for each month. */
export interface RawBook { title: string; mains: RawTab[]; extra: Partial<Record<TabKey, RawTab>>; /** App tabs that should be protected but aren't. */ open?: TabKey[] }

export const TABS = {
  employees: { title: "Nex3 Employees", holds: "Employee profiles and who has manager or employee access", columns: ["Employee ID", "Name", "Job Title", "Department", "Reports To", "Email", "Access", "Active", "Added", "Picture"] },
  details: { title: "Nex3 Task Details", holds: "Descriptions, assigned and completion dates, and archived tasks", columns: ["Task ID", "Description", "Assigned Date", "Completion Date", "Archived At", "Created At", "Updated At"] },
  comments: { title: "Nex3 Comments", holds: "Comments on tasks", columns: ["Comment ID", "Task ID", "Author ID", "Author", "Role", "Message", "Posted At"] },
  activity: { title: "Nex3 Activity", holds: "Who changed what, and when", columns: ["Entry ID", "At", "Task ID", "Employee ID", "Person ID", "Person", "Action", "Subject", "Changes", "Email"] },
  settings: { title: "Nex3 Settings", holds: "Departments, categories, time zone and other choices", columns: ["Setting", "Value"] },
} as const;
export type TabKey = keyof typeof TABS;
/** Columns added after the first version. A tab made earlier works without them until a manager updates it. */
export const LATER: Partial<Record<TabKey, string[]>> = { activity: ["Email"] };
/** Tabs only the backend's account and the spreadsheet's owner may change: who has access, and the history. */
export const PROTECTED: TabKey[] = ["employees", "activity"];
export const TAB_KEYS = Object.keys(TABS) as TabKey[];

const HEADERS = { code: "Task ID", category: "Category", title: "Task / Deliverable", assignee: "Assignee", priority: "Priority", status: "Status", due: "Due Date", delivery: "Delivery Link / Notes" } as const;
const ALSO: Record<string, string[]> = { delivery: ["Deliverable Link / Notes"] };
export type Column = keyof typeof HEADERS;
export interface Layout { headerRow: number; columns: Record<Column, number> }

export interface TaskTab { sheetId: number; title: string; layout: Layout; /** YYYY-MM when this tab holds one month. */ month: string | null; /** Task IDs ever used on this tab. */ used: Set<string>; /** Rows that are numbered but otherwise empty. */ blanks: { row: number; code: string }[] }
export interface TaskRec extends Task { tab: TaskTab; row: number; detailsRow: number | null; cells: Record<Column, Cell> }
export interface EmployeeRec extends Employee { row: number | null; idWritten: boolean }
export interface Book {
  title: string;
  mains: TaskTab[];
  tabs: Partial<Record<TabKey, { sheetId: number; columns: Record<string, number>; rows: number; width: number }>>;
  /** App tabs that don't exist yet. While any are missing the app only reads. */
  missing: TabKey[];
  /** App tabs that need protecting or a newer column. */
  outdated: TabKey[];
  employees: EmployeeRec[];
  tasks: TaskRec[];
  comments: Comment[];
  activity: Activity[];
  settings: Settings;
  settingRows: Record<string, number>;
  issues: string[];
  /** Rows that have a task but no Task ID. */
  unnumbered: { tab: TaskTab; row: number }[];
  codeWidth: number;
}

export const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const EMPTY: Cell = { text: "" };

/** Finds the header row by its column names, so extra rows above or extra columns between don't matter. */
export function findLayout(grid: Grid): { layout: Layout } | { missing: string[] } {
  let best: string[] = Object.values(HEADERS);
  for (let r = 0; r < Math.min(grid.length, 25); r++) {
    const row = grid[r].map((c) => plain(c.text));
    const columns = Object.fromEntries(Object.entries(HEADERS).map(([k, h]) => [k, row.findIndex((c) => [h, ...(ALSO[k] ?? [])].some((x) => plain(x) === c))])) as Record<Column, number>;
    const missing = (Object.keys(HEADERS) as Column[]).filter((k) => columns[k] < 0).map((k) => HEADERS[k]);
    if (!missing.length) return { layout: { headerRow: r, columns } };
    if (missing.length < best.length) best = missing;
  }
  return { missing: best };
}

const words = (canonical: string, ...others: string[]) => [canonical, ...others].map((w) => [plain(w), canonical] as const);
export const STATUS_WORDS = new Map<string, string>([
  ...words("Not Started", "", "To Do", "New", "Open", "Pending", "Backlog"), ...words("In Progress", "Doing", "Ongoing", "Started", "WIP", "Working on it"),
  ...words("Under Review", "Review", "In Review", "For Review"), ...words("Completed", "Complete", "Done", "Finished", "Closed"), ...words("Blocked", "On Hold", "Stuck", "Paused"),
]);
export const PRIORITY_WORDS = new Map<string, string>([...words("Low", "P3"), ...words("Medium", "", "Med", "Normal", "P2"), ...words("High", "P1"), ...words("Critical", "Urgent", "Highest", "P0")]);

const iso = (y: number, m: number, d: number) => { const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; return isDateStr(s) ? s : undefined; };
/** 1 to 12 when a tab's name starts with a month, as in "DEC Tasks & Deliverables". */
export const monthInTitle = (title: string) => month(/^\s*([a-z]{3,9})\b/i.exec(title)?.[1] ?? "");
const month = (w: string) => (w.length < 3 ? 0 : MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.toLowerCase())) + 1);
/** A date, null for "no date", or undefined when it can't be read with certainty. */
export function readDate(c: Cell): string | null | undefined {
  if (c.number !== undefined) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(c.number) * 864e5);
    return d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100 ? d.toISOString().slice(0, 10) : undefined;
  }
  const s = c.text.trim();
  if (/^(|-|–|—|n\/?a|none|tbd|tbc|no date)$/i.test(s)) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i.exec(s);
  if (m) return iso(+m[3], month(m[1]), +m[2]);
  m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)\.?,? (\d{4})$/i.exec(s);
  if (m) return iso(+m[3], month(m[2]), +m[1]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  // 03/04 could be March or April, so it is reported instead of guessed.
  if (m) return +m[1] > 12 ? iso(+m[3], +m[2], +m[1]) : +m[2] > 12 || m[1] === m[2] ? iso(+m[3], +m[1], +m[2]) : undefined;
  return undefined;
}
/** How a spreadsheet stores a date: days since 30 December 1899. */
export const dateSerial = (d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 864e5);

const WEB = /^https?:\/\/[^\s/]+\.[^\s]+$/i;
/** The sheet keeps the link and the notes in one cell; the app keeps them apart. */
export function readDelivery(c: Cell): { deliveryLink: string; notes: string } {
  const text = c.text.trim(), [first, ...rest] = text.split("\n");
  if (WEB.test(first.trim())) return { deliveryLink: first.trim(), notes: rest.join("\n").trim() }; // how the app writes it
  const found = /https?:\/\/\S+/i.exec(text)?.[0].replace(/[),.;\]>]+$/, "");
  if (found && WEB.test(found)) return { deliveryLink: found, notes: text.replace(found, "").replace(/^[\s|:;,–—-]+|[\s|:;,–—-]+$/g, "") };
  return c.link && WEB.test(c.link) ? { deliveryLink: c.link, notes: text } : { deliveryLink: "", notes: text };
}

export const DEFAULTS: Settings = {
  companyName: "NEX3 AI", departments: ["Management", "Marketing", "Sales", "Operations"],
  categories: ["Advertising", "Clients", "Collateral", "Content", "Data", "Design", "Email", "Finance", "Management", "Operations", "Outreach", "Partnerships", "People", "Research", "Video", "Website"],
  taskPrefix: "NX", reminderDays: 3, employeesCanComplete: true, firstYear: 2026, lastYear: 2032, timeZone: "UTC",
};
export const SETTING_NAMES = { departments: "Departments", categories: "Categories", taskPrefix: "Task ID Prefix", reminderDays: "Reminder Days", employeesCanComplete: "Employees Can Complete", lastYear: "Last Year", timeZone: "Time Zone" } as const;
export const ACCESS_WORDS: Record<AccessRole, string> = { admin: "Manager", employee: "Employee", none: "None" };
export const isTimeZone = (z: string) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } };

const yes = (s: string) => /^(yes|true|y|1|active)$/i.test(s.trim());
const access = (s: string): AccessRole => ({ manager: "admin", admin: "admin", employee: "employee" } as Record<string, AccessRole>)[plain(s)] ?? "none";

export interface Owner { email: string; name: string; timeZone: string }
/** `owner` is the first manager, named in the server's settings, who can never be locked out by an edit to the sheet. */
export function parseBook(raw: RawBook, owner: Owner, today = new Date().toISOString().slice(0, 10)): Book {
  const issues: string[] = [], outdated = new Set<TabKey>(raw.open);
  const tabs: Book["tabs"] = {};
  const read = (k: TabKey): { row: number; get: (c: string) => string; cell: (c: string) => Cell }[] => {
    const t = raw.extra[k];
    if (!t) return [];
    const head = (t.grid[0] ?? []).map((c) => plain(c.text)), columns: Record<string, number> = {};
    for (const c of TABS[k].columns) {
      columns[c] = head.indexOf(plain(c));
      if (columns[c] < 0 && LATER[k]?.includes(c)) { outdated.add(k); continue; }
      if (columns[c] < 0) throw new SheetError(`The “${t.title}” tab is missing its “${c}” heading. Put it back in the first row.`);
    }
    tabs[k] = { sheetId: t.sheetId, columns, rows: t.grid.length, width: t.grid[0].length };
    return t.grid.slice(1).map((cells, i) => { const cell = (c: string) => cells[columns[c]] ?? EMPTY; return { row: i + 1, cell, get: (c: string) => cell(c).text.trim() }; }).filter((r) => TABS[k].columns.some((c) => r.get(c)));
  };

  /* settings */
  const settings: Settings = { ...DEFAULTS, timeZone: owner.timeZone }, settingRows: Record<string, number> = {}, set = new Map<string, string>();
  for (const r of read("settings")) if (!set.has(r.get("Setting"))) { set.set(r.get("Setting"), r.cell("Value").text); settingRows[r.get("Setting")] = r.row; }
  const list = (k: "departments" | "categories") => { const v = set.get(SETTING_NAMES[k])?.split("\n").map((x) => x.trim()).filter(Boolean); if (v?.length) settings[k] = v; return !!v?.length; };
  const ownCategories = list("categories");
  list("departments");
  const prefix = set.get(SETTING_NAMES.taskPrefix)?.trim(), zone = set.get(SETTING_NAMES.timeZone)?.trim(), can = set.get(SETTING_NAMES.employeesCanComplete);
  const whole = (k: "reminderDays" | "lastYear", lo: number, hi: number) => { const n = Number(set.get(SETTING_NAMES[k]) || NaN); if (Number.isInteger(n) && n >= lo && n <= hi) settings[k] = n; };
  whole("reminderDays", 0, 30); whole("lastYear", 2032, 2100);
  if (zone && isTimeZone(zone)) settings.timeZone = zone;
  if (can !== undefined) settings.employeesCanComplete = yes(can);

  /* employees with a profile */
  const employees: EmployeeRec[] = [], byId = new Map<string, EmployeeRec>(), byName = new Map<string, EmployeeRec>(), emails = new Map<string, EmployeeRec[]>();
  const add = (e: EmployeeRec) => { employees.push(e); byId.set(e.id, e); if (!byName.has(nameKey(e.name))) byName.set(nameKey(e.name), e); if (e.email) emails.set(e.email, [...(emails.get(e.email) ?? []), e]); };
  for (const r of read("employees")) {
    const name = r.get("Name"), id = r.get("Employee ID") || `name:${nameKey(name)}`, where = `${TABS.employees.title}, row ${r.row + 1}`;
    if (!name) { issues.push(`${where}: the name is blank, so it was skipped.`); continue; }
    if (byId.has(id)) { issues.push(`${where}: “${name}” repeats an Employee ID, so it was skipped.`); continue; }
    if (byName.has(nameKey(name))) issues.push(`${where}: two profiles are named “${name}”. Tasks go to the first one. Give one of them a different name.`);
    const picture = r.get("Picture");
    add({ id, name, title: r.get("Job Title") || "Team Member", department: r.get("Department") || "General", managerId: r.get("Reports To") || null, email: r.get("Email").toLowerCase(), access: access(r.get("Access")),
      active: yes(r.get("Active")), createdAt: r.get("Added"), avatar: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(picture) ? picture : null, row: r.row, idWritten: !!r.get("Employee ID") });
  }
  // The same email on two profiles could give someone the wrong access, so neither may sign in with it.
  for (const [email, same] of emails) if (same.length > 1) { issues.push(`${TABS.employees.title}: ${email} is on ${same.length} profiles, so nobody can sign in with it. Keep it on one.`); if (email !== owner.email) for (const e of same) e.access = "none"; }

  /* tasks */
  const mains: TaskTab[] = [], grids = new Map<TaskTab, Grid>(), several = raw.mains.length > 1;
  for (const t of raw.mains) {
    const found = findLayout(t.grid);
    if ("missing" in found) {
      const m = `The “${t.title}” tab is missing these column headings: ${found.missing.join(", ")}.`;
      if (!several) throw new SheetError(m);
      issues.push(`${m} Its tasks aren't shown.`); continue;
    }
    const n = monthInTitle(t.title), tab: TaskTab = { sheetId: t.sheetId, title: t.title, layout: found.layout, month: null, used: new Set(), blanks: [] };
    if (n) {
      let year = Number(/\b(20\d\d)\b/.exec(t.title)?.[1] ?? 0);
      if (!year) {
        const years = new Map<number, number>();
        for (const r of t.grid.slice(found.layout.headerRow + 1)) { const d = readDate(r[found.layout.columns.due] ?? EMPTY); if (d) years.set(+d.slice(0, 4), (years.get(+d.slice(0, 4)) ?? 0) + 1); }
        year = [...years].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
      }
      if (!year) {
        // Nothing on the tab says which year, so take the nearest one and say so.
        const now = +today.slice(0, 4) * 12 + +today.slice(5, 7);
        year = [-1, 0, 1].map((d) => +today.slice(0, 4) + d).sort((x, y) => Math.abs(x * 12 + n - now) - Math.abs(y * 12 + n - now))[0];
        issues.push(`The “${t.title}” tab doesn't say which year it's for and has no due dates, so it's shown as ${MONTHS[n - 1]} ${year}. Adding ${year} to the tab's name makes this certain.`);
      }
      tab.month = `${year}-${String(n).padStart(2, "0")}`;
      if (mains.some((x) => x.month === tab.month)) { issues.push(`Two tabs are for ${MONTHS[n - 1]} ${year}. “${t.title}” isn't shown. Add the right year to its name.`); continue; }
    }
    mains.push(tab); grids.set(tab, t.grid);
  }
  if (!mains.length) throw new SheetError("No tab with the task headings was found in the spreadsheet.");
  const rows = new Map<string, { tab: TaskTab; code: string; at: number[] }>(), unnumbered: Book["unnumbered"] = [];
  const idOf = (tab: TaskTab, code: string) => (tab.month ? `${tab.month}/${code}` : code), named = (tab: TaskTab) => (several ? `“${tab.title}” ` : "");
  for (const tab of mains) {
    const none: number[] = [], at = (r: number, k: Column) => (grids.get(tab)![r]?.[tab.layout.columns[k]] ?? EMPTY).text.trim();
    for (let r = tab.layout.headerRow + 1; r < grids.get(tab)!.length; r++) {
      const code = at(r, "code");
      if (code) { const id = idOf(tab, code), x = rows.get(id) ?? { tab, code, at: [] }; x.at.push(r); rows.set(id, x); tab.used.add(code); }
      else if (at(r, "title")) { none.push(r); unnumbered.push({ tab, row: r }); }
      // Only real IDs like TSK-14: a stray note in the ID column is never taken for a free row.
      if (/^[a-z]{1,10}[-_ ]?\d{1,8}$/i.test(code) && !(Object.keys(HEADERS) as Column[]).some((k) => k !== "code" && at(r, k))) tab.blanks.push({ row: r, code });
    }
    const one = none.length === 1;
    if (none.length) issues.push(`${named(tab)}${one ? "Row" : "Rows"} ${none.slice(0, 20).map((r) => r + 1).join(", ")}${none.length > 20 ? " and more" : ""} ${one ? "has" : "have"} no Task ID, so ${one ? "it isn't" : "they aren't"} shown.`);
  }
  const details = new Map<string, ReturnType<typeof read>[number]>();
  for (const r of read("details")) if (r.get("Task ID") && !details.has(r.get("Task ID"))) details.set(r.get("Task ID"), r);

  const tasks: TaskRec[] = [];
  for (const [id, { tab, code, at }] of rows) {
    const r = at[0], line = `${named(tab)}Row ${r + 1} (${code.slice(0, 40)})`, cell = (k: Column) => grids.get(tab)![r]?.[tab.layout.columns[k]] ?? EMPTY;
    if (at.length > 1) { issues.push(`${named(tab)}${code.slice(0, 40)} appears in rows ${at.map((n) => n + 1).join(", ")}, so none of them are shown. Give each row its own Task ID.`); continue; }
    const c = Object.fromEntries((Object.keys(HEADERS) as Column[]).map((k) => [k, cell(k)])) as Record<Column, Cell>;
    const title = c.title.text.trim(), who = c.assignee.text.trim();
    if (!title && !who) continue;
    const known = (map: Map<string, string>, k: "status" | "priority", fallback: string) => {
      const t = c[k].text.trim(), v = map.get(plain(t));
      if (v && (plain(t) || !t)) return v;
      issues.push(`${line}: “${t}” isn't a ${k} the app knows, so it's shown as ${fallback}.`);
      return fallback;
    };
    const due = readDate(c.due);
    if (due === undefined) issues.push(`${line}: the due date “${c.due.text.trim()}” can't be read for certain, so it's shown as no due date. Use a format like 2026-01-31.`);
    if (!title) issues.push(`${line}: the task name is blank.`);
    // Anyone named in the sheet gets a card straight away, but no access until a manager gives it.
    let person = who ? byName.get(nameKey(who)) ?? emails.get(who.toLowerCase())?.[0] : byId.get("unassigned");
    if (!person) {
      let id = who ? `name:${nameKey(who)}` : "unassigned";
      while (byId.has(id)) id += "~";
      person = { id, name: who.replace(/\s+/g, " ") || "Unassigned", title: who ? "Team Member" : "Tasks without an assignee", department: "General", managerId: null, email: "", access: "none", active: true, createdAt: "", avatar: null, row: null, idWritten: false };
      add(person);
    }
    const d = details.get(id), status = known(STATUS_WORDS, "status", "Not Started") as Status;
    const date = (name: string) => (d ? readDate(d.cell(name)) ?? null : null);
    tasks.push({
      id, code, month: tab.month, tab, title: title || "(No name)", category: c.category.text.trim() || "General", description: d?.cell("Description").text ?? "", assigneeId: person.id,
      priority: known(PRIORITY_WORDS, "priority", "Medium") as Priority, status, assignedDate: date("Assigned Date"), dueDate: due ?? null, completedDate: status === "Completed" ? date("Completion Date") : null,
      ...readDelivery(c.delivery), archivedAt: d?.get("Archived At") || null, createdAt: d?.get("Created At") ?? "", updatedAt: d?.get("Updated At") ?? "", row: r, detailsRow: d?.row ?? null, cells: c,
    });
  }

  /* the first manager */
  const own = emails.get(owner.email)?.[0];
  if (own) { own.access = "admin"; own.active = true; }
  else {
    const same = byName.get(nameKey(owner.name));
    if (same && !same.email) { same.email = owner.email; same.access = "admin"; same.active = true; }
    else add({ id: "owner", name: owner.name, title: "Manager", department: "Management", managerId: null, email: owner.email, access: "admin", active: true, createdAt: "", avatar: null, row: null, idWritten: false });
  }
  for (const e of employees) if (e.managerId && !byId.has(e.managerId)) e.managerId = null;

  /* numbering and categories follow what the sheet already uses */
  // An ID that has details was used before, even if its row has since been emptied or deleted.
  for (const tab of mains) for (const id of details.keys()) if (!tab.month) tab.used.add(id); else if (id.startsWith(`${tab.month}/`)) tab.used.add(id.slice(8));
  for (const tab of mains) tab.blanks = tab.blanks.filter((x) => !details.has(idOf(tab, x.code)) && rows.get(idOf(tab, x.code))!.at.length === 1);
  const codes = [...rows.values()].map((x) => x.code), ids = new Set([...rows.keys(), ...details.keys()]), prefixes = new Map<string, number>();
  for (const c of codes) { const p = /^([A-Z0-9]{1,6})-\d+$/.exec(c)?.[1]; if (p) prefixes.set(p, (prefixes.get(p) ?? 0) + 1); }
  settings.taskPrefix = prefix && /^[A-Z0-9]{1,6}$/.test(prefix) ? prefix : [...prefixes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? DEFAULTS.taskPrefix;
  const widths = codes.filter((c) => c.startsWith(`${settings.taskPrefix}-`)).map((c) => c.length - settings.taskPrefix.length - 1);
  if (!ownCategories && tasks.length) settings.categories = [...new Set(tasks.map((t) => t.category))].sort();

  const comments: Comment[] = read("comments").filter((r) => r.get("Comment ID") && ids.has(r.get("Task ID"))).map((r) => ({ id: r.get("Comment ID"), taskId: r.get("Task ID"), authorId: r.get("Author ID") || null, authorName: r.get("Author"), authorRole: access(r.get("Role")), message: r.cell("Message").text, createdAt: r.get("Posted At") }));
  const activity: Activity[] = read("activity").filter((r) => r.get("Entry ID")).map((r) => {
    let changes: Activity["changes"] = [];
    try { const v: unknown = JSON.parse(r.get("Changes") || "[]"); if (Array.isArray(v)) changes = v.map((x) => ({ field: String(x?.field ?? ""), from: String(x?.from ?? ""), to: String(x?.to ?? "") })); } catch { /* edited by hand: show the entry without its details */ }
    return { id: r.get("Entry ID"), taskId: r.get("Task ID") || null, employeeId: r.get("Employee ID") || null, actorId: r.get("Person ID") || null, actorName: r.get("Person"), actorEmail: r.get("Email"), action: r.get("Action") as Activity["action"], subject: r.get("Subject"), changes, at: r.get("At") };
  });
  return { title: raw.title, mains, tabs, missing: TAB_KEYS.filter((k) => !raw.extra[k]), outdated: [...outdated], employees, tasks, comments, activity, settings, settingRows, issues, unnumbered, codeWidth: widths.length ? Math.max(...widths) : 4 };
}
