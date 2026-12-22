/** Starts several programs together and stops them together. */
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
export const root = path.resolve(import.meta.dirname, "..");
const running: ChildProcess[] = [];
export const stop = (code: number) => { running.forEach((p) => p.kill("SIGTERM")); setTimeout(() => process.exit(code), 800); };
export function run(env: Record<string, string | undefined>, cli: string, ...args: string[]) {
  const p = spawn(process.execPath, [path.join(root, "node_modules", cli), ...args], { cwd: root, env: { ...process.env, ...env }, stdio: "inherit" });
  running.push(p);
  return p;
}
export const TSX = "tsx/dist/cli.mjs", NEXT = "next/dist/bin/next";
process.on("SIGINT", () => stop(0)); process.on("SIGTERM", () => stop(0));
