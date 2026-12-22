"use client";
import { Ban, Check, Circle, CircleAlert, Eye, Hourglass, type LucideIcon } from "lucide-react";
import { isOverdue, type Health, type Stats, HEALTH_LABEL } from "@/lib/domain";
import type { Employee, Priority, Status, Task } from "@/lib/types";
import { cn } from "./ui/kit";

/** N mark after the reference design, plus the NEX3 wordmark. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 44 34" className={cn("h-8 w-auto", className)} aria-hidden="true">
    <defs><linearGradient id="nx" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#123F9E" /><stop offset=".55" stopColor="#2F74EA" /><stop offset="1" stopColor="#35C3F3" /></linearGradient></defs>
    <path d="M1 32 9.500 5Q10.800 1.500 14.500 1.500q3 0 4.500 3l7 14.500L31 4.500Q32.200 1.500 35.500 1.500H43L34.500 29q-1.200 3.500-5 3.500-3 0-4.500-3L18 15l-5 14.500Q12 32.500 8.500 32.500z" fill="url(#nx)" />
  </svg>
);

const TINTS = ["bg-[#dbe7fd] text-[#17479f]", "bg-[#ffe7c2] text-[#7a4a00]", "bg-[#d5f2e1] text-[#0b5f37]", "bg-[#e6e0fb] text-[#4a34a0]", "bg-[#fbdfe3] text-[#97243a]", "bg-[#d3eff5] text-[#0d5868]"];
/** Drawn portraits for the fictional sample people: background, skin, hair, clothes, long hair, beard. Left out of the live site. */
const FACES: Record<string, [string, string, string, string, boolean, boolean]> = process.env.NEXT_PUBLIC_GOOGLE_STAND_IN || process.env.NEXT_PUBLIC_DEMO ? {
  "Arjun Mehta": ["#f9c873", "#c98e62", "#2b2320", "#24407c", false, true], "Maya Okafor": ["#ffb55c", "#8a5638", "#1f1713", "#e4573d", true, false],
  "Daniel Reyes": ["#a9c9f5", "#d9a27b", "#3a2618", "#2d5a9e", false, false], "Lena Hoffmann": ["#a5dcbd", "#f3c9a8", "#c58a3d", "#6b4fa3", true, false],
  "Sofia Lindqvist": ["#9cc7ee", "#f5d0b3", "#6b3f22", "#e27a5f", true, false], "Noah Tremblay": ["#d5c8f3", "#eebd98", "#7a4b28", "#2f7d6b", false, true],
} : {};
const Portrait = ({ face: [bg, skin, hair, top, long, beard], className }: { face: (typeof FACES)[string]; className: string }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
    <rect width="64" height="64" fill={bg} />
    {long && <path d="M16 30c0-12 7-18 16-18s16 6 16 18v18H16z" fill={hair} />}
    <path d="M10 64c1-12 9-17 22-17s21 5 22 17z" fill={top} /><path d="M27 38h10v9q-5 6-10 0z" fill={skin} /><path d="M27 42q5 4 10 0v3q-5 4-10 0z" fill="#000" opacity=".12" />
    <ellipse cx="32" cy="30" rx="10.500" ry="12.500" fill={skin} />
    {beard && <path d="M21.500 31q1.500 4 5 4 5.500-2 11 0 3.500 0 5-4 0 12-10.500 12.500Q21.500 43 21.500 31z" fill={hair} />}
    <path d={long ? "M20.500 31c-1-12 4-17 11.500-17s12.500 5 11.500 17q-1.500-8-8-11-7 5-13 5z" : "M20.500 28c-2-11 4-16 12-16s13 5 11 16q-1-5-4-7.500-8 1.500-15.500 0-2.500 2.500-3.500 7.500z"} fill={hair} />
    <circle cx="28" cy="30" r="1.300" fill="#2a1d18" /><circle cx="36" cy="30" r="1.300" fill="#2a1d18" /><path d="M28.500 36q3.500 2.800 7 0" fill="none" stroke={beard ? "#fff" : "#7b3a30"} strokeWidth="1.500" strokeLinecap="round" />
  </svg>
);
export function Avatar({ e, className }: { e: Pick<Employee, "id" | "name" | "avatar" | "demo">; className?: string }) {
  const initials = e.name.split(/\s+/).filter(Boolean).map((w) => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join("").toUpperCase();
  const tint = TINTS[[...e.id].reduce((n, c) => n + c.charCodeAt(0), 0) % TINTS.length];
  const base = cn("size-12 shrink-0 rounded-full", className);
  // eslint-disable-next-line @next/next/no-img-element -- stored as a small data URL, nothing to optimise
  if (e.avatar) return <img src={e.avatar} alt="" className={cn(base, "object-cover")} />;
  if (e.demo && FACES[e.name]) return <Portrait face={FACES[e.name]} className={base} />;
  return <span aria-hidden="true" className={cn(base, tint, "grid place-items-center text-[0.95rem] font-semibold")}>{initials}</span>;
}

export function Bar({ rate, label, className }: { rate: number | null; label: string; className?: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={rate ?? 0} aria-valuemin={0} aria-valuemax={100} className={cn("h-2.5 overflow-hidden rounded-full bg-track", className)}>
      <div className="h-full rounded-full bg-good transition-[width] duration-500" style={{ width: `${rate ?? 0}%` }} />
    </div>
  );
}

const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3";
const STATUS: Record<Status, [LucideIcon, string]> = {
  "Not Started": [Circle, "bg-warn-soft text-warn-ink"], "In Progress": [Hourglass, "bg-warn-soft text-warn-ink"],
  "Under Review": [Eye, "bg-brand-soft text-brand-ink"], Completed: [Check, "bg-good-soft text-good-ink"], Blocked: [Ban, "bg-bad-soft text-bad-ink"],
};
export function StatusPill({ status }: { status: Status }) {
  const [Icon, c] = STATUS[status];
  return <span className={cn(pill, c)}><Icon aria-hidden="true" />{status}</span>;
}
export const OverduePill = () => <span className={cn(pill, "bg-bad-soft text-bad-ink")}><CircleAlert aria-hidden="true" />Overdue</span>;
export function PriorityPill({ priority }: { priority: Priority }) {
  const c = { Low: "bg-solid text-muted ring-1 ring-line ring-inset", Medium: "bg-brand-soft text-brand-ink", High: "bg-warn-soft text-warn-ink", Critical: "bg-bad-soft text-bad-ink" }[priority];
  return <span className={cn(pill, c)}>{priority}</span>;
}
export function HealthPill({ health, stats }: { health: Health; stats?: Stats }) {
  const c = { none: "bg-sunken text-muted", complete: "bg-good-soft text-good-ink", onTrack: "bg-good-soft text-good-ink", attention: "bg-bad-soft text-bad-ink" }[health];
  return <span className={cn(pill, "px-3 py-1 text-[13px]", c)}>{HEALTH_LABEL[health]}{stats && stats.total > 0 && ` • ${stats.overdue ? `${stats.overdue} overdue` : `${stats.completed} done`}`}</span>;
}

/** Green check, amber hourglass, or red alert: the one glyph that says where a task stands. */
export function TaskGlyph({ task, today, className }: { task: Task; today: string; className?: string }) {
  const base = cn("size-5 shrink-0", className);
  if (task.status === "Completed") return <span className={cn(base, "grid place-items-center rounded-[5px] bg-good text-white")}><Check className="size-3.5" strokeWidth={3} aria-label="Completed" /></span>;
  if (isOverdue(task, today)) return <CircleAlert className={cn(base, "text-bad")} aria-label="Overdue" />;
  if (task.status === "Blocked") return <Ban className={cn(base, "text-bad")} aria-label="Blocked" />;
  return <Hourglass className={cn(base, "p-px text-warn")} aria-label={task.status} />;
}

export const PageTitle = ({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);
