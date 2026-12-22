/**
 * Who may see and change what. Every request goes through here on the server; the browser is never trusted.
 * Pure functions: each change returns the cells to write and never writes anything itself.
 */
import { isDateStr, MONTHS } from "../../src/lib/dates";
import type { Activity, ActivityAction, DB, Employee, FieldChange, Notification, Settings, Task, TaskInput } from "../../src/lib/types";
import { PRIORITIES, STATUSES } from "../../src/lib/types";
import { ACCESS_WORDS, isTimeZone, nameKey, plain, PRIORITY_WORDS, SETTING_NAMES, STATUS_WORDS, TABS, type Book, type TaskTab, type Column, type EmployeeRec, type TabKey, type TaskRec } from "./book";

/** A refusal in plain words. */
export class RuleError extends Error {}
export interface Clash { field: string; mine: string; theirs: string }
export class ConflictError extends Error {
  constructor(readonly clashes: Clash[], readonly current: Record<string, unknown>) { super("Someone changed this in the spreadsheet while you were editing."); }
}

export type Value = string | { date: string };
export type Change =
  | { kind: "cell"; sheetId: number; row: number; column: number; value: Value; format?: boolean }
  | { kind: "append"; sheetId: number; values: Value[] };
export interface Ctx { book: Book; me: Employee; now: Date; newId: () => string }
/** `entries` are the history lines saved in the same step; finding one again proves the change was saved. */
export interface Outcome { changes: Change[]; entries: string[]; check?: (after: Book) => boolean }
const NOTHING: Outcome = { changes: [], entries: [] };

type Fields = Record<string, unknown>;
const no = (m: string): never => { throw new RuleError(m); };
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const fields = (v: unknown): Fields => (v && typeof v === "object" && !Array.isArray(v) ? (v as Fields) : no("Something was missing. Please try again."));
const change = (field: string, from: string | null, to: string | null): FieldChange => ({ field, from: from || "—", to: to || "—" });
export const todayIn = (timeZone: string, now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** The person behind a verified email, or null when they have no access. Checked on every request. */
export function memberOf(book: Book, email: string): EmployeeRec | null {
  const e = book.employees.find((x) => x.email && x.email === email.toLowerCase() && x.active && x.access !== "none");
  return e ?? null;
}
const admin = (c: Ctx) => { if (c.me.access !== "admin") no("Only a manager can do that."); };
const canSee = (me: Employee, t: Task) => me.access === "admin" || (t.assigneeId === me.id && !t.archivedAt);
const ready = (b: Book) => { if (b.missing.length) no(`The app can only read the spreadsheet until a manager approves its extra tabs in Settings.`); };
const person = (b: Book, id: string | null) => b.employees.find((e) => e.id === id);

/* ---------- reading ---------- */

const bare = ({ tab: sheetTab, row, detailsRow, cells, ...t }: TaskRec): Task => { void sheetTab; void row; void detailsRow; void cells; return t; };
const profile = ({ row, idWritten, ...e }: EmployeeRec): Employee => { void row; void idWritten; return e; };

export type View = Omit<DB, "sync" | "readKeys"> & { viewerId: string; today: string };
/** Only what this person may see. Everything else never leaves the server. */
export function viewFor(book: Book, me: Employee, now: Date): View {
  const all = me.access === "admin", tasks = book.tasks.filter((t) => canSee(me, t)), mine = new Set(tasks.map((t) => t.id));
  const employees = all ? book.employees.map(profile) : book.employees.filter((e) => e.id === me.id).map(profile);
  const boss = all ? undefined : person(book, me.managerId);
  // An employee sees who they report to, without any of that person's private details.
  if (boss && boss.id !== me.id) employees.push({ id: boss.id, name: boss.name, title: boss.title, department: boss.department, avatar: boss.avatar, managerId: null, email: "", active: false, access: "none", createdAt: "" });
  return {
    viewerId: me.id, today: todayIn(book.settings.timeZone, now), employees, tasks: tasks.map(bare), settings: book.settings,
    comments: book.comments.filter((c) => mine.has(c.taskId)), notifications: notificationsOf(book, me, new Map(tasks.map((t) => [t.id, t]))),
  };
}
/** Worked out from the history, so they need no tab of their own. */
function notificationsOf(book: Book, me: Employee, visible: Map<string, Task>): Notification[] {
  const out: Notification[] = [];
  for (const a of book.activity) {
    const t = a.taskId ? visible.get(a.taskId) : undefined;
    if (!t || a.actorId === me.id) continue;
    const toMe = a.employeeId === me.id, fromMyReport = a.actorId !== null && a.actorId === a.employeeId && person(book, a.actorId)?.managerId === me.id;
    const status = a.changes.find((c) => c.field === "Status")?.to;
    const title = toMe && a.action === "Task assigned" ? "New task assigned" : toMe && a.action === "Task reassigned" ? "Task assigned to you"
      : status && (a.action === "Status updated" || a.action === "Task completed") ? (toMe ? `Status changed to ${status}` : fromMyReport ? `${a.actorName}: ${status}` : "")
      : (a.action === "Manager comment" || a.action === "Employee comment") && (toMe || fromMyReport) ? `${a.actorName} commented` : "";
    if (title) out.push({ id: a.id, recipientId: me.id, title, body: a.action.endsWith("comment") ? a.changes[0]?.to ?? t.title : t.title, taskId: t.id, at: a.at });
  }
  return out.slice(-100);
}
/** One person's history, or all of it when a manager gives no name. Employees see only their own tasks, without anyone else's email. */
export function activityFor(book: Book, me: Employee, employeeId: string): Activity[] {
  if (!employeeId && me.access === "admin") return book.activity.slice(-500).reverse();
  const visible = new Set(book.tasks.filter((t) => canSee(me, t)).map((t) => t.id)), theirs = new Set(book.tasks.filter((t) => t.assigneeId === employeeId).map((t) => t.id));
  return book.activity.filter((a) => (a.employeeId === employeeId || (a.taskId !== null && theirs.has(a.taskId))) && (me.access === "admin" || (a.taskId !== null && visible.has(a.taskId)))).slice(-500).reverse().map((a) => (me.access === "admin" || a.actorId === me.id ? a : { ...a, actorEmail: "" }));
}

/* ---------- writing helpers ---------- */

const tab = (b: Book, k: TabKey) => b.tabs[k] ?? no("One of the app's tabs is missing from the spreadsheet.");
function append(b: Book, k: TabKey, record: Record<string, string>): Change {
  const { sheetId, columns } = tab(b, k), values: Value[] = Array(Math.max(...Object.values(columns)) + 1).fill("");
  for (const [c, v] of Object.entries(record)) if (columns[c] >= 0) values[columns[c]] = v;
  return { kind: "append", sheetId, values };
}
const put = (b: Book, k: TabKey, row: number, record: Record<string, string>): Change[] => { const { sheetId, columns } = tab(b, k); return Object.entries(record).map(([c, value]) => ({ kind: "cell", sheetId, row, column: columns[c], value })); };

function logger(c: Ctx) {
  const entries: string[] = [], changes: Change[] = [];
  return {
    entries, changes,
    add(action: ActivityAction, subject: string, o: { task?: Pick<Task, "id" | "assigneeId">; employeeId?: string; changes?: FieldChange[] } = {}) {
      const id = c.newId();
      entries.push(id);
      // A cell holds 50,000 characters. Long texts are shortened in the history only.
      const list = (o.changes ?? []).map((x) => ({ ...x, from: x.from.slice(0, 2000), to: x.to.slice(0, 2000) }));
      changes.push(append(c.book, "activity", { "Entry ID": id, At: c.now.toISOString(), "Task ID": o.task?.id ?? "", "Employee ID": o.task?.assigneeId ?? o.employeeId ?? "", "Person ID": c.me.id, Person: c.me.name, Action: action, Subject: subject, Changes: JSON.stringify(list), Email: c.me.email }));
    },
  };
}
const subject = (t: Pick<Task, "code" | "title">) => `${t.code} · ${t.title}`;

/** Uses the word already found in the sheet ("Done") so its drop-downs and formatting keep working. */
function wording(b: Book, k: "status" | "priority", value: string) {
  const map = k === "status" ? STATUS_WORDS : PRIORITY_WORDS, count = new Map<string, number>();
  for (const t of b.tasks) { const w = t.cells[k].text.trim(); if (w && map.get(plain(w)) === value) count.set(w, (count.get(w) ?? 0) + 1); }
  return count.has(value) ? value : [...count].sort((x, y) => y[1] - x[1])[0]?.[0] ?? value;
}
type Draft = Pick<Task, keyof TaskInput>;
const LABEL: Record<keyof TaskInput, string> = { title: "Task", category: "Category", description: "Description", assigneeId: "Assignee", priority: "Priority", status: "Status", assignedDate: "Assigned date", dueDate: "Due date", completedDate: "Completion date", deliveryLink: "Delivery link", notes: "Notes" };
const KEYS = Object.keys(LABEL) as (keyof TaskInput)[];
const inSheet = (b: Book, t: Draft): Record<Exclude<Column, "code">, Value> => ({
  category: t.category, title: t.title, assignee: t.assigneeId === "unassigned" ? "" : person(b, t.assigneeId)?.name ?? "", priority: wording(b, "priority", t.priority), status: wording(b, "status", t.status),
  due: t.dueDate ? { date: t.dueDate } : "", delivery: [t.deliveryLink, t.notes].filter(Boolean).join("\n"),
});
const COLUMN_OF: Partial<Record<keyof TaskInput, Exclude<Column, "code">>> = { title: "title", category: "category", assigneeId: "assignee", priority: "priority", status: "status", dueDate: "due", deliveryLink: "delivery", notes: "delivery" };

/** Applies a set of changes to a task and checks the result. */
function applyTask(b: Book, old: Draft | null, p: Fields, today: string): Draft {
  const t: Draft = old ? { ...old } : { title: "", category: "General", description: "", assigneeId: "", priority: "Medium", status: "Not Started", assignedDate: null, dueDate: null, completedDate: null, deliveryLink: "", notes: "" };
  const date = (v: unknown) => { if (v === null || v === "" || v === undefined) return null; return typeof v === "string" && isDateStr(v) ? v : no("Enter a valid date."); };
  if ("title" in p) t.title = text(p.title);
  if ("category" in p) t.category = text(p.category) || "General";
  if ("description" in p) t.description = text(p.description);
  if ("assigneeId" in p) t.assigneeId = text(p.assigneeId);
  if ("priority" in p) t.priority = p.priority as Draft["priority"];
  if ("status" in p) t.status = p.status as Draft["status"];
  if ("assignedDate" in p) t.assignedDate = date(p.assignedDate);
  if ("dueDate" in p) t.dueDate = date(p.dueDate);
  if ("completedDate" in p) t.completedDate = date(p.completedDate);
  if ("deliveryLink" in p) t.deliveryLink = text(p.deliveryLink);
  if ("notes" in p) t.notes = text(p.notes);
  if (t.status !== "Completed") t.completedDate = null;
  else if (!t.completedDate && (old?.status !== "Completed" || "completedDate" in p)) t.completedDate = today;

  // Details that were already in the sheet and aren't being changed don't block an unrelated edit.
  const edits = (...k: (keyof TaskInput)[]) => !old || k.some((x) => x in p);
  if (!t.title) no("Enter a task name.");
  if (edits("title") && t.title.length > 200) no("Task name must be 200 characters or fewer.");
  if (edits("category") && t.category.length > 60) no("Category must be 60 characters or fewer.");
  if (edits("description", "notes") && (t.description.length > 5000 || t.notes.length > 5000)) no("Descriptions and notes must be 5,000 characters or fewer.");
  if (!PRIORITIES.includes(t.priority) || !STATUSES.includes(t.status)) no("Choose a valid status and priority.");
  if (edits("assignedDate", "dueDate") && t.assignedDate && t.dueDate && t.dueDate < t.assignedDate) no("The due date can't be before the assigned date.");
  if (edits("deliveryLink") && t.deliveryLink && (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(t.deliveryLink) || t.deliveryLink.length > 2000)) no("Enter a valid web link, such as https://example.com/report.");
  if (edits("notes", "deliveryLink") && /https?:\/\//i.test(t.notes) && !t.deliveryLink) no("Put the web link in the Delivery link box, not in the notes.");
  const who = person(b, t.assigneeId);
  if (!who || (who.id === "unassigned" && old?.assigneeId !== who.id)) return no("Choose who this task is for.");
  if (!who.active && who.id !== old?.assigneeId) no(`${who.name} is inactive and can't take new tasks.`);
  return t;
}

/* ---------- tasks ---------- */

function nextCode(b: Book, tab: TaskTab, taken: Set<string> = new Set()) {
  const start = `${b.settings.taskPrefix}-`;
  let n = 0;
  for (const c of tab.used) if (c.startsWith(start) && /^\d+$/.test(c.slice(start.length))) n = Math.max(n, Number(c.slice(start.length)));
  let code: string;
  do code = start + String(++n).padStart(b.codeWidth, "0"); while (tab.used.has(code) || taken.has(code));
  return code;
}
const detailsOf = (id: string, t: Draft, now: string, created: string) => ({ "Task ID": id, Description: t.description, "Assigned Date": t.assignedDate ?? "", "Completion Date": t.completedDate ?? "", "Archived At": "", "Created At": created, "Updated At": now });

export function createTask(c: Ctx, input: unknown): Outcome {
  admin(c); ready(c.book);
  const b = c.book, now = c.now.toISOString(), t = applyTask(b, null, fields(input), todayIn(b.settings.timeZone, c.now)),
    want = b.mains[0].month ? (t.dueDate ?? (/^\d{4}-\d{2}$/.test(text(fields(input).month)) ? text(fields(input).month) : now)).slice(0, 7) : null, tab = b.mains.find((x) => x.month === want);
  if (!tab) return no(`The spreadsheet has no tab for ${MONTHS[Number(want!.slice(5)) - 1]} ${want!.slice(0, 4)}. Duplicate the latest month's tab there, rename it, clear its tasks, then try again.`);
  // Rows that are already numbered but empty are filled first, so the tab's own formatting and drop-downs are used.
  const blank = tab.blanks[0], code = blank?.code ?? nextCode(b, tab), id = want ? `${want}/${code}` : code, log = logger(c);
  const { columns } = tab.layout, values: Value[] = Array(Math.max(...Object.values(columns)) + 1).fill("");
  values[columns.code] = code;
  for (const [k, v] of Object.entries(inSheet(b, t))) values[columns[k as Column]] = v;
  const task = { id, code, title: t.title, assigneeId: t.assigneeId };
  log.add("Task created", subject(task), { task });
  log.add("Task assigned", subject(task), { task, changes: [change("Assignee", "", person(b, t.assigneeId)!.name)] });
  const row: Change[] = blank ? values.flatMap((value, column) => (value === "" || column === columns.code ? [] : [{ kind: "cell" as const, sheetId: tab.sheetId, row: blank.row, column, value, format: typeof value !== "string" }])) : [{ kind: "append", sheetId: tab.sheetId, values }];
  return { changes: [...row, append(b, "details", detailsOf(id, t, now, now)), ...log.changes], entries: log.entries, check: (a) => a.tasks.some((x) => x.id === id && x.title === t.title) };
}

function visibleTask(c: Ctx, id: unknown): TaskRec {
  const t = c.book.tasks.find((x) => x.id === id);
  // The same message either way, so nobody can probe for other people's tasks.
  return t && canSee(c.me, t) ? t : no("That task isn't available to you.");
}
/** `base` is what the person was looking at. If the sheet has since changed the same detail, nothing is saved. */
export function updateTask(c: Ctx, id: unknown, input: unknown, base: unknown): Outcome {
  const b = c.book, old = visibleTask(c, id), p = Object.fromEntries(Object.entries(fields(input)).filter(([k]) => KEYS.includes(k as keyof TaskInput))) as Fields;
  ready(b);
  if (old.archivedAt) no("Restore this task before changing it.");
  if (c.me.access !== "admin") {
    if (Object.keys(p).some((k) => !["status", "notes", "deliveryLink"].includes(k))) no("Only a manager can change those details.");
    if (!b.settings.employeesCanComplete && "status" in p && p.status !== old.status) {
      if (p.status === "Completed") no("Submit the task for review; a manager will mark it complete.");
      if (old.status === "Completed") no("Only a manager can reopen a completed task.");
    }
  }
  const was = fields(base ?? {}), show = (k: keyof TaskInput, v: unknown) => (k === "assigneeId" ? person(b, String(v ?? ""))?.name ?? "Unknown" : String(v ?? "")) || "(blank)";
  const same = (x: unknown, y: unknown) => (x ?? "") === (y ?? "");
  const clashes = (Object.keys(p) as (keyof TaskInput)[]).filter((k) => k in was && !same(was[k], old[k]) && !same(p[k], old[k])).map((k) => ({ field: LABEL[k], mine: show(k, p[k]), theirs: show(k, old[k]) }));
  if (clashes.length) throw new ConflictError(clashes, Object.fromEntries(Object.keys(p).map((k) => [k, old[k as keyof TaskInput]])));

  const t = applyTask(b, old, p, todayIn(b.settings.timeZone, c.now)), edited = KEYS.filter((k) => !same(t[k], old[k]));
  if (!edited.length) return NOTHING;
  const next = inSheet(b, t), columns = new Set(edited.flatMap((k) => COLUMN_OF[k] ?? [])), changes: Change[] = [];
  for (const k of columns) {
    if (old.cells[k].formula) no(`${LABEL[KEYS.find((x) => COLUMN_OF[x] === k)!]} is worked out by a formula in the spreadsheet, so it can only be changed there.`);
    changes.push({ kind: "cell", sheetId: old.tab.sheetId, row: old.row, column: old.tab.layout.columns[k], value: next[k], format: k === "due" && old.cells.due.number === undefined });
  }
  const now = c.now.toISOString();
  const extra = { Description: t.description, "Assigned Date": t.assignedDate ?? "", "Completion Date": t.completedDate ?? "", "Updated At": now };
  if (old.detailsRow === null) changes.push(append(b, "details", detailsOf(old.id, t, now, ""))); else changes.push(...put(b, "details", old.detailsRow, extra));

  const log = logger(c), task = { id: old.id, code: old.code, title: t.title, assigneeId: t.assigneeId };
  const line = (k: keyof TaskInput) => change(LABEL[k], old[k], t[k]), moved = t.status !== old.status;
  const plainEdits = edited.filter((k) => k !== "assigneeId" && k !== "status" && !(moved && k === "completedDate"));
  if (plainEdits.length) log.add("Task edited", subject(task), { task, changes: plainEdits.map(line) });
  if (t.assigneeId !== old.assigneeId) log.add("Task reassigned", subject(task), { task, changes: [change("Assignee", person(b, old.assigneeId)?.name ?? "", person(b, t.assigneeId)!.name)] });
  if (moved) log.add(t.status === "Completed" ? "Task completed" : "Status updated", subject(task), { task, changes: edited.filter((k) => k === "status" || k === "completedDate").map(line) });
  return { changes: [...changes, ...log.changes], entries: log.entries, check: (a) => { const n = a.tasks.find((x) => x.id === old.id); return !!n && edited.every((k) => k === "assigneeId" ? person(a, n.assigneeId)?.name === person(b, t.assigneeId)?.name : same(n[k], t[k])); } };
}

export function setArchived(c: Ctx, id: unknown, on: unknown): Outcome {
  admin(c); ready(c.book);
  const b = c.book, t = visibleTask(c, id), now = c.now.toISOString();
  if (!!t.archivedAt === (on === true)) return NOTHING;
  const log = logger(c), stamp = on === true ? now : "";
  log.add(on === true ? "Task archived" : "Task restored", subject(t), { task: t });
  return { changes: [...(t.detailsRow === null ? [append(b, "details", { ...detailsOf(t.id, t, now, ""), "Archived At": stamp })] : put(b, "details", t.detailsRow, { "Archived At": stamp, "Updated At": now })), ...log.changes], entries: log.entries, check: (a) => !!a.tasks.find((x) => x.id === t.id)?.archivedAt === (on === true) };
}

export function addComment(c: Ctx, id: unknown, message: unknown): Outcome {
  const t = visibleTask(c, id), msg = text(message);
  ready(c.book);
  if (!msg) no("Write a message first.");
  if (msg.length > 2000) no("Comments must be 2,000 characters or fewer.");
  const log = logger(c);
  log.add(c.me.access === "admin" ? "Manager comment" : "Employee comment", subject(t), { task: t, changes: [{ field: "Comment", from: "", to: msg }] });
  return { changes: [append(c.book, "comments", { "Comment ID": c.newId(), "Task ID": t.id, "Author ID": c.me.id, Author: c.me.name, Role: ACCESS_WORDS[c.me.access], Message: msg, "Posted At": c.now.toISOString() }), ...log.changes], entries: log.entries };
}

/** Gives every row without a Task ID its own new one. */
export function assignIds(c: Ctx): Outcome {
  admin(c); ready(c.book);
  const b = c.book, taken = new Set<string>(), log = logger(c);
  if (!b.unnumbered.length) return NOTHING;
  const changes: Change[] = b.unnumbered.map(({ tab, row }) => { const code = nextCode(b, tab, taken); taken.add(code); return { kind: "cell", sheetId: tab.sheetId, row, column: tab.layout.columns.code, value: code }; });
  log.add("Google Sheets sync", `Task IDs added to ${taken.size} ${taken.size === 1 ? "row" : "rows"}`, { changes: [change("Task IDs", "", [...taken].join(", "))] });
  return { changes: [...changes, ...log.changes], entries: log.entries, check: (a) => [...taken].every((x) => a.tasks.some((t) => t.code === x)) };
}

/* ---------- employees and settings ---------- */

const record = (e: Employee) => ({ "Employee ID": e.id, Name: e.name, "Job Title": e.title, Department: e.department, "Reports To": e.managerId ?? "", Email: e.email, Access: ACCESS_WORDS[e.access], Active: e.active ? "Yes" : "No", Added: e.createdAt, Picture: e.avatar ?? "" });
const EMPLOYEE_LABEL = { name: "Name", title: "Job title", department: "Department", managerId: "Reporting manager", email: "Email", avatar: "Picture", active: "Status", access: "Access" } as const;
type EmployeeKey = keyof typeof EMPLOYEE_LABEL;

export function saveEmployee(c: Ctx, id: unknown, input: unknown, base: unknown): Outcome {
  admin(c); ready(c.book);
  const b = c.book, p = fields(input), was = fields(base ?? {}), old = id === null ? null : b.employees.find((e) => e.id === id && e.id !== "unassigned") ?? no("That employee no longer exists.");
  if (old && (Object.keys(EMPLOYEE_LABEL) as EmployeeKey[]).some((k) => k in p && k in was && (was[k] ?? "") !== (old[k] ?? "") && (p[k] ?? "") !== (old[k] ?? ""))) no("Someone else changed this profile while you were editing. Close it, check the latest details and try again.");
  const e: Employee = old ? profile(old) : { id: c.newId(), name: "", title: "", department: "", managerId: null, email: "", avatar: null, active: true, access: "none", createdAt: c.now.toISOString() };
  if ("name" in p) e.name = text(p.name).replace(/\s+/g, " ");
  if ("title" in p) e.title = text(p.title);
  if ("department" in p) e.department = text(p.department);
  if ("managerId" in p) e.managerId = text(p.managerId) || null;
  if ("email" in p) e.email = text(p.email).toLowerCase();
  if ("avatar" in p) e.avatar = text(p.avatar) || null;
  if ("active" in p) e.active = p.active === true;
  if ("access" in p) e.access = p.access as Employee["access"];
  e.title ||= "Team Member"; e.department ||= "General";

  if (!e.name) no("Enter the employee's name.");
  if (e.name.length > 120 || e.title.length > 120 || e.department.length > 60) no("That name, title or department is too long.");
  if (b.employees.some((x) => x.id !== e.id && nameKey(x.name) === nameKey(e.name))) no("Another employee already has that name. The spreadsheet tells people apart by name, so use a different one.");
  if (e.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) no("Enter a valid email address.");
  if (e.email && b.employees.some((x) => x.id !== e.id && x.email === e.email)) no("Another employee already uses that email.");
  if (!Object.keys(ACCESS_WORDS).includes(e.access)) no("Choose a valid access level.");
  if (e.avatar && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(e.avatar) || e.avatar.length > 45_000)) no("That picture is too large. Choose a smaller one.");
  if (e.id === c.me.id && (!e.active || e.access !== "admin")) no("You can't remove your own manager access.");
  if (e.id === c.me.id && old && e.email !== old.email) no("You can't change the email you're signed in with. Ask another manager.");
  if (e.managerId && !person(b, e.managerId)) no("Choose a valid reporting manager.");
  for (let up = e.managerId, seen = new Set<string>(); up && !seen.has(up); up = person(b, up)?.managerId ?? null) { if (up === e.id) no("That reporting manager would create a loop."); seen.add(up); }

  const log = logger(c), changes: Change[] = [];
  if (!old) log.add("Employee added", e.name, { employeeId: e.id });
  else {
    const edited = (Object.keys(EMPLOYEE_LABEL) as EmployeeKey[]).filter((k) => (e[k] ?? "") !== (old[k] ?? ""));
    if (!edited.length) return NOTHING;
    const show = (x: Employee, k: EmployeeKey) => (k === "managerId" ? person(b, x.managerId)?.name ?? "" : k === "avatar" ? (x.avatar ? "Photo" : "Initials") : k === "active" ? (x.active ? "Active" : "Inactive") : k === "access" ? ACCESS_WORDS[x.access] : String(x[k] ?? ""));
    log.add("Employee updated", e.name, { employeeId: e.id, changes: edited.map((k) => change(EMPLOYEE_LABEL[k], show(old, k), show(e, k))) });
    // Tasks are tied to people by name, so a new name is written on their tasks too.
    if (e.name !== old.name) for (const t of b.tasks) if (t.assigneeId === e.id) {
      if (t.cells.assignee.formula) no(`${t.code} gets its assignee from a formula in the spreadsheet, so the name can't be changed here.`);
      changes.push({ kind: "cell", sheetId: t.tab.sheetId, row: t.row, column: t.tab.layout.columns.assignee, value: e.name });
    }
  }
  if (!old || old.row === null) changes.push(append(b, "employees", record({ ...e, createdAt: e.createdAt || c.now.toISOString() })));
  else { const now = record(e), before = record(old); changes.push(...put(b, "employees", old.row, Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== before[k as keyof typeof before] || (k === "Employee ID" && !old.idWritten))))); }
  return { changes: [...changes, ...log.changes], entries: log.entries, check: (a) => { const n = person(a, e.id); return !!n && n.name === e.name && n.access === e.access && n.active === e.active && n.email === e.email; } };
}

export function updateSettings(c: Ctx, input: unknown): Outcome {
  admin(c); ready(c.book);
  const p = fields(input), old = c.book.settings, s: Settings = { ...old };
  const names = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => text(x).replace(/\s+/g, " ").slice(0, 60)).filter(Boolean))].slice(0, 200) : []);
  if ("taskPrefix" in p) s.taskPrefix = text(p.taskPrefix);
  if ("reminderDays" in p) s.reminderDays = p.reminderDays as number;
  if ("lastYear" in p) s.lastYear = p.lastYear as number;
  if ("employeesCanComplete" in p) s.employeesCanComplete = p.employeesCanComplete === true;
  if ("timeZone" in p) s.timeZone = text(p.timeZone);
  if ("departments" in p) s.departments = names(p.departments);
  if ("categories" in p) s.categories = names(p.categories);
  if (!/^[A-Z0-9]{1,6}$/.test(s.taskPrefix)) no("The task ID prefix must be 1–6 capital letters or numbers.");
  if (!Number.isInteger(s.reminderDays) || s.reminderDays < 0 || s.reminderDays > 30) no("Reminder days must be between 0 and 30.");
  if (!Number.isInteger(s.lastYear) || s.lastYear < 2032 || s.lastYear > 2100) no("The last year must be between 2032 and 2100.");
  if (!s.timeZone || !isTimeZone(s.timeZone)) no("Choose a valid time zone.");
  if (!s.departments.length || !s.categories.length) no("Keep at least one department and one category.");
  const show = (x: Settings, k: keyof typeof SETTING_NAMES) => { const v = x[k]; return Array.isArray(v) ? v.join("\n") : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v); };
  const edited = (Object.keys(SETTING_NAMES) as (keyof typeof SETTING_NAMES)[]).filter((k) => show(s, k) !== show(old, k));
  if (!edited.length) return NOTHING;
  const log = logger(c);
  log.add("Settings updated", edited.map((k) => SETTING_NAMES[k]).join(", "), { changes: edited.map((k) => change(SETTING_NAMES[k], show(old, k), show(s, k))) });
  return { changes: [...edited.flatMap((k) => { const name = SETTING_NAMES[k], row = c.book.settingRows[name], value = show(s, k); return row === undefined ? [append(c.book, "settings", { Setting: name, Value: value })] : put(c.book, "settings", row, { Value: value }); }), ...log.changes], entries: log.entries };
}

/** The rows a newly created set of tabs starts with: the manager who approved them. */
export const firstRows = (me: Employee, now: Date): Partial<Record<TabKey, string[]>> => { const r = record({ ...me, createdAt: me.createdAt || now.toISOString() }); return { employees: TABS.employees.columns.map((c) => r[c]) }; };
