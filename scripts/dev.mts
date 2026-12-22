/** Runs the website and its backend on this computer against the spreadsheet in .env.local. Usage: npm run dev */
import { existsSync } from "node:fs";
import path from "node:path";
import { NEXT, root, run, stop, TSX } from "./run.mts";

if (existsSync(path.join(root, ".env.local"))) process.loadEnvFile(path.join(root, ".env.local"));
// The website gets only these two public values. Everything else stays with the backend.
const site = { NEXT_PUBLIC_API_URL: "http://127.0.0.1:8787", NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "", NEXT_PUBLIC_BASE_PATH: "", NEXT_PUBLIC_GOOGLE_STAND_IN: "" };
run({ BACKEND_PORT: "8787", APP_URL: "http://localhost:3000", GOOGLE_STAND_IN: "" }, TSX, "backend/local/server.mts").on("exit", (c) => stop(c ?? 0));
run(site, NEXT, "dev", "-H", "127.0.0.1", "-p", "3000").on("exit", (c) => stop(c ?? 0));
