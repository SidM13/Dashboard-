/**
 * How the numbers and labels on screen are worked out: pure functions, no storage, no React.
 * Rules about who may change what live on the server (backend/core/rules.ts).
 */
import { MONTHS, addDays, daysBetween } from "./dates";
import type { Basis, DB, Employee, Notification, Period, Settings, Status, Task } from "./types";
import { STATUSES } from "./types";

/* ---------- reading ---------- */

export const isOverdue = (t: Task, today: string) =>
  t.status !== "Completed" && !!t.dueDate && t.dueDate < today;

export type Bucket = "completed" | "overdue" | "inProgress" | "pending";
/** Every task falls in exactly one bucket, so the four counts always add up to the total. */
export function bucketOf(t: Task, today: string): Bucket {
  if (t.status === "Completed") return "completed";
  if (isOverdue(t, today)) return "overdue";
  return t.status === "In Progress" || t.status === "Under Review" ? "inProgress" : "pending";
}

export interface Stats { total: number; completed: number; overdue: number; inProgress: number; pending: number; outstanding: number; rate: number | null }

export function statsOf(tasks: Task[], today: string): Stats {
  const s = { total: tasks.length, completed: 0, overdue: 0, inProgress: 0, pending: 0 };
  for (const t of tasks) s[bucketOf(t, today)]++;
  // Capped at 99 so that 100% only ever means everything is done.
  const pct = Math.round((s.completed / s.total) * 100);
  return { ...s, outstanding: s.total - s.completed, rate: !s.total ? null : s.completed === s.total ? 100 : Math.min(99, pct) };
}

export type Health = "none" | "complete" | "onTrack" | "attention";
export function healthOf(tasks: Task[], today: string): Health {
  if (!tasks.length) return "none";
  if (tasks.every((t) => t.status === "Completed")) return "complete";
  return tasks.some((t) => isOverdue(t, today) || t.status === "Blocked") ? "attention" : "onTrack";
}
export const HEALTH_LABEL: Record<Health, string> = { none: "No Tasks Assigned", complete: "Completed!", onTrack: "On Track", attention: "Needs Attention" };

export const basisDate = (t: Task, b: Basis) => (b === "due" ? t.month ?? t.dueDate : b === "assigned" ? t.assignedDate : t.completedDate);

export function inPeriod(t: Task, p: Period) {
  const d = basisDate(t, p.basis);
  return !!d && d.startsWith(`${p.year}-${String(p.month + 1).padStart(2, "0")}`);
}
export const inYear = (t: Task, year: number, b: Basis) => !!basisDate(t, b)?.startsWith(`${year}-`);

export const live = (tasks: Task[]) => tasks.filter((t) => !t.archivedAt);
export const byDue = (a: Task, b: Task) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.code.localeCompare(b.code);
export const periodLabel = (p: { year: number; month: number }) => `${MONTHS[p.month]} ${p.year}`;

export const nextDeadline = (tasks: Task[], today: string) =>
  tasks.filter((t) => t.status !== "Completed" && t.dueDate && t.dueDate >= today).sort(byDue)[0] ?? null;

export const yearsOf = (s: Settings) => Array.from({ length: s.lastYear - s.firstYear + 1 }, (_, i) => s.firstYear + i);

/** Active employees always get a card; inactive ones only where they have history. */
export const cardEmployees = (db: DB, periodTasks: Task[]) =>
  db.employees.filter((e) => e.active || periodTasks.some((t) => t.assigneeId === e.id));

export const allowedStatuses = (db: DB, viewer: Employee): Status[] =>
  viewer.access === "admin" || db.settings.employeesCanComplete ? [...STATUSES] : STATUSES.filter((s) => s !== "Completed");

/** Stored messages plus live deadline reminders worked out from the viewer's open tasks. */
export function notificationsFor(db: DB, viewer: Employee, today: string): (Notification & { read: boolean })[] {
  const reminders: Notification[] = live(db.tasks)
    .filter((t) => t.assigneeId === viewer.id && t.status !== "Completed" && t.dueDate && daysBetween(today, t.dueDate) <= db.settings.reminderDays)
    .map((t) => {
      const n = daysBetween(today, t.dueDate!);
      const late = n < 0;
      return {
        id: `${late ? "late" : "soon"}:${t.id}:${t.dueDate}`, recipientId: viewer.id, taskId: t.id,
        title: late ? "Task overdue" : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`,
        body: t.title,
        at: new Date(`${late ? addDays(t.dueDate!, 1) : today}T00:00:00`).toISOString(),
      };
    });
  const read = new Set(db.readKeys);
  return [...db.notifications.filter((n) => n.recipientId === viewer.id), ...reminders]
    .map((n) => ({ ...n, read: read.has(n.id) }))
    .sort((a, b) => Number(a.read) - Number(b.read) || b.at.localeCompare(a.at));
}

/** Adds https:// when missing. Returns the text unchanged if it isn't a web link, so the server can explain why. */
export const tidyUrl = (raw: string) => {
  const v = raw.trim();
  return !v || /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
};
