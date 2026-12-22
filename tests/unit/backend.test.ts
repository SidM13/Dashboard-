import { spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TABS } from "../../backend/core/book";
import { setupProblems } from "../../backend/core/config";
import type { Call, Host, Reply } from "../../backend/core/host";
import { seal, unseal } from "../../backend/core/session";
import { sampleBook, type Tab } from "../../src/demo/sample";

const SECRET = "s".repeat(32), COPY = "https://docs.google.com/spreadsheets/d/some-copy-123/edit#gid=355974980";
const settings: Record<string, string> = {};
beforeEach(() => { for (const k of Object.keys(settings)) delete settings[k]; Object.assign(settings, { GOOGLE_CLIENT_ID: "app", SESSION_SECRET: SECRET, MANAGER_EMAIL: "arjun@demo.test", MANAGER_NAME: "Arjun Mehta", GOOGLE_SHEET_URL: COPY }); });
const memory = new Map<string, string>(), ended = new Set<string>();
const host: Host = { recall: (k) => memory.get(k) ?? null, remember: (k, v) => { memory.set(k, v); }, ended: (id) => ended.has(id), end: (id) => { ended.add(id); }, setting: (k) => settings[k] ?? "", sign: (t, s) => createHmac("sha256", s).update(t).digest("base64url"), uuid: randomUUID, account: () => "x", timeZone: "UTC", demo: false };

describe("sessions", () => {
  it("are read back only when untouched and current", () => {
    const s = seal(host, "a.b@b.co"), dot = s.lastIndexOf("."), body = s.slice(0, dot), mac = s.slice(dot + 1), forged = encodeURIComponent(JSON.stringify({ email: "boss@b.co", exp: 9e9 }));
    expect(unseal(host, s)).toMatchObject({ email: "a.b@b.co" });
    for (const bad of [`${forged}.${mac}`, body, `${body}.`, `${s}A`, s.slice(0, -1), "", ".", undefined, null, {}, 5]) expect(unseal(host, bad)).toBeNull();
    expect(unseal(host, seal(host, "a@b.co", -1))).toBeNull(); settings.SESSION_SECRET = "t".repeat(32); expect(unseal(host, s)).toBeNull();
  });
  it("last 12 hours unless set, and stop working once signed out", () => {
    const hours = () => Math.round((unseal(host, seal(host, "a@b.co"))!.exp - Date.now() / 1000) / 3600); expect(hours()).toBe(12);
    settings.SESSION_HOURS = "24"; expect(hours()).toBe(24); for (const bad of ["0", "9999", "x"]) { settings.SESSION_HOURS = bad; expect(hours()).toBe(12); }
    const a = seal(host, "a@b.co"), b = seal(host, "a@b.co"); host.end(unseal(host, a)!.id, 0); expect(unseal(host, a)).toBeNull(); expect(unseal(host, b)).not.toBeNull();
  });
  it("need a real secret", () => { settings.SESSION_SECRET = ""; expect(() => seal(host, "a@b.co")).toThrow(); expect(unseal(host, "a.b")).toBeNull(); });
});
it("setup lists what is blank, by name only", () => { expect(setupProblems(host)).toEqual([]); settings.GOOGLE_SHEET_URL = "nope"; settings.SESSION_SECRET = "ssss"; expect(setupProblems(host).join()).toMatch(/GOOGLE_SHEET_URL.*SESSION_SECRET/); expect(setupProblems(host).join()).not.toMatch(/nope|ssss/); });

/** Runs the finished Apps Script file as it is pasted into Google, with only the features Apps Script has. */
describe("the built Apps Script file", () => {
  let code = "";
  beforeAll(() => { const r = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/build-backend.mts"], { encoding: "utf8" }); expect(r.stderr).toBe(""); code = readFileSync("dist-backend/Code.gs", "utf8"); });
  const now = () => Math.floor(Date.now() / 1000);
  function script(o: { title?: string; tabs?: Tab[]; lock?: boolean; claims?: object } = {}) {
    const today = new Date().toISOString().slice(0, 10), tabs = structuredClone(o.tabs ?? sampleBook(today).tabs), calls: string[] = [], logs: string[] = [], cache = new Map<string, string>();
    let held = 0;
    const answer = (c: Call): Reply => {
      const json = (x: unknown, status = 200) => ({ status, text: JSON.stringify(x) });
      if (c.url.endsWith("/tokeninfo")) return o.claims ? json(o.claims) : json({ error: "invalid_token" }, 400);
      if (c.url.includes(":getByDataFilter")) { const ids = (JSON.parse(c.body!) as { dataFilters: { gridRange: { sheetId: number } }[] }).dataFilters.map((f) => f.gridRange.sheetId); return json({ sheets: tabs.filter((t) => ids.includes(t.sheetId)).map((t) => ({ properties: { sheetId: t.sheetId }, data: [{ rowData: t.rows.map((r) => ({ values: r.map((v) => (typeof v === "number" ? { formattedValue: new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10), effectiveValue: { numberValue: v } } : { formattedValue: v ?? "" })) })) }] })) }); }
      if (c.url.includes(":batchUpdate")) {
        expect(held).toBe(1);
        for (const q of (JSON.parse(c.body!) as { requests: { appendCells?: { sheetId: number; rows: { values: { userEnteredValue?: { stringValue?: string; numberValue?: number } }[] }[] } }[] }).requests) if (q.appendCells) tabs.find((t) => t.sheetId === q.appendCells!.sheetId)!.rows.push(...q.appendCells.rows.map((r) => r.values.map((v) => v.userEnteredValue?.stringValue ?? v.userEnteredValue?.numberValue ?? null)));
        return json({});
      }
      return json({ properties: { title: o.title ?? "My copy" }, sheets: tabs.map((t) => ({ properties: { sheetId: t.sheetId, title: t.title, gridProperties: { columnCount: 26 } }, ...(t.locked && { protectedRanges: [{ range: { sheetId: t.sheetId } }] }) })) });
    };
    const context = vm.createContext({ Date,
      console: { log: (...a: unknown[]) => logs.push(a.join(" ")), error: (...a: unknown[]) => logs.push(a.join(" ")) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => settings[k] ?? null, setProperty: (k: string, v: string) => { settings[k] = v; }, getProperties: () => ({ ...settings }), deleteProperty: (k: string) => { delete settings[k]; } }) },
      CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string, seconds: number) => { expect(k.length).toBeLessThan(250); expect(seconds).toBeLessThanOrEqual(21_600); cache.set(k, v); } }) },
      LockService: { getScriptLock: () => ({ tryLock: () => { if (o.lock === false) return false; held++; return true; }, releaseLock: () => { held--; } }) },
      UrlFetchApp: { fetch: (url: string, x: { method: string; payload?: string; headers?: { Authorization: string } }) => { calls.push(url); expect(url.length).toBeLessThan(2000); expect(!!x.headers?.Authorization).toBe(url.startsWith("https://sheets.")); const r = answer({ url, method: "POST", body: x.payload }); return { getResponseCode: () => r.status, getContentText: () => r.text }; } },
      ScriptApp: { getOAuthToken: () => "token" }, Session: { getScriptTimeZone: () => "UTC" },
      Utilities: { getUuid: randomUUID, computeHmacSha256Signature: (t: string, k: string) => [...createHmac("sha256", k).update(t).digest()].map((b) => (b > 127 ? b - 256 : b)), base64EncodeWebSafe: (b: number[]) => Buffer.from(b.map((x) => x & 255)).toString("base64").replaceAll("+", "-").replaceAll("/", "_") },
      ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s: string) => ({ setMimeType: () => s }) },
    });
    // Newer features that Apps Script may not have.
    vm.runInContext("delete String.prototype.replaceAll; delete Array.prototype.at; delete String.prototype.at; delete Object.hasOwn; delete Object.groupBy; delete Array.prototype.findLast; delete Array.prototype.toSorted;", context);
    vm.runInContext(code, context);
    const call = (name: string, arg?: unknown) => (context as Record<string, (a?: unknown) => string>)[name](arg);
    const ask = (action: string, args: unknown[] = [], session = seal(host, "arjun@demo.test"), requestId = "") => JSON.parse(call("doPost", { postData: { contents: JSON.stringify({ action, args, session, requestId }) } })) as { ok: boolean; error?: string; code?: string; data: { session: string; tasks: { title: string; assigneeId: string }[]; employees: { id: string; name: string }[]; sync: { state: string } } };
    return { ask, call, calls, logs, tabs, held: () => held };
  }
  const claims = (o: object = {}) => ({ iss: "https://accounts.google.com", aud: "app", iat: String(now()), exp: String(now() + 3600), email: "Arjun@demo.test", email_verified: "true", ...o }), credential = "a".repeat(30);
  const NEW = { title: "From Apps Script", category: "Data", assigneeId: "demo-noah", priority: "High", status: "Not Started", dueDate: new Date().toISOString().slice(0, 10), notes: "", deliveryLink: "" };

  it("signs in, reads and saves", () => {
    const s = script({ claims: claims() }), { session } = s.ask("signIn", [credential], "").data;
    const seen = s.ask("loadWorkspace", [], session); expect(seen.ok).toBe(true); expect(seen.data.sync.state).toBe("connected"); expect(seen.data.employees.length).toBeGreaterThan(3);
    const id = randomUUID(), saved = s.ask("createTask", [NEW], session, id); expect(saved.data.tasks.filter((t) => t.title === NEW.title)).toHaveLength(1);
    expect(s.ask("createTask", [NEW], session, id).data.tasks.filter((t) => t.title === NEW.title)).toHaveLength(1); // a repeated request
    expect(s.tabs.find((t) => t.title === TABS.activity.title)!.rows.filter((r) => r[0] === id)).toHaveLength(1); expect(s.held()).toBe(0);
  });
  it.each([["another app", { aud: "other" }], ["an unverified email", { email_verified: "false" }], ["an old sign-in", { iat: "1" }], ["an ended sign-in", { exp: "1" }], ["another issuer", { iss: "https://evil.example" }], ["no email", { email: "" }]])("refuses %s", (_, o) => expect(script({ claims: claims(o) }).ask("signIn", [credential], "").ok).toBe(false));
  it("refuses what isn't a sign-in, a session or a request", () => {
    const s = script(); for (const x of [credential, "", null, "a b", { a: 1 }]) expect(s.ask("signIn", [x], "").ok).toBe(false);
    for (const x of ["", "a.b"]) expect(s.ask("loadWorkspace", [], x).code).toBe("signed-out"); expect(s.ask("loadWorkspace", [], seal(host, "stranger@demo.test")).code).toBe("no-access");
    for (const contents of ["", "{", "null", "[]", '{"action":"loadWorkspace"}', "x".repeat(400_000)]) expect(JSON.parse(s.call("doPost", { postData: { contents } }))).toMatchObject({ ok: false }); expect(JSON.parse(s.call("doPost"))).toMatchObject({ ok: false });
  });
  it("gives a session only to people on the list, once per Google sign-in", () => {
    const s = script({ claims: claims({ email: "stranger@demo.test" }) }), x = s.ask("signIn", [credential], ""); expect(x).toMatchObject({ ok: false, code: "no-access" }); expect(JSON.stringify(x)).not.toMatch(/session|demo-|Okafor/);
    const m = script({ claims: claims() }); expect(m.ask("signIn", [credential], "").ok).toBe(true); expect(m.ask("signIn", [credential], "").error).toMatch(/already used/);
  });
  it("ends a session on the server at sign-out, and forgets it once it would have run out", () => {
    const s = script(), one = seal(host, "arjun@demo.test"), two = seal(host, "arjun@demo.test"); settings["ended.old"] = "1"; expect(s.ask("loadWorkspace", [], one).ok).toBe(true); expect(s.ask("signOut", [], one).ok).toBe(true);
    for (const a of ["loadWorkspace", "loadActivity", "createTask", "approveTabs"]) expect(s.ask(a, [NEW], one).code).toBe("signed-out"); expect(s.ask("loadWorkspace", [], two).ok).toBe(true); expect(Object.keys(settings).filter((k) => k.startsWith("ended."))).toHaveLength(1);
    expect(s.ask("signOut", [], "forged.x").ok).toBe(true); expect(s.ask("loadWorkspace", [], seal(host, "arjun@demo.test", -1)).code).toBe("signed-out");
  });
  it("limits requests for each person, saves more tightly, and failed sign-ins for everyone", () => {
    settings.REQUESTS_PER_MINUTE = "12"; vi.useFakeTimers({ now: Date.UTC(2027, 0, 1), toFake: ["Date"] });
    try {
      const s = script(), me = seal(host, "arjun@demo.test"), saves = Array.from({ length: 5 }, () => s.ask("addComment", ["none", "x"], me).code); expect(saves).toEqual([undefined, undefined, undefined, undefined, "slow-down"]);
      const reads = Array.from({ length: 8 }, () => s.ask("loadWorkspace", [], me)); expect(reads.map((r) => r.ok)).toEqual([...Array(7).fill(true), false]); const n = s.calls.length; expect(s.ask("loadWorkspace", [], me).code).toBe("slow-down"); expect(s.calls.length).toBe(n); // refused before Google is asked
      expect(s.ask("loadWorkspace", [], seal(host, "sofia@demo.test")).ok).toBe(true); // someone else isn't affected
      for (let i = 0; i < 30; i++) expect(s.ask("signIn", [`${credential}${i}`], "").code).toBeUndefined(); const m = s.calls.length; expect(s.ask("signIn", [credential], "").code).toBe("slow-down"); expect(s.calls.length).toBe(m);
      vi.setSystemTime(Date.UTC(2027, 0, 1, 0, 1)); expect(s.ask("loadWorkspace", [], me).ok).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it("records the email behind each change, which employees don't see", () => {
    const s = script(), task = s.ask("createTask", [{ ...NEW, assigneeId: "demo-sofia" }]).data.tasks.find((t) => t.title === NEW.title)! as unknown as { id: string }; expect(s.ask("addComment", [task.id, "Hello"], seal(host, "sofia@demo.test")).ok).toBe(true);
    const all = (x: string, who: string) => s.ask("loadActivity", [who], seal(host, x)).data as unknown as { action: string; actorEmail: string; at: string; taskId: string }[], mine = all("arjun@demo.test", "").filter((a) => a.taskId === task.id); expect(mine.map((a) => [a.action, a.actorEmail])).toEqual([["Employee comment", "sofia@demo.test"], ["Task assigned", "arjun@demo.test"], ["Task created", "arjun@demo.test"]]);
    expect(all("sofia@demo.test", "")).toEqual([]); expect(all("sofia@demo.test", "demo-sofia").filter((a) => a.taskId === task.id).map((a) => a.actorEmail)).toEqual(["sofia@demo.test", "", ""]); expect(all("sofia@demo.test", "demo-noah")).toEqual([]);
  });
  it("refuses an employee every manager action", () => {
    const s = script(), sofia = seal(host, "sofia@demo.test"), before = JSON.stringify(s.tabs), others = s.ask("loadWorkspace").data.tasks.find((t) => t.assigneeId === "demo-maya")! as unknown as { id: string }, own = s.ask("loadWorkspace", [], sofia).data.tasks[0] as unknown as { id: string };
    for (const [a, args] of [["createTask", [NEW]], ["setArchived", [own.id, true]], ["updateTask", [own.id, { assigneeId: "demo-maya" }, {}]], ["updateTask", [own.id, { dueDate: "2030-01-01" }, {}]], ["updateTask", [others.id, { status: "Completed" }, {}]], ["addComment", [others.id, "x"]], ["saveEmployee", ["demo-sofia", { access: "admin" }, {}]], ["saveEmployee", [null, { name: "X" }, null]], ["updateSettings", [{ reminderDays: 1 }]], ["assignIds", []], ["approveTabs", []]] as const) expect(s.ask(a, [...args], sofia).ok, a).toBe(false);
    expect(JSON.stringify(s.tabs)).toBe(before);
  });
  it("keeps employees to their own tasks", () => { const s = script(), sofia = seal(host, "sofia@demo.test"), d = s.ask("loadWorkspace", [], sofia).data; expect(new Set(d.tasks.map((t) => t.assigneeId))).toEqual(new Set(["demo-sofia"])); expect(s.ask("createTask", [NEW], sofia).error).toBe("Only a manager can do that."); });
  it("won't open a live spreadsheet until it is approved", () => { const s = script({ title: "Our tasks" }); expect(s.ask("loadWorkspace").error).toMatch(/live spreadsheet/); expect(s.calls.some((u) => u.includes(":getByDataFilter"))).toBe(false); settings.LIVE_SHEET_APPROVED = "yes"; expect(s.ask("loadWorkspace").ok).toBe(true); });
  it("never saves without its turn", () => { const s = script({ lock: false }); expect(s.ask("createTask", [NEW]).error).toMatch(/Someone else is saving/); expect(s.calls).toEqual([]); });
  it("setup makes a secret, reports the result and shows no values", () => {
    settings.SESSION_SECRET = ""; const s = script(); s.call("setup"); expect(settings.SESSION_SECRET.length).toBeGreaterThan(60); expect(s.logs.join()).toMatch(/Ready\. "My copy" opened/); expect(s.logs.join()).not.toContain(settings.SESSION_SECRET);
    settings.MANAGER_EMAIL = ""; s.call("setup"); expect(s.logs.join()).toMatch(/MANAGER_EMAIL is blank/);
  });
});
