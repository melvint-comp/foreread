#!/usr/bin/env node
/**
 * Make a complete desk site from one JSON file:
 *   node kit/make-desk.mjs my-desk.json out/my-desk --url https://desk.example.org
 * The output is static. Put it on any host that can send one CORS header.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mountDesk } from "../frontend/mount.mjs";
import { readDesk } from "../engine/desk.js";
import { APP_CSP, HEADERS, ROOT, VERCEL, copyShared, fresh, writeJson } from "../scripts/files.mjs";
import { deskManifest, deskNetwork } from "./network.mjs";

/** @param {any} source @param {string} out @param {{ url: string, foreread: string, within: string }} options */
export async function makeDesk(source, out, { url, foreread, within }) {
  const desk = { ...source, home: source.home || `${url}/` };
  desk.rules = desk.rules.map((/** @type {any} */ r) => ({ ...r, source: r.source || desk.home }));
  readDesk(desk);
  if (!/^[a-z][a-z0-9_]{2,60}$/.test(desk.network)) throw new Error('"network" must be a short snake_case name.');
  await fresh(out, within);
  await copyShared(out, ["runtime", "engine", "ui", "assets"]);
  await writeJson(path.join(out, "desk.json"), desk);
  await writeJson(path.join(out, "agent-manifest.json"), deskManifest(desk));
  await writeJson(path.join(out, `${desk.network}.network.json`), deskNetwork(desk));
  await writeJson(path.join(out, "links.json"), { version: 1, networks: { [desk.network]: {} } });
  await writeJson(path.join(out, "vercel.json"), VERCEL);
  await writeFile(path.join(out, "_headers"), HEADERS);
  const page = await readFile(path.join(ROOT, "kit/desk.html"), "utf8");
  await writeFile(path.join(out, "index.html"), fill(page, {
    CSP: APP_CSP, NAME: desk.name, ABOUT: desk.about, KIND: desk.kind, URL: `${url}/${desk.network}`, FOREREAD: `${foreread}/?desk=${encodeURIComponent(`${url}/${desk.network}`)}`, PENCIL: desk.pencil ?? "#1f5fc4",
    STANDING: { fictional: "This venue is invented for demonstration.", unofficial: "Unofficial. The venue did not make, review or endorse this page.", official: "" }[/** @type {"fictional" | "unofficial" | "official"} */ (desk.standing)] ?? "",
  }));
  await copyShared(out, ["kit/desk-page.js:desk-page.js", "kit/desk.css:desk.css", "kit/bridge:bridge"]);
  await writeJson(path.join(out, "bridge/agent-manifest.json"), deskManifest(desk));
  await mountDesk(out, { url, foreread });
}

/** @param {string} page @param {Record<string, string>} values */
export function fill(page, values) {
  return page.replace(/\{\{([A-Z]+)\}\}/g, (_, key) => values[key].replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, out, ...rest] = process.argv.slice(2);
  const url = rest[rest.indexOf("--url") + 1];
  if (!file || !out || !rest.includes("--url") || !url) {
    console.error("Usage: node kit/make-desk.mjs <desk.json> <out folder> --url <address it will live at>");
    process.exit(2);
  }
  const target = path.resolve(out);
  await makeDesk(JSON.parse(await readFile(file, "utf8")), target, { url: url.replace(/\/$/, ""), foreread: "https://foreread.pages.dev", within: path.dirname(target) });
  console.log(`Made ${target}\nNetwork address for callers: ${url.replace(/\/$/, "")}/${JSON.parse(await readFile(file, "utf8")).network}`);
}
