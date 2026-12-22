import type { DateStr } from "./types";

export const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const pad = (n: number) => String(n).padStart(2, "0");
export const toDateStr = (d: Date): DateStr => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const makeDate = (y: number, m: number, d: number): DateStr => toDateStr(new Date(y, m, d));
export const parseDate = (s: DateStr) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const isDateStr = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toDateStr(parseDate(s)) === s;
export const addDays = (s: DateStr, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return toDateStr(d); };
export const daysBetween = (a: DateStr, b: DateStr) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5);
export const lastDay = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

export const fmtDate = (s: DateStr | null) =>
  s ? parseDate(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export function relativeDue(due: DateStr, today: DateStr) {
  const n = daysBetween(today, due);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "1 day late";
  return n > 0 ? `In ${n} days` : `${-n} days late`;
}

