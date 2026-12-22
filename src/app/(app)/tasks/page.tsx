"use client";
import { ArchiveIcon, ArrowDown, ArrowUp, ChevronsUpDown, ExternalLink, Eye, MessageSquare, MoreHorizontal, Pencil, Plus, UserRoundCog } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Avatar, OverduePill, PageTitle, PriorityPill, StatusPill, TaskGlyph } from "@/components/bits";
import { DeleteTask } from "@/components/employee-modal";
import { BasisSelect, MonthNav } from "@/components/month-nav";
import { Button, cn, Empty, Menu, MenuItem } from "@/components/ui/kit";
import { useUI } from "@/components/ui-state";
import { fmtDate } from "@/lib/dates";
import { bucketOf, byDue, inPeriod, isOverdue, live, statsOf } from "@/lib/domain";
import { useStore } from "@/lib/store";
import { PRIORITIES, STATUSES, type Task } from "@/lib/types";

type Show = "month" | "late" | "undated";
type Chip = "all" | "completed" | "inProgress" | "pending" | "overdue";

type SortKey = "Task" | "Assignee" | "Priority" | "Status" | "Due";

export default function Page() {
  return <Suspense><Tasks /></Suspense>;
}

function Tasks() {
  const param = useSearchParams().get("show");
  const { db, isAdmin, period, today, act } = useStore();
  const { openTask, openEmployee } = useUI();
  const [show, setShow] = useState<Show>(param === "late" || param === "undated" ? param : "month");
  const [chip, setChip] = useState<Chip>("all");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "Due", down: false });
  const [removing, setRemoving] = useState<Task | null>(null);

  const person = new Map(db.employees.map((e) => [e.id, e]));
  const base = live(db.tasks)
    .filter((t) => (show === "late" ? isOverdue(t, today) : show === "undated" ? !t.dueDate && !t.month : inPeriod(t, period)))
    .filter((t) => !who || t.assigneeId === who)
    .filter((t) => `${t.code} ${t.title} ${t.category} ${t.description}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort(byDue);
  const s = statsOf(base, today);
  const compare: Record<SortKey, (a: Task, b: Task) => number> = {
    Task: (a, b) => a.title.localeCompare(b.title), Assignee: (a, b) => (person.get(a.assigneeId)?.name ?? "").localeCompare(person.get(b.assigneeId)?.name ?? ""),
    Priority: (a, b) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority), Status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status), Due: byDue,
  };
  const rows = base.filter((t) => chip === "all" || bucketOf(t, today) === chip).sort((a, b) => compare[sort.key](a, b) * (sort.down ? -1 : 1));
  const chips: [Chip, string, number][] = [["all", "All", s.total], ["completed", "Completed", s.completed], ["inProgress", "In progress", s.inProgress], ["pending", "Pending", s.pending], ["overdue", "Overdue", s.overdue]];

  const actions = (t: Task) => (
    <Menu trigger={<Button variant="ghost" size="icon" aria-label={`Actions for ${t.title}`}><MoreHorizontal /></Button>}>
      <MenuItem onSelect={() => openEmployee(t.assigneeId, { task: t })}><Eye />View</MenuItem>
      <MenuItem onSelect={() => openTask({ task: t })}><Pencil />{isAdmin ? "Edit" : "Update"}</MenuItem>
      {isAdmin && <MenuItem onSelect={() => openTask({ task: t, focus: "assignee" })}><UserRoundCog />Reassign</MenuItem>}
      <MenuItem onSelect={() => openEmployee(t.assigneeId, { task: t })}><MessageSquare />Comment</MenuItem>
      {isAdmin && <MenuItem onSelect={() => setRemoving(t)} className="text-bad-ink"><ArchiveIcon />Delete</MenuItem>}
    </Menu>
  );
  const link = (t: Task) => t.deliveryLink ? <a href={t.deliveryLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-ink underline underline-offset-2">Open<ExternalLink className="size-3.5" /></a> : <span className="text-muted">—</span>;

  return (
    <>
      <MonthNav className={cn("mb-6", show !== "month" && "hidden")} />
      <PageTitle title={show === "late" ? "All Overdue Tasks" : show === "undated" ? "Tasks Without a Due Date" : "Monthly Tasks"} sub={show === "month" ? undefined : "Across every month"}>
        {isAdmin && <Button variant="primary" onClick={() => openTask({ assigneeId: who })}><Plus />Add Task</Button>}
      </PageTitle>
      <div className="mb-4 flex flex-wrap gap-2">
        <input type="search" aria-label="Search tasks" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} className="field w-full sm:w-56" />
        <select aria-label="Tasks to show" value={show} onChange={(e) => setShow(e.target.value as Show)} className="field w-auto"><option value="month">Selected month</option><option value="late">All overdue</option><option value="undated">No due date</option></select>
        {isAdmin && <select aria-label="Employee" value={who} onChange={(e) => setWho(e.target.value)} className="field w-auto"><option value="">All employees</option>{db.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}
        {show === "month" && <BasisSelect />}
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by progress">
        {chips.map(([id, label, n]) => <button key={id} aria-pressed={chip === id} onClick={() => setChip(id)} className={cn("inline-flex h-8 items-center gap-2 rounded-full border px-3 text-sm", chip === id ? "border-brand bg-brand text-white" : "bg-solid hover:bg-brand-soft")}>{label}<span className="tabular-nums">{n}</span></button>)}
      </div>

      <div className="card overflow-hidden">
        {!rows.length ? <Empty title="No tasks to show">Try another month or clear the filters.</Empty> : <>
          <div className="relative hidden overflow-x-auto xl:block">
            <table className="w-full">
              <thead className="border-b bg-sunken"><tr>{["", "Task", ...(isAdmin ? ["Assignee"] : []), "Priority", "Status", "Due", "Delivery", ""].map((h, i) => <th key={i} aria-sort={sort.key === h ? (sort.down ? "descending" : "ascending") : undefined} className="th first:pl-5">{h in compare ? <SortButton label={h} state={sort.key === h ? (sort.down ? "down" : "up") : "off"} onClick={() => setSort({ key: h as SortKey, down: sort.key === h && !sort.down })} /> : h || <span className="sr-only">{i ? "Actions" : "Progress"}</span>}</th>)}</tr></thead>
              <tbody className="divide-y">{rows.map((t) => {
                const e = person.get(t.assigneeId), late = isOverdue(t, today);
                return <tr key={t.id} data-task={t.code} className="hover:bg-brand-soft/60">
                  <td className="td w-10 pl-5"><TaskGlyph task={t} today={today} /></td>
                  <td className="td max-w-sm"><button onClick={() => openEmployee(t.assigneeId, { task: t })} className="text-left font-medium hover:underline">{t.title}</button><p className="truncate text-[13px] text-muted">{t.code} • {t.category}</p></td>
                  {isAdmin && <td className="td">{e && <span className="flex items-center gap-2 whitespace-nowrap"><Avatar e={e} className="size-8 text-xs" />{e.name}</span>}</td>}
                  <td className="td"><PriorityPill priority={t.priority} /></td>
                  <td className="td"><span className="flex flex-wrap gap-1"><StatusPill status={t.status} />{late && <OverduePill />}</span></td>
                  <td className={cn("td whitespace-nowrap", late && "font-medium text-bad-ink")}>{fmtDate(t.dueDate)}</td>
                  <td className="td">{link(t)}</td><td className="td w-12 pr-4">{actions(t)}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <ul className="divide-y xl:hidden">{rows.map((t) => {
            const late = isOverdue(t, today);
            return <li key={t.id} className="flex gap-3 p-4"><TaskGlyph task={t} today={today} className="mt-0.5" /><div className="min-w-0 flex-1">
              <button onClick={() => openEmployee(t.assigneeId, { task: t })} className="text-left font-medium">{t.title}</button>
              <p className="text-sm text-muted">{isAdmin && `${person.get(t.assigneeId)?.name} • `}Due {fmtDate(t.dueDate)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><StatusPill status={t.status} />{late && <OverduePill />}<PriorityPill priority={t.priority} /></div>
            </div>{actions(t)}</li>;
          })}</ul>
        </>}
      </div>
      <DeleteTask task={removing} onClose={() => setRemoving(null)} onConfirm={(t) => act.setArchived(t.id, true)} />
    </>
  );
}

function SortButton({ label, state, onClick }: { label: string; state: "up" | "down" | "off"; onClick: () => void }) {
  const Icon = { up: ArrowUp, down: ArrowDown, off: ChevronsUpDown }[state];
  return <button onClick={onClick} className={cn("-mx-1.5 inline-flex h-6 items-center gap-1 rounded-md px-1.5 hover:text-ink", state !== "off" && "text-ink")}>{label}<Icon aria-hidden="true" className="size-3.5" /></button>;
}
