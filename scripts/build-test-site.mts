/** Builds the site for the browser tests, under the same folder name GitHub Pages uses. */
import { standInSite } from "../tests/support/stand-in-env";
import { buildBackend } from "./build-backend.mts";
import { NEXT, run } from "./run.mts";
await buildBackend();
run({ ...standInSite("/Dashboard-"), NEXT_DIST_DIR: ".next-test" }, NEXT, "build").on("exit", (c) => process.exit(c ?? 1));
