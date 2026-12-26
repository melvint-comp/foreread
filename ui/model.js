import { Router, messageOf } from "../runtime/index.js";
import { ask, toast } from "./dialogs.js";
import { h } from "./dom.js";

/**
 * The visitor's own model: which service, which model, which key. Kept in this site's
 * localStorage and sent nowhere but that service.
 *
 * @typedef {{ provider: string, baseUrl: string, model: string, key: string }} Profile
 */

const STORE = "foreread.model";
const VERIFIER = "foreread.openrouter";

/** @type {Record<string, { label: string, baseUrl: string, model: string, models: string[], key: boolean, hint: string }>} */
export const PROVIDERS = {
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-6-luna", models: ["openai/gpt-6-luna", "anthropic/claude-haiku-5.5", "qwen/qwen4-35b-a3b", "mistralai/mistral-5-flash", "google/gemma-4-31b-it:free", "z-ai/glm-5.3:free"], key: true, hint: "Models ending in :free cost nothing but limit how often you can ask." },
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-6-luna", models: ["gpt-6-luna"], key: true, hint: "Use a key with a low spending limit." },
  local: { label: "On this computer", baseUrl: "http://localhost:11434/v1", model: "qwen2.5:3b", models: ["qwen2.5:3b"], key: false, hint: "Nothing leaves your computer. Start Ollama with OLLAMA_ORIGINS set to this page’s address. Choose a model that can call tools." },
  other: { label: "Another service", baseUrl: "", model: "", models: [], key: true, hint: "Any service with an OpenAI-compatible address that allows calls from a browser." },
};

/** @returns {Profile | null} */
export function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
    return saved && typeof saved.baseUrl === "string" && typeof saved.model === "string" ? saved : null;
  } catch { return null; }
}

/** @param {Profile} profile @param {import("../runtime/ledger.js").Ledger} ledger */
export function routerFor(profile, ledger) {
  return new Router({ baseUrl: profile.baseUrl, model: profile.model, key: profile.key, label: PROVIDERS[profile.provider]?.label, ledger });
}

/**
 * @param {import("../runtime/ledger.js").Ledger} ledger
 * @returns {Promise<"saved" | "removed" | "closed">}
 */
export async function openModelPanel(ledger) {
  const saved = loadProfile();
  const provider = h("select", { name: "provider" }, ...Object.entries(PROVIDERS).map(([id, p]) => h("option", { value: id }, p.label)));
  const key = h("input", { type: "password", name: "api-key", autocomplete: "off", spellcheck: "false", placeholder: "sk-…", "data-agent-check": "key" });
  const base = h("input", { type: "url", name: "base-url", spellcheck: "false", required: true });
  const model = h("input", { type: "text", name: "model", list: "model-names", spellcheck: "false", required: true });
  const names = h("datalist", { id: "model-names" });
  const hint = h("p", { class: "fine" });
  const problem = h("p", { class: "problem", role: "alert" });
  const keyRow = h("label", { class: "field" }, "API key", key);
  const connect = h("div", { class: "connect" },
    h("a", { class: "quiet", href: "https://openrouter.ai/auth", onclick: (/** @type {Event} */ event) => { event.preventDefault(); startOpenRouter().catch((e) => { problem.textContent = messageOf(e); }); } }, "Sign in to OpenRouter for a key"),
    h("span", { class: "fine" }, "It brings you back here with the key in place."));

  const show = (/** @type {Partial<Profile> | null} */ from) => {
    const p = PROVIDERS[provider.value];
    base.value = from?.baseUrl ?? p.baseUrl;
    model.value = from?.model ?? p.model;
    names.replaceChildren(...p.models.map((m) => h("option", { value: m })));
    keyRow.hidden = !p.key;
    connect.hidden = provider.value !== "openrouter";
    hint.textContent = p.hint;
  };
  provider.value = saved?.provider && PROVIDERS[saved.provider] ? saved.provider : "openrouter";
  key.value = saved?.key ?? "";
  show(saved);
  let current = provider.value;
  // A key typed for one service must not be saved for another.
  provider.addEventListener("change", () => { if (provider.value === current) return; current = provider.value; key.value = ""; show(null); });

  return new Promise((resolve) => {
    /** @param {"saved" | "removed" | "closed"} how */
    const finish = (how) => { dialog.close(); dialog.remove(); resolve(how); };
    const dialog = h("dialog", { class: "sheet", "aria-labelledby": "model-title" },
      h("form", { method: "dialog", novalidate: true, onsubmit: (/** @type {Event} */ e) => {
        e.preventDefault();
        /** @type {Profile} */
        const profile = { provider: provider.value, baseUrl: base.value.trim(), model: model.value.trim(), key: PROVIDERS[provider.value].key ? key.value.trim() : "" };
        try {
          if (!profile.baseUrl) throw new Error("Enter the service’s address.");
          routerFor(profile, ledger);
          if ((provider.value === "openrouter" || provider.value === "openai") && !profile.key) throw new Error("Paste an API key, or choose “On this computer”.");
          localStorage.setItem(STORE, JSON.stringify(profile));
          finish("saved");
        } catch (error) { problem.textContent = messageOf(error); }
      } },
        h("h2", { id: "model-title", tabindex: "-1", autofocus: true }, "Choose the model that reads for you"),
        h("p", null, "Desks bring their own instructions but no model. They run on yours, so you decide who sees the parts of your draft you lend."),
        h("label", { class: "field" }, "Service", provider), connect, keyRow,
        h("label", { class: "field" }, "Model", model), names,
        h("details", null, h("summary", null, "Service address"), h("label", { class: "field" }, "Address", base)),
        hint, problem,
        h("p", { class: "fine" }, "Your key stays in this browser and goes only to that service."),
        h("div", { class: "answers" },
          h("button", { type: "submit", class: "primary", "data-agent-check": "key-save" }, "Save"),
          h("button", { type: "button", class: "quiet", onclick: () => finish("closed") }, "Close"),
          saved && h("button", { type: "button", class: "quiet end", onclick: () => { localStorage.removeItem(STORE); finish("removed"); } }, "Remove my key"))));
    dialog.addEventListener("cancel", (/** @type {Event} */ e) => { e.preventDefault(); finish("closed"); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** OpenRouter's sign-in with PKCE: the key is made for this page and never passes through a server of ours. */
async function startOpenRouter() {
  const verifier = base64(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = base64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  sessionStorage.setItem(VERIFIER, verifier);
  const url = new URL("https://openrouter.ai/auth");
  url.searchParams.set("callback_url", location.origin + location.pathname);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  const go = await ask({ title: "Leave for OpenRouter?", body: [h("p", null, "You will sign in at openrouter.ai and approve a key for this page. Your draft stays in this tab and will be here when you return.")], yes: "Continue to OpenRouter" });
  if (go) location.href = url.href;
}

/** Finish the sign-in when OpenRouter sends the visitor back. @param {import("../runtime/ledger.js").Ledger} ledger */
export async function finishOpenRouter(ledger) {
  const here = new URL(location.href);
  const code = here.searchParams.get("code");
  const verifier = sessionStorage.getItem(VERIFIER);
  if (!code || !verifier) return false;
  sessionStorage.removeItem(VERIFIER);
  history.replaceState(null, "", here.pathname);
  try {
    const response = await ledger.fetch("https://openrouter.ai/api/v1/auth/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }), redirect: "error" }, { party: "model", purpose: "Finish signing in" });
    const { key } = await response.json();
    if (!response.ok || !key) throw new Error(`OpenRouter answered ${response.status}`);
    localStorage.setItem(STORE, JSON.stringify({ provider: "openrouter", baseUrl: PROVIDERS.openrouter.baseUrl, model: PROVIDERS.openrouter.model, key }));
    toast("Connected to OpenRouter.");
    return true;
  } catch (error) {
    toast(`OpenRouter did not finish signing you in: ${messageOf(error)}. Try again, or paste a key.`);
    return false;
  }
}

/** @param {Uint8Array} bytes */
function base64(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
