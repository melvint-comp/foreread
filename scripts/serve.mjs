#!/usr/bin/env node
/** Serve every built site on its own port, so each is a separate origin, with the headers a real host sends. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./files.mjs";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8" };

/** @param {string} folder */
export function siteServer(folder) {
  return createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://x");
    const file = path.join(folder, decodeURIComponent(pathname.endsWith("/") ? `${pathname}index.html` : pathname));
    if (path.relative(folder, file).startsWith("..")) { response.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      const type = /** @type {Record<string, string>} */ (TYPES)[path.extname(file)] ?? "application/octet-stream";
      response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", ...(file.endsWith(".json") ? { "Access-Control-Allow-Origin": "*" } : {}) });
      response.end(body);
    } catch { response.writeHead(404, { "Content-Type": "text/plain" }).end("Not found"); }
  });
}

/** @returns {Promise<{ close: () => void }>} */
export async function serveAll() {
  const sites = JSON.parse(await readFile(path.join(ROOT, "sites.json"), "utf8")).local;
  const servers = await Promise.all(Object.entries(sites).map(([id, url]) => new Promise((resolve, reject) => {
    const server = siteServer(path.join(ROOT, "dist", id));
    server.on("error", reject);
    server.listen(Number(new URL(String(url)).port), "localhost", () => resolve(server));
  })));
  return { close: () => servers.forEach((/** @type {any} */ s) => { s.closeAllConnections(); s.close(); }) };
}

if (process.argv[1]?.endsWith("serve.mjs")) {
  await serveAll();
  console.log("Foreread: http://localhost:4170  (desks on 4171 to 4175). Ctrl+C stops them.");
}
