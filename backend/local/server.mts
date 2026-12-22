/** The backend for this computer only: the same code as the live one, using a service account key. Settings come from .env.local. */
import { createHmac, createSign, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import { BUSY, handle, needsTurn, parseRequest, type Result } from "../core/api";
import { SheetError } from "../core/book";
import { setupProblems } from "../core/config";
import { runAsync, type Call, type Host, type Reply } from "../core/host";

const env = (k: string) => process.env[k]?.trim() ?? "";
/** A local stand-in for Google, used by the demo and the tests. It can only ever be an address on this computer. */
const standIn = env("GOOGLE_STAND_IN");
if (standIn && !/^http:\/\/127\.0\.0\.1:\d+$/.test(standIn)) throw new Error("GOOGLE_STAND_IN must be an address on this computer, such as http://127.0.0.1:54330");
const port = Number(env("BACKEND_PORT") || 8787), origin = new URL(env("APP_URL") || "http://localhost:3000").origin;

function key(): { client_email: string; private_key: string } {
  const raw = env("GOOGLE_SERVICE_ACCOUNT");
  if (!raw || (!raw.startsWith("{") && !existsSync(raw))) throw new SheetError("The Google key file wasn't found. Check GOOGLE_SERVICE_ACCOUNT in .env.local.");
  let k: { client_email?: string; private_key?: string };
  try { k = JSON.parse(raw.startsWith("{") ? raw : readFileSync(raw, "utf8")); } catch { throw new SheetError("The Google key file couldn't be read. Download a new key."); }
  if (!k.client_email || !k.private_key) throw new SheetError("The Google key file isn't a service account key.");
  return { client_email: k.client_email, private_key: k.private_key };
}
const real = (url: string) => (standIn ? url.replace(/^https:\/\/(sheets|oauth2)\.googleapis\.com/, standIn) : url);
const post = async (c: Call, token?: string): Promise<Reply> => {
  const r = await fetch(real(c.url), { method: c.method, body: c.body, signal: AbortSignal.timeout(20_000), headers: { ...(c.type && { "content-type": c.type }), ...(token && { authorization: `Bearer ${token}` }) } });
  return { status: r.status, text: await r.text() };
};
let token = { value: "", until: 0 };
async function accessToken() {
  if (token.until > Date.now()) return token.value;
  const k = key(), url = "https://oauth2.googleapis.com/token", now = Math.floor(Date.now() / 1000), part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: k.client_email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: url, iat: now, exp: now + 3600 })}`;
  let signature: string;
  try { signature = createSign("RSA-SHA256").update(body).sign(k.private_key, "base64url"); } catch { throw new SheetError("The Google key file is damaged. Download a new key."); }
  const r = await post({ url, method: "POST", type: "application/x-www-form-urlencoded", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${signature}` }).toString() }).catch(() => { throw new SheetError("Google Sheets couldn't be reached. Check the internet connection and try again."); });
  if (r.status !== 200) { console.error("Google key refused:", r.status); throw new SheetError("Google rejected the app's key. It may have been deleted; create a new one."); }
  const j = JSON.parse(r.text) as { access_token: string; expires_in: number };
  token = { value: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
  return token.value;
}
const send = async (c: Call) => { const r = await post(c, c.google ? await accessToken() : undefined); if (c.google && r.status === 401) token.until = 0; return r; };

/** Forgotten when this program stops, unlike the live backend, which keeps sign-outs until the session would have ended. */
const memory = new Map<string, { value: string; until: number }>(), ended = new Set<string>();
export const host: Host = {
  recall: (k) => { const m = memory.get(k); return m && m.until > Date.now() ? m.value : null; },
  remember: (k, value, seconds) => { for (const [x, m] of memory) if (m.until <= Date.now()) memory.delete(x); memory.set(k, { value, until: Date.now() + seconds * 1000 }); },
  ended: (id) => ended.has(id), end: (id) => { ended.add(id); },
  setting: env, sign: (text, secret) => createHmac("sha256", secret).update(text).digest("base64url"), uuid: randomUUID, demo: !!standIn, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  account: () => { try { return key().client_email; } catch { return "the service account"; } },
};

let queue: Promise<unknown> = Promise.resolve();
http.createServer(async (req, res) => {
  const reply = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": origin, vary: "origin", "cache-control": "no-store", "x-content-type-options": "nosniff" }); res.end(JSON.stringify(body)); };
  if (req.method === "GET") return reply(200, { ok: true, data: "The Command Center backend is running." });
  if (req.method !== "POST" || (req.headers.origin && req.headers.origin !== origin)) return reply(403, { ok: false, error: "Not allowed." });
  let text = "";
  for await (const part of req) { text += part; if (text.length > 400_000) return req.socket.destroy(); }
  const r = parseRequest(text), work = () => runAsync(handle(host, r), send);
  let answer: Result = BUSY;
  if (r && needsTurn(r)) { const mine = queue.then(work, work); queue = mine.catch(() => {}); answer = await mine; } else answer = await work();
  reply(200, answer);
}).listen(port, "127.0.0.1", () => {
  const missing = setupProblems(host);
  console.log(`Backend on http://127.0.0.1:${port}${standIn ? " (sample data)" : ""}${missing.length ? `. Still to do in .env.local: ${missing.join("; ")}` : ""}`);
});
