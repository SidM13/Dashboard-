"use client";
import { CircleCheck, ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { fmtDate, fmtDateTime, relativeDue } from "@/lib/dates";
import { allowedStatuses, byDue, HEALTH_LABEL, healthOf, inPeriod, isOverdue, live, nextDeadline, periodLabel, statsOf } from "@/lib/domain";
import { useStore } from "@/lib/store";
import type { Status, Task } from "@/lib/types";
import { ActivityLog } from "./activity-list";
import { Avatar, Bar, OverduePill, PriorityPill, StatusPill, TaskGlyph } from "./bits";
import { TaskForm } from "./task-form";
import { Button, cn, Confirm, Dialog, DialogTitle, Empty } from "./ui/kit";
import { useUI, type EmployeeTarget, type Mode } from "./ui-state";

export function EmployeeModal() {
  const { employee, closeEmployee } = useUI();
  const { db } = useStore();
  const e = db.employees.find((x) => x.id === employee?.id);
  return (
    <Dialog open={!!e} onClose={closeEmployee} hideHeader wide>
      {e && employee && <Body key={employee.key} target={employee} />}
    </Dialog>
  );
}

function Body({ target }: { target: EmployeeTarget }) {
  const { db, isAdmin, period, today, act } = useStore();
  const { closeEmployee } = useUI();
  const [mode, setMode] = useState<Mode>(target.mode);
  const [form, setForm] = useState<{ task?: Task } | null>(null);
  const [removing, setRemoving] = useState<Task | null>(null);

  const e = db.employees.find((x) => x.id === target.id)!;
  const own = live(db.tasks).filter((t) => t.assigneeId === e.id);
  const tasks = own.filter((t) => inPeriod(t, period)).sort(byDue);
  const unscheduled = own.filter((t) => !t.dueDate && !t.month);
  const s = statsOf(tasks, today);
  const health = healthOf(tasks, today);
  const next = nextDeadline(own, today);
  const manager = db.employees.find((x) => x.id === e.managerId);
  const editing = mode === "manage" && isAdmin;
  const row = (t: Task) => <TaskRow key={t.id} task={t} mode={mode} onEdit={() => setForm({ task: t })} onDelete={() => setRemoving(t)} />;

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-5 py-5 sm:px-6">
        <Avatar e={e} className="size-14 text-xl sm:size-[4.5rem]" />
        <div className="min-w-0 flex-1 basis-44">
          <DialogTitle className="text-xl font-semibold sm:text-2xl">{e.name}</DialogTitle>
          <p className="text-sm text-muted">{e.title} • Employee Task Checklist{!e.active && " • Inactive"}</p>
          <p className="text-sm text-muted">{periodLabel(period)}</p>
        </div>
        <div className="flex w-full items-center gap-3 sm:w-auto sm:flex-col sm:items-end sm:gap-1.5">
          <Button variant="ghost" size="sm" onClick={closeEmployee} className="order-last ml-auto sm:order-first"><X />Close</Button>
          {s.rate !== null && <span className="rounded-lg bg-[#12805a] px-2.5 py-1 text-sm font-semibold whitespace-nowrap text-white">{s.rate}% Completed</span>}
          <span className={cn("text-sm text-muted", s.total > 0 && "hidden sm:inline")}>{s.total ? `${s.completed} of ${s.total} Tasks Done` : "No Tasks Assigned"}</span>
        </div>
      </header>

      {form ? <TaskForm key={form.task?.id ?? "new"} task={form.task} assigneeId={e.id} onDone={() => setForm(null)} /> : <>
        <div className="flex-1 overflow-y-auto" tabIndex={mode === "activity" ? 0 : -1}>
          {mode === "activity" ? (
            <section className="px-5 py-4 sm:px-6"><h3 className="font-semibold">Activity log</h3><ActivityLog employeeId={e.id} /></section>
          ) : <>
            <section className="border-b bg-sunken px-5 py-4 sm:px-6">
              <div className="mb-2.5 flex min-h-8 items-center justify-between gap-3">
                <h3 className="font-semibold">{s.total ? <>{s.completed} / {s.total} Tasks Done • <span className={health === "attention" ? "text-bad-ink" : "text-good-ink"}>{HEALTH_LABEL[health]}</span></> : "No Tasks Assigned"}</h3>
                {editing && <Button size="sm" onClick={() => setForm({})}><Plus />Add Task</Button>}
              </div>
              <Bar rate={s.rate} label={`${e.name}'s completion`} />
              {mode === "status" && <p className="mt-2.5 text-sm text-muted">Choose a new status for any task. Changes save right away.</p>}
            </section>

            <ul className="px-2 py-2 sm:px-3">{tasks.map(row)}</ul>
            {!tasks.length && <Empty title={`No tasks in ${periodLabel(period)}`}>{isAdmin && e.active ? "Choose Manage Tasks to add one." : "Tasks due this month will appear here."}</Empty>}
            {unscheduled.length > 0 && <section><h3 className="px-5 pt-2 text-sm font-medium text-muted sm:px-6">No due date (not counted in this month)</h3><ul className="px-2 py-2 sm:px-3">{unscheduled.map(row)}</ul></section>}
            {editing && <div className="px-5 pb-4 sm:px-6"><button onClick={() => setForm({})} className="flex h-11 w-full items-center gap-3 rounded-xl border border-field bg-sunken px-4 text-sm text-muted hover:text-ink"><Plus className="size-4" />Add New Task…</button></div>}

            <dl className="mx-5 mb-4 flex flex-wrap gap-x-6 gap-y-1.5 rounded-xl border bg-sunken px-4 py-3 text-sm sm:mx-6">
              {[["Department", e.department], ["Reporting to", manager?.name ?? "No one"], ["Next Deadline", next ? `${fmtDate(next.dueDate)} (${relativeDue(next.dueDate!, today).toLowerCase()})` : "None"]].map(([k, v]) => <div key={k} className="flex gap-1.5"><dt className="font-semibold">{k}:</dt><dd>{v}</dd></div>)}
            </dl>
            {editing && db.sync.state === "connected" && db.sync.canWrite && <p className="mx-5 mb-4 flex items-center gap-2 text-sm text-muted sm:mx-6"><CircleCheck className="size-4 text-good" />Changes also update Google Sheets within a few seconds</p>}
            <Conversation tasks={[...tasks, ...unscheduled]} initial={target.commentTaskId} />
          </>}
        </div>
        <footer className="grid grid-cols-2 gap-2 sm:flex border-t px-5 py-4 sm:px-6">
          <Button onClick={closeEmployee} className="sm:mr-auto">Close</Button>
          <Button onClick={() => setMode(mode === "activity" ? "view" : "activity")}>{mode === "activity" ? "Back to Tasks" : "View Activity Log"}</Button>
          {isAdmin && <Button onClick={() => setMode(editing ? "view" : "manage")}>{editing ? "Done Managing" : "Manage Tasks"}</Button>}
          <Button variant="primary" onClick={() => setMode(mode === "status" ? "view" : "status")}>{mode === "status" ? "Done" : "Update Status"}</Button>
        </footer>
      </>}
      <DeleteTask task={removing} onClose={() => setRemoving(null)} onConfirm={(t) => act.setArchived(t.id, true)} />
    </>
  );
}

export function DeleteTask({ task, onClose, onConfirm }: { task: Task | null; onClose: () => void; onConfirm: (t: Task) => void }) {
  return <Confirm open={!!task} onClose={onClose} title="Delete this task?" action="Confirm Delete" onConfirm={() => task && onConfirm(task)}
    body={<><p className="font-medium text-ink">{task?.title}</p><p className="mt-1">It will no longer count toward progress. A copy stays in the Historical Archive, where you can restore it.</p></>} />;
}

function TaskRow({ task: t, mode, onEdit, onDelete }: { task: Task; mode: Mode; onEdit: () => void; onDelete: () => void }) {
  const { db, viewer, isAdmin, today, act } = useStore();
  const late = isOverdue(t, today);
  const done = t.status === "Completed";
  const managerNote = db.comments.filter((c) => c.taskId === t.id && c.authorRole === "admin").at(-1);
  const editing = mode === "manage" && isAdmin;
  const [saving, setSaving] = useState<Status | null>(null);
  const setStatus = async (status: Status) => { setSaving(status); await act.updateTask(t.id, { status }, `Status changed to ${status}`); setSaving(null); };
  return (
    <li data-task={t.code} className="flex gap-3 rounded-xl px-3 py-3 hover:bg-sunken">
      {editing
        ? <button disabled={!!saving} onClick={() => setStatus(done ? "In Progress" : "Completed")} aria-label={done ? `Reopen ${t.title}` : `Mark ${t.title} complete`} className="mt-0.5 size-5 shrink-0 rounded-[5px]">
            {done ? <TaskGlyph task={t} today={today} /> : <span className="block size-5 rounded-[5px] border-2 border-field hover:border-good" />}
          </button>
        : <span className="mt-0.5"><TaskGlyph task={t} today={today} /></span>}
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{t.title}</p>
        {t.description && <p className="mt-0.5 text-sm break-words text-muted">{t.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <StatusPill status={t.status} />{late && <OverduePill />}<PriorityPill priority={t.priority} />
        </div>
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-muted">
          <span>{t.code}</span><span>{t.category}</span>
          <span className={cn(late && "font-medium text-bad-ink")}>Due {fmtDate(t.dueDate)}</span>
          {t.completedDate && <span>Completed {fmtDate(t.completedDate)}</span>}
          {t.deliveryLink && <a href={t.deliveryLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-ink underline underline-offset-2">Open delivery<ExternalLink className="size-3" /></a>}
        </p>
        {t.notes && <p className="mt-1.5 text-[13px] break-words"><span className="font-medium">Notes:</span> {t.notes}</p>}
        {managerNote && <p className="mt-1.5 text-[13px] break-words"><span className="font-medium">Manager comment:</span> {managerNote.message}</p>}
      </div>
      {mode === "status" && (
        <div className="flex shrink-0 flex-col items-end gap-2">
          <select aria-label={`Status of ${t.title}`} value={saving ?? t.status} disabled={!!saving} onChange={(e) => setStatus(e.target.value as Status)} className="field h-9 w-32 px-2 sm:w-36">
            {[...new Set([...allowedStatuses(db, viewer), t.status])].map((s) => <option key={s}>{s}</option>)}
          </select>
          {!isAdmin && <Button size="sm" variant="ghost" onClick={onEdit}><Pencil />Notes & link</Button>}
        </div>
      )}
      {editing && <div className="flex shrink-0 gap-0.5">
        <Button variant="ghost" size="icon" aria-label={`Edit ${t.title}`} title="Edit" onClick={onEdit}><Pencil /></Button>
        <Button variant="ghost" size="icon" aria-label={`Delete ${t.title}`} title="Delete" onClick={onDelete} className="text-bad-ink hover:bg-bad-soft"><Trash2 /></Button>
      </div>}
    </li>
  );
}

function Conversation({ tasks, initial }: { tasks: Task[]; initial?: string }) {
  const { db, act } = useStore();
  const [picked, setPicked] = useState(initial ?? "");
  const [text, setText] = useState("");
  const taskId = tasks.some((t) => t.id === picked) ? picked : tasks[0]?.id;
  const messages = db.comments.filter((c) => tasks.some((t) => t.id === c.taskId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!tasks.length) return null;
  return (
    <section className="mx-5 mb-5 rounded-xl border bg-sunken p-4 sm:mx-6">
      <h3 className="font-semibold">Comments</h3>
      {messages.length ? <ul className="mt-2 space-y-3">{messages.map((c) => (
        <li key={c.id} className="text-sm">
          <p className="break-words"><span className="font-semibold">{c.authorName}:</span> {c.message}</p>
          <p className="mt-0.5 text-xs text-muted">{tasks.find((t) => t.id === c.taskId)?.title} • <time dateTime={c.createdAt}>{fmtDateTime(c.createdAt)}</time></p>
        </li>))}</ul> : <p className="mt-1 text-sm text-muted">No comments yet.</p>}
      <form className="mt-4 grid gap-2 sm:grid-cols-[11rem_1fr_auto]" onSubmit={async (e) => { e.preventDefault(); if (await act.addComment(taskId!, text)) setText(""); }}>
        <select aria-label="Task to comment on" value={taskId} onChange={(e) => setPicked(e.target.value)} className="field">{tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
        <input autoFocus={!!initial} aria-label="Comment" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Write a comment" className="field" />
        <Button type="submit" disabled={!text.trim()}>Post</Button>
      </form>
    </section>
  );
}
