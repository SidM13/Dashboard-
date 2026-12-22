"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ask, leave, notes, Refused, refused, session, SESSION, signOut, type Workspace } from "./client";
import { tidyUrl } from "./domain";
import type { DB, Employee, EmployeeInput, Period, Settings, Task, TaskInput } from "./types";

interface Actions {
  createTask(i: TaskInput & { month?: string | null }): Promise<boolean>;
  /** `seen` is the task as it was when the person started editing, so newer edits in the sheet are noticed. */
  updateTask(id: string, p: Partial<TaskInput>, msg?: string, seen?: Task): Promise<boolean>;
  setArchived(id: string, v: boolean): Promise<boolean>;
  addComment(taskId: string, m: string): Promise<boolean>;
  addEmployee(i: EmployeeInput): Promise<boolean>;
  updateEmployee(id: string, p: Partial<EmployeeInput>, seen?: Employee): Promise<boolean>;
  updateSettings(p: Partial<Settings>): Promise<boolean>;
  markRead(ids: string[]): void;
  syncNow(): Promise<boolean>;
  approveTabs(): Promise<boolean>;
  assignIds(): Promise<boolean>;
}
/** The same detail was changed in the app and in the spreadsheet. */
export interface Conflict { title: string; clashes: Refused["clashes"]; choose(keep: "mine" | "sheet" | null): void }
interface Store {
  /** Only what the signed-in person may see; the server leaves everything else out. */
  db: DB;
  viewer: Employee;
  isAdmin: boolean;
  /** The company's current date, supplied by the server. */
  today: string;
  period: Period;
  setPeriod(p: Partial<Period>): void;
  act: Actions;
  offline: boolean;
  syncing: boolean;
  conflict: Conflict | null;
  signOut(): void;
}
const Ctx = createContext<Store | null>(null);
export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}
const REFRESH_MS = 45_000, FRESH_MS = 15_000;
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
const ended = () => { session.clear(); notes.set("ended", "1"); leave("/login/"); };

/** Which notifications this person has read, remembered in this browser only. */
const readName = (id: string) => `nex3-read:${id}`;
const readMarks = (id: string): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(readName(id)) ?? "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };

export interface FailedProps { error: string; retry: () => void; signOut: () => void }
/** Keeps the newest copy when answers arrive out of order. */
const older = (a: Workspace, b: Workspace | null) => !!b && a.sync.lastSync < b.sync.lastSync;

export function StoreProvider({ children, loading, failed: Failed }: { children: React.ReactNode; loading: React.ReactNode; failed: React.ComponentType<FailedProps> }) {
  const [data, setData] = useState<Workspace | null>(null);
  const [readKeys, setRead] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [period, setP] = useState<Period | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const now = useRef<Workspace | null>(null), asked = useRef(0);

  const show = useCallback((w: Workspace) => {
    setError(null); setOffline(false); asked.current = Date.now();
    if (older(w, now.current)) return;
    now.current = w;
    setData(w); setRead(readMarks(w.viewerId));
    setP((p) => p ?? { year: Math.max(w.settings.firstYear, +w.today.slice(0, 4)), month: +w.today.slice(5, 7) - 1, basis: "due" });
  }, []);
  /** Reads the spreadsheet as it is now. Returns what went wrong, or null. */
  const load = useCallback(async (): Promise<string | null> => {
    if (!session.get()) { leave("/login/"); return "signed out"; }
    asked.current = Date.now();
    try { show(await ask("loadWorkspace")); return null; }
    catch (e) {
      const code = e instanceof Refused ? e.code : undefined;
      if (code === "signed-out") ended();
      else if (code === "no-access") refused(session.email());
      else {
        setError(message(e));
        // The last good copy stays on screen, marked as a problem.
        if (code === "sheet") setData((d) => d && { ...d, sync: { ...d.sync, state: "error", message: message(e) } }); else if (code !== "slow-down") setOffline(true);
      }
      return message(e);
    }
  }, [show]);

  useEffect(() => {
    void load();
    // Coming back to the page soon after a refresh doesn't read the spreadsheet again.
    const refresh = () => { if (document.visibilityState === "visible" && Date.now() - asked.current > FRESH_MS) void load(); }, online = () => { void load(); };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", online);
    // Signing out, or in as someone else, in one tab does the same in the others.
    const elsewhere = (e: StorageEvent) => { if (e.key === null || e.key === SESSION) { if (session.get()) location.reload(); else leave("/login/"); } };
    window.addEventListener("storage", elsewhere);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); window.removeEventListener("online", online); window.removeEventListener("storage", elsewhere); };
  }, [load]);

  const retry = useCallback(() => { setError(null); void load(); }, [load]);
  const act = useMemo<Actions>(() => {
    /** Saves to the spreadsheet. The answer is the spreadsheet read again, so every screen shows exactly what was stored. */
    async function run(request: () => Promise<Workspace>, msg?: string, onConflict?: (e: Refused) => Promise<boolean>): Promise<boolean> {
      try { show(await request()); }
      catch (e) {
        if (e instanceof Refused && e.code === "conflict" && onConflict) return onConflict(e);
        if (e instanceof Refused && e.code === "signed-out") { ended(); return false; }
        toast.error(message(e));
        void load();
        return false;
      }
      if (msg) toast.success(msg);
      return true;
    }
    const tidy = <T extends Partial<TaskInput>>(p: T) => (p.deliveryLink === undefined ? p : { ...p, deliveryLink: tidyUrl(p.deliveryLink) });
    async function updateTask(id: string, p: Partial<TaskInput>, msg = "Changes saved", seen = now.current?.tasks.find((t) => t.id === id)): Promise<boolean> {
      const mine = tidy(p) as Record<string, unknown>, base = Object.fromEntries(Object.keys(mine).map((k) => [k, seen?.[k as keyof Task]]));
      const attempt = (patch: Record<string, unknown>, was: Record<string, unknown>): Promise<boolean> => run(() => ask("updateTask", id, patch, was), msg, async (e) => {
        const keep = await new Promise<"mine" | "sheet" | null>((done) => setConflict({ title: seen?.title ?? "", clashes: e.clashes, choose: done }));
        setConflict(null);
        if (!keep) return false;
        if (keep === "mine") return attempt(patch, e.current);
        const left = Object.fromEntries(Object.entries(patch).filter(([k, v]) => (was[k] ?? "") === (e.current[k] ?? "") || (v ?? "") === (e.current[k] ?? "")));
        if (Object.keys(left).length) return attempt(left, e.current);
        await load();
        return true;
      });
      return attempt(mine, base);
    }
    return {
      createTask: (i) => run(() => ask("createTask", tidy(i)), "Task added"),
      updateTask,
      setArchived: (id, v) => run(() => ask("setArchived", id, v), v ? "Task archived. You can restore it from the Historical Archive." : "Task restored"),
      addComment: (id, m) => run(() => ask("addComment", id, m), "Comment posted"),
      addEmployee: (i) => run(() => ask("saveEmployee", null, i, null), "Employee added"),
      updateEmployee: (id, p, seen = now.current?.employees.find((e) => e.id === id)) =>
        run(() => ask("saveEmployee", id, p, Object.fromEntries(Object.keys(p).map((k) => [k, seen?.[k as keyof Employee]]))), "Employee saved"),
      updateSettings: (p) => run(() => ask("updateSettings", p), "Settings saved"),
      markRead: (ids) => {
        const me = now.current?.viewerId;
        if (!me) return;
        const all = [...new Set([...readMarks(me), ...ids])].slice(-500);
        try { localStorage.setItem(readName(me), JSON.stringify(all)); } catch { /* storage is off: remembered until the page closes */ }
        setRead(all);
      },
      syncNow: async () => {
        setSyncing(true);
        const wrong = await load();
        setSyncing(false);
        if (!wrong) { toast.success("Up to date with the spreadsheet"); return true; }
        toast.error(`${wrong} You're seeing the last copy.`);
        return false;
      },
      approveTabs: () => run(() => ask("approveTabs"), "Tabs are up to date. The app can save changes."),
      assignIds: () => run(() => ask("assignIds"), "Task IDs added"),
    };
  }, [load, show]);

  const db = useMemo<DB | null>(() => data && { ...data, readKeys }, [data, readKeys]);
  const viewer = data?.employees.find((e) => e.id === data.viewerId);
  if (!data && error) return <Failed error={error} retry={retry} signOut={signOut} />;
  if (!db || !viewer || !period) return loading;
  return (
    <Ctx.Provider value={{ db, viewer, isAdmin: viewer.access === "admin", today: data!.today, period, act, offline: offline || db.sync.state === "error", syncing, conflict, signOut, setPeriod: (p) => setP((o) => ({ ...o!, ...p })) }}>{children}</Ctx.Provider>
  );
}
