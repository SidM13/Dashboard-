"use client";
import { CircleAlert, Search, Star, UserPlus } from "lucide-react";
import Link from "@/components/ui/link";
import { useState } from "react";
import { Avatar, Bar, HealthPill, TaskGlyph } from "@/components/bits";
import { MonthNav } from "@/components/month-nav";
import { lastSync, SyncDot, syncLabel } from "@/components/sheets";
import { cn, Empty } from "@/components/ui/kit";
import { useUI } from "@/components/ui-state";
import { MONTHS } from "@/lib/dates";
import { byDue, cardEmployees, healthOf, inPeriod, isOverdue, live, periodLabel, statsOf } from "@/lib/domain";
import { useStore } from "@/lib/store";
import type { Employee, Task } from "@/lib/types";

export default function Dashboard() {
  const { db, isAdmin, viewer, period, today } = useStore();
  const [q, setQ] = useState("");
  // The dashboard always groups by due date so its numbers never depend on a filter set elsewhere.
  const p = { ...period, basis: "due" as const };
  const all = live(db.tasks);
  const tasks = all.filter((t) => inPeriod(t, p));
  const s = statsOf(tasks, today);
  const people = (isAdmin ? cardEmployees(db, tasks) : [viewer]).filter((e) => `${e.name} ${e.title} ${e.department}`.toLowerCase().includes(q.trim().toLowerCase()))
    // People with work this month come first.
    .sort((a, b) => Number(tasks.some((t) => t.assigneeId === b.id)) - Number(tasks.some((t) => t.assigneeId === a.id)));
  const first = `${period.year}-${String(period.month + 1).padStart(2, "0")}-01`;
  const earlier = all.filter((t) => isOverdue(t, today) && (t.month ?? t.dueDate!) < first).length;
  const undated = all.filter((t) => !t.dueDate && !t.month).length;

  return (
    <>
      <div className="grid gap-5 xl:grid-cols-[1fr_minmax(22rem,30rem)]">
        <MonthNav />
        <section aria-label="Monthly overview" className="rounded-2xl bg-gradient-to-br from-[#4c86e8] via-[#4db58a] to-[#efab45] p-[2px] shadow-card dark:from-[#195bd3] dark:via-[#00b8c9] dark:to-[#1fb56c]">
          <div className="flex h-full flex-col justify-center rounded-[14px] bg-solid bg-gradient-to-br from-[#eaf2fd] via-[#f2faf5] to-[#fdf5e6] p-5 dark:from-[#14234a] dark:via-[#10202f] dark:to-[#10261f]">
            <h2 className="font-medium">{MONTHS[period.month]} Overview</h2>
            <p className="mt-0.5 text-xl font-bold tracking-tight sm:text-2xl">{s.total ? `${s.completed} of ${s.total} Tasks Completed (${s.rate}%)` : "No tasks recorded"}</p>
            <Bar rate={s.rate} label="Overall completion" className="mt-3" />
            <p className="mt-3 flex items-center gap-2 text-sm text-muted"><SyncDot sync={db.sync} />Google Sheets: {syncLabel(db.sync)}{db.sync.lastSync && ` • ${lastSync(db.sync)}`}</p>
          </div>
        </section>
      </div>

      <dl className="card mt-5 grid grid-cols-2 gap-y-4 p-4 sm:grid-cols-5 sm:divide-x sm:p-5">
        {([["Total assigned", s.total, ""], ["Completed", s.completed, "bg-good"], ["In progress", s.inProgress, "bg-warn"], ["Pending", s.pending, "border-2 border-warn"], ["Overdue", s.overdue, "bg-bad"]] as const).map(([k, v, dot]) => (
          <div key={k} className="px-3 first:col-span-2 sm:px-5 sm:first:col-span-1 sm:first:pl-1">
            <dt className="flex items-center gap-2 text-sm text-muted">{dot && <span className={cn("size-2 rounded-full", dot)} />}{k}</dt>
            <dd data-stat={k} className="mt-0.5 text-2xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {(earlier > 0 || undated > 0) && (
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {earlier > 0 && <Link href="/tasks?show=late" className="inline-flex items-center gap-2 py-1 font-medium text-bad-ink underline-offset-2 hover:underline"><CircleAlert className="size-4" />{earlier} overdue from earlier months</Link>}
          {undated > 0 && <Link href="/tasks?show=undated" className="py-1 font-medium text-brand-ink underline-offset-2 hover:underline">{undated} {undated === 1 ? "task has" : "tasks have"} no due date</Link>}
        </div>
      )}

      <div className="mt-7 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{periodLabel(period)} {isAdmin ? "Employee Task Checklists" : "Checklist"}</h2>
        {isAdmin && <div className="flex w-full gap-2 sm:w-auto">
          <label className="relative flex-1 sm:w-60"><Search className="absolute top-3 left-3 size-4 text-muted" /><span className="sr-only">Find an employee</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an employee" className="field pl-9" /></label>
          <Link href="/employees?add=1" className="inline-flex h-10 items-center gap-2 rounded-lg border border-field bg-solid px-4 text-sm font-medium whitespace-nowrap hover:bg-sunken"><UserPlus className="size-4" />Add Employee</Link>
        </div>}
      </div>
      {people.length ? <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {people.map((e) => <EmployeeCard key={e.id} e={e} tasks={tasks.filter((t) => t.assigneeId === e.id).sort(byDue)} />)}
      </div> : <div className="card"><Empty title={q ? `No employee matches “${q}”` : "No employees yet"}>{q ? "Check the spelling or clear the search." : "Add an employee to create their card."}</Empty></div>}
    </>
  );
}

const TOP = { none: ["bg-sunken", ""], complete: ["bg-good-soft dark:bg-sunken", "bg-good"], onTrack: ["bg-warn-soft dark:bg-sunken", "bg-warn"], attention: ["bg-bad-soft dark:bg-sunken", "bg-bad"] };

function EmployeeCard({ e, tasks }: { e: Employee; tasks: Task[] }) {
  const { today } = useStore();
  const { openEmployee } = useUI();
  const s = statsOf(tasks, today);
  const health = healthOf(tasks, today);
  const [head, ribbon] = TOP[health];
  return (
    <article data-employee={e.name} className="card relative flex min-h-[23.5rem] flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-brand focus-within:border-brand">
      <div className={cn("relative flex items-center gap-3.5 px-5 py-4", head)}>
        <Avatar e={e} className="size-14 text-lg" />
        <div className="min-w-0 pr-7">
          <h3 className="text-lg leading-snug font-semibold"><button onClick={() => openEmployee(e.id)} className="text-left after:absolute after:inset-0 after:z-10">{e.name}</button></h3>
          <p className="text-sm text-muted">{e.title}</p>
          <p className="text-[13px] text-muted">{e.department}{!e.active && " • Inactive"}</p>
        </div>
        {ribbon && <span aria-hidden="true" className={cn("absolute top-0 right-0 size-14 [clip-path:polygon(0_0,45%_0,100%_55%,100%_100%)]", ribbon)} />}
      </div>
      <div className="flex flex-1 flex-col px-5 pt-4 pb-5">
        {s.total ? <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-semibold">{s.completed} / {s.total} Tasks Done</p>
            {s.rate === 100 ? <span className="inline-flex items-center gap-1 rounded-lg bg-[#12805a] px-2 py-1 text-[13px] font-semibold text-white"><Star className="size-3.5 fill-current" />100% Complete</span> : <p className="text-sm text-muted">{s.rate}% Completed</p>}
          </div>
          <Bar rate={s.rate} label={`${e.name}'s completion`} />
          <ul className="mt-4 space-y-2.5 border-t pt-4 text-[15px]">
            {tasks.slice(0, 5).map((t) => {
              const late = isOverdue(t, today);
              return <li key={t.id} className="flex gap-2.5"><TaskGlyph task={t} today={today} className="mt-px" /><span className="min-w-0 break-words">{t.title}{t.status !== "Completed" && <span className={late ? "text-bad-ink" : "text-muted"}> ({late ? "Overdue" : t.status})</span>}</span></li>;
            })}
          </ul>
          {tasks.length > 5 && <button onClick={() => openEmployee(e.id)} className="relative z-20 mt-2 self-start py-1 text-sm font-medium text-brand-ink underline-offset-2 hover:underline">View All Tasks ({tasks.length})</button>}
        </> : <p className="flex flex-1 items-center justify-center py-8 text-muted">No Tasks Assigned</p>}
        {s.total > 0 && <div className="mt-auto pt-4"><HealthPill health={health} stats={s} /></div>}
      </div>
    </article>
  );
}
