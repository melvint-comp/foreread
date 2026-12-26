#!/usr/bin/env node
/**
 * Publish all six sites to Cloudflare Pages, each on its own origin.
 *   npx wrangler login      once, in your browser
 *   npm run deploy          creates the projects, builds with their real addresses, uploads, checks
 *   npm run deploy -- --dry-run   shows the commands and runs none
 * It only ever creates projects and uploads to them. It deletes nothing.
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./files.mjs";

const dry = process.argv.includes("--dry-run");
const file = path.join(ROOT, "sites.json");
const sites = JSON.parse(await readFile(file, "utf8"));
const names = Object.fromEntries(Object.keys(sites.production).map((id) => [id, id === "foreread" ? "foreread" : `foreread-${id}`]));

/** @param {string[]} args */
function wrangler(args) {
  console.log(`wrangler ${args.join(" ")}`);
  if (dry) return "";
  return execFileSync("npx", ["--yes", "wrangler@4", ...args], { cwd: ROOT, encoding: "utf8", shell: process.platform === "win32", stdio: ["inherit", "pipe", "inherit"] });
}

// 1. A project for each site. Cloudflare adds a suffix when a name is taken, so its answer decides the address.
/** @type {any[]} */
const listed = dry ? [] : JSON.parse(wrangler(["pages", "project", "list", "--json"]) || "[]");
const addressOf = (/** @type {any[]} */ list, /** @type {string} */ name) => {
  const project = list.find((p) => (p["Project Name"] ?? p.name) === name);
  const domains = String(project?.["Project Domains"] ?? project?.subdomain ?? "").split(/,\s*/);
  return domains.find((d) => d.endsWith(".pages.dev"));
};
for (const name of Object.values(names)) if (!addressOf(listed, name)) wrangler(["pages", "project", "create", name, "--production-branch", "main"]);
if (!dry) {
  const now = JSON.parse(wrangler(["pages", "project", "list", "--json"]));
  for (const [id, name] of Object.entries(names)) {
    const domain = addressOf(now, name);
    if (!domain) throw new Error(`Cloudflare did not report an address for ${name}.`);
    sites.production[id] = `https://${domain}`;
  }
  await writeFile(file, `${JSON.stringify(sites, null, 2)}\n`);
}

// 2. Build with those addresses, then upload.
if (!dry) execFileSync(process.execPath, [path.join(ROOT, "scripts/build.mjs"), "production"], { stdio: "inherit" });
for (const [id, name] of Object.entries(names)) wrangler(["pages", "deploy", `dist/${id}`, "--project-name", name, "--branch", "main", "--commit-dirty=true"]);
if (dry) process.exit(0);

// 3. Read every site back the way another site's browser would.
let bad = 0;
for (const [id, url] of Object.entries(sites.production)) {
  const response = await fetch(`${url}/agent-manifest.json`, { headers: { Origin: "https://caller.example" } }).catch(() => null);
  const good = response?.ok && response.headers.get("access-control-allow-origin") === "*" && (await response.json()).networks?.length > 0;
  if (!good) bad += 1;
  console.log(`${good ? "ok    " : "FAILED"} ${id} ${url}`);
}
if (bad) { console.error("New addresses can take a minute to answer. Run this again, or open them in a browser."); process.exit(1); }
console.log(`\nSubmit this address: ${sites.production.foreread}\nThen run the official check against it: node conformance/check_site.mjs ${sites.production.foreread}`);
