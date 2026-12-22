/**
 * The public demo: the real backend code, running in the visitor's browser on made-up people and tasks.
 * Changes are kept in that browser only. Nothing here is private, so the signature below only has to be repeatable, not secure.
 * The live site is built without this file.
 */
import { handle, parseRequest } from "../../backend/core/api";
import { TABS } from "../../backend/core/book";
import { runAsync, type Call, type Host, type Reply } from "../../backend/core/host";
import { sampleBook } from "./sample";
import { about, read, save, type Book } from "./sheet";

const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
// A new month starts with fresh sample data, so the demo always has current work.
const KEY = `nex3-demo-${today.slice(0, 7)}`;
let memory: Book | null = null;
function open(): Book {
  try { const b = JSON.parse(localStorage.getItem(KEY) ?? "null") as Book | null; if (Array.isArray(b?.tabs)) return b; } catch { /* start again below */ }
  return memory ?? (memory = sampleBook(today));
}
function keep(b: Book) { memory = b; try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* kept until the page closes */ } }
export function startAgain() { memory = null; localStorage.removeItem(KEY); }

function sign(text: string) {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 0x01000193); b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
const SETTINGS: Record<string, string> = { GOOGLE_CLIENT_ID: "demo", GOOGLE_SHEET_URL: "https://docs.google.com/spreadsheets/d/demo-spreadsheet/edit#gid=355974980", MANAGER_EMAIL: "arjun@demo.test", MANAGER_NAME: "Arjun Mehta", SESSION_SECRET: "the demo has nothing to keep secret", REQUESTS_PER_MINUTE: "5000" };
const seen = new Map<string, string>(), ended = new Set<string>();
const host: Host = {
  setting: (k) => SETTINGS[k] ?? "", sign, uuid: () => crypto.randomUUID(), account: () => "the demo", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, demo: true,
  recall: (k) => seen.get(k) ?? null, remember: (k, v) => { seen.set(k, v); }, ended: (id) => ended.has(id), end: (id) => { ended.add(id); },
};
const ok = (body: unknown): Reply => ({ status: 200, text: JSON.stringify(body) }), bad: Reply = { status: 400, text: "{}" };
function send(c: Call): Reply {
  if (c.url.endsWith("/tokeninfo")) return { status: 200, text: atob(new URLSearchParams(c.body).get("id_token")!.split(".")[1]) };
  const book = open();
  if (c.method === "GET") return ok(about(book));
  if (c.url.includes(":getByDataFilter")) { const r = read(book, c.body!); return r ? ok(r) : bad; }
  const tabs = save(book, c.body!);
  if (!tabs) return bad;
  keep({ ...book, tabs });
  return ok({});
}
let queue: Promise<unknown> = Promise.resolve();
/** Takes the same request the live backend takes, and gives the same answer. One at a time. */
export function answer(body: string): Promise<unknown> {
  const turn = queue.then(() => runAsync(handle(host, parseRequest(body)), (c) => Promise.resolve(send(c))));
  queue = turn.catch(() => {});
  return turn;
}

/** The sample accounts someone can look around as. */
export const people = () => (open().tabs.find((t) => t.title === TABS.employees.title)?.rows.slice(1) ?? []).filter((r) => r[5] && r[6] !== "None" && r[7] === "Yes").map((r) => ({ name: String(r[1]), title: String(r[2]), email: String(r[5]), access: String(r[6]) }));
/** Stands in for Google's sign-in, for sample accounts only. */
export function credentialFor(email: string) {
  const at = Math.floor(Date.now() / 1000), claims = { jti: crypto.randomUUID(), iss: "https://accounts.google.com", aud: "demo", iat: at, exp: at + 3600, email, email_verified: true };
  return `demo-sign-in-value.${btoa(JSON.stringify(claims)).replace(/=+$/, "")}.x`;
}
