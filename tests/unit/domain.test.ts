import { describe, expect, it } from "vitest";
import * as D from "@/lib/domain";
import { buildReport, toCsv } from "@/lib/reports";
import { samplePayload } from "../../src/demo/sample";
import type { DB, Task } from "@/lib/types";

const today = "2026-12-22", dec = { year: 2026, month: 11, basis: "due" as const };
const p = samplePayload(today);
const db = {
  employees: p.employees.map((e) => ({ ...e, email: "", avatar: null, active: true, access: "none", createdAt: "" })),
  tasks: p.tasks.map((t, i) => ({ ...t, code: `T-${i}`, archivedAt: null, createdAt: "", updatedAt: "" })),
  sync: { state: "demo", lastSync: "", canWrite: true }, comments: [], notifications: [], readKeys: [],
  settings: { companyName: "", departments: [], categories: [], taskPrefix: "NX", reminderDays: 3, employeesCanComplete: true, firstYear: 2026, lastYear: 2032, timeZone: "UTC" },
} as DB;
const t: Task = { ...db.tasks[0], status: "In Progress", completedDate: null, dueDate: today };

describe("progress", () => {
  it("counts every task in exactly one bucket", () => { const s = D.statsOf(db.tasks, today); expect(s.completed + s.overdue + s.inProgress + s.pending).toBe(s.total); });
  it("has no rate when nothing is assigned", () => expect(D.statsOf([], today).rate).toBeNull());
  it("never rounds up to 100%", () => expect(D.statsOf([...Array(299).fill({ ...t, status: "Completed" }), t], today).rate).toBe(99));
  it("is overdue only after the due date and only when unfinished", () => {
    expect(D.isOverdue(t, today)).toBe(false); expect(D.isOverdue(t, "2026-12-23")).toBe(true); expect(D.isOverdue({ ...t, status: "Completed" }, "2026-12-23")).toBe(false);
  });
  it("reminds the assignee until the notice is read", () => {
    const me = db.employees.find((e) => e.id === t.assigneeId)!, one = { ...db, tasks: [t] };
    const [n] = D.notificationsFor(one, me, today);
    expect(n).toMatchObject({ title: "Due today", read: false });
    expect(D.notificationsFor({ ...one, readKeys: [n.id] }, me, today)[0].read).toBe(true);
  });
  it("completes short links", () => { expect(D.tidyUrl(" a.co/x ")).toBe("https://a.co/x"); expect(D.tidyUrl("")).toBe(""); expect(D.tidyUrl("javascript:x")).toBe("javascript:x"); });
  it.each([0, 1, 5, 11])("makes valid samples in month %i", (m) => {
    for (const d of ["01", "28"]) for (const x of samplePayload(`2027-${String(m + 1).padStart(2, "0")}-${d}`).tasks) {
      if (x.dueDate) expect(x.dueDate >= x.assignedDate!).toBe(true);
      expect(x.status === "Completed").toBe(!!x.completedDate);
    }
  });
});

describe("reports", () => {
  it("matches the dashboard numbers", () => {
    const r = buildReport(db, { type: "company", period: dec, employeeId: null, today }), s = D.statsOf(db.tasks.filter((x) => D.inPeriod(x, dec)), today);
    expect(r.summary[0][1]).toBe(s.total); expect(r.sections[1].rows.length).toBe(s.total);
  });
  it("defuses spreadsheet formulas and quotes", () => {
    const evil = { ...db, tasks: [{ ...t, title: '=HYPERLINK("x")' }] };
    expect(toCsv(buildReport(evil, { type: "company", period: dec, employeeId: null, today }))).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
