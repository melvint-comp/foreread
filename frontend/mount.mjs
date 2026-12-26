/**
 * Puts this interface on the built sites. scripts/build.mjs calls mountApp and
 * kit/make-desk.mjs calls mountDesk, each after writing its own page, so deleting this folder
 * and those calls brings the earlier interface back. See README.md here.
 */
import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP_CSP } from "../scripts/files.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STANDING = /** @type {Record<string, string>} */ ({ fictional: "This venue is invented for demonstration.", unofficial: "Unofficial. The venue did not make, review or endorse this page." });

/** @param {string} out @param {string} view @param {Record<string, string>} values */
async function mount(out, view, values) {
  for (const part of ["tokens.css", "api", "components", "assets", `views/${view}`]) {
    await cp(path.join(HERE, part), path.join(out, "frontend", part), { recursive: true, filter: (file) => !file.endsWith(".html") });
  }
  const page = await readFile(path.join(HERE, "views", view, "index.html"), "utf8");
  await writeFile(path.join(out, "index.html"), page.replace(/\{\{([A-Z]+)\}\}/g, (_, key) => values[key].replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)));
}

/** @param {string} out */
export const mountApp = (out) => mount(out, "workspace", { CSP: APP_CSP });

/** @param {string} out @param {{ url: string, foreread: string }} addresses */
export async function mountDesk(out, { url, foreread }) {
  const desk = JSON.parse(await readFile(path.join(out, "desk.json"), "utf8"));
  const address = `${url}/${desk.network}`;
  await mount(out, "desk", {
    CSP: APP_CSP, NAME: desk.name, KIND: desk.kind, ABOUT: desk.about, STANDING: STANDING[desk.standing] ?? "",
    PENCIL: desk.pencil ?? "", ADDRESS: address, FOREREAD: `${foreread}/?desk=${encodeURIComponent(address)}`,
  });
}
