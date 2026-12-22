/** Checks the site in WebKit, Safari's engine, on a Mac. Needs `npx tsx scripts/build-test-site.mts` first. Nothing here can reach Google. */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import loaded from "../../playwright.config";

const config = "default" in loaded ? (loaded as { default: typeof loaded }).default : loaded;
const all = config.webServer as { command: string; url: string; env?: Record<string, string> }[], half = (all.length - 1) / 2;
const used = [all[0], ...[1, 2, 3, 4].map((i) => all[i]), ...[1, 2, 3, 4].map((i) => all[half + i])];
const kids = used.map((s) => spawn(s.command, { shell: true, stdio: "ignore", detached: true, env: { ...process.env, ...s.env } }));
let failed = 0;
try {
  mkdirSync("test-results", { recursive: true });
  execFileSync("swiftc", ["-O", "tests/safari/webkit.swift", "-o", "test-results/webkit"], { stdio: ["ignore", "ignore", "pipe"] });
  for (const s of used) for (let i = 0; ; i++) { if (await fetch(s.url).then((r) => r.ok, () => false)) break; if (i > 100) throw new Error(`${s.command} didn't start`); await new Promise((r) => setTimeout(r, 200)); }
  const { sampleBook } = await import("../../src/demo/sample"), today = new Date().toLocaleDateString("sv");
  // Computer and phone sizes, each through both backends, each with its own spreadsheet.
  for (const [name, port, id, w, h] of [["computer, local backend", 3100, 0, 1440, 900], ["phone, local backend", 3101, 1, 390, 844], ["computer, Apps Script file", 3110, 10, 1440, 900], ["phone, Apps Script file", 3111, 11, 390, 844]] as const) {
    await fetch(`${new URL(all[0].url).origin}/test/test-spreadsheet-${id}`, { method: "PUT", body: JSON.stringify(sampleBook(today)) });
    console.log(`WebKit: ${name}`);
    const r = spawnSync("test-results/webkit", ["tests/safari/steps.js", `http://localhost:${port}/Dashboard-/`, String(w), String(h), `test-results/webkit-${id}.png`], { encoding: "utf8", timeout: 120_000 });
    console.log(r.stdout || r.stderr || "no answer"); if (r.status !== 0) failed++;
  }
} finally { for (const k of kids) try { process.kill(-k.pid!); } catch { /* already stopped */ } }
process.exit(failed ? 1 : 0);
