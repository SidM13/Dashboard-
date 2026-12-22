"use client";
import { History, Pencil, Plus, UserCheck, UserX } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { Avatar, OverduePill, PageTitle, StatusPill } from "@/components/bits";
import { Button, cn, Confirm, Dialog, Empty, Field } from "@/components/ui/kit";
import { fmtDate } from "@/lib/dates";
import { byDue, isOverdue, live, statsOf } from "@/lib/domain";
import { useStore } from "@/lib/store";
import type { AccessRole, Employee, EmployeeInput } from "@/lib/types";

const ACCESS: Record<AccessRole, string> = { admin: "Manager", employee: "Employee", none: "No access" };

export default function Page() {
  return <Suspense><Employees /></Suspense>;
}

function Employees() {
  const { db, viewer, act, today } = useStore();
  const router = useRouter();
  const adding = useSearchParams().get("add") === "1";
  const [edit, setEdit] = useState<Employee | "new" | null>(adding ? "new" : null);
  const [history, setHistory] = useState<Employee | null>(null);
  const [off, setOff] = useState<Employee | null>(null);
  const [filter, setFilter] = useState("active");
  const list = db.employees.filter((e) => e.id !== "unassigned" && (filter === "all" || e.active === (filter === "active")));
  const openCount = (id: string) => live(db.tasks).filter((t) => t.assigneeId === id && t.status !== "Completed").length;
  const close = () => { setEdit(null); if (adding) router.replace("/employees"); };
  const past = history ? db.tasks.filter((t) => t.assigneeId === history.id).sort((a, b) => byDue(b, a)) : [];

  return (
    <>
      <PageTitle title="Employee Management" sub="Each active employee automatically gets a card on the dashboard.">
        <select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value)} className="field w-auto"><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">Everyone</option></select>
        <Button variant="primary" onClick={() => setEdit("new")}><Plus />Add Employee</Button>
      </PageTitle>
      {!list.length ? <div className="card"><Empty title={`No ${filter === "all" ? "" : filter} employees`} /></div> : (
        <ul className="card divide-y">{list.map((e) => (
          <li key={e.id} data-person={e.name} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
            <Avatar e={e} />
            <div className="min-w-0 flex-1 basis-52"><p className="font-semibold">{e.name}</p><p className="text-sm text-muted">{e.title} • {e.department}</p><p className="truncate text-[13px] text-muted">{e.email || "No email"}</p></div>
            <div className="basis-40 text-sm"><p className="text-muted">Reports to</p><p>{db.employees.find((m) => m.id === e.managerId)?.name ?? "No one"}</p></div>
            <div className="basis-28 text-sm"><p className="text-muted">Access</p><p>{ACCESS[e.access]}{e.access !== "none" && !e.email && <span className="block text-[13px] text-muted">Needs an email to sign in</span>}</p></div>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", e.active ? "bg-good-soft text-good-ink" : "bg-sunken text-muted")}>{e.active ? "Active" : "Inactive"}</span>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" title="Edit" aria-label={`Edit ${e.name}`} onClick={() => setEdit(e)}><Pencil /></Button>
              <Button variant="ghost" size="icon" title="Assignment history" aria-label={`${e.name}'s assignment history`} onClick={() => setHistory(e)}><History /></Button>
              {e.active ? <Button variant="ghost" size="icon" title="Deactivate" aria-label={`Deactivate ${e.name}`} disabled={e.id === viewer.id} onClick={() => setOff(e)}><UserX /></Button>
                : <Button variant="ghost" size="icon" title="Activate" aria-label={`Activate ${e.name}`} onClick={() => act.updateEmployee(e.id, { active: true })}><UserCheck /></Button>}
            </div>
          </li>))}</ul>
      )}
      <Dialog open={!!edit} onClose={close} keepOpen title={edit === "new" ? "Add employee" : "Edit employee"}>{edit && <EmployeeForm e={edit === "new" ? undefined : edit} onDone={close} />}</Dialog>
      <Dialog open={!!history} onClose={() => setHistory(null)} wide title={`${history?.name}: assignment history`} description={(() => { const s = statsOf(past.filter((t) => !t.archivedAt), today); return s.total ? `${s.completed} of ${s.total} completed across all months` : "No tasks recorded"; })()}>
        <div className="overflow-y-auto">{past.length ? <ul className="divide-y">{past.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm"><div className="min-w-0 flex-1 basis-56"><p className="font-medium">{t.title}</p><p className="text-muted">{t.code} • Due {fmtDate(t.dueDate)}{t.completedDate && ` • Completed ${fmtDate(t.completedDate)}`}</p></div><StatusPill status={t.status} />{isOverdue(t, today) && !t.archivedAt && <OverduePill />}{t.archivedAt && <span className="text-xs text-muted">Archived</span>}</li>
        ))}</ul> : <Empty title="No tasks recorded" />}</div>
      </Dialog>
      <Confirm open={!!off} onClose={() => setOff(null)} title={`Deactivate ${off?.name}?`} action="Deactivate" onConfirm={() => off && act.updateEmployee(off.id, { active: false })}
        body={<><p>They lose access and can&apos;t be given new tasks. Their past tasks stay on record.</p>{off && openCount(off.id) > 0 && <p className="mt-2 font-medium text-ink">They still have {openCount(off.id)} unfinished {openCount(off.id) === 1 ? "task" : "tasks"}. You may want to reassign them.</p>}</>} />
    </>
  );
}

/** Crops to a small square so pictures stay light to store. */
async function toAvatar(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height), c = document.createElement("canvas");
  c.width = c.height = 192;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, 192, 192);
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
  return c.toDataURL("image/jpeg", 0.85);
}

function EmployeeForm({ e, onDone }: { e?: Employee; onDone: () => void }) {
  const { db, act, viewer } = useStore();
  const [f, setF] = useState<EmployeeInput>(e ? { name: e.name, title: e.title, department: e.department, managerId: e.managerId, email: e.email, avatar: e.avatar, active: e.active, access: e.access } : { name: "", title: "", department: db.settings.departments[0] ?? "", managerId: viewer.id, email: "", avatar: null, active: true, access: "employee" });
  const set = <K extends keyof EmployeeInput>(k: K, v: EmployeeInput[K]) => setF((o) => ({ ...o, [k]: v }));
  const [saving, setSaving] = useState(false);
  const depts = [...new Set([...db.settings.departments, f.department])].filter(Boolean);
  const self = e?.id === viewer.id;
  return (
    <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={async (ev) => { ev.preventDefault(); setSaving(true); const ok = e ? await act.updateEmployee(e.id, Object.fromEntries((Object.keys(f) as (keyof EmployeeInput)[]).filter((k) => f[k] !== e[k]).map((k) => [k, f[k]])), e) : await act.addEmployee(f); setSaving(false); if (ok) onDone(); }}>
      <div className="grid flex-1 gap-4 overflow-y-auto p-5 sm:grid-cols-2">
        <div className="flex items-center gap-4 sm:col-span-2">
          <Avatar e={{ id: e?.id ?? "new", name: f.name || "?", avatar: f.avatar }} className="size-16 text-xl" />
          <label className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-field px-3 text-sm font-medium focus-within:outline-2 focus-within:outline-accent hover:bg-sunken">Upload picture
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (ev) => { const file = ev.target.files?.[0]; ev.target.value = ""; if (!file) return; try { set("avatar", await toAvatar(file)); } catch { toast.error("That picture couldn't be opened. Use a JPG, PNG or WebP file."); } }} />
          </label>
          {f.avatar && <Button variant="ghost" size="sm" onClick={() => set("avatar", null)}>Remove</Button>}
        </div>
        <Field label="Full name"><input autoFocus value={f.name} onChange={(x) => set("name", x.target.value)} /></Field>
        <Field label="Job title"><input value={f.title} onChange={(x) => set("title", x.target.value)} /></Field>
        <Field label="Department"><select value={f.department} onChange={(x) => set("department", x.target.value)}>{depts.map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Reporting manager"><select value={f.managerId ?? ""} onChange={(x) => set("managerId", x.target.value || null)}><option value="">No one</option>{db.employees.filter((m) => m.id !== e?.id && m.id !== "unassigned" && (m.active || m.id === f.managerId)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
        <Field label="Work email" className="sm:col-span-2" hint="The address of the Google account they sign in with"><input type="email" value={f.email} onChange={(x) => set("email", x.target.value)} /></Field>
        <Field label="Access" hint={self ? "You can't change your own access" : "Managers see everyone; employees see only their own tasks"} className="sm:col-span-2"><select disabled={self} value={f.access} onChange={(x) => set("access", x.target.value as AccessRole)}>{(Object.keys(ACCESS) as AccessRole[]).map((a) => <option key={a} value={a}>{ACCESS[a]}</option>)}</select></Field>
      </div>
      <div className="flex justify-end gap-2 border-t px-5 py-4"><Button onClick={onDone}>Cancel</Button><Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : e ? "Save changes" : "Add employee"}</Button></div>
    </form>
  );
}
