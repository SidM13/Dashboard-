import { fmtDate } from "./dates";
import { byDue, inPeriod, inYear, isOverdue, live, periodLabel, statsOf } from "./domain";
import type { DB, Period, Task } from "./types";
import { MONTHS } from "./dates";

export const REPORTS = [
  { id: "employee", name: "Employee progress", hint: "One person's tasks and completion for the month" },
  { id: "company", name: "Monthly company progress", hint: "Everyone's completion and tasks for the month" },
  { id: "completed", name: "Completed tasks", hint: "Finished work in the month" },
  { id: "outstanding", name: "Outstanding tasks", hint: "Everything not finished yet in the month" },
  { id: "overdue", name: "Overdue tasks", hint: "Late work in the month" },
  { id: "annual", name: "Annual summary", hint: "Month-by-month totals for the year" },
] as const;
export type ReportId = (typeof REPORTS)[number]["id"];

export type Cell = string | number;
export interface Section { heading: string; columns: string[]; rows: Cell[][] }
export interface Report { title: string; subtitle: string; file: string; summary: [string, Cell][]; sections: Section[]; empty: boolean }

const pct = (r: number | null) => (r === null ? "No tasks" : `${r}%`);

export function buildReport(db: DB, o: { type: ReportId; period: Period; employeeId: string | null; today: string }): Report {
  const { type, period, today } = o;
  const annual = type === "annual";
  const who = db.employees.find((e) => e.id === o.employeeId);
  const names = new Map(db.employees.map((e) => [e.id, e]));
  const inScope = live(db.tasks)
    .filter((t) => (annual ? inYear(t, period.year, period.basis) : inPeriod(t, period)))
    .filter((t) => !o.employeeId || t.assigneeId === o.employeeId);
  const pick: Record<ReportId, (t: Task) => boolean> = {
    employee: () => true, company: () => true, annual: () => true,
    completed: (t) => t.status === "Completed", outstanding: (t) => t.status !== "Completed", overdue: (t) => isOverdue(t, today),
  };
  const tasks = inScope.filter(pick[type]).sort((a, b) => (names.get(a.assigneeId)?.name ?? "").localeCompare(names.get(b.assigneeId)?.name ?? "") || byDue(a, b));
  const stats = statsOf(inScope, today);
  const when = annual ? String(period.year) : periodLabel(period);

  const people = db.employees.filter((e) => (o.employeeId ? e.id === o.employeeId : e.active || inScope.some((t) => t.assigneeId === e.id)));
  const byPerson: Section = {
    heading: "Progress by employee", columns: ["Employee", "Department", "Assigned", "Completed", "Outstanding", "Overdue", "Completion"],
    rows: people.map((e) => { const s = statsOf(inScope.filter((t) => t.assigneeId === e.id), today); return [e.name, e.department, s.total, s.completed, s.outstanding, s.overdue, pct(s.rate)]; }),
  };
  const list: Section = {
    heading: "Tasks", columns: ["Task ID", "Task", "Employee", "Category", "Priority", "Status", "Due", "Completed", "Link", "Notes"],
    rows: tasks.map((t) => [t.code, t.title, names.get(t.assigneeId)?.name ?? "—", t.category, t.priority, isOverdue(t, today) ? `${t.status} (overdue)` : t.status, fmtDate(t.dueDate), fmtDate(t.completedDate), t.deliveryLink, t.notes]),
  };
  const byMonth: Section = {
    heading: "Progress by month", columns: ["Month", "Assigned", "Completed", "Outstanding", "Overdue", "Completion"],
    rows: MONTHS.map((m, i) => { const s = statsOf(inScope.filter((t) => inPeriod(t, { ...period, month: i })), today); return [m, s.total, s.completed, s.outstanding, s.overdue, pct(s.rate)]; }),
  };
  const title = `${REPORTS.find((r) => r.id === type)!.name} report`;
  return {
    title, subtitle: [who?.name, when].filter(Boolean).join(" · "),
    file: ["nex3", type, who?.name, when].filter(Boolean).join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    summary: [["Assigned", stats.total], ["Completed", stats.completed], ["Outstanding", stats.outstanding], ["Overdue", stats.overdue], ["Completion", pct(stats.rate)]],
    sections: annual ? [byMonth, byPerson, list] : type === "company" ? [byPerson, list] : [list],
    empty: tasks.length === 0,
  };
}

/** Quotes every field and defuses text that a spreadsheet would run as a formula. */
export function toCsv(r: Report): string {
  const cell = (c: Cell) => {
    if (typeof c === "number") return String(c);
    const s = /^[=+\-@\t\r]/.test(c) ? `'${c}` : c;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const line = (cs: Cell[]) => cs.map(cell).join(",");
  return [
    line([r.title]), line([r.subtitle]), "", ...r.summary.map(line),
    ...r.sections.flatMap((s) => ["", line([s.heading]), line(s.columns), ...s.rows.map(line)]),
  ].join("\r\n");
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export type Format = "pdf" | "xlsx" | "csv";

export async function downloadReport(r: Report, format: Format) {
  const name = `${r.file}.${format}`;
  if (format === "csv") return save(new Blob(["\uFEFF" + toCsv(r)], { type: "text/csv;charset=utf-8" }), name);

  if (format === "xlsx") {
    const { default: write } = await import("write-excel-file/browser");
    const head = (v: string) => ({ value: v, fontWeight: "bold" as const, backgroundColor: "#E8EEFB" });
    const val = (v: Cell) => (typeof v === "number" ? { value: v, type: Number } : { value: v, type: String, wrap: true });
    const summary = {
      sheet: "Summary",
      data: [[{ value: r.title, fontWeight: "bold" as const, fontSize: 14 }], [val(r.subtitle)], [], ...r.summary.map(([k, v]) => [head(k), val(v)])],
      columns: [{ width: 26 }, { width: 16 }],
    };
    const wide: Record<string, number> = { Task: 34, Notes: 40, Link: 40, Employee: 22, "Task ID": 11, Status: 20 };
    const sheets = r.sections.map((s) => ({
      sheet: s.heading, data: [s.columns.map(head), ...s.rows.map((row) => row.map(val))], columns: s.columns.map((c) => ({ width: wide[c] ?? 14 })), stickyRowsCount: 1,
    }));
    return save(await write([summary, ...sheets]).toBlob(), name);
  }

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(15, 27, 51).text(r.title, 40, 48);
  doc.setFont("helvetica", "normal").setFontSize(11).setTextColor(90, 100, 120).text(r.subtitle, 40, 66);
  autoTable(doc, { startY: 80, head: [r.summary.map(([k]) => k)], body: [r.summary.map(([, v]) => String(v))], theme: "plain", styles: { fontSize: 11 }, headStyles: { textColor: [90, 100, 120], fontSize: 9 } });
  for (const s of r.sections) {
    let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 28;
    if (y > 500) { doc.addPage(); y = 48; }
    doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(15, 27, 51).text(s.heading, 40, y);
    const isList = s.heading === "Tasks";
    autoTable(doc, {
      startY: y + 8, head: [s.columns], body: s.rows.length ? s.rows.map((row) => row.map(String)) : [["No tasks recorded"]],
      styles: { fontSize: 8, cellPadding: 4, overflow: "linebreak" }, rowPageBreak: "avoid", headStyles: { fillColor: [25, 91, 211] }, alternateRowStyles: { fillColor: [246, 248, 252] },
      columnStyles: isList ? { 0: { cellWidth: 68 }, 1: { cellWidth: 125 }, 8: { cellWidth: 100 }, 9: { cellWidth: 105 } } : {},
    });
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) doc.setPage(i).setFont("helvetica", "normal").setFontSize(8).setTextColor(130, 138, 155).text(`NEX3 AI Command Center · Page ${i} of ${pages}`, 40, 575);
  save(doc.output("blob"), name);
}
