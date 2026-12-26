import { countWords, referencesOf, spansOf, textOf } from "./draft.js";

/**
 * The rules a desk can state as data and code can settle without a model. A desk supplies
 * names and numbers only: never a pattern, never code.
 *
 * @typedef {import("./draft.js").Draft} Draft
 * @typedef {import("./draft.js").Span} Span
 * @typedef {"title" | "abstract" | "body" | "whole" | "references"} Where
 * @typedef {(
 *   { type: "max_words" | "min_words", in: Where, value: number } |
 *   { type: "max_characters", in: "title", value: number } |
 *   { type: "sections", names: string[][] } |
 *   { type: "statement", names: string[], heading: string } |
 *   { type: "no_citations", in: Where } |
 *   { type: "anonymous" } | { type: "authors" } |
 *   { type: "abstract_labels", names: string[] } |
 *   { type: "reference_dois" } | { type: "max_references", value: number } |
 *   { type: "figure_word", value: string }
 * )} Check
 * @typedef {{ status: "met" | "broken" | "unknown", found: string, marks: Span[], add?: string[] }} Outcome
 */

const PLACE = { title: "Title", abstract: "Abstract", body: "Main text", whole: "Paper", references: "Reference list" };

/** @type {Record<string, (draft: Draft, check: any) => Outcome>} */
const CHECKS = {
  max_words: (draft, check) => words(draft, check, (n) => n <= check.value),
  min_words: (draft, check) => words(draft, check, (n) => n >= check.value),

  max_characters: (draft, { value }) => {
    if (!draft.title) return unknown("No title was found.");
    const length = draft.title.end - draft.title.start;
    return outcome(length <= value, `The title is ${length} characters.`, [draft.title]);
  },

  sections: (draft, { names }) => {
    const absent = names.filter((/** @type {string[]} */ options) => !draft.sections.some((s) => options.some((o) => sameName(s.heading, o))));
    if (!absent.length) return outcome(true, `All ${names.length} sections are there.`);
    const list = absent.map((/** @type {string[]} */ o) => o[0]);
    return { status: "broken", found: `Missing: ${list.join(", ")}.`, marks: [], add: list };
  },

  statement: (draft, { names, heading }) => {
    const section = draft.sections.find((s) => names.some((/** @type {string} */ n) => sameName(s.heading, n)));
    if (section) {
      const empty = countWords(draft.text.slice(section.body, section.end)) === 0;
      return outcome(!empty, empty ? "The heading is there, with nothing under it." : "The statement is there.", [section.head]);
    }
    const lead = draft.blocks.find((b) => b.type === "text" && names.some((/** @type {string} */ n) => {
      const said = draft.text.slice(b.start, b.end).replace(/^[*_\s]+/, "").toLowerCase();
      return said.startsWith(n.toLowerCase()) && /^[\s*_]*[.:]/.test(said.slice(n.length));
    }));
    if (lead) return outcome(true, "The statement is there.", [{ start: lead.start, end: Math.min(lead.end, lead.start + 60) }]);
    return { status: "broken", found: "The statement is missing.", marks: [], add: [heading] };
  },

  no_citations: (draft, { in: where }) => {
    const marks = citationsIn(draft, spansOf(draft, where));
    return outcome(!marks.length, marks.length ? `${plural(marks.length, "citation")} in the ${PLACE[/** @type {Where} */ (where)].toLowerCase()}.` : "No citations there.", marks);
  },

  anonymous: (draft) => {
    /** @type {Span[]} */
    const marks = [...draft.authors];
    const reasons = draft.authors.length ? ["the author block"] : [];
    if (draft.acknowledgements) {
      marks.push(draft.acknowledgements.head);
      reasons.push("the acknowledgements");
    }
    const refs = draft.references ?? { start: Infinity, end: Infinity };
    /** @param {RegExp} pattern @param {string} reason */
    const seek = (pattern, reason) => {
      let hit = false;
      for (const m of draft.text.matchAll(pattern)) {
        if (m.index >= refs.start && m.index < refs.end) continue;
        if (marks.some((s) => m.index >= s.start && m.index < s.end)) continue;
        marks.push({ start: m.index, end: m.index + m[0].length });
        hit = true;
      }
      if (hit) reasons.push(reason);
    };
    seek(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "an email address");
    seek(/https?:\/\/(?:www\.)?(?:github|gitlab|bitbucket)\.(?:com|org|io)\/[^\s)\]]+/g, "a link to your repository");
    seek(/\b(?:our|my) (?:previous|earlier|prior) (?:work|paper|study|system)\b|\b(?:we|I) (?:previously|earlier) (?:showed|reported|proposed|published|introduced)\b/gi, "a sentence that names earlier work as yours");
    return outcome(!marks.length, marks.length ? `Identifies you through ${join(reasons)}.` : "Nothing in the text identifies you.", marks);
  },

  authors: (draft) => {
    const block = draft.authors.length > 0;
    return outcome(block, block ? "Authors are listed under the title." : "No authors are listed under the title.", draft.authors);
  },

  abstract_labels: (draft, { names }) => {
    if (!draft.abstract) return unknown("No abstract was found.");
    const abstract = textOf(draft, "abstract").replace(/[*_#]/g, "").toLowerCase();
    const absent = names.filter((/** @type {string} */ n) => !new RegExp(`(^|\\n|\\.\\s+)\\s*${n.toLowerCase().replace(/[^a-z ]/g, "")}\\s*[.:\\n]`).test(abstract));
    return outcome(!absent.length, absent.length ? `The abstract has no part labelled ${join(absent)}.` : "The abstract has every label.", [draft.abstract.head]);
  },

  reference_dois: (draft) => {
    const refs = referencesOf(draft);
    if (!refs.length) return unknown("No reference list was found.");
    const without = refs.filter((r) => !r.doi);
    return outcome(!without.length, without.length ? `${without.length} of ${plural(refs.length, "reference")} have no DOI.` : `All ${refs.length} references have a DOI.`, without);
  },

  max_references: (draft, { value }) => {
    const { length } = referencesOf(draft);
    return length ? outcome(length <= value, `The list has ${plural(length, "reference")}.`, draft.references ? [draft.references.head] : []) : unknown("No reference list was found.");
  },

  figure_word: (draft, { value }) => {
    const marks = [...draft.text.matchAll(/\b(Figure|Fig\.?|Fig)\s+\d+/g)]
      .filter((m) => m[1] !== value).map((m) => ({ start: m.index, end: m.index + m[0].length }));
    const any = /\b(Figure|Fig\.?)\s+\d+/.test(draft.text);
    if (!any) return outcome(true, "No figures are cited.");
    return outcome(!marks.length, marks.length ? `${plural(marks.length, "figure citation")} written another way.` : `Every figure is cited as “${value} 1”.`, marks);
  },
};

export const CHECK_TYPES = Object.keys(CHECKS);

/** @param {Draft} draft @param {Check} check @returns {Outcome} */
export function runCheck(draft, check) {
  return Object.hasOwn(CHECKS, check.type) ? CHECKS[check.type](draft, check) : unknown("This page cannot test that kind of rule.");
}

/** @param {Draft} draft @param {{ in: Where, value: number }} check @param {(n: number) => boolean} good @returns {Outcome} */
function words(draft, { in: where, value }, good) {
  const spans = spansOf(draft, where);
  if (!spans.length) return unknown(`No ${PLACE[where].toLowerCase()} was found.`);
  const count = countWords(textOf(draft, where));
  const off = Math.abs(count - value);
  return outcome(good(count), `${PLACE[where]} is ${plural(count, "word")}${good(count) ? "" : `, ${off} ${count > value ? "over" : "under"}`}.`, count > value ? excess(draft, spans, value) : []);
}

/** The words past a limit: from the first one too many to the end of its block. @param {Draft} draft @param {Span[]} spans @param {number} limit @returns {Span[]} */
function excess(draft, spans, limit) {
  let left = limit;
  for (const { start, end } of spans) {
    const text = draft.text.slice(start, end);
    const here = countWords(text);
    if (here <= left) { left -= here; continue; }
    for (const word of text.matchAll(/\S+/g)) {
      const stop = word.index + word[0].length;
      if (countWords(text.slice(0, stop)) > left) return [{ start: start + word.index, end: start + text.trimEnd().length }];
    }
  }
  return [];
}

/** @param {Draft} draft @param {Span[]} spans @returns {Span[]} */
function citationsIn(draft, spans) {
  const pattern = /\[@[^\]]+\]|\[\d+(?:\s*[,–-]\s*\d+)*\]|\\cite\w*\{[^}]*\}|\([A-Z][\p{L}'’-]+(?: et al\.?| (?:and|&) [A-Z][\p{L}'’-]+)?,? (?:19|20)\d\d[a-z]?\)/gu;
  return spans.flatMap(({ start, end }) => [...draft.text.slice(start, end).matchAll(pattern)].map((m) => ({ start: start + m.index, end: start + m.index + m[0].length })));
}

/** @param {boolean} met @param {string} found @param {Span[]} [marks] @returns {Outcome} */
function outcome(met, found, marks = []) {
  return { status: met ? "met" : "broken", found, marks: met ? [] : marks };
}

/** @param {string} found @returns {Outcome} */
function unknown(found) {
  return { status: "unknown", found, marks: [] };
}

/** @param {string} a @param {string} b */
function sameName(a, b) {
  /** @param {string} s */
  const plain = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{N} ]/gu, "").trim();
  return plain(a) === plain(b);
}

/** @param {number} n @param {string} noun */
function plural(n, noun) {
  return `${n.toLocaleString("en")} ${noun}${n === 1 ? "" : "s"}`;
}

/** @param {string[]} items */
function join(items) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
