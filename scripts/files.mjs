import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Empty a build folder. Refuses anything outside the folder it is told to stay in. @param {string} folder @param {string} within */
export async function fresh(folder, within) {
  const inside = path.relative(within, folder);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) throw new Error(`Will not empty ${folder}`);
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
}

/** @param {string} file @param {unknown} data */
export async function writeJson(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

/** Copy from the repository into a site; "from:to" renames on the way. @param {string} out @param {string[]} entries */
export async function copyShared(out, entries) {
  for (const entry of entries) {
    const [from, to = from] = entry.split(":");
    await cp(path.join(ROOT, from), path.join(out, to), { recursive: true });
  }
}

const POLICY = (/** @type {{ connect: string, frame: string }} */ { connect, frame }) =>
  `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src ${connect}; frame-src ${frame}; base-uri 'none'; form-action 'none'`;

/** `style-src 'unsafe-inline'` covers positions set from script; no style comes from a peer. */
export const APP_CSP = POLICY({ connect: "'self' https: http://localhost:* http://127.0.0.1:*", frame: "https: http://localhost:* http://127.0.0.1:*" });

/** Everything here is public and holds no visitor data, so every file may be read from any site. */
const SENT = {
  "Access-Control-Allow-Origin": "*",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cache-Control": "public, max-age=0, must-revalidate",
};

/** For hosts that read a `_headers` file (Cloudflare Pages, Netlify). */
export const HEADERS = `/*\n${Object.entries(SENT).map(([key, value]) => `  ${key}: ${value}`).join("\n")}\n`;

/** The same for Vercel. */
export const VERCEL = { headers: [{ source: "/(.*)", headers: Object.entries(SENT).map(([key, value]) => ({ key, value })) }] };
