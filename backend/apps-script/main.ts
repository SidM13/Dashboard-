/** The live backend. `npm run build:backend` bundles this into one file to paste into Google Apps Script. */
import { BUSY, handle, needsTurn, parseRequest, type Result } from "../core/api";
import { setupProblems } from "../core/config";
import { runSync, type Call, type Host, type Reply } from "../core/host";
import { current } from "../core/service";

interface Properties { getProperty(k: string): string | null; setProperty(k: string, v: string): void; getProperties(): Record<string, string>; deleteProperty(k: string): void }
declare const PropertiesService: { getScriptProperties(): Properties };
declare const CacheService: { getScriptCache(): { get(k: string): string | null; put(k: string, v: string, seconds: number): void } };
declare const LockService: { getScriptLock(): { tryLock(ms: number): boolean; releaseLock(): void } };
declare const UrlFetchApp: { fetch(url: string, o: object): { getResponseCode(): number; getContentText(): string } };
declare const ScriptApp: { getOAuthToken(): string };
declare const Session: { getScriptTimeZone(): string };
declare const Utilities: { getUuid(): string; computeHmacSha256Signature(text: string, key: string): number[]; base64EncodeWebSafe(b: number[]): string };
declare const ContentService: { createTextOutput(s: string): { setMimeType(t: unknown): unknown }; MimeType: { JSON: unknown } };

const send = (c: Call): Reply => {
  const r = UrlFetchApp.fetch(c.url, { method: c.method.toLowerCase(), muteHttpExceptions: true, ...(c.body !== undefined && { payload: c.body, contentType: c.type }), ...(c.google && { headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` } }) });
  return { status: r.getResponseCode(), text: r.getContentText() };
};
function host(): Host {
  const p = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  return {
    setting: (k) => (p.getProperty(k) ?? "").trim(), uuid: () => Utilities.getUuid(), demo: false, timeZone: Session.getScriptTimeZone(),
    sign: (text, secret) => Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret)).replace(/=+$/, ""),
    recall: (k) => cache.get(k), remember: (k, v, seconds) => cache.put(k, v, seconds),
    ended: (id) => p.getProperty(`ended.${id}`) !== null,
    end: (id, until) => {
      // Sessions that have run out by themselves no longer need remembering.
      for (const [k, v] of Object.entries(p.getProperties())) if (k.startsWith("ended.") && Number(v) < Date.now() / 1000) p.deleteProperty(k);
      p.setProperty(`ended.${id}`, String(until));
    },
    account: () => "the Google account that runs this script",
  };
}
const json = (o: unknown) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

export function doPost(e?: { postData?: { contents?: string } }) {
  const r = parseRequest(e?.postData?.contents), work = (): Result => runSync(handle(host(), r), send);
  if (!r || !needsTurn(r)) return json(work());
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25_000)) return json(BUSY);
  try { return json(work()); } finally { lock.releaseLock(); }
}
export const doGet = () => json({ ok: true, data: "The Command Center backend is running." });

/** Run this once from the Apps Script editor. It makes the session secret, asks for permission, and checks the spreadsheet opens. It changes nothing in the spreadsheet. */
export function setup() {
  const p = PropertiesService.getScriptProperties(), h = host();
  if (h.setting("SESSION_SECRET").length < 32) p.setProperty("SESSION_SECRET", h.sign(Utilities.getUuid(), Utilities.getUuid()) + h.sign(Utilities.getUuid(), Utilities.getUuid()));
  const missing = setupProblems(h);
  if (missing.length) { console.log(`Still to do in Project Settings > Script Properties: ${missing.join("; ")}`); return; }
  const { book } = runSync(current(h), send);
  console.log(`Ready. "${book.title}" opened: ${book.mains.length} task tabs, ${book.tasks.length} tasks. ${book.missing.length ? "The app's extra tabs still need approval in Settings." : "The app's extra tabs are in place."}`);
}
