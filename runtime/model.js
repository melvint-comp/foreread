import { RuntimeFault, messageOf } from "./errors.js";

/**
 * @typedef {{ id: string, name: string, arguments: string }} ToolCall
 * @typedef {{ role: string, content: string | null, tool_calls?: any[], tool_call_id?: string }} Message
 * @typedef {{ text: string, toolCalls: ToolCall[] }} Reply
 */

const REDACTED = "[key removed]";

/**
 * An OpenAI-compatible chat client bound to one router. The key lives in a private field
 * and leaves it in one place only: the Authorization header of a request to that router.
 */
export class Router {
  #key;

  /**
   * @param {{ baseUrl: string, model: string, key?: string, label?: string, ledger: import("./ledger.js").Ledger }} options
   */
  constructor({ baseUrl, model, key = "", label, ledger }) {
    const base = new URL(baseUrl);
    const local = isLoopback(base.hostname);
    if (base.protocol !== "https:" && !(base.protocol === "http:" && local)) {
      throw new RuntimeFault("router-insecure", "The model address must use https, unless it is on this computer.");
    }
    if (base.username || base.password || base.search) {
      throw new RuntimeFault("router-invalid", "Put the key in the key field, not in the model address.");
    }
    if (!model.trim()) throw new RuntimeFault("model-missing", "Choose a model before asking.");
    this.endpoint = `${base.href.replace(/\/$/, "")}/chat/completions`;
    this.origin = base.origin;
    this.model = model.trim();
    this.label = label ?? base.host;
    this.local = local;
    this.ledger = ledger;
    this.#key = key.trim();
  }

  /**
   * @param {{ messages: Message[], tools: any[], signal: AbortSignal, onText?: (delta: string) => void, purpose: string, final?: boolean }} request
   * @returns {Promise<Reply>}
   */
  async complete({ messages, tools, signal, onText, purpose, final = false }) {
    /** @type {Record<string, unknown>} */
    const body = { model: this.model, messages, stream: true };
    if (tools.length) {
      body.tools = tools;
      body.tool_choice = final ? "none" : "auto";
    }
    let payload = JSON.stringify(body);
    // The key must never ride in a prompt, even when a visitor pastes it into the chat.
    if (this.#key && payload.includes(this.#key)) payload = payload.replaceAll(this.#key, REDACTED);

    for (let attempt = 0; ; attempt += 1) {
      const response = await this.#send(payload, signal, purpose);
      if (response.ok) return readReply(response, onText);
      const retry = response.status === 429 || response.status === 503;
      const wait = Math.min(Number(response.headers.get("retry-after")) || 4 * (attempt + 1), 20);
      if (retry && attempt < 2) {
        await response.body?.cancel();
        this.ledger.add({ kind: "note", summary: `${this.label} is busy. Trying again in ${wait} seconds.` });
        await sleep(wait * 1000, signal);
        continue;
      }
      throw await this.#explain(response);
    }
  }

  /** @param {string} payload @param {AbortSignal} signal @param {string} purpose */
  async #send(payload, signal, purpose) {
    /** @type {Record<string, string>} */
    const headers = { "Content-Type": "application/json" };
    if (this.#key) headers.Authorization = `Bearer ${this.#key}`;
    try {
      // `redirect: "error"`: a router that redirects would otherwise move the key to a new origin.
      return await this.ledger.fetch(this.endpoint, { method: "POST", headers, body: payload, signal, redirect: "error" }, { party: "model", purpose });
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      throw new RuntimeFault(
        "router-unreachable",
        this.local
          ? `Nothing answered at ${this.origin}. Start your local model server and allow this page's address in it (for Ollama, set OLLAMA_ORIGINS).`
          : `${this.label} could not be reached from this browser: ${messageOf(error)}.`,
      );
    }
  }

  /** @param {Response} response */
  async #explain(response) {
    let said = "";
    try {
      const text = (await response.text()).slice(0, 4000);
      const parsed = JSON.parse(text);
      said = String(parsed.error?.message ?? parsed.message ?? parsed.error ?? "").slice(0, 240);
    } catch { /* The status alone is enough to act on. */ }
    if (this.#key) said = said.replaceAll(this.#key, REDACTED);
    const because = said ? ` It said: "${said}"` : "";
    const { status } = response;
    if (status === 401 || status === 403) return new RuntimeFault("key-refused", `${this.label} refused the key.${because}`);
    if (status === 402) return new RuntimeFault("no-credit", `The key at ${this.label} has no credit left.${because}`);
    if (status === 404) return new RuntimeFault("model-unknown", `${this.label} does not offer "${this.model}". Choose another model.${because}`);
    if (status === 429) return new RuntimeFault("router-busy", `${this.label} is limiting requests. Wait a minute, or choose another model.${because}`);
    return new RuntimeFault("router-error", `${this.label} answered with error ${status}.${because}`);
  }
}

/** @param {string} hostname */
export function isLoopback(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname.endsWith(".localhost");
}

/** @param {number} ms @param {AbortSignal} signal */
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
}

/** @param {Response} response @param {((delta: string) => void) | undefined} onText @returns {Promise<Reply>} */
async function readReply(response, onText) {
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("event-stream") || !response.body) {
    const message = (await response.json()).choices?.[0]?.message;
    if (!message) throw new RuntimeFault("router-error", "The model answered without a message.");
    const text = visible(message.content ?? "");
    if (text) onText?.(text);
    return { text, toolCalls: (message.tool_calls ?? []).map(toCall) };
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  /** @type {any[]} */
  const calls = [];
  let buffer = "";
  let raw = "";
  let shown = 0;
  /** @param {string} line */
  const take = (line) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    const chunk = JSON.parse(data);
    if (chunk.error) throw new RuntimeFault("router-error", `The model stopped: ${String(chunk.error.message ?? chunk.error).slice(0, 240)}`);
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) return;
    if (typeof delta.content === "string") {
      raw += delta.content;
      const text = visible(raw);
      if (text.length > shown) {
        onText?.(text.slice(shown));
        shown = text.length;
      }
    }
    for (const part of delta.tool_calls ?? []) {
      // Some servers leave out `index`; a new id then starts a new call.
      const at = part.index ?? (part.id && calls.length && calls.at(-1).id !== part.id ? calls.length : Math.max(calls.length - 1, 0));
      calls[at] ??= { id: "", function: { name: "", arguments: "" } };
      if (part.id) calls[at].id = part.id;
      if (part.function?.name) calls[at].function.name += part.function.name;
      if (part.function?.arguments) calls[at].function.arguments += part.function.arguments;
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    lines.forEach(take);
  }
  if (buffer) take(buffer);
  return { text: visible(raw), toolCalls: calls.filter(Boolean).map(toCall) };
}

/** Drop a reasoning model's <think> block, open or closed. @param {string} text */
function visible(text) {
  return text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/<t?h?i?n?k?$/, "").trimStart();
}

/** @param {any} call @param {number} index @returns {ToolCall} */
function toCall(call, index) {
  const args = call.function?.arguments;
  return {
    id: call.id || `call_${index}_${crypto.randomUUID().slice(0, 8)}`,
    name: String(call.function?.name ?? ""),
    arguments: typeof args === "string" ? args : JSON.stringify(args ?? {}),
  };
}
