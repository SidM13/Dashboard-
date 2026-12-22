/** Serves the built site on this computer the way GitHub Pages does: under its folder, with 404.html for unknown addresses. */
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { gzipSync } from "node:zlib";

const [dir, port, base = "", from = "", to = ""] = process.argv.slice(2), root = path.resolve(dir);
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2" };
http.createServer((req, res) => {
  const url = new URL(req.url!, "http://x");
  let name: string;
  try { name = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  const send = (code: number, file: string) => {
    const type = TYPES[path.extname(file)] ?? "application/octet-stream";
    // Tests share one build, so each copy is pointed at its own backend here.
    const body = from && /html|javascript|plain/.test(type) ? readFileSync(file, "utf8").replaceAll(from, to) : readFileSync(file);
    const small = /text|json|svg/.test(type) && /\bgzip\b/.test(String(req.headers["accept-encoding"]));
    res.writeHead(code, { "content-type": type, "cache-control": "no-store", ...(small && { "content-encoding": "gzip" }) }); res.end(small ? gzipSync(body) : body);
  };
  if (name === base || (base && name === "/")) { res.writeHead(302, { location: `${base}/` }); return res.end(); }
  const file = path.join(root, name.startsWith(`${base}/`) ? name.slice(base.length) : "/404.html");
  if (!file.startsWith(root)) { res.writeHead(400); return res.end(); }
  if (existsSync(file) && statSync(file).isFile()) return send(name.startsWith(`${base}/`) ? 200 : 404, file);
  if (existsSync(path.join(file, "index.html"))) { if (!name.endsWith("/")) { res.writeHead(301, { location: `${name}/${url.search}` }); return res.end(); } return send(200, path.join(file, "index.html")); }
  send(404, path.join(root, "404.html"));
}).listen(Number(port), "127.0.0.1", () => console.log(`Site on http://localhost:${port}${base}/`));
