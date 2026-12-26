import { ActionRegistry, Ledger, Runtime, messageOf } from "./runtime/index.js";
import { readDesk } from "./engine/desk.js";
import { runCheck } from "./engine/checks.js";
import { PARTS, parseDraft } from "./engine/draft.js";
import { draftContext, lendTo } from "./engine/reading.js";
import { askConfirm, askConsent, toast } from "./ui/dialogs.js";
import { $, h, prose } from "./ui/dom.js";
import { finishOpenRouter, loadProfile, openModelPanel, routerFor } from "./ui/model.js";

/** A desk's own page: its rules, a place to try them, and its front desk to talk to. */

const ledger = new Ledger();
const base = new URL("./", import.meta.url).href.replace(/\/$/, "");
/** @type {import("./engine/reading.js").Reading} */
const reading = { desk: null, parts: [...PARTS], read: new Set(), findings: new Map() };
let draft = parseDraft("");
/** @type {Runtime} */
let runtime;
/** @type {AbortController | null} */
let running = null;

function draw() {
  const has = draft.text.trim() !== "";
  $("#rules").replaceChildren(...(reading.desk?.rules ?? []).map((rule) => {
    const finding = reading.findings.get(rule.id);
    const outcome = has && rule.check ? runCheck(draft, rule.check) : null;
    const status = outcome?.status ?? (finding && (finding.verdict === "met" ? "met" : finding.verdict === "unclear" ? "unknown" : "broken"));
    const host = rule.source && new URL(rule.source).origin !== location.origin ? new URL(rule.source).host : "";
    return h("li", null,
      h("h3", null, rule.title),
      h("blockquote", null, rule.quote, host && h("span", { class: "fine" }, " ", h("a", { href: rule.source, target: "_blank", rel: "noopener noreferrer" }, host))),
      status ? h("p", { class: `result ${status}` }, outcome?.found || finding?.note || "") : h("p", { class: "fine" }, rule.check ? "Measured by code" : "Judged by a reading agent"),
      finding?.quote && h("p", { class: "fine" }, `“${finding.quote}”`));
  }));
}

function useProfile() {
  const profile = loadProfile();
  try { runtime.router = profile ? routerFor(profile, ledger) : null; } catch { runtime.router = null; }
  $("#model-button").textContent = runtime.router ? `Model: ${runtime.router.model.split("/").pop()}` : "Set up model";
}

/** @param {string} text */
async function askDesk(text) {
  if (running) return;
  if (!runtime.router) { await openModelPanel(ledger); useProfile(); }
  if (!runtime.router) return;
  const reply = h("div", { class: "reply" }, h("p", { class: "fine" }, "The desk is working."));
  $("#talk").append(h("p", { class: "said" }, text), reply);
  $("#ask").value = "";
  $("#stop").hidden = false;
  $("#send").hidden = true;
  running = new AbortController();
  reading.read.clear();
  let streamed = "";
  try {
    const answer = await runtime.ask(text, {
      sly: draft.text.trim() ? draftContext(draft, PARTS) : {}, signal: running.signal,
      onText: (delta) => { streamed += delta; reply.replaceChildren(...prose(streamed)); },
    });
    reply.replaceChildren(...prose(answer || "The model finished without an answer. Ask again, or choose another model."));
  } catch (error) {
    reply.replaceChildren(h("p", { class: "problem" }, messageOf(error)));
  } finally {
    running = null;
    $("#stop").hidden = true;
    $("#send").hidden = false;
  }
}

async function start() {
  const [{ manifest, network }, rules] = await Promise.all([
    Runtime.loadOwn(base, ledger),
    ledger.fetch(`${base}/desk.json`, {}, { party: "site", purpose: "Load this desk's rules" }).then((r) => r.json()),
  ]);
  reading.desk = readDesk(rules);
  const actions = new ActionRegistry();
  for (const action of lendTo(reading, () => draft, draw)) actions.register(action);
  runtime = new Runtime({ base, manifest, network, actions, ledger, host: { consent: askConsent, confirm: askConfirm } });
  $("#draft").addEventListener("input", (/** @type {any} */ e) => { draft = parseDraft(e.target.value); reading.findings.clear(); draw(); });
  $("#model-button").addEventListener("click", async () => { await openModelPanel(ledger); useProfile(); });
  $("#stop").addEventListener("click", () => running?.abort());
  $("#ask-form").addEventListener("submit", (/** @type {Event} */ e) => { e.preventDefault(); const text = $("#ask").value.trim(); if (text) askDesk(text); });
  $("#ask").addEventListener("keydown", (/** @type {KeyboardEvent} */ e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#ask-form").requestSubmit(); } });
  $("#copy").addEventListener("click", () => navigator.clipboard.writeText(document.body.dataset.url ?? "").then(() => toast("Address copied."), () => toast("The browser did not allow copying. Select the address instead.")));
  await finishOpenRouter(ledger);
  useProfile();
  draw();
  // Controls stay off until they work, so nothing typed early is lost.
  for (const control of document.querySelectorAll("[data-wait]")) control.removeAttribute("disabled");
}

start().catch((error) => { $("#rules").replaceChildren(h("li", null, h("p", { class: "problem" }, `This desk could not start: ${messageOf(error)}`))); });
