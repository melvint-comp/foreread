import { conflicts, checkDraft } from "../engine/desk.js";
import { locate, parseDraft } from "../engine/draft.js";

/**
 * @typedef {import("../engine/draft.js").Span} Span
 * @typedef {import("../engine/draft.js").Part} Part
 * @typedef {import("../engine/reading.js").Finding} Finding
 * @typedef {{
 *   id: string, url: string, name: string, kind: string, about: string, standing: string, hostile: boolean, home: string, slot: number, replay: boolean,
 *   status: "waiting" | "meeting" | "invited" | "reading" | "failed", problem: string,
 *   desk: import("../engine/desk.js").Desk | null, hash: string, parts: Part[],
 *   findings: Map<string, Finding>, read: Set<string>, withheld: string[], summary: string, recorded: string, activity: Map<string, string>,
 * }} Entry
 * @typedef {{ span: Span, doi: string, tone: "bad" | "good" | "plain", text: string }} ReferenceNote
 */

const KEEP = "foreread.draft";
/** @type {Set<() => void>} */
const listeners = new Set();
let queued = false;

export const state = {
  draft: parseDraft(""),
  sample: true,
  source: "",
  /** @type {Entry[]} */
  entries: [],
  /** @type {string | null} */
  active: null,
  /** @type {{ text: string, label: string }[]} */
  undo: [],
  /** @type {ReferenceNote[]} */
  references: [],
};

/** Tell the views something changed; they draw once per frame. */
export function changed() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    listeners.forEach((listener) => listener());
  });
}

/** @param {() => void} listener */
export function onChange(listener) {
  listeners.add(listener);
}

/**
 * Replace the draft. Notes that quote it are found again; one whose words are gone stays,
 * without a mark, until the desk reads again.
 * @param {string} text @param {{ undo?: string, sample?: boolean, source?: string, fresh?: boolean }} [how]
 */
export function setDraft(text, { undo, sample, source, fresh = false } = {}) {
  if (undo) state.undo = [...state.undo.slice(-19), { text: state.draft.text, label: undo }];
  state.draft = parseDraft(text);
  if (sample !== undefined) state.sample = sample;
  if (source !== undefined) state.source = source;
  if (fresh) {
    state.undo = [];
    state.references = [];
    for (const entry of state.entries) { entry.findings.clear(); entry.summary = ""; entry.recorded = ""; }
  } else {
    for (const entry of state.entries) for (const finding of entry.findings.values()) if (finding.quote) finding.span = locate(state.draft, finding.quote);
    state.references = state.references.map((r) => ({ ...r, span: locate(state.draft, r.doi) ?? r.span }));
  }
  try { sessionStorage.setItem(KEEP, JSON.stringify({ text: state.draft.text, sample: state.sample, source: state.source })); } catch { /* A full or blocked store only costs the reload copy. */ }
  changed();
}

/** @returns {{ text: string, sample: boolean, source: string } | null} */
export function keptDraft() {
  try { return JSON.parse(sessionStorage.getItem(KEEP) ?? "null"); } catch { return null; }
}

/** @param {any} listing @param {number} slot @returns {Entry} */
export function newEntry(listing, slot) {
  return {
    id: listing.id, url: listing.url, name: listing.name, kind: listing.kind ?? "", about: listing.about ?? "", standing: listing.standing ?? "", hostile: listing.hostile === true,
    home: listing.home ?? "", slot, replay: listing.recorded === true || listing.replay === true, status: "waiting", problem: "", desk: null, hash: "", parts: ["title", "abstract", "body"],
    findings: new Map(), read: new Set(), withheld: [], summary: "", recorded: "", activity: new Map(),
  };
}

/**
 * How the draft stands with one desk, rule by rule.
 * @param {Entry} entry
 * @returns {{ rule: import("../engine/desk.js").Rule, by: "check" | "reader", status: "met" | "broken" | "unread" | "unknown", found: string, spans: Span[], add: string[], finding: Finding | null }[]}
 */
export function standing(entry) {
  if (!entry.desk) return [];
  const checked = new Map(checkDraft(state.draft, entry.desk).map(({ rule, outcome }) => [rule.id, outcome]));
  return entry.desk.rules.map((rule) => {
    const outcome = checked.get(rule.id);
    if (outcome) return { rule, by: "check", status: outcome.status, found: outcome.found, spans: outcome.marks, add: outcome.add ?? [], finding: null };
    const finding = entry.findings.get(rule.id) ?? null;
    if (!finding) return { rule, by: "reader", status: "unread", found: "", spans: [], add: [], finding };
    const status = finding.verdict === "met" ? "met" : finding.verdict === "unclear" ? "unknown" : "broken";
    return { rule, by: "reader", status, found: finding.note, spans: finding.span ? [finding.span] : [], add: [], finding };
  });
}

/** @param {Entry} entry */
export function tally(entry) {
  const rows = standing(entry);
  /** @param {string} s */
  const count = (s) => rows.filter((r) => r.status === s).length;
  return { broken: count("broken"), met: count("met"), unread: count("unread"), unknown: count("unknown"), total: rows.length };
}

export function invited() {
  return state.entries.filter((e) => e.desk !== null);
}

export function clashes() {
  return conflicts(invited().map((e) => ({ id: e.name, desk: /** @type {import("../engine/desk.js").Desk} */ (e.desk) })));
}
