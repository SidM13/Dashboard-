"use client";
import { useState } from "react";
import { toast } from "sonner";
import { addDays, makeDate, lastDay } from "@/lib/dates";
import { allowedStatuses, inPeriod, periodLabel } from "@/lib/domain";
import { useStore } from "@/lib/store";
import { PRIORITIES, type Task, type TaskInput } from "@/lib/types";
import { Button, Dialog, Field } from "./ui/kit";
import { useUI } from "./ui-state";

const FIELDS = ["title", "category", "description", "assigneeId", "priority", "status", "assignedDate", "dueDate", "completedDate", "deliveryLink", "notes"] as const;
const pick = (t: Task) => Object.fromEntries(FIELDS.map((k) => [k, t[k]])) as unknown as TaskInput;

export function TaskForm({ task: given, assigneeId, focus, onDone }: { task?: Task; assigneeId?: string; focus?: "assignee"; onDone: () => void }) {
  const { db, viewer, isAdmin, act, period, today } = useStore();
  // The task as it was when editing began. Automatic refreshes don't change it, so newer edits in the sheet are noticed.
  const [task] = useState(given);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState<TaskInput>(() => {
    if (task) return pick(task);
    const first = makeDate(period.year, period.month, 1), last = makeDate(period.year, period.month, lastDay(period.year, period.month));
    const week = addDays(today, 7);
    const due = week >= first && week <= last ? week : last;
    return {
      title: "", category: db.settings.categories[0] ?? "General", description: "", assigneeId: assigneeId ?? "", priority: "Medium", status: "Not Started",
      assignedDate: today <= due ? today : first, dueDate: due, completedDate: null, deliveryLink: "", notes: "",
    };
  });
  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => setF((o) => ({ ...o, [k]: v }));
  const people = db.employees.filter((e) => (e.active && e.id !== "unassigned") || e.id === task?.assigneeId);
  const statuses = allowedStatuses(db, viewer);
  const categories = [...new Set([...db.settings.categories, f.category])];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    // With a tab per month, a task stays on its tab. A new one goes where it is due, or to the month on screen.
    const shown = `${period.year}-${String(period.month + 1).padStart(2, "0")}`;
    const month = task ? task.month : db.tasks.some((t) => t.month) ? f.dueDate?.slice(0, 7) ?? shown : null;
    // Send only what was edited, so two people working on the same task don't undo each other.
    const edited = task && (Object.fromEntries((Object.keys(f) as (keyof TaskInput)[]).filter((k) => f[k] !== task[k]).map((k) => [k, f[k]])) as Partial<TaskInput>);
    const saved = await (task ? act.updateTask(task.id, edited!, undefined, task) : act.createTask({ ...f, month }));
    setSaving(false);
    if (!saved) return;
    if (isAdmin && period.basis === "due" && !inPeriod({ ...f, month } as Task, period)) {
      const [y, m] = (month ?? f.dueDate ?? "").split("-").map(Number);
      toast.info(month || f.dueDate ? `This task is listed under ${periodLabel({ year: y, month: m - 1 })}${month ? "" : ", when it's due"}.` : "This task has no due date, so it's listed as unscheduled.");
    }
    onDone();
  }

  const status = (
    <Field label="Status"><select value={f.status} onChange={(e) => set("status", e.target.value as TaskInput["status"])}>
      {[...new Set([...statuses, f.status])].map((s) => <option key={s}>{s}</option>)}
    </select></Field>
  );
  const link = <Field label="Delivery link" hint="Where the finished work can be opened" className="sm:col-span-2"><input value={f.deliveryLink} onChange={(e) => set("deliveryLink", e.target.value)} placeholder="https://" inputMode="url" /></Field>;
  const notes = <Field label="Notes" className="sm:col-span-2"><textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>;

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <div className="grid flex-1 gap-4 overflow-y-auto px-5 py-5 sm:grid-cols-2">
        {isAdmin ? <>
          <p className="text-sm text-muted sm:col-span-2">Task ID: <span className="font-medium text-ink">{task?.code ?? "Created automatically"}</span></p>
          <Field label="Task / deliverable" className="sm:col-span-2"><input autoFocus={!focus} value={f.title} maxLength={200} onChange={(e) => set("title", e.target.value)} /></Field>
          <Field label="Description" className="sm:col-span-2"><textarea value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
          <Field label="Assignee"><select autoFocus={focus === "assignee"} value={f.assigneeId} onChange={(e) => set("assigneeId", e.target.value)}>
            <option value="">Choose an employee</option>{people.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select></Field>
          <Field label="Category"><select value={f.category} onChange={(e) => set("category", e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Priority"><select value={f.priority} onChange={(e) => set("priority", e.target.value as TaskInput["priority"])}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></Field>
          {status}
          <Field label="Assigned date"><input type="date" value={f.assignedDate ?? ""} onChange={(e) => set("assignedDate", e.target.value || null)} /></Field>
          <Field label="Due date"><input type="date" value={f.dueDate ?? ""} onChange={(e) => set("dueDate", e.target.value || null)} /></Field>
          {f.status === "Completed" && <Field label="Completion date" hint="Leave blank to use today"><input type="date" value={f.completedDate ?? ""} onChange={(e) => set("completedDate", e.target.value || null)} /></Field>}
        </> : <><p className="font-medium sm:col-span-2">{task?.title}</p>{status}</>}
        {link}{notes}
      </div>
      <div className="flex justify-end gap-2 border-t px-5 py-4">
        <Button onClick={onDone}>Cancel</Button>
        <Button variant="primary" type="submit" disabled={saving}>{saving ? "Saving…" : task ? "Save changes" : "Add task"}</Button>
      </div>
    </form>
  );
}

export function TaskDialog() {
  const { taskDialog: t, closeTask } = useUI();
  return (
    <Dialog open={!!t} onClose={closeTask} keepOpen title={t?.task ? (t.focus ? "Reassign task" : "Edit task") : "Add task"}>
      {t && <TaskForm task={t.task} assigneeId={t.assigneeId} focus={t.focus} onDone={closeTask} />}
    </Dialog>
  );
}
