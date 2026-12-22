/** Bundles the backend into dist-backend/, ready to paste into Google Apps Script. Holds no settings or credentials. */
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "dist-backend");
export async function buildBackend() {
  mkdirSync(out, { recursive: true });
  await build({
    entryPoints: [path.join(root, "backend/apps-script/main.ts")], outfile: path.join(out, "Code.gs"), bundle: true, format: "iife", globalName: "Backend", target: "es2019", charset: "utf8", legalComments: "none",
    banner: { js: "// Built from the Command Center repository with: npm run build:backend. Edit the source, not this file." },
    // Apps Script only finds plain functions at the top level.
    footer: { js: "function doPost(e) { return Backend.doPost(e); }\nfunction doGet() { return Backend.doGet(); }\nfunction setup() { return Backend.setup(); }" },
  });
  writeFileSync(path.join(out, "appsscript.json"), `${JSON.stringify({
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, runtimeVersion: "V8", exceptionLogging: "STACKDRIVER",
    oauthScopes: ["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/script.external_request"],
    // Turning on the Sheets service also turns on the Sheets API for the script's own project.
    dependencies: { enabledAdvancedServices: [{ userSymbol: "Sheets", serviceId: "sheets", version: "v4" }] },
    webapp: { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" },
  }, null, 2)}\n`);
  return path.join(out, "Code.gs");
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) console.log(`Built ${path.relative(root, await buildBackend())}`);
