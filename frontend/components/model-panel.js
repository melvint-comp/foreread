import { PROVIDERS, forgetProfile, loadProfile, messageOf, openRouterAddress, saveProfile } from "../api/client.js";
import { answer, ask } from "./dialog.js";
import { button, field, h } from "./dom.js";

/** The visitor's own model: which service, which model, which key. */
export async function openModelPanel() {
  const saved = loadProfile();
  const provider = h("select", { name: "provider" }, ...Object.entries(PROVIDERS).map(([id, p]) => h("option", { value: id }, p.label)));
  const key = h("input", { type: "password", class: "num", name: "api-key", autocomplete: "off", spellcheck: "false", placeholder: "sk-…", "data-agent-check": "key" });
  const base = h("input", { type: "url", class: "num", name: "base-url", spellcheck: "false" });
  const model = h("input", { type: "text", class: "num", name: "model", list: "model-names", spellcheck: "false" });
  const names = h("datalist", { id: "model-names" });
  const hint = h("p", { class: "fine" });
  const keyRow = field("API key", key, "It stays in this browser and goes only to that service.");
  const signIn = h("p", { class: "beside" },
    h("a", { class: "quiet", href: "https://openrouter.ai/auth", onclick: (/** @type {Event} */ e) => { e.preventDefault(); leaveForOpenRouter(); } }, "Sign in to OpenRouter for a key"),
    h("span", { class: "fine" }, "It brings you back here with the key in place."));

  /** @param {import("../api/client.js").Profile | null} from */
  const show = (from) => {
    const p = PROVIDERS[provider.value];
    base.value = from?.baseUrl ?? p.baseUrl;
    model.value = from?.model ?? p.model;
    names.replaceChildren(...p.models.map((m) => h("option", { value: m })));
    keyRow.hidden = !p.key;
    signIn.hidden = provider.value !== "openrouter";
    hint.textContent = p.hint;
  };
  provider.value = saved && PROVIDERS[saved.provider] ? saved.provider : "openrouter";
  key.value = saved?.key ?? "";
  show(saved);
  let current = provider.value;
  // A key typed for one service must not be saved for another.
  provider.addEventListener("change", () => { if (provider.value === current) return; current = provider.value; key.value = ""; show(null); });

  await ask({
    title: "Choose the model that reads for you",
    body: [
      h("p", null, "Desks bring their own instructions but no model. They run on yours, so you decide who sees the parts of your draft you lend."),
      field("Service", provider), signIn, keyRow, field("Model", model), names, hint,
      h("details", null, h("summary", null, "Service address"), field("Address", base)),
    ],
    yes: "Save", no: "Close", yesProps: { "data-agent-check": "key-save" },
    read: () => saveProfile({ provider: provider.value, baseUrl: base.value.trim(), model: model.value.trim(), key: PROVIDERS[provider.value].key ? key.value.trim() : "" }),
    extra: saved && button("Remove my key", () => { forgetProfile(); answer(key, null); }, { kind: "link" }),
  });
}

async function leaveForOpenRouter() {
  const go = await ask({ title: "Leave for OpenRouter?", body: [h("p", null, "You will sign in at openrouter.ai and approve a key for this page. Your draft stays in this tab and will be here when you return.")], yes: "Continue to OpenRouter", no: "Stay here" });
  if (!go) return;
  try { location.href = await openRouterAddress(); } catch (error) { await ask({ title: "OpenRouter could not be opened", body: [h("p", null, messageOf(error))], yes: "Close", no: null }); }
}
