import { h } from "./dom.js";

/**
 * Show a modal dialog and wait for the answer. Escape and the close button always mean no.
 * @template T
 * @param {{ title: string, body: (Node | string)[], yes: string, no?: string | null, read?: () => T, wide?: boolean, danger?: boolean }} options
 * @returns {Promise<T | true | null>}
 */
export function ask({ title, body, yes, no = "Not now", read, wide = false, danger = false }) {
  return new Promise((resolve) => {
    const id = `d${crypto.randomUUID().slice(0, 8)}`;
    /** @param {any} value */
    const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    const dialog = h("dialog", { class: wide ? "sheet wide" : "sheet", "aria-labelledby": id },
      h("form", { method: "dialog", onsubmit: (/** @type {Event} */ e) => { e.preventDefault(); finish(read ? read() : true); } },
        // Focus starts on the heading, so a stray Enter cannot agree to anything.
        h("h2", { id, tabindex: "-1", autofocus: true }, title),
        ...body,
        h("div", { class: "answers" },
          h("button", { type: "submit", class: danger ? "primary danger" : "primary" }, yes),
          no !== null && h("button", { type: "button", class: "quiet", onclick: () => finish(null) }, no))));
    dialog.addEventListener("cancel", (/** @type {Event} */ e) => { e.preventDefault(); finish(null); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/**
 * The runtime's consent question, in the words a visitor needs: who, why, and exactly
 * what would go out.
 * @param {import("../runtime/index.js").ConsentRequest} request
 * @returns {Promise<import("../runtime/index.js").ConsentAnswer>}
 */
export async function askConsent(request) {
  const { kind, origin, network, purpose, text, requestedBy } = request;
  const host = new URL(origin).host;
  const remember = h("input", { type: "checkbox" });
  const title = {
    peer: `Contact ${host}?`,
    redirect: `Follow a redirect from ${host}?`,
    changed: `${network} has changed since you last allowed it`,
    mcp: `Connect to tools at ${host}?`,
    "mcp-call": `Send this to ${host}?`,
  }[kind];
  const answer = await ask({
    title,
    body: [
      h("dl", { class: "facts" },
        h("dt", null, "Address"), h("dd", null, origin),
        h("dt", null, "Why"), h("dd", null, purpose),
        h("dt", null, "Asked by"), h("dd", null, requestedBy ? `An agent on ${requestedBy.origin === location.origin ? "this site" : new URL(requestedBy.origin).host}, named “${requestedBy.agent.replaceAll("_", " ")}”` : "You")),
      ...(text ? [h("p", null, "The exact words that go with the request:"), h("blockquote", { class: "exact" }, text)] : []),
      ...(kind === "peer" ? [h("p", { class: "fine" }, "Its agents run here, in your browser, on the model you chose. The site never receives your key.")] : []),
      ...(kind === "changed" ? [h("p", { class: "fine" }, "The site has published different agents at the same address. Carry on only if you still trust it.")] : []),
      ...(kind === "peer" || kind === "mcp" || kind === "mcp-call" ? [h("label", { class: "tick" }, remember, "Allow this address until I close the tab")] : []),
    ],
    yes: kind === "mcp-call" ? "Allow and send" : "Allow",
    no: "Don’t allow",
    read: () => ({ remember: remember.checked }),
  });
  return { allow: answer !== null, remember: typeof answer === "object" && answer?.remember === true };
}

/** @type {import("../runtime/actions.js").Confirm} */
export async function askConfirm({ effect, origin, preview }) {
  const yes = await ask({
    title: preview.title,
    body: [
      ...preview.lines.map((line) => h("blockquote", { class: "exact" }, line)),
      h("p", { class: "fine" }, `This runs on ${new URL(origin).host}. ${effect === "irreversible" ? "It cannot be undone." : "You can undo it."}`),
    ],
    yes: effect === "irreversible" ? "Yes, do this" : "Make this change",
    no: "Leave it as it is",
    danger: effect === "irreversible",
  });
  return yes !== null;
}

/** @param {string} text @param {{ label: string, run: () => void } | null} [action] */
export function toast(text, action = null) {
  document.querySelector(".toast")?.remove();
  const node = h("div", { class: "toast", role: "status" }, h("span", null, text),
    action && h("button", { type: "button", onclick: () => { node.remove(); action.run(); } }, action.label));
  document.body.append(node);
  setTimeout(() => node.remove(), action ? 9000 : 5000);
}
