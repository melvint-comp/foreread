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

/** Show a model's reply: paragraphs, bullet lists and **bold**, and nothing else. @param {string} text @returns {Node[]} */
export function prose(text) {
  /** @param {string} line */
  const inline = (line) => line.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => (part.startsWith("**") && part.endsWith("**") && part.length > 4 ? h("strong", null, part.slice(2, -2)) : part.replace(/^#+\s+/, "")));
  return text.trim().split(/\n{2,}/).flatMap((block) => {
    const lines = block.split("\n");
    /** @type {Node[]} */
    const out = [];
    /** @type {any} */
    let list = null;
    for (const line of lines) {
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
  });
}

/** @param {number} bytes */
export function size(bytes) {
  if (bytes < 1000) return `${bytes} bytes`;
  return bytes < 1e6 ? `${(bytes / 1000).toFixed(bytes < 1e4 ? 1 : 0)} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}
