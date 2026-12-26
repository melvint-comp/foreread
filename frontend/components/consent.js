import { ask } from "./dialog.js";
import { h } from "./dom.js";

/** @typedef {import("../api/client.js").ConsentRequest} ConsentRequest */

const REMEMBER = /** @type {Record<string, string>} */ ({
  peer: "Allow this network until I close the tab",
  mcp: "Allow this server to list its tools until I close the tab",
  "mcp-call": "Allow every request to this server until I close the tab",
});
const NOTE = /** @type {Record<string, string>} */ ({
  peer: "Its agents run here, in your browser, on the model you chose. The site never receives your key.",
  changed: "The site has published different agents at the same address. Carry on only if you still trust it.",
});

/**
 * The runtime's consent question, in the words a visitor needs: who, why, and exactly
 * what would go out.
 * @param {ConsentRequest} request @returns {Promise<import("../api/client.js").ConsentAnswer>}
 */
export async function askConsent({ kind, origin, network, purpose, text, requestedBy }) {
  const { host } = new URL(origin);
  const remember = h("input", { type: "checkbox" });
  const answer = await ask({
    title: {
      peer: `Contact ${host}?`,
      redirect: `Follow a redirect from ${host}?`,
      changed: `${network} has changed since you last allowed it`,
      mcp: `Connect to tools at ${host}?`,
      "mcp-call": `Send this to ${host}?`,
    }[kind],
    body: [
      h("dl", { class: "facts" },
        h("dt", null, "Address"), h("dd", { class: "num" }, origin),
        h("dt", null, "Why"), h("dd", null, purpose),
        h("dt", null, "Asked by"), h("dd", null, requestedBy ? `An agent on ${requestedBy.origin === location.origin ? "this site" : new URL(requestedBy.origin).host}, named “${requestedBy.agent.replaceAll("_", " ")}”` : "You")),
      ...(text ? [h("p", null, "The exact words that go with the request:"), h("blockquote", { class: "exact num", tabindex: "0" }, text)] : []),
      NOTE[kind] ? h("p", { class: "fine" }, NOTE[kind]) : null,
      REMEMBER[kind] ? h("label", { class: "tick" }, remember, REMEMBER[kind]) : null,
    ],
    yes: kind === "mcp-call" ? "Allow and send" : "Allow",
    no: "Don’t allow",
    read: () => ({ remember: remember.checked }),
  });
  return { allow: answer !== null, remember: typeof answer === "object" && answer?.remember === true };
}

/** @type {import("../api/client.js").Confirm} */
export async function askConfirm({ effect, origin, preview }) {
  const lasting = effect === "irreversible";
  const yes = await ask({
    title: preview.title,
    body: [
      ...preview.lines.map((line) => h("blockquote", { class: "exact" }, line)),
      h("p", { class: "fine" }, `This runs on ${new URL(origin).host}. ${lasting ? "It cannot be undone." : "You can undo it."}`),
    ],
    yes: lasting ? "Yes, do this" : "Make this change", no: "Leave it as it is", danger: lasting,
  });
  return yes !== null;
}
