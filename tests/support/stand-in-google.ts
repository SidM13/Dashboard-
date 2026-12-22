/**
 * A stand-in for Google on this computer: sign-in, access tokens and the parts of the Sheets API the app uses.
 * The demo and the tests run against it, so they can never reach a real account or spreadsheet.
 */
import { createVerify } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { TABS } from "../../backend/core/book";
import { sampleBook } from "../../src/demo/sample";
import { about, read, save, type Book } from "../../src/demo/sheet";

interface Doc extends Book { shared?: "none" | "read" | "write"; /** Loses the connection on the next save: before it is stored, or after. */ drop?: "before" | "after"; reads?: number; writes?: number }
const DIR = process.env.DEMO_DIR, FILE = DIR && path.join(DIR, "google.json"), DEMO = "demo-spreadsheet";
const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const docs = new Map<string, Doc>(FILE && existsSync(FILE) ? Object.entries(JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Doc>) : [[DEMO, sampleBook(today)]]);
const keep = () => { if (!FILE) return; mkdirSync(DIR!, { recursive: true }); writeFileSync(`${FILE}.new`, JSON.stringify(Object.fromEntries(docs))); renameSync(`${FILE}.new`, FILE); };
keep();
/** Answers like Google's sign-in script, but lists sample accounts instead. Tests can sign in as anyone. */
const signInScript = (people: { name: string; email: string; access: string }[]) => `(() => {
  let o; const people = ${JSON.stringify(people).replaceAll("<", "\\u003c")};
  const enter = (email) => { const now = Math.floor(Date.now() / 1000), iat = email.startsWith("old") ? now - 900 : now;
    const c = { jti: crypto.randomUUID(), iss: "https://accounts.google.com", aud: email.startsWith("wrongapp") ? "another-app" : o.client_id, iat, exp: iat + 3600, email, email_verified: !email.startsWith("unverified") };
    o.callback({ credential: "x." + btoa(JSON.stringify(c)).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "") + ".x" }); };
  window.standInSignIn = enter;
  window.google = { accounts: { id: { initialize: (x) => { o = x; }, disableAutoSelect() {}, renderButton(el) {
    const h = Object.assign(document.createElement("h2"), { textContent: "Choose a sample account", className: "font-medium" }); el.append(h);
    for (const p of people) { const b = Object.assign(document.createElement("button"), { type: "button", className: "mt-1 flex w-full justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-sunken", onclick: () => enter(p.email) }); b.append(p.name, Object.assign(document.createElement("span"), { textContent: p.access, className: "text-sm text-muted" })); el.append(b); }
  } } } };
})();`;

http.createServer(async (req, res) => {
  const send = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const deny = (code: number, status: string) => send(code, { error: { code, status, message: status } });
  const url = new URL(req.url!, "http://x");
  let raw = ""; for await (const c of req) raw += c;
  if (url.pathname === "/health") return send(200, "ok");
  if (url.pathname.startsWith("/test/") && !DIR) { // a test acting as a person using the spreadsheet
    const id = url.pathname.slice(6);
    if (req.method === "PUT") docs.set(id, JSON.parse(raw) as Doc);
    return send(200, docs.get(id));
  }
  if (url.pathname === "/gsi/client") {
    const people = docs.get(DEMO)?.tabs.find((t) => t.title === TABS.employees.title)?.rows.slice(1).filter((r) => r[5] && r[6] !== "None" && r[7] === "Yes") ?? [];
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
    return res.end(signInScript(people.map((r) => ({ name: String(r[1]), email: String(r[5]), access: String(r[6]) }))));
  }
  if (url.pathname === "/tokeninfo") {
    try { return send(200, Object.fromEntries(Object.entries(JSON.parse(Buffer.from((new URLSearchParams(raw).get("id_token") ?? "").split(".")[1], "base64url").toString()) as object).map(([k, v]) => [k, String(v)]))); } catch { return send(400, { error: "invalid_token" }); }
  }
  if (url.pathname === "/token") {
    const p = new URLSearchParams(raw);
    const [h, c, s] = (p.get("assertion") ?? "").split(".");
    return createVerify("RSA-SHA256").update(`${h}.${c}`).verify(process.env.STAND_IN_PUBLIC_KEY!, s ?? "", "base64url") ? send(200, { access_token: "stand-in-token", expires_in: 3600 }) : send(400, { error: "invalid_grant" });
  }
  if (req.headers.authorization !== "Bearer stand-in-token") return deny(401, "UNAUTHENTICATED");
  const m = /^\/v4\/spreadsheets\/([\w-]+)(:batchUpdate|:getByDataFilter)?$/.exec(url.pathname), doc = m && docs.get(m[1]);
  if (!m || !doc) return deny(404, "NOT_FOUND");
  const saving = m[2] === ":batchUpdate";
  if (doc.shared === "none" || (saving && doc.shared === "read")) return deny(403, "PERMISSION_DENIED");
  if (!saving) {
    doc.reads = (doc.reads ?? 0) + 1;
    if (!m[2]) return send(200, about(doc));
    const found = read(doc, raw);
    return found ? send(200, found) : deny(400, "INVALID_ARGUMENT");
  }
  const drop = doc.drop;
  delete doc.drop;
  if (drop === "before") return req.socket.destroy();
  const next = save(doc, raw);
  if (!next) return deny(400, "INVALID_ARGUMENT");
  doc.tabs = next; doc.writes = (doc.writes ?? 0) + 1;
  keep();
  if (drop === "after") return req.socket.destroy();
  return send(200, {});
}).listen(Number(process.env.STAND_IN_PORT ?? 54330), "127.0.0.1");
