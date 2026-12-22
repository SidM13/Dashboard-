"use client";
import { RotateCcw } from "lucide-react";
import Link from "@/components/ui/link";
import { useState } from "react";
import { Avatar, Bar, OverduePill, PageTitle, StatusPill } from "@/components/bits";
import { DownloadMenu } from "@/components/download-menu";
import { BasisSelect } from "@/components/month-nav";
import { Button, cn, Empty } from "@/components/ui/kit";
import { fmtDate, MONTHS } from "@/lib/dates";
import { byDue, inPeriod, isOverdue, live, periodLabel, statsOf, yearsOf } from "@/lib/domain";
import { useStore } from "@/lib/store";

export default function ArchivePage() {
  const { db, period, setPeriod, today, act } = useStore();
  const [view, setView] = useState<"all" | "completed" | "archived">("all");
  const [other, setOther] = useState({ year: period.month ? period.year : Math.max(db.settings.firstYear, period.year - 1), month: (period.month + 11) % 12 });
  const years = yearsOf(db.settings);
  const at = (year: number, month: number) => live(db.tasks).filter((t) => inPeriod(t, { year, month, basis: period.basis }));
  const inMonth = db.tasks.filter((t) => inPeriod(t, period)).sort(byDue);
  const shown = inMonth.filter((t) => (view === "archived" ? t.archivedAt : !t.archivedAt && (view === "all" || t.status === "Completed")));
  const a = at(period.year, period.month), b = at(other.year, other.month);
  const people = db.employees.filter((e) => [...a, ...b].some((t) => t.assigneeId === e.id));
  const cell = (tasks: typeof a) => { const s = statsOf(tasks, today); return s.rate === null ? <span className="text-muted">No tasks</span> : <span className="flex items-center gap-2.5"><Bar rate={s.rate} label="Completion" className="w-20 sm:w-32" /><span className="tabular-nums">{s.rate}% <span className="text-muted">({s.completed}/{s.total})</span></span></span>; };

  return (
    <>
      <PageTitle title="Historical Archive" sub={`Recorded work from ${years[0]} to ${years.at(-1)}. Months without data are left empty.`}><BasisSelect /></PageTitle>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Year">{years.map((y) => <button key={y} aria-pressed={y === period.year} onClick={() => setPeriod({ year: y })} className={cn("h-9 rounded-lg border px-3.5 text-sm font-medium", y === period.year ? "border-brand bg-brand text-white" : "bg-solid hover:bg-brand-soft")}>{y}</button>)}</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {MONTHS.map((m, i) => { const s = statsOf(at(period.year, i), today); const on = i === period.month; return (
          <button key={m} aria-pressed={on} onClick={() => setPeriod({ month: i })} className={cn("card p-4 text-left hover:border-brand", on && "border-brand ring-1 ring-brand")}>
            <span className="font-medium">{m}</span>
            {s.total ? <><span className="mt-1 mb-2 block text-sm text-muted">{s.completed} of {s.total} done ({s.rate}%)</span><Bar rate={s.rate} label={`${m} completion`} className="h-2" /></> : <span className="mt-1 block pb-4 text-sm text-muted">No data</span>}
          </button>); })}
      </div>

      <section className="card mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:px-5">
          <h2 className="text-lg font-semibold">{periodLabel(period)}</h2>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Records to show" value={view} onChange={(e) => setView(e.target.value as typeof view)} className="field w-auto"><option value="all">All tasks</option><option value="completed">Completed</option><option value="archived">Deleted (archived)</option></select>
            <DownloadMenu type="company" /><Link href="/reports" className="inline-flex h-10 items-center px-2 text-sm font-medium text-brand-ink hover:underline">More reports</Link>
          </div>
        </div>
        {shown.length ? <ul className="divide-y">{shown.map((t) => { const e = db.employees.find((x) => x.id === t.assigneeId); return (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm sm:px-5">
            {e && <Avatar e={e} className="size-9 text-xs" />}
            <div className="min-w-0 flex-1 basis-56"><p className="font-medium">{t.title}</p><p className="text-muted">{e?.name} • Due {fmtDate(t.dueDate)}{t.completedDate && ` • Completed ${fmtDate(t.completedDate)}`}{t.archivedAt && ` • Archived ${fmtDate(t.archivedAt.slice(0, 10))}`}</p></div>
            {t.deliveryLink && <a href={t.deliveryLink} target="_blank" rel="noreferrer" className="py-1 font-medium text-brand-ink underline underline-offset-2">Open delivery</a>}
            <StatusPill status={t.status} />{!t.archivedAt && isOverdue(t, today) && <OverduePill />}
            {t.archivedAt && <Button size="sm" onClick={() => act.setArchived(t.id, false)}><RotateCcw />Restore</Button>}
          </li>); })}</ul> : <Empty title={view === "archived" ? "No archived tasks this month" : "No data recorded for this month"} />}
      </section>

      <section className="card mt-6 relative overflow-x-auto">
        <div className="flex flex-wrap items-center gap-3 border-b p-4 sm:px-5"><h2 className="mr-auto text-lg font-semibold">Compare months</h2>
          <span className="text-sm text-muted">{periodLabel(period)} with</span>
          <select aria-label="Compare with month" className="field w-auto" value={other.month} onChange={(e) => setOther({ ...other, month: +e.target.value })}>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
          <select aria-label="Compare with year" className="field w-auto" value={other.year} onChange={(e) => setOther({ ...other, year: +e.target.value })}>{years.map((y) => <option key={y}>{y}</option>)}</select>
        </div>
        <table className="w-full min-w-[560px]"><thead><tr><th className="th pl-5">Employee</th><th className="th">{periodLabel(period)}</th><th className="th">{periodLabel(other)}</th></tr></thead>
          <tbody className="divide-y border-t"><tr className="bg-sunken font-semibold"><td className="td pl-5">Whole company</td><td className="td">{cell(a)}</td><td className="td">{cell(b)}</td></tr>
            {people.map((e) => <tr key={e.id}><td className="td pl-5">{e.name}</td><td className="td">{cell(a.filter((t) => t.assigneeId === e.id))}</td><td className="td">{cell(b.filter((t) => t.assigneeId === e.id))}</td></tr>)}</tbody></table>
      </section>
    </>
  );
}
