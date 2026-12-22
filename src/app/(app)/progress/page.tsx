"use client";
import { useState } from "react";
import { Avatar, Bar, PageTitle } from "@/components/bits";
import { MonthNav } from "@/components/month-nav";
import { Spark, TrendChart } from "@/components/trend-chart";
import { cn, Empty } from "@/components/ui/kit";
import { useUI } from "@/components/ui-state";
import { cardEmployees, inPeriod, inYear, live, periodLabel, statsOf } from "@/lib/domain";
import { useStore } from "@/lib/store";

export default function Progress() {
  const { db, isAdmin, viewer, period, today } = useStore();
  const { openEmployee } = useUI();
  const [span, setSpan] = useState<"month" | "year">("month");
  const [who, setWho] = useState("");
  const p = { ...period, basis: "due" as const };
  const all = live(db.tasks);
  const range = all.filter((t) => (span === "month" ? inPeriod(t, p) : inYear(t, p.year, "due")));
  const months = (id: string) => Array.from({ length: 12 }, (_, month) => statsOf(all.filter((t) => (!id || t.assigneeId === id) && inPeriod(t, { ...p, month })), today));
  const people = isAdmin ? cardEmployees(db, range) : [viewer];
  const trend = months(isAdmin ? who : viewer.id);
  const name = isAdmin ? db.employees.find((e) => e.id === who)?.name ?? "Whole company" : viewer.name;

  return (
    <>
      <MonthNav className="mb-6" />
      <PageTitle title="Employee Progress" sub={span === "month" ? periodLabel(period) : `All of ${period.year}`}>
        <div className="flex rounded-lg border border-field bg-solid p-0.5" role="group" aria-label="Time range">{(["month", "year"] as const).map((v) => <button key={v} aria-pressed={span === v} onClick={() => setSpan(v)} className={cn("h-8 rounded-md px-3 text-sm font-medium", span === v && "bg-brand text-white")}>{v === "month" ? "This month" : "Full year"}</button>)}</div>
      </PageTitle>
      <section className="card mb-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">Monthly completion trend, {period.year}</h2><p className="text-sm text-muted">{name}: share of tasks completed, by due month</p></div>
          {isAdmin && <select aria-label="Trend for" value={who} onChange={(e) => setWho(e.target.value)} className="field w-auto"><option value="">Whole company</option>{db.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}
        </div>
        {trend.some((m) => m.total) ? <TrendChart months={trend} label={`${name}: monthly completion in ${period.year}`} /> : <Empty title={`No tasks recorded in ${period.year}`} />}
      </section>
      <section className="card relative overflow-x-auto">
        <table className="w-full min-w-[700px]">
          <thead className="border-b bg-sunken"><tr>{["Employee", "Assigned", "Completed", "Outstanding", "Overdue", "Completion", `${period.year} trend`].map((h) => <th key={h} className="th first:pl-5 last:hidden xl:last:table-cell">{h}</th>)}</tr></thead>
          <tbody className="divide-y">{people.map((e) => {
            const s = statsOf(range.filter((t) => t.assigneeId === e.id), today);
            return <tr key={e.id} className="hover:bg-brand-soft/60">
              <td className="td pl-5"><button onClick={() => openEmployee(e.id)} className="flex items-center gap-3 text-left"><Avatar e={e} className="size-9 text-xs" /><span className="whitespace-nowrap"><span className="block font-medium">{e.name}</span><span className="text-[13px] text-muted">{e.title}</span></span></button></td>
              <td className="td tabular-nums">{s.total}</td><td className="td tabular-nums">{s.completed}</td><td className="td tabular-nums">{s.outstanding}</td>
              <td className={cn("td tabular-nums", s.overdue > 0 && "font-semibold text-bad-ink")}>{s.overdue}</td>
              <td className="td">{s.rate === null ? <span className="text-muted">No Tasks Assigned</span> : <span className="flex items-center gap-3"><Bar rate={s.rate} label={`${e.name}'s completion`} className="w-24 xl:w-32" /><span className="tabular-nums">{s.rate}%</span></span>}</td>
              <td className="td hidden xl:table-cell"><Spark rates={months(e.id).map((m) => m.rate)} /></td>
            </tr>;
          })}</tbody>
        </table>
      </section>
    </>
  );
}
