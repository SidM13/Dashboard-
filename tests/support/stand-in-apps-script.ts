/**
 * Runs the finished Code.gs the way Google does, for the browser tests: only POST and GET, no answer to a browser's
 * permission check (OPTIONS), no view of the caller's address, and every answer handed over by a redirect to another address.
 */
import { spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import vm from "node:vm";

const env = process.env, port = Number(env.BACKEND_PORT), standIn = env.GOOGLE_STAND_IN!;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(standIn)) throw new Error("GOOGLE_STAND_IN must be an address on this computer");
const props: Record<string, string> = Object.fromEntries(["GOOGLE_CLIENT_ID", "GOOGLE_SHEET_URL", "MANAGER_EMAIL", "MANAGER_NAME", "SESSION_SECRET", "REQUESTS_PER_MINUTE"].map((k) => [k, env[k] ?? ""]));
props.LIVE_SHEET_APPROVED = "yes"; // the sample spreadsheet's name has no "copy" in it
const cache = new Map<string, { v: string; until: number }>();
const context = vm.createContext({
  console,
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; }, getProperties: () => ({ ...props }), deleteProperty: (k: string) => { delete props[k]; } }) },
  CacheService: { getScriptCache: () => ({ get: (k: string) => { const c = cache.get(k); return c && c.until > Date.now() ? c.v : null; }, put: (k: string, v: string, s: number) => { cache.set(k, { v, until: Date.now() + s * 1000 }); } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ScriptApp: { getOAuthToken: () => "stand-in-token" }, Session: { getScriptTimeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone },
  UrlFetchApp: { fetch: (url: string, o: { method: string; payload?: string; contentType?: string; headers?: { Authorization: string } }) => {
    const to = url.replace(/^https:\/\/(sheets|oauth2)\.googleapis\.com/, standIn), args = ["-sS", "-g", "-X", o.method.toUpperCase(), "-w", "\n%{http_code}", ...(o.headers ? ["-H", `Authorization: ${o.headers.Authorization}`] : []), ...(o.payload === undefined ? [] : ["-H", `Content-Type: ${o.contentType}`, "--data-binary", "@-"]), to];
    const r = spawnSync("curl", args, { input: o.payload ?? "", encoding: "utf8", maxBuffer: 5e7 }), cut = r.stdout.lastIndexOf("\n");
    if (r.status) throw new Error("Address unavailable");
    return { getResponseCode: () => Number(r.stdout.slice(cut + 1)), getContentText: () => r.stdout.slice(0, cut) };
  } },
  Utilities: { getUuid: randomUUID, computeHmacSha256Signature: (t: string, k: string) => [...createHmac("sha256", k).update(t).digest()], base64EncodeWebSafe: (b: number[]) => Buffer.from(b).toString("base64").replaceAll("+", "-").replaceAll("/", "_") },
  ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s: string) => ({ setMimeType: () => s }) },
}) as Record<string, (e?: unknown) => string>;
vm.runInContext(readFileSync("dist-backend/Code.gs", "utf8"), context);

const answers = new Map<string, string>(), any = { "access-control-allow-origin": "*" };
http.createServer((req, res) => { // script.googleusercontent.com
  const id = req.url!.slice(1), a = answers.get(id);
  answers.delete(id);
  if (req.method !== "GET" || a === undefined) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { ...any, "content-type": "application/json" }); res.end(a);
}).listen(port + 100, "127.0.0.1");
http.createServer(async (req, res) => { // script.google.com
  let contents = ""; for await (const c of req) contents += c;
  if (req.method !== "POST" && req.method !== "GET") { res.writeHead(405); return res.end(); }
  const id = randomUUID();
  answers.set(id, req.method === "POST" ? context.doPost({ postData: { contents } }) : context.doGet());
  res.writeHead(302, { ...any, location: `http://127.0.0.1:${port + 100}/${id}` }); res.end();
}).listen(port, "127.0.0.1");
