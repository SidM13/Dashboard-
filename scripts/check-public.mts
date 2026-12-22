/** Stops private data from being published. Looks at every file git would include, and at the built site in out/. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, ".."), site = path.join(root, "out");
const git = (...a: string[]) => execFileSync("git", a, { cwd: root, encoding: "utf8" });
function repoFiles() {
  const list = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  if (existsSync(path.join(root, ".git"))) return git(...list);
  const temp = mkdtempSync(path.join(tmpdir(), "nex3-check-"));
  try { git("init", "-q", "--bare", temp); return git(`--git-dir=${temp}`, `--work-tree=${root}`, ...list); } finally { rmSync(temp, { recursive: true }); }
}
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const EVERYWHERE: [string, RegExp][] = [
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/]/], ["a service account key", /"type":\s*"service_account"/], ["a Google client secret", /GOCSPX-[\w-]{10}/], ["a Google API key", /AIza[\w-]{35}/],
  ["a spreadsheet address", /spreadsheets\/d\/[\w-]{30,}/], ["an email address", /[\w.+-]+@(?!(?:[\w-]+\.)*(?:test|example|example\.com|b\.co)\b)[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|co|io|ai|ca|edu)\b/i],
];
const IN_SITE: [string, RegExp][] = [["backend code", /SESSION_SECRET|oauth2\.googleapis\.com|sheets\.googleapis\.com|private_key/], ["the sample sign-in", /127\.0\.0\.1:\d+/], ["sample people", /Maya Okafor|@demo\.test|DEMO-\d/]];
const found: string[] = [], check = (file: string, rules: [string, RegExp][]) => { const text = readFileSync(file, "latin1"); for (const [what, r] of rules) if (r.test(text)) found.push(`${path.relative(root, file)} contains ${what}`); };
const files = repoFiles().split("\0").filter(Boolean);
for (const f of files) {
  if (/(^|\/)(\.env(?!\.example$)|secrets\/|\.demo-data|google\.json)/.test(f)) found.push(`${f} must not be in the repository`);
  if (f !== "package-lock.json" && existsSync(path.join(root, f)) && statSync(path.join(root, f)).isFile()) check(path.join(root, f), EVERYWHERE);
}
// The public demo is made of sample people and runs the backend code on them, so only the live site is held to the last list.
const built = existsSync(site) ? walk(site) : [], demo = process.env.NEXT_PUBLIC_DEMO === "yes";
for (const f of built) check(f, [...EVERYWHERE.filter(([w]) => w !== "an email address"), ...(demo ? [] : IN_SITE)]);
if (found.length) { console.error(`Private or unwanted content found:\n${found.map((x) => `  ${x}`).join("\n")}`); process.exit(1); }
console.log(`Checked ${files.length} repository files and ${built.length} built files. Nothing private found.`);
