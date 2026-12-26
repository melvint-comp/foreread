/**
 * The one place this interface meets the rest of Foreread. It loads the site's published
 * files, runs desks through the runtime, and hands views plain data. Nothing here touches the
 * page: questions to the visitor go out through the `host` a view passes in.
 */
import { ActionRegistry, Ledger, Router, Runtime, codeOf, messageOf } from "../../runtime/index.js";
import { runCheck } from "../../engine/checks.js";
import { readDesk } from "../../engine/desk.js";
import { PARTS, countWords, parseDraft, referencesOf, textOf } from "../../engine/draft.js";
import { draftContext, lendTo, overreaches } from "../../engine/reading.js";

export { PARTS, codeOf, messageOf, overreaches };

/**
 * @typedef {import("../../app/state.js").Entry} Entry
 * @typedef {import("../../engine/draft.js").Part} Part
 * @typedef {import("../../engine/draft.js").Span} Span
 * @typedef {import("../../engine/draft.js").Block} Block
 * @typedef {import("../../engine/desk.js").Rule} Rule
 * @typedef {import("../../runtime/index.js").ConsentRequest} ConsentRequest
 * @typedef {import("../../runtime/index.js").ConsentAnswer} ConsentAnswer
 * @typedef {import("../../runtime/index.js").RunEvent} RunEvent
 * @typedef {import("../../runtime/actions.js").Confirm} Confirm
 * @typedef {{ provider: string, baseUrl: string, model: string, key: string }} Profile
 * @typedef {Awaited<ReturnType<typeof openWorkspace>>} Workspace
 * @typedef {ReturnType<Workspace["standing"]>[number]} Row
 * @typedef {{
 *   invite: (entry: Entry, text: string) => Promise<Part[] | null>,
 *   consent: (request: ConsentRequest) => Promise<ConsentAnswer>,
 *   confirm: Confirm,
 *   chooseModel: () => Promise<void>,
 *   say: (text: string) => void,
 * }} WorkspaceHost
 */

const SITE = new URL("../../", import.meta.url).href.replace(/\/$/, "");

/* ---------- The visitor's model ---------- */

const PROFILE = "foreread.model";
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
    const saved = JSON.parse(localStorage.getItem(PROFILE) ?? "null");
    return saved && typeof saved.baseUrl === "string" && typeof saved.model === "string" ? saved : null;
  } catch { return null; }
}

/** @param {Profile} profile @param {Ledger} ledger */
const routerFor = (profile, ledger) => new Router({ ...profile, label: PROVIDERS[profile.provider]?.label, ledger });

/** Check a profile and keep it in this browser. Throws with the reason when it cannot work. @param {Profile} profile */
export function saveProfile(profile) {
  if (!profile.baseUrl) throw new Error("Enter the service’s address.");
  routerFor(profile, new Ledger());
  if ((profile.provider === "openrouter" || profile.provider === "openai") && !profile.key) throw new Error("Paste an API key, or choose “On this computer”.");
  localStorage.setItem(PROFILE, JSON.stringify(profile));
}

export const forgetProfile = () => localStorage.removeItem(PROFILE);

/** Point a runtime at the saved model. Returns the model's short name, or "" when none is set. @param {Runtime} runtime @param {Ledger} ledger */
function connect(runtime, ledger) {
  const profile = loadProfile();
  try { runtime.router = profile ? routerFor(profile, ledger) : null; } catch { runtime.router = null; }
  return runtime.router?.model.split("/").pop() ?? "";
}

/** Where to go to sign in to OpenRouter. The key is made for this page and passes through no server of ours. */
export async function openRouterAddress() {
  const verifier = base64(crypto.getRandomValues(new Uint8Array(48)));
  sessionStorage.setItem(VERIFIER, verifier);
  const url = new URL("https://openrouter.ai/auth");
  url.searchParams.set("callback_url", location.origin + location.pathname);
  url.searchParams.set("code_challenge", base64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))));
  url.searchParams.set("code_challenge_method", "S256");
  return url.href;
}

/** Finish the sign-in when OpenRouter sends the visitor back. Returns what to tell them, or "". @param {Ledger} ledger */
async function finishSignIn(ledger) {
  const here = new URL(location.href);
  const code = here.searchParams.get("code");
  const verifier = sessionStorage.getItem(VERIFIER);
  if (!code || !verifier) return "";
  sessionStorage.removeItem(VERIFIER);
  history.replaceState(null, "", here.pathname);
  try {
    const { baseUrl, model } = PROVIDERS.openrouter;
    const response = await ledger.fetch(`${baseUrl}/auth/keys`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }), redirect: "error" }, { party: "model", purpose: "Finish signing in" });
    const { key } = await response.json();
    if (!response.ok || !key) throw new Error(`OpenRouter answered ${response.status}`);
    saveProfile({ provider: "openrouter", baseUrl, model, key });
    return "Connected to OpenRouter.";
  } catch (error) {
    return `OpenRouter did not finish signing you in: ${messageOf(error)}. Try again, or paste a key.`;
  }
}

/** @param {Uint8Array} bytes */
function base64(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** @param {Ledger} ledger @param {string} path @param {string} purpose */
async function published(ledger, path, purpose) {
  const response = await ledger.fetch(`${SITE}/${path}`, {}, { party: "site", purpose });
  if (!response.ok) throw new Error(`${path} is missing (error ${response.status}).`);
  return response;
}

/* ---------- The workspace: one draft, many desks ---------- */

const CITEGUARD = "https://citeguard-desk.netlify.app/citeguard_desk";
const DOING = /** @type {Record<string, string>} */ ({ website_get_rules: "looking up the rule", website_file_finding: "writing a note", close_reader: "sending out readers" });

const pins = {
  /** @param {string} key */
  get: (key) => localStorage.getItem(`foreread.pin.${key}`),
  /** @param {string} key @param {string} hash */
  set: (key, hash) => localStorage.setItem(`foreread.pin.${key}`, hash),
};

/** @param {WorkspaceHost} host */
export async function openWorkspace(host) {
  // Only Foreread's own site has these; a desk's page loads this file without them.
  const [store, { ownActions }, { deskAddress, entryFor, termsFor }, { RecordingRouter, ReplayRouter }] = await Promise.all([
    import("../../app/state.js"), import("../../app/actions.js"), import("../../app/guests.js"), import("../../app/replay.js"),
  ]);
  const { changed, clashes, invited, keptDraft, newEntry, setDraft, standing, state, tally } = store;
  const ledger = new Ledger();
  const [{ manifest, network }, listings, sample] = await Promise.all([
    Runtime.loadOwn(SITE, ledger),
    published(ledger, "desks.json", "Load the list of desks").then((r) => r.json()),
    published(ledger, "app/sample.md", "Load the sample draft").then((r) => r.text()),
  ]);

  /** @type {AbortController | null} */
  let running = null;
  let replaying = false;
  /** Desks whose files are on their way, after the visitor said yes. @type {Set<string>} */
  const fetching = new Set();

  const runtime = new Runtime({
    base: SITE, manifest, network, actions: ownActions(), ledger, onPeer: termsFor, pins,
    host: {
      confirm: host.confirm,
      consent: async (request) => {
        // The invitation names the desk's own site. A file it keeps elsewhere gets the plain question, which names that address.
        const entry = request.kind === "peer" && new URL(request.url).origin === request.origin ? entryFor(request.url) : undefined;
        if (!entry) return host.consent(request);
        const parts = await host.invite(entry, request.requestedBy ? request.text : "");
        if (!parts) return { allow: false };
        fetching.add(entry.id);
        changed();
        return { allow: true, remember: true, grants: { parts } };
      },
    },
  });

  /** One thing runs at a time, and Stop ends it. @template T @param {(signal: AbortSignal) => Promise<T>} work */
  async function alone(work) {
    running = new AbortController();
    changed();
    try { return await work(running.signal); } finally { running = null; changed(); }
  }

  /** @returns {boolean} Whether something else is still going. The visitor is told. */
  function busy() {
    if (running) host.say("Something is still running. Stop it first, or wait for it to finish.");
    return running !== null;
  }

  async function hasModel() {
    if (runtime.router) return true;
    await host.chooseModel();
    return runtime.router !== null;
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
      const declined = codeOf(error) === "declined";
      entry.status = entry.desk ? "invited" : declined ? "waiting" : "failed";
      entry.problem = declined ? "" : messageOf(error);
    }
    fetching.delete(entry.id);
    changed();
  }

  /** Keep one line for each agent now at work, so a reading can be watched. @param {Entry} entry @param {RunEvent} event */
  function follow(entry, { type, id, agent, tool, input }) {
    if (type === "agent-end") { entry.activity.delete(id); return; }
    if (type === "tool-end") return;
    const given = /** @type {any} */ (input);
    const title = entry.desk?.rules.find((r) => r.id === (given?.rule_id ?? input))?.title;
    const agentName = agent.replaceAll("_", " ");
    const who = type === "agent-start" ? (title ? `${agentName}, “${title}”` : agentName) : (entry.activity.get(id) ?? agentName).split(": ")[0];
    const doing = tool === "website_read_draft" ? `reading the ${given?.part === "body" ? "main text" : given?.part}` : DOING[tool ?? ""] ?? "thinking";
    entry.activity.set(id, `${who}: ${doing}`);
  }

  /** @param {Entry} entry @param {{ recorded?: boolean }} [how] */
  async function read(entry, { recorded = false } = {}) {
    if (busy() || (!recorded && !(await hasModel()))) return;
    Object.assign(entry, { status: "reading", problem: "", recorded: "" });
    entry.findings.clear();
    entry.read.clear();
    entry.activity.clear();
    state.active = entry.id;
    await alone(async (signal) => {
      try {
        if (recorded) {
          const recording = await (await published(ledger, "app/recording.json", "Load the recorded reading")).json();
          replaying = true;
          runtime.router = /** @type {any} */ (new ReplayRouter(recording));
          entry.recorded = `Replayed. A model (${recording.model}) gave these answers about the sample on ${recording.date}. No model is running now.`;
        }
        // A small model may stop before every rule is read, so what is left gets one more pass.
        for (let pass = 1; pass <= 2 && tally(entry).unread; pass += 1) {
          const left = standing(entry).filter((r) => r.status === "unread").map((r) => r.rule.id);
          entry.summary = await runtime.callPeer(entry.url, {
            request: `Read the draft for these rules: ${left.join(", ")}.`, purpose: `Have ${entry.name} read the draft`,
            sly: draftContext(state.draft, entry.parts), signal, onEvent: (event) => { follow(entry, event); changed(); },
          });
        }
        const { unread } = tally(entry);
        if (unread) entry.problem = `${unread} ${unread === 1 ? "rule was" : "rules were"} left unread. Run the review again, or choose a stronger model.`;
      } catch (error) {
        entry.problem = codeOf(error) === "stopped" ? "Stopped." : messageOf(error);
      } finally {
        // Back to the model that is saved now, which may have changed since the replay began.
        if (replaying) { replaying = false; model = connect(runtime, ledger); }
        entry.status = "invited";
      }
    });
  }

  const cited = () => referencesOf(state.draft).filter((r) => r.doi);

  /** Ask CiteGuard, a site by another team, about each DOI. Nothing else is sent. */
  async function checkReferences() {
    const refs = cited().slice(0, 8);
    if (!refs.length || busy()) return;
    state.references = [];
    await alone(async (signal) => {
      try {
        await runtime.useShared(CITEGUARD, {
          action: "audit_doi", purpose: "Look up whether the works you cite were retracted. Only these DOIs are sent", signal,
          calls: refs.map((r) => ({ query: String(r.doi) })),
          onResult: (i, result, error) => {
            state.references.push({ span: { start: refs[i].start, end: refs[i].end }, doi: String(refs[i].doi), ...readAudit(result, error) });
            changed();
          },
        });
        const bad = state.references.filter((r) => r.tone === "bad").length;
        host.say(bad ? `${bad} of your references ${bad === 1 ? "has" : "have"} been retracted. See the notes.` : "CiteGuard found no retractions among the references it could check.");
      } catch (error) {
        if (codeOf(error) !== "declined") host.say(messageOf(error));
      }
    });
  }

  // ?only=lantern,meridian shows part of the list. ?desk=<address> comes from a desk's own page.
  const link = new URL(location.href).searchParams;
  const only = link.get("only")?.split(",");
  const wanted = link.get("desk") ?? "";
  state.entries = listings.map(newEntry).filter((/** @type {Entry} */ e) => !only || only.includes(e.id));
  state.active = (entryFor(wanted) ?? state.entries[0])?.id ?? null;
  const kept = keptDraft();
  setDraft(kept?.text || sample, { sample: kept ? kept.sample : true, source: kept?.source ?? "" });
  const greeting = await finishSignIn(ledger);
  let model = connect(runtime, ledger);
  // For scripts/record.mjs, on this computer only.
  if (location.hostname === "localhost") Object.assign(window, { foreread: { state, runtime, ledger, read, RecordingRouter } });

  return {
    state, standing, tally, invited, clashes, meet, read, checkReferences,
    greeting,
    /** A desk named in the address that is not on the list. The visitor still has to add it. */
    unlisted: wanted && !entryFor(wanted) ? wanted : "",
    onChange: store.onChange,
    onSent: (/** @type {() => void} */ listener) => { ledger.watch(listener); },
    active: () => state.entries.find((e) => e.id === state.active),
    model: () => model,
    busy: () => running !== null,
    isFetching: (/** @type {Entry} */ entry) => fetching.has(entry.id),
    stop: () => running?.abort(),
    references: () => cited().length,
    canReplay: (/** @type {Entry} */ entry) => entry.replay && !runtime.router && state.sample,
    words: (/** @type {Part} */ part) => countWords(textOf(state.draft, part)),

    /** @param {string} id */
    select(id) { state.active = id; changed(); },

    /** @param {Entry} entry */
    remove(entry) {
      runtime.forget(entry.url);
      Object.assign(entry, newEntry(entry, entry.slot));
      changed();
    },

    /** @param {string} typed @returns {string} What is wrong with a desk's address, or "". */
    addressProblem(typed) {
      try { new URL(deskAddress(typed)); return ""; } catch { return "That is not a web address. A desk’s address looks like https://desk.example.org/name_of_desk."; }
    },

    /** @param {string} typed */
    async addDesk(typed) {
      const url = deskAddress(typed);
      if (!entryFor(url)) {
        const { origin, host: at } = new URL(url);
        runtime.added.add(origin);
        state.entries.push(newEntry({ id: `desk-${state.entries.length + 1}`, url, name: at, home: origin, about: "Added by you." }, 5));
      }
      await meet(/** @type {Entry} */ (entryFor(url)));
    },

    /** Read the saved model again, after the panel closes. */
    /** Use the saved model. A replay under way finishes first, so that no part of it reaches a real one. */
    reconnect() { if (!replaying) model = connect(runtime, ledger); changed(); },

    /**
     * Ask the author's own editor. Returns null when it did not start.
     * @param {string} text @param {{ onStart: () => void, onText: (sofar: string) => void, onStep: (text: string) => void }} view
     */
    async ask(text, { onStart, onText, onStep }) {
      if (busy() || !(await hasModel())) return null;
      onStart();
      let streamed = "";
      return alone((signal) => runtime.ask(text, {
        sly: draftContext(state.draft, PARTS), signal,
        onText: (delta) => { streamed += delta; onText(streamed); },
        onEvent: ({ type, agent, tool, site }) => {
          const who = agent.replaceAll("_", " ") + (site ? ` at ${new URL(site).host}` : "");
          onStep(type === "tool-start" && tool?.startsWith("website_") ? `The ${who} is using ${tool.slice(8).replaceAll("_", " ")}.` : `The ${who} is working.`);
          changed();
        },
      }));
    },

    /** @param {string} text */
    openText: (text) => setDraft(text, { sample: false, source: "Your draft, kept in this tab only.", fresh: true }),
    restoreSample: () => setDraft(sample, { sample: true, source: "", fresh: true }),

    /** @param {File} file @returns {Promise<string>} Anything lost on the way in. */
    async openFile(file) {
      const { openManuscript } = await import("../../engine/import.js");
      const { text, note } = await openManuscript(file);
      if (!text.trim()) throw new Error("There is no text in this file.");
      setDraft(text, { sample: false, source: `${file.name}, kept in this tab only.`, fresh: true });
      return note ?? "";
    },

    /** The author typed over part of the draft. @param {Span} span @param {string} said */
    edit({ start, end }, said) {
      const { text } = state.draft;
      setDraft(text.slice(0, start) + said + text.slice(end));
    },

    undo() { const last = state.undo.pop(); if (last) setDraft(last.text); },

    /** @param {string[]} names */
    addSections(names) {
      const { text, sections, references, acknowledgements } = state.draft;
      const level = "#".repeat(sections[0]?.level ?? 2);
      const at = Math.min(acknowledgements?.start ?? Infinity, references?.start ?? Infinity, text.length);
      const block = names.map((n) => `${level} ${n}\n\n[Write this section]\n\n`).join("");
      setDraft(`${text.slice(0, at).trimEnd()}\n\n${block}${text.slice(at)}`, { undo: "Undo adding the heading" });
    },

    /** Bytes sent to other agent sites. */
    sent: () => ledger.byOrigin().filter((o) => o.party === "peer" || o.party === "mcp").reduce((sum, o) => sum + o.sent, 0),

    /** Everything this tab sent or was asked for, for the visitor to check. */
    record() {
      const origins = ledger.byOrigin();
      const plain = (/** @type {typeof origins} */ list) => list.map((o) => ({ host: new URL(o.origin).host, requests: o.requests, sent: o.sent }));
      // The browser keeps its own list. Anything on it that the runtime did not record is shown.
      const known = new Set([location.origin, ...origins.map((o) => o.origin)]);
      const strays = [...new Set(performance.getEntriesByType("resource").map((e) => new URL(e.name).origin))].filter((o) => o !== "null" && !known.has(o));
      return {
        sites: plain(origins.filter((o) => o.party === "peer" || o.party === "mcp")), models: plain(origins.filter((o) => o.party === "model")), strays,
        entries: ledger.entries.filter((e) => e.party !== "site").slice(-300).reverse().map((e) => ({
          time: new Date(e.at).toLocaleTimeString("en-GB"), host: e.origin && e.kind !== "call" ? new URL(e.origin).host : "", text: e.summary,
          words: e.detail?.arguments ? JSON.stringify(e.detail.arguments) : "", sent: e.kind === "request" ? e.sent ?? 0 : null, blocked: e.kind === "blocked",
        })),
      };
    },
  };
}

/** CiteGuard's answer is another site's data: read only the fields we know, and say "not checked" otherwise. @param {any} result @param {string | null} error @returns {{ tone: "bad" | "good" | "plain", text: string }} */
function readAudit(result, error) {
  if (error) return { tone: "plain", text: error };
  const paper = result?.paper ?? result;
  const retracted = [paper?.isRetracted, paper?.is_retracted, paper?.directRetracted, paper?.retracted].find((v) => typeof v === "boolean");
  const title = typeof paper?.title === "string" ? paper.title.slice(0, 160) : "";
  if (retracted === undefined) return { tone: "plain", text: "CiteGuard could not check this one." };
  return retracted ? { tone: "bad", text: `${title || "This work"}. Cite it only to discuss the retraction, or replace it.` } : { tone: "good", text: title };
}

/* ---------- A desk's own page ---------- */

/** @param {{ consent: WorkspaceHost["consent"], confirm: Confirm, chooseModel: () => Promise<void>, changed: () => void }} host */
export async function openDesk(host) {
  const ledger = new Ledger();
  const [{ manifest, network }, file] = await Promise.all([
    Runtime.loadOwn(SITE, ledger),
    published(ledger, "desk.json", "Load this desk's rules").then((r) => r.json()),
  ]);
  const desk = readDesk(file);
  /** @type {import("../../engine/reading.js").Reading} */
  const reading = { desk, parts: [...PARTS], read: new Set(), findings: new Map() };
  let draft = parseDraft("");
  const actions = new ActionRegistry();
  for (const action of lendTo(reading, () => draft, host.changed)) actions.register(action);
  const runtime = new Runtime({ base: SITE, manifest, network, actions, ledger, host });
  /** @type {AbortController | null} */
  let running = null;
  const greeting = await finishSignIn(ledger);
  let model = connect(runtime, ledger);

  return {
    greeting,
    model: () => model,
    reconnect() { model = connect(runtime, ledger); },
    stop: () => running?.abort(),
    /** @param {string} text */
    setDraft(text) { draft = parseDraft(text); reading.findings.clear(); host.changed(); },

    /** Each rule, and how the pasted draft stands with it. */
    rules: () => desk.rules.map((rule) => {
      const outcome = draft.text.trim() && rule.check ? runCheck(draft, rule.check) : null;
      const finding = reading.findings.get(rule.id);
      const status = outcome?.status ?? (finding && (finding.verdict === "met" ? "met" : finding.verdict === "unclear" ? "unknown" : "broken")) ?? null;
      return { rule, status, found: outcome?.found ?? finding?.note ?? "", quote: finding?.quote ?? "", source: rule.source && new URL(rule.source).origin !== location.origin ? rule.source : "" };
    }),

    /** Returns null when it did not start. @param {string} text @param {{ onStart: () => void, onText: (sofar: string) => void }} view */
    async ask(text, { onStart, onText }) {
      if (running) return null;
      if (!runtime.router) await host.chooseModel();
      if (!runtime.router) return null;
      onStart();
      running = new AbortController();
      reading.read.clear();
      let streamed = "";
      try {
        return await runtime.ask(text, { sly: draft.text.trim() ? draftContext(draft, PARTS) : {}, signal: running.signal, onText: (delta) => { streamed += delta; onText(streamed); } });
      } finally { running = null; }
    },
  };
}
