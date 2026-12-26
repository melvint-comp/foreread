import { $, button, h, num } from "../../components/dom.js";

/** The draft itself: editable blocks, and the marks painted on them. */

/** @typedef {import("../../api/client.js").Workspace} Workspace */

/** @param {Workspace} ws @param {{ openDraft: () => void }} actions */
export function manuscript(ws, { openDraft }) {
  const page = $("#page");
  let drawn = "";
  /** The draft as this page last left it. */
  let known = "";
  /**
   * Where each element's words are in the draft. Typing can split or empty a paragraph, so
   * the draft's own blocks stop matching the elements until the page is drawn again.
   * @type {{ start: number, end: number }[]}
   */
  let places = [];

  const shape = () => ws.state.draft.blocks.map((b) => `${b.type}${b.level}`).join();

  /** @param {import("../../api/client.js").Block} block */
  function element(block) {
    const tag = block.type === "title" ? "h2" : block.type === "heading" ? (block.level <= 2 ? "h3" : "h4") : block.type === "matter" ? "pre" : "p";
    const node = h(tag, { class: `block ${block.type}`, spellcheck: "true" }, ws.state.draft.text.slice(block.content, block.end));
    node.setAttribute("contenteditable", "plaintext-only");
    if (node.contentEditable !== "plaintext-only") node.setAttribute("contenteditable", "true");
    return node;
  }

  function sync() {
    const { blocks, text } = ws.state.draft;
    if (shape() !== drawn || page.children.length !== blocks.length || !blocks.length) {
      drawn = shape();
      page.replaceChildren(...(blocks.length ? blocks.map(element) : [h("div", { class: "empty" }, h("p", null, "This draft is empty."), button("Open my own draft", openDraft), button("Bring back the sample", ws.restoreSample, { kind: "link" }))]));
    } else {
      blocks.forEach((b, i) => {
        const said = text.slice(b.content, b.end);
        if (page.children[i].textContent !== said) page.children[i].textContent = said;
      });
    }
    places = blocks.map((b) => ({ start: b.content, end: b.end }));
    known = text;
  }

  function draw() {
    // While the author types, the elements stay and the caret with them.
    if (ws.state.draft.text !== known || !page.contains(document.activeElement)) sync();
    $("#source").textContent = ws.state.sample ? "Sample draft. The paper and its authors are invented." : ws.state.source || "Your draft, kept in this tab only.";
    $("#count").replaceChildren(num(ws.words("body").toLocaleString("en")), " words in the main text, ", num(ws.words("abstract").toLocaleString("en")), " in the abstract");
    const undo = $("#undo-button");
    undo.hidden = !ws.state.undo.length;
    undo.textContent = ws.state.undo.at(-1)?.label ?? "";
  }

  /** The point `at` characters into an element, which a browser may have cut into several text nodes. @param {Element} node @param {number} at @returns {[Node, number]} */
  function point(node, at) {
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let left = Math.max(0, at);
    /** @type {[Node, number]} */
    let last = [node, 0];
    for (let text = walk.nextNode(); text; text = walk.nextNode()) {
      const { length } = /** @type {Text} */ (text);
      if (left <= length) return [text, left];
      left -= length;
      last = [text, length];
    }
    return last;
  }

  /** @param {import("../../api/client.js").Span} span @returns {Range | null} */
  function rangeOf({ start, end }) {
    const overlaps = (/** @type {{ start: number, end: number }} */ p) => start < p.end && end > p.start;
    const from = places.findIndex(overlaps);
    const last = places.findLastIndex(overlaps);
    if (from < 0) return null;
    const range = new Range();
    range.setStart(...point(page.children[from], start - places[from].start));
    range.setEnd(...point(page.children[last], end - places[last].start));
    return range;
  }

  /** @param {string} name @param {Range[]} ranges */
  function paint(name, ranges) {
    if (!("highlights" in CSS)) return;
    if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
    else CSS.highlights.delete(name);
  }

  /** Where in the draft a click landed, or -1. @param {MouseEvent} event */
  function offsetAt(event) {
    const at = document.caretPositionFromPoint?.(event.clientX, event.clientY);
    const index = at ? [...page.children].findIndex((c) => c.contains(at.offsetNode)) : -1;
    if (!at || !places[index]) return -1;
    const before = new Range();
    before.setStart(page.children[index], 0);
    before.setEnd(at.offsetNode, at.offset);
    return places[index].start + before.toString().length;
  }

  page.addEventListener("input", (/** @type {any} */ event) => {
    const node = event.target.closest?.(".block") ?? document.activeElement;
    const index = [...page.children].indexOf(node);
    const place = places[index];
    if (!place) return;
    const said = node.textContent.replace(/\u00a0/g, " ");
    const grew = said.length - (place.end - place.start);
    const { text } = ws.state.draft;
    known = text.slice(0, place.start) + said + text.slice(place.end);
    const span = { ...place };
    place.end += grew;
    for (const later of places.slice(index + 1)) { later.start += grew; later.end += grew; }
    ws.edit(span, said);
  });
  page.addEventListener("focusout", () => requestAnimationFrame(() => { if (!page.contains(document.activeElement)) draw(); }));
  page.addEventListener("paste", (/** @type {ClipboardEvent} */ event) => {
    // Browsers without plaintext-only would paste markup.
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData?.getData("text/plain") ?? "");
  });
  $("#undo-button").addEventListener("click", ws.undo);
  $("#save-button").addEventListener("click", () => {
    const link = h("a", { href: URL.createObjectURL(new Blob([ws.state.draft.text], { type: "text/markdown" })), download: "draft.md" });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  return { draw, rangeOf, paint, offsetAt, page };
}
