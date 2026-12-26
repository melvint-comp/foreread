#!/usr/bin/env node
/** Build every site into dist/. `node scripts/build.mjs [local|production]` picks the addresses in sites.json. */
import { access, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { forereadManifest, forereadNetwork } from "../app/network.mjs";
import { mountApp } from "../frontend/mount.mjs";
import { fill, makeDesk } from "../kit/make-desk.mjs";
import { APP_CSP, HEADERS, ROOT, VERCEL, copyShared, fresh, writeJson } from "./files.mjs";

const target = process.argv[2] ?? "local";
const sites = JSON.parse(await readFile(path.join(ROOT, "sites.json"), "utf8"))[target];
if (!sites) throw new Error(`sites.json has no "${target}" addresses.`);
const dist = path.join(ROOT, "dist");

const ORDER = ["lantern", "meridian", "plosone", "joss", "giltquill"];
const files = (await readdir(path.join(ROOT, "desks"))).filter((f) => f.endsWith(".json"));
const desks = (await Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(ROOT, "desks", f), "utf8")))))
  .sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

/** Independent sites, made and run by other teams. */
const outside = [
  { name: "CiteGuard Desk", url: "https://citeguard-desk.netlify.app/citeguard_desk" },
  { name: "VenueLedger", url: "https://venueledger-desk.netlify.app/venueledger_desk" },
];

for (const desk of desks) await makeDesk(desk, path.join(dist, desk.id), { url: sites[desk.id], foreread: sites.foreread, within: dist });

// A replay is offered only when someone has recorded a complete reading (scripts/record.mjs).
const recorded = await access(path.join(ROOT, "app/recording.json")).then(() => true, () => false);

const out = path.join(dist, "foreread");
await fresh(out, dist);
await copyShared(out, ["runtime", "engine", "ui", "assets", "app"]);
await writeJson(path.join(out, "agent-manifest.json"), forereadManifest({ desks, outside, sites }));
await writeJson(path.join(out, "foreread.network.json"), forereadNetwork({ desks, outside, sites }));
await writeJson(path.join(out, "links.json"), { version: 1, networks: { foreread: {} } });
await writeJson(path.join(out, "desks.json"), desks.map(({ id, network, name, kind, standing, about, hostile = false }) => ({ id, name, kind, standing, about, hostile, url: `${sites[id]}/${network}`, home: `${sites[id]}/`, recorded: recorded && id === "lantern" })));
await writeJson(path.join(out, "vercel.json"), VERCEL);
await writeFile(path.join(out, "_headers"), HEADERS);
await writeFile(path.join(out, "index.html"), fill(await readFile(path.join(ROOT, "app/index.html"), "utf8"), { CSP: APP_CSP }));
await copyShared(out, ["app/bridge:bridge"]);
await writeJson(path.join(out, "bridge/agent-manifest.json"), forereadManifest({ desks, outside, sites }));
await mountApp(out);
console.log(`Built ${desks.length + 1} sites for ${target} in dist/`);
