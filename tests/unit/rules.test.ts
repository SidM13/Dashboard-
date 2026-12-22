import { describe, expect, it } from "vitest";
import { dateSerial, findLayout, parseBook, readDate, readDelivery, SheetError, TABS, type RawBook, type RawTab } from "../../backend/core/book";
import * as R from "../../backend/core/rules";
import { sampleBook, type Cell, type Tab } from "../../src/demo/sample";

const today = "2026-12-22", now = new Date(`${today}T12:00:00Z`), OWNER = { email: "arjun@demo.test", name: "Arjun Mehta", timeZone: "UTC" };
const show = (n: number) => new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10);
/** A small spreadsheet that reads and writes the way the real one does. */
class Sheet {
  tabs: Tab[];
  n = 0;
  constructor(tabs = sampleBook(today).tabs) { this.tabs = structuredClone(tabs); }
  get main() { return this.tabs.find((t) => t.title === "To Do's")!; }
  tab(k: keyof typeof TABS) { return this.tabs.find((t) => t.title === TABS[k].title)!; }
  get book() {
    const raw = (t: Tab): RawTab => ({ sheetId: t.sheetId, title: t.title, grid: t.rows.map((r) => r.map((v) => (typeof v === "number" ? { text: show(v), number: v } : v?.startsWith("=") && v.endsWith("()") ? { text: "worked out", formula: true } : { text: v ?? "" }))) });
    const extra: RawBook["extra"] = {};
    for (const k of Object.keys(TABS) as (keyof typeof TABS)[]) { const t = this.tab(k); if (t) extra[k] = raw(t); }
    const months = this.tabs.filter((t) => /Tasks & Deliverables/.test(t.title));
    return parseBook({ title: "Test", mains: months.length ? months.map(raw) : [raw(this.main)], extra }, OWNER, today);
  }
  as(email: string): R.Ctx { const book = this.book, me = R.memberOf(book, email); if (!me) throw new Error("NO_ACCESS"); return { book, me, now, newId: () => `id-${++this.n}` }; }
  do(email: string, rule: (c: R.Ctx) => R.Outcome) {
    const o = rule(this.as(email));
    for (const c of o.changes) {
      const t = this.tabs.find((x) => x.sheetId === c.sheetId)!, v = (x: R.Value): Cell => (typeof x === "string" ? x || null : dateSerial(x.date));
      if (c.kind === "append") t.rows.push(c.values.map(v)); else { const row = (t.rows[c.row] ??= []); while (row.length <= c.column) row.push(null); row[c.column] = v(c.value); }
    }
    if (o.check) expect(o.check(this.book)).toBe(true);
    return o;
  }
  task(title: string) { return this.book.tasks.filter((t) => t.title === title).at(-1)!; }
}
const boss = "arjun@demo.test", sofia = "sofia@demo.test";
const NEW = { title: "Plan", category: "Data", assigneeId: "demo-noah", priority: "High", status: "Not Started", assignedDate: today, dueDate: "2026-12-30", notes: "", deliveryLink: "" };
const small = (...rows: Cell[][]) => new Sheet([{ sheetId: 7, title: "To Do's", rows: [["Task ID", "Category", "Task / Deliverable", "Assignee", "Priority", "Status", "Due Date", "Delivery Link / Notes"], ...rows] }]);

describe("reading the sheet", () => {
  it("finds headings under other rows and between other columns", () => {
    const g = [["My team"], ["Task ID", "x", "Category", "TASK/DELIVERABLE", "Assignee", "Priority", "Status", "Due date", "Delivery link / notes"]].map((r) => r.map((text) => ({ text })));
    expect(findLayout(g)).toMatchObject({ layout: { headerRow: 1, columns: { category: 2, delivery: 8 } } });
    expect(findLayout([[{ text: "Task ID" }]])).toMatchObject({ missing: expect.arrayContaining(["Status"]) });
    expect(() => parseBook({ title: "", mains: [{ sheetId: 1, title: "X", grid: [] }], extra: {} }, OWNER)).toThrow(SheetError);
  });
  it.each([["2026-01-05", "2026-01-05"], ["Jan 5, 2026", "2026-01-05"], ["5 January 2026", "2026-01-05"], ["31/01/2026", "2026-01-31"], ["03/04/2026", undefined], ["2026-02-30", undefined], ["soon", undefined], ["", null], ["TBD", null]])("reads the date %s", (text, want) => expect(readDate({ text })).toBe(want));
  it("keeps links and notes apart, and puts them back the same", () => {
    expect(readDelivery({ text: "See https://a.co/x, first cut" })).toEqual({ deliveryLink: "https://a.co/x", notes: "See , first cut" });
    expect(readDelivery({ text: "https://a.co/x\n- one\n- two" })).toEqual({ deliveryLink: "https://a.co/x", notes: "- one\n- two" });
    expect(readDelivery({ text: "Report", link: "https://a.co" })).toEqual({ deliveryLink: "https://a.co", notes: "Report" });
    expect(readDelivery({ text: "javascript:alert(1)" }).deliveryLink).toBe("");
  });
  it("never shows a repeated Task ID, and says which rows have it", () => {
    const b = small(["A-1", "", "One", "Priya", "", "", null, ""], ["A-1", "", "Two", "Priya", "", "", null, ""], ["", "", "Three", "Priya", "", "", null, ""]).book;
    expect(b.tasks).toHaveLength(0);
    expect(b.issues.join()).toContain("A-1 appears in rows 2, 3"); expect(b.issues.join()).toContain("Row 4 has no Task ID");
  });
  it("reports what it can't read instead of guessing", () => {
    const b = small(["A-1", "", "One", "Priya", "Whenever", "Maybe", "03/04/2026", ""]).book;
    expect(b.tasks[0]).toMatchObject({ priority: "Medium", status: "Not Started", dueDate: null }); expect(b.issues).toHaveLength(3);
  });
  it("gives everyone named in the sheet a card but no access", () => {
    const b = small(["A-1", "", "One", "Priya", "", "done", null, ""], ["A-2", "", "Two", "", "", "", null, ""]).book;
    expect(b.employees.map((e) => [e.name, e.access])).toEqual([["Priya", "none"], ["Unassigned", "none"], ["Arjun Mehta", "admin"]]);
    expect(b.tasks[0].completedDate).toBeNull(); // nobody recorded when, so nothing is invented
  });
  it("only reads until its tabs are approved", () => {
    const s = small(["A-1", "", "One", "Priya", "", "", null, ""]);
    expect(s.book.missing).toHaveLength(5);
    for (const f of [(c: R.Ctx) => R.createTask(c, { ...NEW, assigneeId: "name:priya" }), (c: R.Ctx) => R.updateTask(c, "A-1", { status: "Completed" }, {}), (c: R.Ctx) => R.addComment(c, "A-1", "hi"), (c: R.Ctx) => R.updateSettings(c, { reminderDays: 2 })]) expect(() => f(s.as(boss))).toThrow(/only read/);
  });
  it("stops when one of its own headings is gone", () => { const s = new Sheet(); s.tab("employees").rows[0][6] = "Role"; expect(() => s.book).toThrow(/missing its “Access” heading/); });
});

describe("who gets in", () => {
  it("lets in only active people with access", () => {
    const s = new Sheet(), row = s.tab("employees").rows.find((r) => r[0] === "demo-sofia")!;
    expect(R.memberOf(s.book, "SOFIA@demo.test")?.id).toBe("demo-sofia"); expect(R.memberOf(s.book, "stranger@demo.test")).toBeNull(); expect(R.memberOf(s.book, "")).toBeNull();
    row[7] = "No"; expect(R.memberOf(s.book, sofia)).toBeNull();
    row[7] = "Yes"; row[6] = "Superuser"; expect(R.memberOf(s.book, sofia)).toBeNull();
  });
  it("refuses an email that is on two profiles", () => { const s = new Sheet(); s.tab("employees").rows.find((r) => r[0] === "demo-noah")![5] = sofia; expect(R.memberOf(s.book, sofia)).toBeNull(); expect(s.book.issues.join()).toContain("on 2 profiles"); });
  it("never locks out the first manager", () => { const s = new Sheet(), r = s.tab("employees").rows[1]; r[6] = "None"; r[7] = "No"; expect(R.memberOf(s.book, boss)?.access).toBe("admin"); });
});

describe("what an employee can see", () => {
  const s = new Sheet(), c = s.as(sofia), v = R.viewFor(c.book, c.me, now);
  it("is their own work only", () => {
    expect(v.tasks.length).toBeGreaterThan(0); expect(v.tasks.every((t) => t.assigneeId === "demo-sofia")).toBe(true);
    const mine = new Set(v.tasks.map((t) => t.id)); expect(v.comments.every((x) => mine.has(x.taskId))).toBe(true);
    expect(v.employees.map((e) => e.name).sort()).toEqual(["Arjun Mehta", "Sofia Lindqvist"]);
  });
  it("leaves out their manager's private details", () => expect(v.employees.find((e) => e.id === "demo-arjun")).toMatchObject({ email: "", access: "none", createdAt: "" }));
  it("contains nobody else's name or email", () => { const text = JSON.stringify(v); for (const x of ["Maya", "Daniel", "Lena", "Noah", "arjun@"]) expect(text).not.toContain(x); });
  it("hides archived tasks and other people's history", () => {
    const t = s.task("Graphic Asset Sorting"); s.do(boss, (x) => R.setArchived(x, t.id, true));
    const after = s.as(sofia); expect(R.viewFor(after.book, after.me, now).tasks.some((x) => x.id === t.id)).toBe(false);
    expect(R.activityFor(after.book, after.me, "demo-maya")).toEqual([]); expect(R.activityFor(after.book, after.me, "demo-sofia").some((a) => a.taskId === t.id)).toBe(false);
  });
});

describe("what an employee can change", () => {
  it("is the status, notes and link of their own tasks", () => {
    const s = new Sheet(), t = s.task("Graphic Asset Sorting");
    s.do(sofia, (c) => R.updateTask(c, t.id, { status: "In Progress", notes: "Got access", deliveryLink: "https://a.co/x" }, {}));
    expect(s.task(t.title)).toMatchObject({ status: "In Progress", notes: "Got access", deliveryLink: "https://a.co/x" });
  });
  it.each([["title", "x"], ["assigneeId", "demo-maya"], ["dueDate", null], ["priority", "Low"], ["completedDate", today], ["category", "Data"]])("never the %s", (k, v) => { const s = new Sheet(), t = s.task("Graphic Asset Sorting"); expect(() => R.updateTask(s.as(sofia), t.id, { [k]: v }, {})).toThrow("Only a manager can change those details."); });
  it("never another person's task, whether or not it exists", () => {
    const s = new Sheet(), t = s.task("Event Landing Page"), c = s.as(sofia);
    for (const id of [t.id, "NOPE-1", null, {}]) { expect(() => R.updateTask(c, id, { status: "Completed" }, {})).toThrow("That task isn't available to you."); expect(() => R.addComment(c, id, "hi")).toThrow("That task isn't available to you."); }
  });
  it("never anything a manager does", () => {
    const s = new Sheet(), c = s.as(sofia), t = s.task("Graphic Asset Sorting");
    for (const f of [() => R.createTask(c, NEW), () => R.setArchived(c, t.id, true), () => R.saveEmployee(c, "demo-sofia", { access: "admin" }, {}), () => R.updateSettings(c, { employeesCanComplete: true }), () => R.assignIds(c)]) expect(f).toThrow("Only a manager can do that.");
  });
  it("can't complete or reopen when managers must review", () => {
    const s = new Sheet(); s.do(boss, (c) => R.updateSettings(c, { employeesCanComplete: false }));
    const mine = s.book.tasks.filter((t) => t.assigneeId === "demo-sofia"), open = mine.find((t) => t.status !== "Completed")!, done = mine.find((t) => t.status === "Completed")!;
    expect(() => R.updateTask(s.as(sofia), open.id, { status: "Completed" }, {})).toThrow(/Submit the task for review/); expect(() => R.updateTask(s.as(sofia), done.id, { status: "In Progress" }, {})).toThrow(/Only a manager can reopen/);
    s.do(sofia, (c) => R.updateTask(c, open.id, { status: "Under Review" === open.status ? "Blocked" : "Under Review" }, {}));
  });
});

describe("tasks", () => {
  it("get the next number, never one used before", () => {
    const s = new Sheet(); s.do(boss, (c) => R.updateSettings(c, { taskPrefix: "NX" }));
    s.do(boss, (c) => R.createTask(c, NEW)); expect(s.task("Plan").code).toBe("NX-0001");
    s.main.rows.pop(); // someone deletes the row in the sheet
    s.do(boss, (c) => R.createTask(c, { ...NEW, title: "Plan 2" })); expect(s.task("Plan 2").code).toBe("NX-0002");
  });
  it("follow the numbering already in the sheet", () => { const s = new Sheet(); s.main.rows = [s.main.rows[1], ["BQ-007", "Ops", "Old", "Noah Tremblay", "", "", null, ""]]; s.do(boss, (c) => R.createTask(c, NEW)); expect(s.task("Plan").code).toBe("BQ-008"); });
  it("change only their own cells", () => {
    const s = new Sheet(), t = s.task("Event Landing Page"), before = structuredClone(s.main.rows);
    s.do(boss, (c) => R.updateTask(c, t.id, { priority: "Low" }, {}));
    expect(s.main.rows.flatMap((r, i) => r.flatMap((v, j) => (v === before[i][j] ? [] : [[i, j, v]])))).toEqual([[t.row, 4, "Low"]]);
  });
  it("use the sheet's own words", () => { const s = small(["A-1", "", "One", "Noah Tremblay", "P1", "Done", null, ""], ["A-2", "", "Two", "Noah Tremblay", "", "To do", null, ""]); s.tabs.push(...sampleBook(today).tabs.slice(2)); s.do(boss, (c) => R.updateTask(c, "A-2", { status: "Completed" }, {})); expect(s.main.rows[2][5]).toBe("Done"); expect(s.task("Two").completedDate).toBe(today); });
  it("clear the completion date when reopened", () => { const s = new Sheet(), t = s.book.tasks.find((x) => x.status === "Completed")!; s.do(boss, (c) => R.updateTask(c, t.id, { status: "In Progress" }, {})); expect(s.book.tasks.find((x) => x.id === t.id)!.completedDate).toBeNull(); });
  it.each([[{ title: " " }, "Enter a task name."], [{ title: "x".repeat(201) }, /200/], [{ notes: "x".repeat(5001) }, /5,000/], [{ dueDate: "2026-12-01" }, /before the assigned/], [{ dueDate: "2026-02-30" }, /valid date/], [{ deliveryLink: "javascript:alert(1)" }, /valid web link/], [{ status: "Done" }, /valid status/], [{ assigneeId: "ghost" }, /Choose who/], [{ notes: "see https://a.co" }, /Delivery link box/]])("refuse %j", (p, m) => { const s = new Sheet(); expect(() => R.createTask(s.as(boss), { ...NEW, ...p })).toThrow(m); });
  it("can't go to someone inactive, or change while archived", () => {
    const s = new Sheet(), t = s.task("Event Landing Page"); s.do(boss, (c) => R.saveEmployee(c, "demo-noah", { active: false }, {}));
    expect(() => R.createTask(s.as(boss), NEW)).toThrow(/inactive/); s.do(boss, (c) => R.setArchived(c, t.id, true));
    expect(() => R.updateTask(s.as(boss), t.id, { title: "x" }, {})).toThrow("Restore this task before changing it."); s.do(boss, (c) => R.setArchived(c, t.id, false)); expect(s.task(t.title).archivedAt).toBeNull();
  });
  it("don't overwrite a formula", () => { const s = new Sheet(), t = s.task("Event Landing Page"); s.main.rows[t.row][5] = "=X()"; expect(() => R.updateTask(s.as(boss), t.id, { status: "Blocked" }, {})).toThrow(/formula/); });
  it("get IDs for rows without one", () => { const s = new Sheet(); s.main.rows.push(["", "Ops", "Loose", "Noah Tremblay", "", "", null, ""], ["", "Ops", "Loose 2", "Noah Tremblay", "", "", null, ""]); s.do(boss, R.assignIds); expect(new Set([s.task("Loose").code, s.task("Loose 2").code]).size).toBe(2); expect(s.book.unnumbered).toEqual([]); });
});

describe("changed in both places", () => {
  it("saves nothing and shows both versions", () => {
    const s = new Sheet(), t = s.task("Event Landing Page"); s.main.rows[t.row][2] = "Sheet name";
    try { R.updateTask(s.as(boss), t.id, { title: "App name" }, { title: t.title }); expect.unreachable(); }
    catch (e) { expect(e).toBeInstanceOf(R.ConflictError); expect((e as R.ConflictError).clashes).toEqual([{ field: "Task", mine: "App name", theirs: "Sheet name" }]); }
  });
  it("lets different details through, and the same answer twice", () => {
    const s = new Sheet(), t = s.task("Event Landing Page"); s.main.rows[t.row][4] = "Low";
    s.do(boss, (c) => R.updateTask(c, t.id, { title: "App name" }, { title: t.title })); expect(s.book.tasks.find((x) => x.id === t.id)).toMatchObject({ title: "App name", priority: "Low" });
    expect(R.updateTask(s.as(boss), t.id, { priority: "Low" }, { priority: t.priority }).changes).toEqual([]);
  });
});

describe("employees", () => {
  it("are added, renamed on their tasks, and kept when inactive", () => {
    const s = new Sheet(); s.do(boss, (c) => R.saveEmployee(c, null, { name: "Zoe  Park", email: "ZOE@demo.test", access: "employee" }, null));
    expect(R.memberOf(s.book, "zoe@demo.test")).toMatchObject({ name: "Zoe Park", title: "Team Member", active: true });
    const n = s.book.tasks.filter((t) => t.assigneeId === "demo-maya").length; s.do(boss, (c) => R.saveEmployee(c, "demo-maya", { name: "Maya Stone" }, {}));
    expect(s.book.tasks.filter((t) => t.assigneeId === "demo-maya")).toHaveLength(n); expect(s.main.rows.some((r) => r[3] === "Maya Okafor")).toBe(false);
  });
  it.each([["demo-maya", { name: "Noah Tremblay" }, /already has that name/], ["demo-maya", { email: sofia }, /already uses that email/], ["demo-maya", { email: "x" }, /valid email/], ["demo-arjun", { access: "employee" }, /your own manager access/], ["demo-arjun", { active: false }, /your own manager access/], ["demo-arjun", { managerId: "demo-maya" }, /loop/], ["demo-maya", { access: "owner" }, /valid access/], ["demo-maya", { avatar: "data:image/svg+xml;base64,AAAA" }, /picture/], ["ghost", { name: "x" }, /no longer exists/]])("%s can't be given %j", (id, p, m) => { const s = new Sheet(); expect(() => R.saveEmployee(s.as(boss), id, p, {})).toThrow(m); });
  it("can't sign in without an email", () => { const s = new Sheet(); s.do(boss, (c) => R.saveEmployee(c, "demo-maya", { email: "" }, {})); expect(R.memberOf(s.book, "maya@demo.test")).toBeNull(); expect(R.memberOf(s.book, "")).toBeNull(); });
  it("aren't overwritten by an old copy", () => { const s = new Sheet(); expect(() => R.saveEmployee(s.as(boss), "demo-maya", { title: "Mine" }, { title: "Old" })).toThrow(/Someone else changed/); });
});

describe("history and notices", () => {
  it("records who changed what", () => { const s = new Sheet(), t = s.task("Graphic Asset Sorting"); s.do(sofia, (c) => R.updateTask(c, t.id, { status: "In Progress" }, {})); const c = s.as(boss); expect(R.activityFor(c.book, c.me, "demo-sofia")[0]).toMatchObject({ action: "Status updated", actorName: "Sofia Lindqvist", changes: [{ field: "Status", from: "Blocked", to: "In Progress" }] }); });
  it("tells the manager and the employee, but not the person who did it", () => {
    const s = new Sheet(), t = s.task("Graphic Asset Sorting"), notes = (who: string) => { const c = s.as(who); return R.viewFor(c.book, c.me, now).notifications.map((n) => n.title); };
    s.do(sofia, (c) => R.updateTask(c, t.id, { status: "In Progress" }, {})); s.do(boss, (c) => R.addComment(c, t.id, "Thanks"));
    expect(notes(boss)).toContain("Sofia Lindqvist: In Progress"); expect(notes(sofia)).toEqual(["Arjun Mehta commented"]);
  });
  it("refuses empty and very long comments", () => { const s = new Sheet(), t = s.task("Graphic Asset Sorting"); expect(() => R.addComment(s.as(sofia), t.id, " ")).toThrow(/Write a message/); expect(() => R.addComment(s.as(sofia), t.id, "x".repeat(2001))).toThrow(/2,000/); });
  it.each([[{ taskPrefix: "a b" }, /prefix/], [{ reminderDays: 31 }, /Reminder/], [{ lastYear: 2031 }, /last year/], [{ timeZone: "Mars" }, /time zone/], [{ departments: [] }, /at least one/]])("refuses settings %j", (p, m) => { const s = new Sheet(); expect(() => R.updateSettings(s.as(boss), p)).toThrow(m); });
  it("saves settings once per name", () => { const s = new Sheet(); s.do(boss, (c) => R.updateSettings(c, { reminderDays: 5, categories: ["A", "B"] })); s.do(boss, (c) => R.updateSettings(c, { reminderDays: 6 })); expect(s.book.settings).toMatchObject({ reminderDays: 6, categories: ["A", "B"] }); expect(s.tab("settings").rows.filter((r) => r[0] === "Reminder Days")).toHaveLength(1); });
});

describe("a tab for each month", () => {
  const HEAD = ["", "Task ID", "Category", "Task / Deliverable", "Assignee", "Priority", "Status", "Due Date", "Deliverable Link / Notes"];
  const tab = (sheetId: number, title: string, ...rows: Cell[][]): Tab => ({ sheetId, title, rows: [["", "Tracker"], ["", "Total Tasks", "", "Completed"], ["", 3, "", 1], [], HEAD, ...rows] });
  const make = () => new Sheet([
    tab(1, "DEC Tasks & Deliverables", ["", "TSK-01", "Website", "Studio page", "Noah Tremblay", "High", "Completed"], ["", "TSK-02", "Website", "Where do buttons go"], ["", "TSK-03"], ["", "TSK-04"]),
    tab(2, "SEP Tasks & Deliverables", ["", "TSK-01", "Case Study", "Migration", "Noah Tremblay", "High", "Completed", dateSerial("2026-09-01"), "note"], ["", "TSK-02", "", "Audit", "Noah Tremblay", "", "In Progress", dateSerial("2026-09-15")]),
    ...sampleBook(today).tabs.slice(2),
  ]);
  const month = (s: Sheet, m: string) => s.book.tasks.filter((t) => t.month === m).map((t) => t.title);
  it("keeps the same Task ID in different months apart", () => {
    const s = make(); expect(month(s, "2026-12")).toEqual(["Studio page", "Where do buttons go"]); expect(month(s, "2026-09")).toEqual(["Migration", "Audit"]);
    s.do(boss, (c) => R.updateTask(c, "2026-12/TSK-01", { status: "Blocked" }, {})); expect(s.book.tasks.find((t) => t.id === "2026-09/TSK-01")!.status).toBe("Completed");
    s.do(boss, (c) => R.addComment(c, "2026-09/TSK-01", "hi")); expect(s.book.comments.at(-1)!.taskId).toBe("2026-09/TSK-01");
  });
  it("says when it had to work out the year, and doesn't show blank rows as tasks", () => { const b = make().book; expect(b.issues).toEqual([expect.stringContaining("shown as December 2026")]); expect(b.tasks).toHaveLength(4); });
  it("fills numbered blank rows first, then adds rows", () => {
    const s = make(), add = (title: string) => s.do(boss, (c) => R.createTask(c, { ...NEW, title }));
    add("A"); add("B"); add("C"); const d = s.tabs[0].rows;
    expect(d.slice(7).map((r) => [r[1], r[3]])).toEqual([["TSK-03", "A"], ["TSK-04", "B"], ["TSK-05", "C"]]); expect(d[7][7]).toBe(dateSerial(NEW.dueDate));
  });
  it("never puts a task on a row whose ID column holds something else", () => {
    const s = make(); s.tabs[0].rows.splice(7, 0, ["", "&x)2note5"]); s.do(boss, (c) => R.createTask(c, NEW)); const d = s.tabs[0].rows;
    expect(d[7]).toEqual(["", "&x)2note5"]); expect(d[8].slice(1, 4)).toEqual(["TSK-03", expect.anything(), NEW.title]);
  });
  it("puts a task without a due date on the month on screen, and asks for a missing month", () => {
    const s = make(); s.do(boss, (c) => R.createTask(c, { ...NEW, dueDate: null, title: "Loose", month: "2026-09" })); expect(month(s, "2026-09")).toContain("Loose");
    expect(() => R.createTask(s.as(boss), { ...NEW, dueDate: "2027-01-05" })).toThrow(/no tab for January 2027/);
  });
  it("doesn't reuse an emptied row that once held a task", () => { const s = make(); s.do(boss, (c) => R.createTask(c, NEW)); s.tabs[0].rows[7] = ["", "TSK-03"]; s.do(boss, (c) => R.createTask(c, { ...NEW, title: "Next" })); expect(s.tabs[0].rows[8][3]).toBe("Next"); });
  it("refuses two tabs for the same month instead of mixing them", () => { const s = make(); s.tabs.push(tab(9, "December 2026 Tasks & Deliverables", ["", "TSK-01", "", "Other", "Noah Tremblay"])); expect(s.book.issues.join()).toContain("Two tabs are for December 2026"); expect(month(s, "2026-12")).not.toContain("Other"); });
});
