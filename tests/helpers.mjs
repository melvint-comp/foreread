import { ActionRegistry, Ledger, Runtime, Router, buildNetwork } from "../runtime/index.js";

/** Test doubles: a web made of a plain object, and a model that follows a script. */

/** @param {Record<string, any>} files  URL to a body, a Response, or a function. */
export function web(files) {
  /** @type {{ url: string, init: any }[]} */
  const seen = [];
  /** @type {any} */
  const transport = async (/** @type {string} */ url, /** @type {any} */ init) => {
    seen.push({ url, init });
    init.signal?.throwIfAborted();
    const hit = files[url];
    if (hit === undefined) return new Response("Not found", { status: 404 });
    if (typeof hit === "function") return hit(init);
    return new Response(typeof hit === "string" ? hit : JSON.stringify(hit));
  };
  return { seen, transport, ledger: new Ledger({ fetch: transport }) };
}

/** @param {(request: any, agentHint: string) => { text?: string, calls?: [string, any][] }} script @returns {any} */
export function model(script) {
  /** @type {any[]} */
  const requests = [];
  return {
    requests, model: "test", origin: "https://model.example",
    async complete(/** @type {any} */ request) {
      request.signal.throwIfAborted();
      requests.push(structuredClone({ messages: request.messages, tools: request.tools, final: request.final }));
      const { text = "", calls = [] } = script(request, request.messages[0].content);
      return { text, toolCalls: calls.map(([name, args], i) => ({ id: `c${i}`, name, arguments: typeof args === "string" ? args : JSON.stringify(args) })) };
    },
  };
}

/** The last tool result in a conversation, parsed. @param {any} request */
export function lastResult(request) {
  const last = request.messages.at(-1);
  return last.role === "tool" ? JSON.parse(last.content) : null;
}

/** @param {any[]} tools @param {object} [more] */
export const net = (tools, more = {}) => ({ ...more, tools });

/** @param {string} name @param {string} instructions @param {unknown[]} [tools] @param {object} [more] */
export const agent = (name, instructions, tools = [], more = {}) => ({ name, instructions, function: { description: name, parameters: { type: "object", properties: { request: { type: "string" } }, required: ["request"] } }, tools, ...more });

/** @param {string} origin @param {string} name @param {any} network @param {string} front @param {object} [manifest] */
export const site = (origin, name, network, front, manifest = {}) => ({
  [`${origin}/agent-manifest.json`]: { networks: [{ name, front_man: front, hocon: `./${name}.json` }], ...manifest },
  [`${origin}/${name}.json`]: network,
});

/** @param {any} options @returns {any} */
export function runtime({ tools, front = "front", manifest = {}, files = {}, script, actions = new ActionRegistry(), consent = async () => ({ allow: true }), confirm = async () => true, onPeer, pins, limits, more }) {
  const w = web(files);
  const asked = /** @type {any[]} */ ([]);
  const it = new Runtime({
    base: "https://me.example", manifest: { allowed_peers: ["https://peer.example"], ...manifest }, actions, ledger: w.ledger, onPeer, pins, limits,
    network: buildNetwork(net(tools, more), { name: "mine", front }),
    host: { consent: async (r) => { asked.push(r); return consent(r); }, confirm },
  });
  const m = model(script ?? (() => ({ text: "ok" })));
  it.router = m;
  return { it, web: w, asked, model: m };
}
export { Router };
