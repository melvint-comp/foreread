import { Ledger, Runtime, codeOf, messageOf } from "../runtime/index.js";
import { readDesk } from "../engine/desk.js";
import { PARTS, countWords, referencesOf, textOf } from "../engine/draft.js";
import { openManuscript } from "../engine/import.js";
import { ask, askConfirm, askConsent, toast } from "../ui/dialogs.js";
import { $, h, prose, size } from "../ui/dom.js";
import { finishOpenRouter, loadProfile, openModelPanel, routerFor } from "../ui/model.js";
import { draftContext, lendTo } from "../engine/reading.js";
import { ownActions } from "./actions.js";
import { drawPage } from "./page-view.js";
import { RecordingRouter, ReplayRouter } from "./replay.js";
import { changed, clashes, invited, keptDraft, newEntry, onChange, setDraft, standing, state, tally } from "./state.js";

/** @typedef {import("./state.js").Entry} Entry */

const CITEGUARD = "https://citeguard-desk.netlify.app/citeguard_desk";
const PART_NAMES = { title: "Title", authors: "Authors and acknowledgements", abstract: "Abstract", body: "Main text", references: "References" };

const ledger = new Ledger();
/** @type {Runtime} */
let runtime;
/** @type {AbortController | null} */
let running = null;

const pins = {
  /** @param {string} key */
  get: (key) => localStorage.getItem(`foreread.pin.${key}`),
  /** @param {string} key @param {string} hash */
  set: (key, hash) => localStorage.setItem(`foreread.pin.${key}`, hash),
};

/* ---------- Desks ---------- */

/** @param {string} url */
const entryFor = (url) => state.entries.find((e) => e.url === url);

/** A desk's consent card: what it may read, and that nothing goes back. @param {Entry} entry @param {string} text */
async function invite(entry, text) {
  const ticks = PARTS.map((part) => {
    const words = countWords(textOf(state.draft, part));
    const box = h("input", { type: "checkbox", value: part });
    box.checked = entry.parts.includes(part) && words > 0;
    box.disabled = words === 0;
    return { box, row: h("label", { class: "tick" }, box, `${PART_NAMES[part]}, ${words ? `${words.toLocaleString("en")} words` : "not in this draft"}`) };
  });
  const answer = await ask({
    title: `Invite ${entry.name}?`,
    body: [
      h("p", null, `Foreread will fetch this desk’s rules and agents from ${new URL(entry.url).host}. They run here, sealed: they cannot call any address, and nothing goes back.`),
      entry.standing === "unofficial" && h("p", { class: "fine" }, entry.about),
      entry.hostile && h("p", { class: "problem" }, entry.about),
      h("fieldset", { class: "lend" }, h("legend", null, "Its agents may read"), ...ticks.map((t) => t.row)),
      text && h("blockquote", { class: "exact" }, text),
      h("p", { class: "fine" }, "When an agent reads, the parts you tick go to the model you chose, and to no one else. The desk stays invited until you close this tab or remove it."),
    ].filter(Boolean),
    yes: "Invite this desk",
    read: () => ({ parts: ticks.filter((t) => t.box.checked).map((t) => /** @type {import("./state.js").Part} */ (t.box.value)) }),
  });
  return answer && typeof answer === "object" ? { allow: true, remember: true, grants: answer } : { allow: false };
}

/** @type {import("../runtime/index.js").Host} */
const host = {
  confirm: askConfirm,
  consent: (request) => {
    const entry = request.kind === "peer" ? entryFor(request.url) : null;
    return entry ? invite(entry, request.requestedBy === "you" ? "" : request.text) : askConsent(request);
  },
};

/** The runtime has fetched and validated a peer. If it is a desk, seal it and lend it the draft. @param {import("../runtime/index.js").Peer} peer @param {any} grants */
async function onPeer(peer, grants) {
  const file = peer.manifest["x-foreread-desk"];
  if (typeof file !== "string") return null;
  const desk = readDesk(await peer.readJson(file));
  const entry = entryFor(peer.url);
  if (!entry) return null;
  entry.desk = desk;
  entry.name = desk.name;
  entry.hash = peer.hash;
  if (grants?.parts) entry.parts = grants.parts;
  entry.read = new Set();
  changed();
  return { sealed: true, lend: lendTo(entry, () => state.draft, changed) };
}

/** @param {Entry} entry */
async function meet(entry) {
  state.active = entry.id;
  entry.status = "meeting";
  entry.problem = "";
  changed();
  const from = ledger.entries.length;
  try {
    await runtime.meet(entry.url, { purpose: `Invite ${entry.name}` });
    entry.withheld = ledger.entries.slice(from).filter((e) => e.kind === "blocked" && e.detail?.wanted).map((e) => String(e.detail?.wanted));
    entry.status = "invited";
  } catch (error) {
    entry.status = entry.desk ? "invited" : codeOf(error) === "declined" ? "waiting" : "failed";
    entry.problem = codeOf(error) === "declined" ? "" : messageOf(error);
  }
  changed();
}

/** @param {Entry} entry */
function sendAway(entry) {
  runtime.remembered.delete(new URL(entry.url).origin);
  Object.assign(entry, newEntry(entry, entry.slot));
  changed();
}

/** Keep one line for each agent now at work, so a reading can be watched. @param {Entry} entry @param {import("../runtime/index.js").RunEvent} event */
function follow(entry, { type, id, agent, tool, input }) {
  if (type === "agent-end") { entry.activity.delete(id); return; }
  if (type === "tool-end") return;
  const rule = /** @type {any} */ (input)?.rule_id ?? entry.desk?.rules.find((r) => input === r.id)?.id;
  const title = entry.desk?.rules.find((r) => r.id === rule)?.title;
  const who = title ? `${agent.replaceAll("_", " ")}, “${title}”` : agent.replaceAll("_", " ");
  const name = type === "agent-start" ? who : (entry.activity.get(id) ?? who).split(": ")[0];
  const part = /** @type {any} */ (input)?.part;
  const doing = { website_get_rules: "looking up the rule", website_read_draft: `reading the ${part === "body" ? "main text" : part}`, website_file_finding: "writing a note", close_reader: "sending out readers" }[tool ?? ""] ?? "thinking";
  entry.activity.set(id, `${name}: ${doing}`);
}

/** @param {Entry} entry @param {{ recorded?: boolean }} [how] */
async function read(entry, { recorded = false } = {}) {
  if (running) { toast("Something is still running. Stop it first, or wait for it to finish."); return; }
  if (!recorded && !(await ensureModel())) return;
  const live = runtime.router;
  running = new AbortController();
  entry.status = "reading";
  entry.problem = "";
  entry.findings.clear();
  entry.read.clear();
  entry.activity.clear();
  entry.recorded = "";
  state.active = entry.id;
  changed();
  try {
    if (recorded) {
      const recording = await (await ledger.fetch(new URL("recording.json", import.meta.url).href, {}, { party: "site", purpose: "Load the recorded reading" })).json();
      runtime.router = /** @type {any} */ (new ReplayRouter(recording));
      entry.recorded = `Replayed. A model (${recording.model}) gave these answers about the sample on ${recording.date}. No model is running now.`;
    }
    // A small model may stop before every rule is read, so what is left gets one more pass.
    for (let pass = 1; pass <= 2 && tally(entry).unread; pass += 1) {
      const left = standing(entry).filter((r) => r.status === "unread").map((r) => r.rule.id);
      entry.summary = await runtime.callPeer(entry.url, {
        request: `Read the draft for these rules: ${left.join(", ")}.`, purpose: `Have ${entry.name} read the draft`,
        sly: draftContext(state.draft, entry.parts), signal: running.signal, onEvent: (event) => { follow(entry, event); changed(); },
      });
    }
    const { unread } = tally(entry);
    if (unread) entry.problem = `${unread} ${unread === 1 ? "rule was" : "rules were"} left unread. Run the review again, or choose a stronger model.`;
  } catch (error) {
    entry.problem = codeOf(error) === "stopped" ? "Stopped." : messageOf(error);
  } finally {
    runtime.router = live;
    running = null;
    entry.status = "invited";
    changed();
  }
}

async function addDesk(address = "") {
  const field = h("input", { type: "url", required: true, value: address, placeholder: "https://desk.example.org/name_of_desk" });
  const answer = await ask({
    title: "Add a desk by its address",
    body: [h("p", null, "Any venue can publish a desk. Paste its network address. You will be asked before anything is fetched."), h("label", { class: "field" }, "Desk address", field)],
    yes: "Add this desk", read: () => field.value.trim(),
  });
  if (typeof answer !== "string") return;
  try {
    const url = new URL(answer);
    const clean = `${url.origin}${url.pathname.replace(/\/$/, "")}`;
    if (!entryFor(clean)) {
      runtime.added.add(url.origin);
      state.entries.push(newEntry({ id: `desk-${state.entries.length + 1}`, url: clean, name: url.host, home: url.origin, about: "Added by you." }, 5));
    }
    await meet(/** @type {Entry} */ (entryFor(clean)));
  } catch { toast("That is not a web address. A desk’s address looks like https://desk.example.org/name_of_desk."); }
}

/* ---------- Outside help ---------- */

async function checkReferences() {
  const refs = referencesOf(state.draft).filter((r) => r.doi).slice(0, 8);
  if (!refs.length) { toast("No DOIs were found in the reference list."); return; }
  if (running) { toast("Something is still running."); return; }
  running = new AbortController();
  changed();
  state.references = [];
  try {
    await runtime.useShared(CITEGUARD, {
      action: "audit_doi", purpose: "Look up whether the works you cite were retracted. Only these DOIs are sent", signal: running.signal,
      calls: refs.map((r) => ({ query: String(r.doi) })),
      onResult: (i, result, error) => {
        const verdict = readAudit(result, error);
        state.references.push({ span: { start: refs[i].start, end: refs[i].end }, doi: String(refs[i].doi), ...verdict });
        changed();
      },
    });
    const bad = state.references.filter((r) => r.tone === "bad").length;
    toast(bad ? `${bad} of your references ${bad === 1 ? "has" : "have"} been retracted. See the notes.` : "CiteGuard found no retractions among the references it could check.");
  } catch (error) {
    if (codeOf(error) !== "declined") toast(messageOf(error));
  } finally {
    running = null;
    changed();
  }
}

/** CiteGuard's answer is another site's data: read only the fields we know, and say "not checked" otherwise. @param {any} result @param {string | null} error @returns {{ tone: "bad" | "good" | "plain", text: string }} */
export function readAudit(result, error) {
  if (error) return { tone: "plain", text: error };
  const paper = result?.paper ?? result;
  const retracted = [paper?.isRetracted, paper?.is_retracted, paper?.directRetracted, paper?.retracted].find((v) => typeof v === "boolean");
  const title = typeof paper?.title === "string" ? paper.title.slice(0, 160) : "";
  if (retracted === undefined) return { tone: "plain", text: "CiteGuard could not check this one." };
  return retracted ? { tone: "bad", text: `${title || "This work"}. Cite it only to discuss the retraction, or replace it.` } : { tone: "good", text: title };
}

/* ---------- Model and chat ---------- */

function useProfile() {
  const profile = loadProfile();
  try { runtime.router = profile ? routerFor(profile, ledger) : null; } catch { runtime.router = null; }
  $("#model-button").textContent = runtime.router ? `Model: ${runtime.router.model.split("/").pop()}` : "Set up model";
}

async function ensureModel() {
  if (runtime.router) return true;
  await openModelPanel(ledger);
  useProfile();
  return runtime.router !== null;
}

/** @param {string} text */
async function askEditor(text) {
  if (running) { toast("Something is still running. Stop it first, or wait for it to finish."); return; }
  if (!(await ensureModel())) return;
  const talk = $("#talk");
  const doing = h("p", { class: "doing" }, "Your editor is thinking.");
  const reply = h("div", { class: "reply" });
  talk.hidden = false;
  if (!talk.children.length) talk.append(h("div", { class: "talk-top" }, h("span", null, "Your editor"), h("button", { type: "button", class: "link", onclick: () => { talk.hidden = true; } }, "Hide")));
  talk.append(h("p", { class: "said" }, text), doing, reply);
  $("#ask").value = "";
  running = new AbortController();
  toggleRunning(true);
  let streamed = "";
  try {
    const answer = await runtime.ask(text, {
      sly: draftContext(state.draft, PARTS), signal: running.signal,
      onText: (delta) => { streamed += delta; reply.replaceChildren(...prose(streamed)); talk.scrollTop = talk.scrollHeight; },
      onEvent: (event) => { doing.textContent = describe(event); changed(); },
    });
    reply.replaceChildren(...prose(answer || "The model finished without an answer. Ask again, or choose another model."));
  } catch (error) {
    reply.replaceChildren(h("p", { class: "problem" }, messageOf(error)));
    if (["key-refused", "model-unknown", "no-credit", "router-unreachable"].includes(codeOf(error))) reply.append(h("button", { type: "button", class: "quiet", onclick: () => $("#model-button").click() }, "Change model settings"));
  } finally {
    doing.remove();
    running = null;
    toggleRunning(false);
    talk.scrollTop = talk.scrollHeight;
    changed();
  }
}

/** @param {boolean} on */
function toggleRunning(on) {
  $("#stop").hidden = !on;
  $("#send").hidden = on;
}

/** @param {import("../runtime/index.js").RunEvent} event */
function describe({ type, agent, tool, site }) {
  const who = agent.replaceAll("_", " ") + (site ? ` at ${new URL(site).host}` : "");
  if (type === "tool-start" && tool?.startsWith("website_")) return `The ${who} is using ${tool.slice(8).replaceAll("_", " ")}.`;
  return `The ${who} is working.`;
}

/* ---------- Drawing ---------- */

/** @param {Entry} entry */
function venue(entry) {
  const { broken, unread } = tally(entry);
  const canReplay = entry.replay && !runtime.router && state.sample;
  const line = {
    waiting: entry.hostile ? "Hostile test desk" : entry.kind,
    meeting: "Waiting for your answer",
    failed: entry.problem,
    reading: `Reading. ${entry.findings.size} of ${entry.findings.size + unread} rules settled`,
    invited: "",
  }[entry.status];
  const button = (/** @type {string} */ text, /** @type {() => void} */ run, main = false) => h("button", { type: "button", class: main ? "primary small" : "quiet small", onclick: run }, text);
  return h("li", { class: `venue slot-${entry.slot}${state.active === entry.id ? " active" : ""}` },
    h("div", { class: "row" }, h("button", { type: "button", class: "name", "aria-pressed": String(state.active === entry.id), onclick: () => { state.active = entry.id; changed(); } }, h("span", { class: "stroke" }), entry.name),
      (entry.status === "waiting" || entry.status === "failed") && button(entry.status === "failed" ? "Try again" : "Invite", () => meet(entry))),
    h("p", { class: "state" }, line || h("span", null, h("strong", null, broken ? `${broken} to fix` : "Nothing to fix"), unread ? `, ${unread} ${unread === 1 ? "needs" : "need"} AI review` : "")),
    entry.problem && entry.status === "invited" && h("p", { class: "state" }, entry.problem),
    h("div", { class: "do" },
      entry.status === "invited" && state.active === entry.id && canReplay && button("Replay a recorded reading", () => read(entry, { recorded: true }), true),
      entry.status === "invited" && state.active === entry.id && button(entry.findings.size ? "Run AI review again" : "Run AI review", () => read(entry), !entry.findings.size && !canReplay),
      entry.status === "invited" && state.active === entry.id && button("Remove", () => sendAway(entry)),
      entry.status === "reading" && button("Stop", () => running?.abort())));
}

function draw() {
  $("#rail").replaceChildren(...state.entries.map(venue));
  const refs = referencesOf(state.draft).filter((r) => r.doi).length;
  $("#outside").replaceChildren(
    h("p", null, "CiteGuard Desk is another team’s site. It looks up retractions and sees only the DOIs."),
    h("button", { type: "button", class: "quiet", disabled: !refs || running !== null, onclick: checkReferences }, refs ? `Check ${refs} references` : "No DOIs in this draft"));
  $("#compare-button").disabled = invited().filter((e) => !e.hostile).length < 2;
  $("#source").textContent = state.sample ? "Sample draft. The paper and its authors are invented." : state.source || "Your draft, kept in this tab only.";
  const last = state.undo.at(-1);
  $("#undo-button").hidden = !last;
  $("#undo-button").textContent = last?.label ?? "";
  const next = state.entries.find((e) => e.id === state.active);
  $("#opening").hidden = invited().length > 0 || !state.sample;
  $("#lead").textContent = `Invite ${next?.name ?? "a desk"}`;
  drawPage();
}

function drawSent() {
  const sent = ledger.byOrigin().filter((o) => o.party === "peer").reduce((sum, o) => sum + o.sent, 0);
  $("#sent").textContent = size(sent);
}

/* ---------- Dialogs ---------- */

function compare() {
  const rows = invited().filter((e) => !e.hostile).map((entry) => ({ entry, ...tally(entry), open: standing(entry).filter((r) => r.status === "broken") })).sort((a, b) => a.broken - b.broken);
  const found = clashes();
  const [best, next] = rows;
  const unread = rows.reduce((sum, r) => sum + r.unread, 0);
  ask({
    title: best.broken === next?.broken ? `${best.entry.name} and ${next.entry.name} have equally many rules left to fix` : `${best.entry.name} has the fewest rules left to fix`,
    wide: true, yes: "Done", no: null,
    body: [
      unread > 0 && h("p", null, `${unread} rules still need AI review, so this can change. Run each desk’s AI review to settle them.`),
      h("table", { class: "compare" },
        h("thead", null, h("tr", null, ...["Desk", "To fix", "Met", "Not read yet", "What to change"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, ...rows.map((r) => h("tr", null,
          h("th", { scope: "row" }, r.entry.name), h("td", { class: "num" }, `${r.broken}`), h("td", { class: "num" }, `${r.met}`), h("td", { class: "num" }, `${r.unread + r.unknown}`),
          h("td", null, r.open.length ? h("ul", null, ...r.open.map((o) => h("li", null, `${o.rule.title}. ${o.found}`))) : "Nothing"))))),
      h("div", null, h("h3", null, found.length ? "One version cannot satisfy both" : "No rules conflict between these desks"),
        ...found.map((c) => h("div", { class: "clash" }, h("p", null, h("strong", null, `${c.a.desk} and ${c.b.desk}. `), c.why), h("p", { class: "fine" }, `“${c.a.rule.quote}”`), h("p", { class: "fine" }, `“${c.b.rule.quote}”`)))),
    ].filter((part) => part !== false),
  });
}

function openLedger() {
  const origins = ledger.byOrigin();
  const venues = origins.filter((o) => o.party === "peer" || o.party === "mcp");
  const model = origins.filter((o) => o.party === "model");
  const sent = venues.reduce((sum, o) => sum + o.sent, 0);
  // The browser keeps its own list. Anything on it that the runtime did not record is shown.
  const known = new Set([location.origin, ...origins.map((o) => o.origin)]);
  const strays = [...new Set(performance.getEntriesByType("resource").map((e) => new URL(e.name).origin))].filter((o) => o !== "null" && !known.has(o));
  const row = (/** @type {typeof origins[number]} */ o) => h("li", null, `${new URL(o.origin).host}: ${o.requests} ${o.requests === 1 ? "request" : "requests"}, ${size(o.sent)} sent`);
  ask({
    title: "What left this tab", wide: true, yes: "Done", no: null,
    body: [
      h("p", { class: "ledger-figure" }, `${size(sent)} of content sent to other sites`),
      h("p", null, "Fetching a desk’s public files tells its host that someone asked for them, as opening any web page does. It carries nothing from your draft."),
      venues.length ? h("ul", null, ...venues.map(row)) : h("p", null, "No other site has been contacted."),
      sent > 0 && h("p", { class: "fine" }, "Bytes sent to another site are requests you approved, such as the DOIs you asked CiteGuard to check. The list below has the exact words."),
      h("h3", null, "Your model"),
      model.length ? h("ul", null, ...model.map(row)) : h("p", null, "No model has been asked anything."),
      model.length > 0 && h("p", { class: "fine" }, "This includes the parts of the draft you lent, your questions and the desks’ instructions. Choose “On this computer” to keep it all here."),
      h("p", { class: "fine" }, strays.length ? `The browser also reports requests to ${strays.join(", ")}.` : "The browser’s own request list shows no other addresses."),
      h("h3", null, "In order"),
      h("ul", { class: "trail", tabindex: "0", "aria-label": "Everything this tab did, newest first" }, ...ledger.entries.filter((e) => e.party !== "site").slice(-300).reverse().map((e) => h("li", null,
        h("time", null, new Date(e.at).toLocaleTimeString("en-GB")),
        h("span", { class: e.kind }, [e.origin && e.kind !== "call" ? new URL(e.origin).host : "", e.summary + (e.kind === "request" ? `, ${size(e.sent ?? 0)} sent` : ""), e.detail?.arguments ? JSON.stringify(e.detail.arguments) : ""].filter(Boolean).join(": "))))),
    ],
  });
}

async function openDraft() {
  const field = h("textarea", { rows: "9", placeholder: "Paste the whole paper here. Headings can be Markdown (## Methods) or lines on their own." });
  const answer = await ask({
    title: "Open your own draft",
    body: [
      h("p", null, "It is read in this tab and kept only until you close it."),
      h("p", null, h("button", { type: "button", class: "quiet", onclick: () => $("#file").click() }, "Choose a file"), h("span", { class: "fine" }, "  Word, LaTeX, Markdown or plain text")),
      h("label", { class: "field" }, "Or paste it", field),
    ],
    yes: "Use this text", read: () => field.value,
  });
  if (typeof answer === "string" && answer.trim()) setDraft(answer, { sample: false, source: "Your draft, kept in this tab only.", fresh: true });
}

$("#file").addEventListener("change", async (/** @type {any} */ event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  try {
    const { text, note } = await openManuscript(file);
    if (!text.trim()) throw new Error("There is no text in this file.");
    document.querySelector("dialog")?.dispatchEvent(new Event("cancel", { cancelable: true }));
    setDraft(text, { sample: false, source: `${file.name}, kept in this tab only.`, fresh: true });
    if (note) toast(note);
  } catch (error) { toast(messageOf(error)); }
});

function saveCopy() {
  const link = h("a", { href: URL.createObjectURL(new Blob([state.draft.text], { type: "text/markdown" })), download: "draft.md" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ---------- Start ---------- */

async function start() {
  const base = new URL("../", import.meta.url).href.replace(/\/$/, "");
  const [{ manifest, network }, listings, sample] = await Promise.all([
    Runtime.loadOwn(base, ledger),
    ledger.fetch(`${base}/desks.json`, {}, { party: "site", purpose: "Load the list of desks" }).then((r) => r.json()),
    ledger.fetch(new URL("sample.md", import.meta.url).href, {}, { party: "site", purpose: "Load the sample draft" }).then((r) => r.text()),
  ]);
  runtime = new Runtime({ base, manifest, network, actions: ownActions(), host, ledger, onPeer, pins });
  // ?only=lantern,meridian shows part of the list. ?desk=<address> comes from a desk's own page.
  const link = new URL(location.href).searchParams;
  const only = link.get("only")?.split(",");
  state.entries = listings.map(newEntry).filter((/** @type {Entry} */ e) => !only || only.includes(e.id));
  const wanted = link.get("desk") ?? "";
  const first = entryFor(wanted) ?? state.entries[0];
  state.active = first?.id ?? null;
  const kept = keptDraft();
  setDraft(kept?.text || sample, { sample: kept ? kept.sample : true, source: kept?.source ?? "" });

  $("#lead").addEventListener("click", () => meet(state.entries.find((e) => e.id === state.active) ?? state.entries[0]));
  $("#open-button").addEventListener("click", openDraft);
  $("#add-button").addEventListener("click", () => addDesk());
  $("#compare-button").addEventListener("click", compare);
  $("#ledger-button").addEventListener("click", openLedger);
  $("#save-button").addEventListener("click", saveCopy);
  $("#undo-button").addEventListener("click", () => { const last = state.undo.pop(); if (last) setDraft(last.text); });
  $("#model-button").addEventListener("click", async () => { await openModelPanel(ledger); useProfile(); changed(); });
  $("#stop").addEventListener("click", () => running?.abort());
  $("#ask-form").addEventListener("submit", (/** @type {Event} */ e) => { e.preventDefault(); const text = $("#ask").value.trim(); if (text) askEditor(text); });
  $("#ask").addEventListener("keydown", (/** @type {KeyboardEvent} */ e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#ask-form").requestSubmit(); } });

  await finishOpenRouter(ledger);
  useProfile();
  ledger.watch(drawSent);
  onChange(draw);
  changed();
  // Controls stay off until they work, so nothing typed early is lost.
  for (const control of document.querySelectorAll("[data-wait]")) control.removeAttribute("disabled");
  // A link may suggest an unlisted desk. The visitor still has to add it, and is asked again before contact.
  if (wanted && !entryFor(wanted)) addDesk(wanted);
  // For scripts/record.mjs, on this computer only.
  if (location.hostname === "localhost") Object.assign(window, { foreread: { state, runtime, ledger, read, RecordingRouter } });
}

start().catch((error) => {
  $("#page").textContent = `Foreread could not start: ${messageOf(error)}`;
});
