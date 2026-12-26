import { h, refocus } from "./dom.js";

/**
 * Show a modal dialog and wait for the answer. Escape and the second button always mean no.
 * `read` collects the answer. If it throws, the reason is shown and the dialog stays open.
 * @template T
 * @param {{ title: string, body: (Node | string | false | null)[], yes: string, no?: string | null, read?: () => T, wide?: boolean, danger?: boolean, yesProps?: Record<string, any>, extra?: Node | null }} options
 * @returns {Promise<T | true | null>}
 */
export function ask({ title, body, yes, no = "Not now", read, wide = false, danger = false, yesProps, extra = null }) {
  return new Promise((resolve) => {
    const id = `d${crypto.randomUUID().slice(0, 8)}`;
    const opener = /** @type {any} */ (document.activeElement)?.dataset?.focus;
    const problem = h("p", { class: "problem", role: "alert" });
    /** @param {any} value */
    const finish = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
      // The control that opened this may have been redrawn while the dialog was up.
      if (opener) requestAnimationFrame(() => { if (document.activeElement === document.body) refocus(opener); });
    };
    const agree = () => {
      try { finish(read ? read() : true); } catch (error) { problem.textContent = /** @type {Error} */ (error).message; }
    };
    const dialog = h("dialog", { class: wide ? "wide" : "", "aria-labelledby": id },
      h("form", { method: "dialog", novalidate: true, onsubmit: (/** @type {Event} */ e) => { e.preventDefault(); agree(); } },
        // Focus starts on the heading, so a stray Enter cannot agree to anything.
        h("h2", { id, tabindex: "-1", autofocus: true }, title),
        ...body, problem,
        h("div", { class: "answers" },
          h("button", { type: "submit", class: danger ? "primary danger" : "primary", ...yesProps }, yes),
          no !== null && h("button", { type: "button", class: "quiet", onclick: () => finish(null) }, no),
          extra)));
    dialog.addEventListener("cancel", (/** @type {Event} */ e) => { e.preventDefault(); finish(null); });
    dialog.addEventListener("done", (/** @type {CustomEvent} */ e) => finish(e.detail));
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Close the dialog a control sits in, with an answer. @param {Element} inside @param {unknown} answer */
export const answer = (inside, answer) => inside.closest("dialog")?.dispatchEvent(new CustomEvent("done", { detail: answer }));

/** @param {string} text */
export function toast(text) {
  document.querySelector(".toast")?.remove();
  if (!text) return;
  const node = h("p", { class: "toast", role: "status" }, text);
  document.body.append(node);
  setTimeout(() => node.remove(), 6000);
}
