import { RuntimeFault } from "../runtime/index.js";
import { readDesk } from "../engine/desk.js";
import { lendTo } from "../engine/reading.js";
import { changed, state } from "./state.js";

/** The terms on which another site's agents run here. */

/** @param {string} url */
export const entryFor = (url) => state.entries.find((e) => e.url === url);

/** One spelling for a desk's address, the same the runtime uses, so ours and its always match. @param {string} typed */
export function deskAddress(typed) {
  const url = new URL(typed);
  const path = url.pathname.replace(/\/$/, "").split("/");
  return `${url.origin}${[...path.slice(0, -1), encodeURIComponent(decodeURIComponent(path.at(-1) ?? ""))].join("/")}`;
}

/**
 * The runtime has fetched and validated a peer; decide how it runs. A desk the author invited
 * is sealed because our own list says it is a desk, whatever the peer now says about itself.
 * @param {import("../runtime/index.js").Peer} peer @param {any} grants
 * @returns {Promise<import("../runtime/index.js").PeerTerms | null>} Null for an ordinary partner.
 */
export async function termsFor(peer, grants) {
  const file = peer.manifest["x-foreread-desk"];
  const entry = entryFor(peer.url);
  if (typeof file !== "string") {
    if (!entry) return null;
    throw new RuntimeFault("desk-invalid", `${new URL(peer.url).host} does not say it is a desk, so its agents were not run.`);
  }
  const desk = readDesk(await peer.readJson(file));
  // A desk reached without an invitation may explain its rules, but is lent nothing.
  if (!entry) return { sealed: true, lend: lendTo({ desk, parts: [], read: new Set(), findings: new Map() }, () => state.draft, changed) };
  entry.desk = desk;
  entry.name = desk.name;
  entry.hash = peer.hash;
  if (grants?.parts) entry.parts = grants.parts;
  entry.read = new Set();
  changed();
  return { sealed: true, lend: lendTo(entry, () => state.draft, changed) };
}
