import { countWords, textOf } from "../engine/draft.js";
import { h, $ } from "../ui/dom.js";
import { overreaches } from "../engine/reading.js";
import { setDraft, standing, state } from "./state.js";

/** The manuscript itself: editable blocks, pencil marks, and slips in the margin. */

const page = $("#page");
const margin = $("#margin");
/** @type {string} */
let drawn = "";
/** @type {string | null} */
let chosen = null;

/** @param {import("../engine/draft.js").Block} block */
function element(block) {
  const tag = block.type === "title" ? "h2" : block.type === "heading" ? (block.level <= 2 ? "h3" : "h4") : block.type === "matter" ? "pre" : "p";
  const node = h(tag, { class: `block ${block.type}`, spellcheck: "true" }, state.draft.text.slice(block.content, block.end));
  node.setAttribute("contenteditable", "plaintext-only");
  if (node.contentEditable !== "plaintext-only") node.setAttribute("contenteditable", "true");
  return node;
}

/** Shape of the page: when only words change, the elements stay and the caret with them. */
function shape() {
  return state.draft.blocks.map((b) => `${b.type}${b.level}`).join();
}

export function drawPage() {
  const nodes = /** @type {any[]} */ ([...page.children]);
  const { blocks, text } = state.draft;
  const editing = page.contains(document.activeElement);
  if (shape() !== drawn || nodes.length !== blocks.length) {
    if (!editing) {
      page.replaceChildren(...blocks.map(element));
      drawn = shape();
    }
  } else {
    blocks.forEach((b, i) => {
      const said = text.slice(b.content, b.end);
      if (nodes[i] !== document.activeElement && nodes[i].textContent !== said) nodes[i].textContent = said;
    });
  }
  const words = countWords(textOf(state.draft, "body"));
  $("#count").textContent = `${words.toLocaleString("en")} words in the main text, ${countWords(textOf(state.draft, "abstract")).toLocaleString("en")} in the abstract`;
  drawMargin();
}

page.addEventListener("input", (/** @type {any} */ event) => {
  const node = event.target.closest?.(".block") ?? document.activeElement;
  const block = state.draft.blocks[[...page.children].indexOf(node)];
  if (!block) return;
  const { text } = state.draft;
  setDraft(text.slice(0, block.content) + node.textContent.replace(/\u00a0/g, " ") + text.slice(block.end));
});
page.addEventListener("focusout", () => requestAnimationFrame(() => { if (!page.contains(document.activeElement)) drawPage(); }));
page.addEventListener("paste", (/** @type {ClipboardEvent} */ event) => {
  // Browsers without plaintext-only would paste markup.
  event.preventDefault();
  document.execCommand("insertText", false, event.clipboardData?.getData("text/plain") ?? "");
});

/** @param {import("../engine/draft.js").Span} span @returns {Range | null} */
function rangeOf({ start, end }) {
  const { blocks } = state.draft;
  const from = blocks.findIndex((b) => start < b.end && end > b.content);
  const last = blocks.findLastIndex((b) => end > b.content && start < b.end);
  const a = page.children[from]?.firstChild;
  const z = page.children[last]?.firstChild;
  if (!a || !z || shape() !== drawn) return null;
  const range = new Range();
  range.setStart(a, clamp(start - blocks[from].content, a));
  range.setEnd(z, clamp(end - blocks[last].content, z));
  return range;
}

/** @param {number} at @param {Node} node */
function clamp(at, node) {
  return Math.max(0, Math.min(at, node.textContent?.length ?? 0));
}

/** @param {string} name @param {Range[]} ranges */
function paint(name, ranges) {
  if (!("highlights" in CSS)) return;
  if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
}

function drawMargin() {
  const entry = state.entries.find((e) => e.id === state.active && e.desk);
  const rows = entry ? standing(entry) : [];
  const open = rows.filter((r) => r.status === "broken" || r.status === "unknown");
  const met = rows.filter((r) => r.status === "met");
  const mayRead = rows.filter((r) => r.status === "unread");

  /** @type {{ node: any, range: Range | null, key: string }[]} */
  const slips = [];
  /** @type {Range[]} */
  const ranges = [];
  for (const row of open) {
    const found = row.spans.map(rangeOf).filter((r) => r !== null);
    ranges.push(...found);
    slips.push({ node: slip(/** @type {import("./state.js").Entry} */ (entry), row), range: found[0] ?? null, key: row.rule.id });
  }
  // References that are fine need one line, not a slip each.
  const clear = state.references.filter((r) => r.tone === "good").length;
  const clearLine = clear > 0 && h("p", { class: "soft" }, `CiteGuard found no retraction for ${clear} of your references.`);
  for (const note of state.references.filter((r) => r.tone !== "good")) {
    const range = rangeOf(note.span);
    slips.push({
      key: note.doi, range,
      node: h("article", { class: `slip outside ${note.tone}${chosen === note.doi ? " chosen" : ""}`, "data-key": note.doi }, h("h3", null, note.tone === "bad" ? "This source was retracted" : "Not checked"), h("p", null, note.text), h("p", { class: "fine" }, "Checked by CiteGuard Desk, a site run by another team.")),
    });
  }
  for (let slot = 0; slot < 6; slot += 1) paint(`pencil-${slot}`, slot === entry?.slot ? ranges : []);
  paint("outside", state.references.filter((r) => r.tone === "bad").map((r) => rangeOf(r.span)).filter((r) => r !== null));
  paint("chosen", slips.filter((s) => s.key === chosen && s.range).map((s) => /** @type {Range} */ (s.range)));

  slips.sort((a, b) => top(a.range) - top(b.range));
  const head = !entry ? (clearLine ? h("div", { class: "margin-head" }, clearLine) : null) : h("div", { class: "margin-head" },
    h("p", null, open.length ? `${entry.name} has ${open.length} ${open.length === 1 ? "note" : "notes"}.` : mayRead.length ? `Nothing to fix yet for ${entry.name}.` : `${entry.name} has nothing more to fix.`),
    mayRead.length > 0 && h("p", { class: "soft" }, `${mayRead.length} more ${mayRead.length === 1 ? "rule needs" : "rules need"} judgement. ${entry.status === "reading" ? "Agents are reading now." : "Use “Run AI review”."}`),
    entry.status === "reading" && entry.activity.size > 0 && h("ul", { class: "activity", "aria-label": "Agents at work" }, ...[...entry.activity.values()].map((line) => h("li", null, line))),
    clearLine,
    met.length > 0 && h("details", null, h("summary", null, `${met.length} ${met.length === 1 ? "rule" : "rules"} met`), h("ul", null, ...met.map((r) => h("li", null, r.rule.title, h("span", { class: "soft" }, ` ${r.found}`))))),
    entry.withheld.length > 0 && h("div", { class: "held" }, h("p", null, h("strong", null, "Kept from this desk")), h("ul", null, ...entry.withheld.map((w) => h("li", null, w)))),
    entry.recorded && h("p", { class: "soft" }, entry.recorded));
  margin.replaceChildren(...[head, ...slips.map((s) => s.node)].filter(Boolean));
  if (!entry && !state.references.length) margin.replaceChildren(h("p", { class: "margin-empty" }, "Invite a desk. Its notes appear here, beside the words they are about."));
  place(slips, head);
}

/** @param {Range | null} range */
function top(range) {
  return range ? range.getBoundingClientRect().top : -Infinity;
}

/** Put each slip level with its mark, and push down any that would overlap. @param {{ node: any, range: Range | null }[]} slips @param {any} head */
function place(slips, head) {
  const beside = getComputedStyle(margin).getPropertyValue("--beside").trim() === "1";
  margin.style.minHeight = "";
  if (!beside) { slips.forEach(({ node }) => { node.style.top = ""; }); return; }
  const origin = margin.getBoundingClientRect().top;
  let floor = head ? head.offsetHeight + 16 : 0;
  for (const { node, range } of slips) {
    const at = Math.max(range ? top(range) - origin - 6 : 0, floor);
    node.style.top = `${at}px`;
    floor = at + node.offsetHeight + 12;
  }
  margin.style.minHeight = `${floor}px`;
}

/** @param {import("./state.js").Entry} entry @param {ReturnType<typeof standing>[number]} row */
function slip(entry, row) {
  const { rule, found, finding, add } = row;
  const warn = finding && overreaches(finding.note);
  const host = rule.source ? new URL(rule.source).host : "";
  return h("article", { class: `slip slot-${entry.slot}${chosen === rule.id ? " chosen" : ""}`, "data-key": rule.id },
    h("h3", null, rule.title),
    warn && h("p", { class: "problem" }, "This note asks for something outside the desk’s rules. Do not act on it."),
    h("p", null, found),
    row.status === "unknown" && finding && h("p", { class: "soft" }, "The reader could not settle this."),
    finding?.quote && !row.spans.length && h("p", { class: "soft" }, "You have changed these words since. Run the review again."),
    add.length > 0 && h("button", { type: "button", class: "quiet small mend", onclick: () => addSections(add) }, add.length === 1 ? `Add “${add[0]}”` : `Add ${add.length} headings`),
    h("details", null, h("summary", null, "The rule"), h("blockquote", null, rule.quote), host && h("p", { class: "fine" }, h("a", { href: rule.source, target: "_blank", rel: "noopener noreferrer" }, host), entry.standing === "unofficial" ? `, read on ${entry.desk?.checked}` : "")),
    h("p", { class: "by" }, row.by === "check" ? "Measured by code" : finding?.verdict === "missing" ? "Judged by an agent that read every part it needed" : "Judged by an agent, quote verified"));
}

/** @param {string[]} names */
function addSections(names) {
  const { text, sections, references, acknowledgements } = state.draft;
  const level = "#".repeat(sections[0]?.level ?? 2);
  const at = Math.min(acknowledgements?.start ?? Infinity, references?.start ?? Infinity, text.length);
  const block = names.map((n) => `${level} ${n}\n\n[Write this section]\n\n`).join("");
  const before = text.slice(0, at).trimEnd();
  setDraft(`${before}\n\n${block}${text.slice(at)}`, { undo: "Undo adding the heading" });
}

/** @param {string} key */
export function choose(key) {
  chosen = key;
  drawMargin();
  const mark = CSS.highlights?.get("chosen")?.values().next().value;
  if (mark instanceof Range) {
    const { top: y } = mark.getBoundingClientRect();
    if (y < 110 || y > innerHeight - 220) window.scrollBy({ top: y - innerHeight / 3, behavior: "smooth" });
  }
}

margin.addEventListener("click", (/** @type {any} */ event) => {
  const node = event.target.closest(".slip");
  if (node && !event.target.closest("button, a, summary")) choose(node.dataset.key);
});

/** Clicking marked words picks the slip about them. */
page.addEventListener("click", (/** @type {MouseEvent} */ event) => {
  const entry = state.entries.find((e) => e.id === state.active);
  const at = document.caretPositionFromPoint?.(event.clientX, event.clientY);
  if (!entry || !at) return;
  const block = state.draft.blocks[[...page.children].findIndex((c) => c.contains(at.offsetNode))];
  if (!block) return;
  const offset = block.content + at.offset;
  const row = standing(entry).find((r) => r.status !== "met" && r.spans.some((s) => offset >= s.start && offset <= s.end));
  if (row) { chosen = row.rule.id; drawMargin(); }
});

let resizing = 0;
window.addEventListener("resize", () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(drawMargin); });
document.fonts?.ready.then(drawMargin);
