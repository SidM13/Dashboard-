"use client";
import { useState } from "react";
import { PageTitle } from "@/components/bits";
import { DownloadMenu } from "@/components/download-menu";
import { BasisSelect, MonthNav } from "@/components/month-nav";
import { cn, Empty } from "@/components/ui/kit";
import { buildReport, REPORTS, type ReportId } from "@/lib/reports";
import { useStore } from "@/lib/store";

export default function Reports() {
  const { db, period, today } = useStore();
  const [type, setType] = useState<ReportId>("company");
  const [picked, setPicked] = useState("");
  // "Employee progress" always needs one person; the others can cover everyone.
  const who = type === "employee" && !picked ? db.employees[0].id : picked;
  const r = buildReport(db, { type, period, employeeId: who || null, today });
  return (
    <>
      <MonthNav className="mb-6" />
      <PageTitle title="Reports" sub="Choose a report, check the preview, then download it." />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="Report type">
        {REPORTS.map((x) => <button key={x.id} aria-pressed={type === x.id} onClick={() => setType(x.id)} className={cn("card p-4 text-left hover:border-brand", type === x.id && "border-brand ring-1 ring-brand")}><span className="font-medium">{x.name}</span><span className="mt-0.5 block text-sm text-muted">{x.hint}</span></button>)}
      </div>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b p-4 sm:px-5">
          <div className="mr-auto"><h2 className="text-lg font-semibold">{r.title}</h2><p className="text-sm text-muted">{r.subtitle}</p></div>
          <select aria-label="Employee" value={who} onChange={(e) => setPicked(e.target.value)} className="field w-auto">{type !== "employee" && <option value="">All employees</option>}{db.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
          <BasisSelect /><DownloadMenu type={type} employeeId={who || null} primary />
        </div>
        <dl className="grid grid-cols-2 gap-4 border-b bg-sunken px-5 py-4 sm:grid-cols-5">{r.summary.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-xl font-semibold tabular-nums">{v}</dd></div>)}</dl>
        {r.empty && <Empty title="No matching tasks for this period">You can still download the report, but its task list will be empty.</Empty>}
        {r.sections.filter((s) => s.rows.length).map((s) => (
          <div key={s.heading} className="border-b last:border-0"><h3 className="px-5 pt-4 pb-1 font-semibold">{s.heading}</h3>
            <div tabIndex={0} role="region" aria-label={s.heading} className="relative max-h-[32rem] overflow-auto"><table className="w-full"><thead><tr className="border-b">{s.columns.map((c) => <th key={c} className="th first:pl-5">{c}</th>)}</tr></thead>
              <tbody className="divide-y">{s.rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j} className="td min-w-20 py-2 first:pl-5">{s.columns[j] === "Link" && c ? <a href={String(c)} target="_blank" rel="noreferrer" className="inline-block py-1 text-brand-ink underline">Open</a> : c === "" ? "—" : c}</td>)}</tr>)}</tbody></table></div>
          </div>))}
      </section>
    </>
  );
}
