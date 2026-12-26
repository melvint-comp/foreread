/**
 * Build an element. Text always goes in as text, so nothing a model, a draft or another
 * site wrote can become markup.
 * @param {string} tag
 * @param {Record<string, any> | null} [props]
 * @param {...(Node | string | null | undefined | false)} children
 * @returns {any}
 */
export function h(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "class") node.className = value;
    else if (key in node && typeof value !== "string") /** @type {any} */ (node)[key] = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false).map((c) => /** @type {Node | string} */ (c)));
  return node;
}

/** @param {string} selector @returns {any} */
export function $(selector) {
  const found = document.querySelector(selector);
  if (!found) throw new Error(`Missing element ${selector}`);
  return found;
}

/** @param {string} label @param {() => void} run @param {{ kind?: "primary" | "quiet" | "link", small?: boolean, disabled?: boolean, focus?: string }} [how] */
export const button = (label, run, { kind = "quiet", small = false, disabled = false, focus } = {}) =>
  h("button", { type: "button", class: `${kind}${small ? " small" : ""}`, disabled, "data-focus": focus, onclick: run }, label);

/** Numbers, times, sizes, DOIs and addresses are set in the monospace. @param {string | number} value */
export const num = (value) => h("span", { class: "num" }, String(value));

/** @param {string} label @param {any} control @param {string} [help] */
export const field = (label, control, help) => h("div", { class: "field" }, h("label", null, h("span", null, label), control), help && h("p", { class: "fine" }, help));

/** Bars where text will be. @param {number} lines */
export const skeleton = (lines) => h("div", { class: "skeleton", "aria-hidden": "true" }, ...Array.from({ length: lines }, () => h("span", null)));

/** Redraw part of the page without taking the keyboard's place away. @param {Element} place @param {(Node | false | null)[]} nodes */
export function redraw(place, nodes) {
  const held = place.contains(document.activeElement) ? /** @type {any} */ (document.activeElement).dataset.focus : "";
  place.replaceChildren(.../** @type {Node[]} */ (nodes.filter(Boolean)));
  if (held) refocus(held);
}

/** Focus the control with this name, or the first one of its group when it is gone. @param {string} name @returns {boolean} */
export function refocus(name) {
  const group = name.split(":").slice(0, 2).join(":");
  const all = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[data-focus]")]);
  const node = all.find((n) => n.dataset.focus === name) ?? all.find((n) => n.dataset.focus?.startsWith(`${group}:`));
  node?.focus({ preventScroll: true });
  return node !== undefined;
}

/** Show a model's reply: paragraphs, bullet lists and **bold**, and nothing else. @param {string} text @returns {Node[]} */
export function prose(text) {
  /** @param {string} line */
  const inline = (line) => line.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => (part.startsWith("**") && part.endsWith("**") && part.length > 4 ? h("strong", null, part.slice(2, -2)) : part.replace(/^#+\s+/, "")));
  /** @type {Node[]} */
  const out = [];
  /** @type {any} */
  let list = null;
  for (const line of text.trim().split("\n")) {
    const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      if (!list) out.push((list = h("ul", null)));
      list.append(h("li", null, ...inline(item[1])));
    } else {
      list = null;
      if (line.trim()) out.push(h("p", null, ...inline(line)));
    }
  }
  return out;
}

/** @param {number} bytes */
export function size(bytes) {
  if (bytes < 1000) return `${bytes} bytes`;
  return bytes < 1e6 ? `${(bytes / 1000).toFixed(bytes < 1e4 ? 1 : 0)} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

/** @param {number} n @param {string} one @param {string} [many] */
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
