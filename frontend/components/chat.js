import { codeOf, messageOf } from "../api/client.js";
import { $, button, h, prose } from "./dom.js";

/**
 * A question box and its answers. Both pages use the same markup.
 * @param {{
 *   ask: (text: string, view: { onStart: () => void, onText: (sofar: string) => void, onStep: (text: string) => void }) => Promise<string | null>,
 *   stop: () => void, waiting: string, title?: string,
 * }} options
 */
export function chat({ ask, stop, waiting, title }) {
  const [talk, form, box, send, halt] = ["#talk", "#ask-form", "#ask", "#send", "#stop"].map($);
  const log = h("div", { class: "log" });
  if (title) talk.append(h("div", { class: "talk-top" }, h("h2", null, title), button("Hide", () => { talk.hidden = true; box.focus(); }, { kind: "link" })));
  talk.append(log);

  /** @param {string} text */
  async function run(text) {
    const step = h("p", { class: "fine" }, waiting);
    const reply = h("div", { class: "reply" });
    const latest = () => { talk.scrollTop = talk.scrollHeight; };
    try {
      const said = await ask(text, {
        onStart: () => {
          talk.hidden = false;
          log.append(h("p", { class: "said" }, text), reply, step);
          box.value = "";
          send.hidden = true;
          halt.hidden = false;
          latest();
        },
        onText: (sofar) => { reply.replaceChildren(...prose(sofar)); latest(); },
        onStep: (line) => { step.textContent = line; },
      });
      if (said !== null) reply.replaceChildren(...prose(said || "The model finished without an answer. Ask again, or choose another model."));
    } catch (error) {
      const settings = ["key-refused", "model-unknown", "no-credit", "router-unreachable"].includes(codeOf(error));
      reply.replaceChildren(h("p", { class: "problem" }, messageOf(error)), ...(settings ? [button("Change model settings", () => $("#model-button").click(), { small: true })] : []));
    } finally {
      step.remove();
      halt.hidden = true;
      send.hidden = false;
      latest();
    }
  }

  halt.addEventListener("click", stop);
  form.addEventListener("submit", (/** @type {Event} */ e) => { e.preventDefault(); const text = box.value.trim(); if (text) run(text); });
  box.addEventListener("keydown", (/** @type {KeyboardEvent} */ e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
}

/** Controls stay off until they work, so nothing typed early is lost. */
export function ready() {
  for (const control of document.querySelectorAll("[data-wait]")) control.removeAttribute("disabled");
}

/** The model's name on the button that changes it. @param {string} model */
export function showModel(model) {
  $("#model-button").replaceChildren(...(model ? ["Model: ", h("span", { class: "num" }, model)] : ["Set up model"]));
}
