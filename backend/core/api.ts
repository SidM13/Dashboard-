/** The only way into the data. Every request works out who is asking from their signed session, then applies the rules. */
import type { Activity, SyncInfo } from "../../src/lib/types";
import { SheetError } from "./book";
import { config, setupProblems } from "./config";
import type { Host, Step } from "./host";
import { SlowDown, spend } from "./limits";
import * as rules from "./rules";
import { change, current, setUpTabs, syncInfo, type Reading } from "./service";
import { seal, unseal, verify } from "./session";

export type Code = "signed-out" | "no-access" | "conflict" | "sheet" | "slow-down";
export type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string; code?: Code; clashes?: rules.Clash[]; current?: Record<string, unknown> };
export type Workspace = rules.View & { sync: SyncInfo };
/** What each request returns. The website is checked against this list. */
export interface Answers {
  signIn: { session: string }; signOut: null; loadWorkspace: Workspace; loadActivity: Activity[];
  createTask: Workspace; updateTask: Workspace; setArchived: Workspace; addComment: Workspace; assignIds: Workspace; saveEmployee: Workspace; updateSettings: Workspace; approveTabs: Workspace;
}
export interface Request { action: string; session: unknown; args: unknown[]; requestId: string }

type Rule = (c: rules.Ctx, args: unknown[]) => rules.Outcome;
const SAVES = new Map<string, Rule>([
  ["createTask", (c, [input]) => rules.createTask(c, input)],
  ["updateTask", (c, [id, input, base]) => rules.updateTask(c, id, input, base)],
  ["setArchived", (c, [id, on]) => rules.setArchived(c, id, on)],
  ["addComment", (c, [id, message]) => rules.addComment(c, id, message)],
  ["assignIds", (c) => rules.assignIds(c)],
  ["saveEmployee", (c, [id, input, base]) => rules.saveEmployee(c, id, input, base)],
  ["updateSettings", (c, [input]) => rules.updateSettings(c, input)],
]);
/** Requests that change the spreadsheet have to run one at a time. */
export const needsTurn = (r: Request) => SAVES.has(r.action) || r.action === "approveTabs";
export const BUSY: Result = { ok: false, error: "Someone else is saving right now. Try again in a moment." };

/** Reads a request from the browser, or returns null when it isn't one. */
export function parseRequest(text: unknown): Request | null {
  if (typeof text !== "string" || text.length > 300_000) return null;
  try {
    const r = JSON.parse(text) as Partial<Request> | null;
    if (!r || typeof r.action !== "string" || !Array.isArray(r.args) || r.args.length > 5) return null;
    return { action: r.action, session: r.session, args: r.args, requestId: typeof r.requestId === "string" && /^[0-9a-f-]{36}$/.test(r.requestId) ? r.requestId : "" };
  } catch { return null; }
}

function view(h: Host, reading: Reading, email: string): Workspace {
  const me = rules.memberOf(reading.book, email);
  if (!me) throw new rules.RuleError("NO_ACCESS");
  const v = rules.viewFor(reading.book, me, new Date());
  if (h.demo) for (const x of [...v.employees, ...v.tasks]) x.demo = /^demo-/i.test(x.id);
  return { ...v, sync: syncInfo(h, reading, me.access === "admin") };
}

export function* handle(h: Host, r: Request | null): Step<Result> {
  let email: string | null = null;
  try {
    if (!r) return { ok: false, error: "That request wasn't understood." };
    const missing = setupProblems(h);
    if (missing.length) return { ok: false, error: `Setup isn't finished on the backend: ${missing.join("; ")}.` };
    if (r.action === "signIn") {
      email = yield* verify(h, r.args[0]);
      // Someone who isn't on the list never gets a session.
      if (!rules.memberOf((yield* current(h)).book, email)) throw new rules.RuleError("NO_ACCESS");
      return { ok: true, data: { session: seal(h, email) } };
    }
    const s = unseal(h, r.session);
    if (r.action === "signOut") { if (s) h.end(s.id, s.exp); return { ok: true, data: null }; }
    if (!s) return { ok: false, error: "Your session has ended. Sign in again.", code: "signed-out" };
    email = s.email;
    const { perMinute } = config(h);
    spend(h, "all", email, perMinute, 60);
    if (needsTurn(r)) spend(h, "save", email, Math.floor(perMinute / 3), 60);
    const rule = SAVES.get(r.action);
    if (rule) return { ok: true, data: view(h, yield* change(h, email, (c) => rule(c, r.args), r.requestId), email) };
    if (r.action === "loadWorkspace") return { ok: true, data: view(h, yield* current(h), email) };
    if (r.action === "approveTabs") return { ok: true, data: view(h, yield* setUpTabs(h, email), email) };
    if (r.action === "loadActivity") {
      const { book } = yield* current(h), me = rules.memberOf(book, email);
      if (!me) throw new rules.RuleError("NO_ACCESS");
      return { ok: true, data: rules.activityFor(book, me, String(r.args[0])) };
    }
    return { ok: false, error: "That request wasn't understood." };
  } catch (e) {
    if (e instanceof rules.ConflictError) return { ok: false, error: e.message, code: "conflict", clashes: e.clashes, current: e.current };
    if (e instanceof rules.RuleError && e.message === "NO_ACCESS") return { ok: false, error: "Your account doesn't have access.", code: "no-access" };
    if (e instanceof SlowDown) return { ok: false, error: e.message, code: "slow-down" };
    if (e instanceof rules.RuleError) return { ok: false, error: e.message };
    // Access can't be looked up when the sheet can't be read, so only the first manager gets the details.
    if (e instanceof SheetError) return { ok: false, code: "sheet", error: email === config(h).managerEmail || !email ? e.message : e.unsure ? "The spreadsheet couldn't be reached. Try again." : "The spreadsheet can't be used right now. Ask your manager to check it." };
    console.error("Request failed:", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
