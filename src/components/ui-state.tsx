"use client";
import { createContext, useContext, useMemo, useState } from "react";
import type { Task } from "@/lib/types";
import { useStore } from "@/lib/store";

export type Mode = "view" | "status" | "manage" | "activity";
export interface EmployeeTarget { id: string; mode: Mode; commentTaskId?: string; key: number }
export interface TaskTarget { task?: Task; assigneeId?: string; focus?: "assignee" }

interface UI {
  employee: EmployeeTarget | null;
  taskDialog: TaskTarget | null;
  openEmployee(id: string, o?: { mode?: Mode; task?: Task }): void;
  closeEmployee(): void;
  openTask(t: TaskTarget): void;
  closeTask(): void;
}
const Ctx = createContext<UI | null>(null);
export const useUI = () => { const u = useContext(Ctx); if (!u) throw new Error("useUI must be used inside UIProvider"); return u; };

export function UIProvider({ children }: { children: React.ReactNode }) {
  const { setPeriod } = useStore();
  const [employee, setEmployee] = useState<EmployeeTarget | null>(null);
  const [taskDialog, setTask] = useState<TaskTarget | null>(null);
  const value = useMemo<UI>(() => ({
    employee, taskDialog,
    openEmployee: (id, o) => {
      // Jump to the task's own month so the modal always shows the task that was asked for.
      const when = o?.task?.month ?? o?.task?.dueDate;
      if (when) { const [y, m] = when.split("-").map(Number); setPeriod({ year: y, month: m - 1, basis: "due" }); }
      setEmployee((p) => ({ id, mode: o?.mode ?? "view", commentTaskId: o?.task?.id, key: (p?.key ?? 0) + 1 }));
    },
    closeEmployee: () => setEmployee(null),
    openTask: setTask,
    closeTask: () => setTask(null),
  }), [employee, taskDialog, setPeriod]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
