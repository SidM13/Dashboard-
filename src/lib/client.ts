/** The only place the screens read or save data. Every call goes to the backend, which checks who is asking. */
import type { Answers, Code, Result, Workspace as Loaded } from "../../backend/core/api";

export type Workspace = Loaded;
/** Public addresses, fixed when the site is built. Neither is a secret. */
export const SITE = { api: process.env.NEXT_PUBLIC_API_URL ?? "", clientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "", base: process.env.NEXT_PUBLIC_BASE_PATH ?? "", standIn: process.env.NEXT_PUBLIC_GOOGLE_STAND_IN ?? "", /** The public demo: sample data in the visitor's own browser, with no backend. */ demo: process.env.NEXT_PUBLIC_DEMO === "yes" };

// The signed session stays in this browser until it runs out or the person signs out. The backend checks it on every request.
export const SESSION = "nex3-session";
export const session = {
  get: () => { try { return localStorage.getItem(SESSION) ?? ""; } catch { return ""; } },
  set: (v: string) => localStorage.setItem(SESSION, v),
  clear: () => { try { localStorage.removeItem(SESSION); } catch { /* storage is off, so nothing was kept */ } },
  /** Whose session it is, for showing on screen only. */
  email: () => { try { return String((JSON.parse(decodeURIComponent(session.get().split(/\.(?=[^.]*$)/)[0])) as { email?: string }).email ?? ""); } catch { return ""; } },
};
/** One-time notes from one page to the next, such as why someone was signed out. Kept out of the address. */
export const notes = {
  get: (k: "refused" | "ended") => { try { return sessionStorage.getItem(`nex3-${k}`) ?? ""; } catch { return ""; } },
  set: (k: "refused" | "ended", v: string) => { try { if (v) sessionStorage.setItem(`nex3-${k}`, v); else sessionStorage.removeItem(`nex3-${k}`); } catch { /* the page shows its general message instead */ } },
};
/** A full page load clears everything held in memory. */
export const leave = (path: string) => location.replace(`${SITE.base}${path}`);

/** Ends the session on this device at once, and on the backend too so a copy of it stops working. */
export function signOut() {
  const body = JSON.stringify({ action: "signOut", session: session.get(), args: [], requestId: "" });
  session.clear(); notes.set("ended", "");
  // `keepalive` lets the request finish while the page changes.
  if (!SITE.demo) void fetch(SITE.api, { method: "POST", body, headers: { "content-type": "text/plain;charset=utf-8" }, credentials: "omit", keepalive: true }).catch(() => {});
  leave("/login/");
}
export function refused(email: string) { session.clear(); notes.set("refused", email); leave("/no-access/"); }

export class Refused extends Error {
  constructor(message: string, readonly code?: Code, readonly clashes: { field: string; mine: string; theirs: string }[] = [], readonly current: Record<string, unknown> = {}) { super(message); }
}
const OFFLINE = "Can't reach the server. Check your connection and try again.";

export async function ask<K extends keyof Answers>(action: K, ...args: unknown[]): Promise<Answers[K]> {
  // Plain text keeps this a simple request, which is the only kind Apps Script accepts from another site.
  const body = JSON.stringify({ action, session: session.get(), args, requestId: crypto.randomUUID() });
  const post = async () => process.env.NEXT_PUBLIC_DEMO === "yes" ? (await (await import("@/demo/backend")).answer(body)) as Result<Answers[K]> : (await fetch(SITE.api, { method: "POST", body, headers: { "content-type": "text/plain;charset=utf-8" }, cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(60_000) })).json() as Promise<Result<Answers[K]>>;
  let r: Result<Answers[K]>;
  // Trying again is safe: the backend recognises a request it has already saved by its ID.
  try { r = await post().catch(post); } catch { throw new Refused(OFFLINE); }
  if (!r || typeof r !== "object") throw new Refused(OFFLINE);
  if (!r.ok) throw new Refused(r.error, r.code, r.clashes, r.current);
  return r.data;
}
/** One person's history, or everyone's when no one is named. */
export const loadActivity = (employeeId: string) => ask("loadActivity", employeeId);
