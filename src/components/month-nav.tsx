"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { MONTHS } from "@/lib/dates";
import { yearsOf } from "@/lib/domain";
import { useStore } from "@/lib/store";
import type { Basis } from "@/lib/types";
import { Button, cn } from "./ui/kit";

export function MonthNav({ className }: { className?: string }) {
  const { period, setPeriod, db, today } = useStore();
  const nowYear = +today.slice(0, 4), nowMonth = +today.slice(5, 7) - 1;
  const years = yearsOf(db.settings);
  const abs = period.year * 12 + period.month;
  const go = (n: number) => setPeriod({ year: Math.floor(n / 12), month: n % 12 });
  const isNow = nowYear === period.year && nowMonth === period.month;
  return (
    <section aria-label="Choose a month" className={cn("card p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-3">
        <Button variant="ghost" size="icon" aria-label="Previous month" disabled={abs <= years[0] * 12} onClick={() => go(abs - 1)}><ChevronLeft className="size-6!" /></Button>
        <h1 aria-live="polite" className="flex-1 text-center text-2xl font-bold tracking-tight sm:min-w-58 sm:flex-none sm:text-[1.75rem]">{MONTHS[period.month]} {period.year}</h1>
        <Button variant="ghost" size="icon" aria-label="Next month" disabled={abs >= years.at(-1)! * 12 + 11} onClick={() => go(abs + 1)}><ChevronRight className="size-6!" /></Button>
        <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
          <select aria-label="Month" className="field h-9 sm:w-28 sm:px-2" value={period.month} onChange={(e) => setPeriod({ month: +e.target.value })}>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
          <Button size="sm" className="h-9" disabled={isNow} onClick={() => setPeriod({ year: nowYear, month: nowMonth })}>Current Month</Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Year">
        {years.map((y) => <button key={y} aria-pressed={y === period.year} onClick={() => setPeriod({ year: y })} className={cn("h-8 rounded-lg border px-3 text-sm font-medium", y === period.year ? "border-brand bg-brand text-white" : "bg-solid hover:bg-brand-soft")}>{y}</button>)}
      </div>
    </section>
  );
}

export function BasisSelect() {
  const { period, setPeriod } = useStore();
  return <select aria-label="Group tasks by" className="field w-auto" value={period.basis} onChange={(e) => setPeriod({ basis: e.target.value as Basis })}>
    <option value="due">By due date</option><option value="assigned">By assigned date</option><option value="completed">By completion date</option>
  </select>;
}
