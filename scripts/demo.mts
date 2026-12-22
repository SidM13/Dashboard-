/** Runs the whole app on this computer with sample data and a stand-in for Google. Usage: npm run demo */
import path from "node:path";
import { standInEnv, standInSite } from "../tests/support/stand-in-env";
import { NEXT, root, run, stop, TSX } from "./run.mts";

const { publicKey, backend } = standInEnv();
run({ DEMO_DIR: process.env.DEMO_DIR ?? path.join(root, ".demo-data"), STAND_IN_PUBLIC_KEY: publicKey }, TSX, "tests/support/stand-in-google.ts").on("exit", (c) => stop(c ?? 0));
run(backend(3000, 8787, "demo-spreadsheet"), TSX, "backend/local/server.mts").on("exit", (c) => stop(c ?? 0));
const built = await new Promise<number>((done) => run({ ...standInSite("", "http://127.0.0.1:8787"), NEXT_DIST_DIR: ".next-demo" }, NEXT, "build").on("exit", (c) => done(c ?? 1)));
if (built) stop(built);
else run({}, TSX, "scripts/serve.mts", ".next-demo", "3000").on("exit", (c) => stop(c ?? 0));
