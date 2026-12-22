"use client";
import { Download, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ActivityLog } from "@/components/activity-list";
import { PageTitle } from "@/components/bits";
import { SheetsSettings } from "@/components/sheets";
import { Button, Field } from "@/components/ui/kit";
import { useStore } from "@/lib/store";

export default function SettingsPage() {
  const { db, act, today } = useStore();
  const s = db.settings, [history, setHistory] = useState(false);
  const [f, setF] = useState({ taskPrefix: s.taskPrefix, reminderDays: String(s.reminderDays), lastYear: String(s.lastYear), employeesCanComplete: s.employeesCanComplete, timeZone: s.timeZone });

  function backup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `nex3-backup-${today}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle title="Settings" />
      <form noValidate className="card p-5" onSubmit={(e) => { e.preventDefault(); void act.updateSettings({ taskPrefix: f.taskPrefix.trim().toUpperCase(), reminderDays: Number(f.reminderDays || NaN), lastYear: Number(f.lastYear || NaN), employeesCanComplete: f.employeesCanComplete, timeZone: f.timeZone }); }}>
        <h2 className="mb-4 font-semibold">Tasks</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Task ID prefix" hint={`New IDs look like ${f.taskPrefix.toUpperCase() || "NX"}-0001`}><input value={f.taskPrefix} maxLength={6} onChange={(e) => setF({ ...f, taskPrefix: e.target.value })} /></Field>
          <Field label="Remind before deadline" hint="Days before a task is due"><input type="number" min={0} max={30} value={f.reminderDays} onChange={(e) => setF({ ...f, reminderDays: e.target.value })} /></Field>
          <Field label="Last year shown" hint="2032 or later"><input type="number" min={2032} max={2100} value={f.lastYear} onChange={(e) => setF({ ...f, lastYear: e.target.value })} /></Field>
        </div>
        <Field label="Company time zone" hint="Decides when a task becomes overdue" className="mt-4 max-w-sm"><select value={f.timeZone} onChange={(e) => setF({ ...f, timeZone: e.target.value })}>{[...new Set([f.timeZone, "UTC", ...Intl.supportedValuesOf("timeZone")])].map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}</select></Field>
        <label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-(--brand)" checked={f.employeesCanComplete} onChange={(e) => setF({ ...f, employeesCanComplete: e.target.checked })} /><span><span className="font-medium">Employees can mark their own tasks complete</span><span className="block text-muted">When off, they submit work for review and a manager completes it.</span></span></label>
        <Button type="submit" variant="primary" className="mt-5">Save settings</Button>
      </form>
      <Names title="Departments" items={s.departments} onChange={(departments) => act.updateSettings({ departments })} />
      <Names title="Task categories" items={s.categories} onChange={(categories) => act.updateSettings({ categories })} />
      <SheetsSettings />
      <section className="card p-5"><h2 className="font-semibold">Activity history</h2><p className="mt-1 text-sm text-muted">Every change made in the app, with the account that made it, the time, and the values before and after.</p>
        {history ? <div className="mt-3 max-h-[32rem] overflow-y-auto pr-2" tabIndex={0} role="region" aria-label="Activity history"><ActivityLog employeeId="" /></div> : <Button className="mt-4" onClick={() => setHistory(true)}>View activity history</Button>}
      </section>
      <section className="card p-5"><h2 className="font-semibold">Your data</h2><p className="mt-1 text-sm text-muted">{db.sync.state === "demo" ? "This is the sample-data version, saved only on this computer." : "Everything is saved in your Google spreadsheet."} The export holds employees, tasks and comments, so keep it somewhere private.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={backup}><Download />Download a copy</Button>
        </div>
      </section>
    </div>
  );
}

function Names({ title, items, onChange }: { title: string; items: string[]; onChange: (v: string[]) => Promise<boolean> }) {
  const [v, setV] = useState("");
  return (
    <section className="card p-5"><h2 className="font-semibold">{title}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">{items.map((i) => <li key={i} className="inline-flex items-center gap-1 rounded-full border bg-sunken py-0.5 pr-1 pl-3 text-sm">{i}<button aria-label={`Remove ${i}`} disabled={items.length === 1} onClick={() => onChange(items.filter((x) => x !== i))} className="rounded-full p-1.5 text-muted hover:text-ink"><X className="size-3.5" /></button></li>)}</ul>
      <form className="mt-3 flex max-w-sm gap-2" onSubmit={async (e) => { e.preventDefault(); const n = v.trim(); if (!n) return; if (items.some((i) => i.toLowerCase() === n.toLowerCase())) { toast.error("That name is already on the list."); return; } if (await onChange([...items, n])) setV(""); }}>
        <input aria-label={`Add to ${title.toLowerCase()}`} placeholder="Add a name" value={v} maxLength={40} onChange={(e) => setV(e.target.value)} className="field" /><Button type="submit">Add</Button>
      </form>
    </section>
  );
}
