/**
 * Read a manuscript (Markdown or plain text) into named parts. Every part keeps its
 * character offsets, so a note in the margin can always point at the words it is about.
 *
 * @typedef {{ start: number, end: number }} Span
 * @typedef {Span & { type: "matter" | "title" | "heading" | "text", level: number, content: number }} Block
 * @typedef {Span & { heading: string, level: number, body: number, head: Span }} Section
 * @typedef {{
 *   text: string, blocks: Block[], sections: Section[], title: Span | null, authors: Span[],
 *   abstract: Section | null, references: Section | null, acknowledgements: Section | null, matter: string,
 * }} Draft
 * @typedef {"title" | "authors" | "abstract" | "body" | "references"} Part
 */

/** @type {Part[]} */
export const PARTS = ["title", "authors", "abstract", "body", "references"];

const NAMES = {
  abstract: /^(abstract|summary)$/i,
  references: /^(references|bibliography|literature cited|works cited)$/i,
  acknowledgements: /^(acknowledge?ments?|acknowledgments? and funding|funding)$/i,
};

/** @param {string} source @returns {Draft} */
export function parseDraft(source) {
  const text = source.replace(/\r\n?/g, "\n");
  /** @type {Block[]} */
  const blocks = [];
  let at = 0;
  let matter = "";
  const front = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);
  if (front) {
    matter = front[1];
    at = front[0].length;
    blocks.push({ type: "matter", start: 0, end: front[0].trimEnd().length, level: 0, content: 0 });
  }
  const pattern = /[^\n]+(?:\n(?![ \t]*(?:\n|$|#{1,6}[ \t]))[^\n]+)*/g;
  pattern.lastIndex = at;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const raw = match[0];
    if (!raw.trim()) continue;
    const start = match.index;
    const heading = /^(#{1,6})[ \t]+/.exec(raw);
    if (heading && raw.includes("\n")) {
      // A heading runs to the end of its line; what follows is its own block.
      const stop = start + raw.indexOf("\n");
      blocks.push({ type: "heading", start, end: stop, level: heading[1].length, content: start + heading[0].length });
      pattern.lastIndex = stop + 1;
      continue;
    }
    blocks.push({ type: heading ? "heading" : "text", start, end: start + raw.trimEnd().length, level: heading ? heading[1].length : 0, content: start + (heading?.[0].length ?? 0) });
  }

  /** @param {Block} b */
  const say = (b) => text.slice(b.content, b.end).replace(/[*_`]/g, "").replace(/^\d+(\.\d+)*\.?\s+/, "").trim();

  // The title is the front matter's, or the first top heading, or the first line.
  /** @type {Span | null} */
  let title = null;
  const titled = /^title:[ \t]*(.+)$/m.exec(matter);
  const first = blocks.find((b) => b.type !== "matter");
  if (titled) {
    const value = titled[1].trim().replace(/^(['"])(.*)\1$/, "$2");
    const begin = text.indexOf(value, 4 + titled.index);
    title = { start: begin, end: begin + value.length };
  } else if (first && !(first.type === "heading" && NAMES.abstract.test(say(first)))) {
    if (first.type === "heading" ? first.level === 1 : first.end - first.start <= 250) {
      first.type = "title";
      title = { start: first.content, end: first.end };
    }
  }

  /** @type {Section[]} */
  const sections = [];
  for (const [i, block] of blocks.entries()) {
    if (block.type !== "heading") continue;
    const next = blocks.slice(i + 1).find((b) => b.type === "heading" && b.level <= block.level);
    sections.push({ heading: say(block), level: block.level, start: block.start, end: next?.start ?? text.length, body: Math.min(block.end + 1, text.length), head: { start: block.content, end: block.end } });
  }

  // Whatever stands between the title and the first heading is the author block.
  /** @type {Span[]} */
  const authors = [];
  const listed = /^authors?:\s*\n([\s\S]*?)(?=^\S|$(?![\s\S]))/m.exec(matter);
  if (listed) {
    const begin = text.indexOf(listed[0]);
    authors.push({ start: begin, end: begin + listed[0].trimEnd().length });
  } else if (title) {
    for (const block of blocks.slice(blocks.findIndex((b) => b.type === "title") + 1)) {
      if (block.type !== "text") break;
      if (sections.length === 0) break;
      authors.push({ start: block.start, end: block.end });
    }
  }

  /** @param {RegExp} name */
  const find = (name) => sections.find((s) => name.test(s.heading)) ?? null;
  return {
    text, blocks, sections, title, authors, matter,
    abstract: find(/^abstract$/i) ?? find(NAMES.abstract),
    references: find(NAMES.references),
    acknowledgements: find(NAMES.acknowledgements),
  };
}

/** The spans that make up one part. @param {Draft} draft @param {Part | "whole"} part @returns {Span[]} */
export function spansOf(draft, part) {
  if (part === "title") return draft.title ? [draft.title] : [];
  if (part === "authors") return [...draft.authors, ...(draft.acknowledgements ? [draft.acknowledgements] : [])];
  if (part === "abstract") return draft.abstract ? [{ start: draft.abstract.body, end: draft.abstract.end }] : [];
  if (part === "references") return draft.references ? [{ start: draft.references.body, end: draft.references.end }] : [];
  const skip = [draft.references, ...(part === "body" ? [draft.abstract, draft.acknowledgements] : [])].filter((s) => s !== null);
  return draft.blocks
    .filter((b) => b.type === "text" || b.type === "heading")
    .filter((b) => !skip.some((s) => b.start >= s.start && b.start < s.end) && !draft.authors.some((a) => a.start === b.start))
    .map(({ start, end }) => ({ start, end }));
}

/** @param {Draft} draft @param {Part | "whole"} part */
export function textOf(draft, part) {
  return spansOf(draft, part).map(({ start, end }) => draft.text.slice(start, end).trim()).filter(Boolean).join("\n\n");
}

/** Count words the way an editor would: no markup, no link targets, no citation keys. @param {string} text */
export function countWords(text) {
  const prose = text
    .replace(/^#{1,6}[ \t].*$/gm, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[@[^\]]*\]|\\cite\w*\{[^}]*\}|\[\d+(?:\s*[,–-]\s*\d+)*\]/g, " ")
    .replace(/[*_`~]/g, "");
  return prose.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

/** Each entry of the reference list. @param {Draft} draft @returns {(Span & { doi: string | null })[]} */
export function referencesOf(draft) {
  const list = draft.references;
  if (!list) return [];
  /** @type {(Span & { doi: string | null })[]} */
  const entries = [];
  const pattern = /[^\n]+/g;
  pattern.lastIndex = list.body;
  for (let m = pattern.exec(draft.text); m && m.index < list.end; m = pattern.exec(draft.text)) {
    if (!m[0].trim() || /^#/.test(m[0])) continue;
    const starts = /^\s*(?:\[?\d+[\].)]|[-*]\s|[A-Z][\p{L}'’-]+,?\s)/u.test(m[0]);
    if (starts || !entries.length) entries.push({ start: m.index, end: m.index + m[0].length, doi: null });
    else entries[entries.length - 1].end = m.index + m[0].length;
  }
  for (const entry of entries) {
    entry.doi = /\b10\.\d{4,9}\/[^\s"<>]+/.exec(draft.text.slice(entry.start, entry.end))?.[0].replace(/[.,;)\]]+$/, "") ?? null;
  }
  return entries;
}

/**
 * Find a quotation in the draft. Forgives case, spacing, curly quotes and emphasis marks,
 * and nothing else: a paraphrase is not found.
 * @param {Draft} draft @param {string} quote @param {Span[]} [within] @returns {Span | null}
 */
export function locate(draft, quote, within) {
  const needle = fold(quote.replace(/^["'“”‘’\s]+|["'“”‘’\s.…]+$/g, "")).text;
  if (needle.length < 8) return null;
  for (const area of within ?? [{ start: 0, end: draft.text.length }]) {
    const hay = fold(draft.text.slice(area.start, area.end));
    const found = hay.text.indexOf(needle);
    if (found >= 0) return { start: area.start + hay.map[found], end: area.start + hay.map[found + needle.length - 1] + 1 };
  }
  return null;
}

/** @param {string} text */
function fold(text) {
  let out = "";
  /** @type {number[]} */
  const map = [];
  for (let i = 0; i < text.length; i += 1) {
    let c = text[i].toLowerCase();
    if (c.length !== 1) c = text[i];
    if ("*_`\u00ad".includes(c)) continue;
    if ("“”«»".includes(c)) c = '"';
    else if ("‘’".includes(c)) c = "'";
    else if ("–—‑".includes(c)) c = "-";
    if (/\s/.test(c)) {
      if (out.endsWith(" ") || !out) continue;
      c = " ";
    }
    out += c;
    map.push(i);
  }
  return { text: out, map };
}
