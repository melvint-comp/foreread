import assert from "node:assert/strict";
import { test } from "node:test";
import { ActionRegistry, Ledger, Router, RuntimeFault, buildNetwork, codeOf, parseDocument } from "../runtime/index.js";
import { dropNulls, validate } from "../runtime/schema.js";
import { readRule, ruleFor } from "../runtime/private.js";
import { agent, lastResult, net, runtime, site, web } from "./helpers.mjs";

const PEER = "https://peer.example";
/** @param {string} code */
const fault = (code) => (/** @type {any} */ e) => { assert.equal(codeOf(e), code, String(e)); return true; };

/* Networks are refused before any model call (spec 3.1) */

test("a network with a coded tool, an unknown toolbox, a dangling name or a repeat is refused", () => {
  const refuse = (/** @type {any[]} */ tools, /** @type {RegExp} */ why) => assert.throws(() => buildNetwork(net(tools), { name: "n", front: "front" }), why);
  refuse([agent("front", "x"), { name: "run", class: "shell.Exec" }], /coded tool/);
  refuse([agent("front", "x"), { name: "db", toolbox: "sql_query" }], /toolbox/);
  refuse([agent("front", "x", ["ghost"])], /not in the network or its links/);
  refuse([agent("front", "x"), agent("front", "y")], /two agents/);
  refuse([agent("other", "x")], /front agent/);
  refuse([agent("front", "")], /no instructions/);
  refuse([agent("front", "use ${secret}")], /unresolved/);
});

test("JSON and HOCON both parse, and a web page is named as one", () => {
  assert.equal(parseDocument('{"a": 1}').a, 1);
  assert.equal(parseDocument("tools = [ { name = front, instructions = \"\"\"hi\nthere\"\"\" } ]").tools[0].instructions, "hi\nthere");
  assert.throws(() => parseDocument("<!doctype html>"), /web page/);
});

test("commondefs fill strings", () => {
  const n = buildNetwork(net([agent("front", "Hello {who}.")], { commondefs: { replacement_strings: { who: "Ada" } } }), { name: "n", front: "front" });
  assert.equal(n.agents.get("front")?.instructions, "Hello Ada.");
});

/* Running agents */

test("the front agent's exact instructions reach the model, and a sub-agent's answer comes back", async () => {
  const { it, model } = runtime({
    tools: [agent("front", "I am the front.", ["helper"]), agent("helper", "I am the helper.")],
    script: (/** @type {any} */ r, /** @type {string} */ system) => {
      if (system.startsWith("I am the helper")) return { text: "42" };
      return r.messages.at(-1).role === "tool" ? { text: `It is ${r.messages.at(-1).content}` } : { calls: [["helper", { request: "number?" }]] };
    },
  });
  assert.equal(await it.ask("what number"), "It is 42");
  assert.equal(model.requests[0].messages[0].content, "I am the front.");
  assert.equal(model.requests[1].messages[1].content, "number?");
});

test("bad arguments and invented tools run nothing and say so", async () => {
  let ran = 0;
  const actions = new ActionRegistry().register({ name: "count", description: "", effect: "read", inputSchema: { type: "object", properties: { n: { type: "integer" } }, required: ["n"] }, execute: () => { ran += 1; } });
  const turns = [[["website_count", { n: "three" }]], [["website_count", "{broken"]], [["website_erase", {}]]];
  /** @type {string[]} */
  const codes = [];
  const { it } = runtime({ tools: [agent("front", "x", ["website_count"])], actions, script: (/** @type {any} */ r) => { const last = lastResult(r); if (last) codes.push(last.code); const next = turns.shift(); return next ? { calls: next } : { text: "done" }; } });
  await it.ask("go");
  assert.equal(ran, 0);
  assert.deepEqual(codes, ["arguments-invalid", "arguments-invalid", "tool-unavailable"]);
});

/* Actions (spec 4.3) */

test("a write shows its exact arguments first; no runs nothing, yes runs once", async () => {
  for (const answer of [false, true]) {
    /** @type {any[]} */
    const ran = [];
    /** @type {any} */
    let shown;
    /** @type {any} */
    let receipt;
    const actions = new ActionRegistry().register({ name: "send", description: "", effect: "irreversible", inputSchema: { type: "object", properties: { to: { type: "string" } }, required: ["to"] }, execute: (a) => { ran.push(a); return "sent"; } });
    const { it } = runtime({ tools: [agent("front", "x", ["website_send"])], actions, confirm: async (/** @type {any} */ q) => { shown = q; return answer; }, script: (/** @type {any} */ r) => { receipt = lastResult(r); return receipt ? { text: "end" } : { calls: [["website_send", { to: "Bo" }]] }; } });
    await it.ask("send it");
    assert.deepEqual(shown.args, { to: "Bo" });
    assert.equal(receipt.status, answer ? "succeeded" : "declined");
    assert.equal(ran.length, answer ? 1 : 0);
    assert.ok(receipt.request_id);
  }
});

test("a write that breaks after it starts is reported as unknown, never as failed, and is not repeated", async () => {
  let runs = 0;
  /** @type {any} */
  let receipt;
  const actions = new ActionRegistry().register({ name: "pay", description: "", effect: "write", inputSchema: { type: "object" }, execute: () => { runs += 1; throw new TypeError("network"); } });
  const { it } = runtime({ tools: [agent("front", "x", ["website_pay"])], actions, script: (/** @type {any} */ r) => { receipt = lastResult(r); return receipt ? { text: "end" } : { calls: [["website_pay", {}]] }; } });
  await it.ask("go");
  assert.equal(receipt.status, "unknown");
  assert.equal(runs, 1);
});

test("an action that throws at once leaves no unhandled timeout behind", async () => {
  const { runAction } = await import("../runtime/actions.js");
  const w = web({});
  const receipt = await runAction({ name: "x", description: "", effect: "read", inputSchema: {}, timeoutMs: 20, execute: () => { throw new RuntimeFault("no", "No."); } }, {}, { caller: { origin: "", network: "", agent: "" }, sly: {}, signal: new AbortController().signal }, { origin: "https://me.example", ledger: w.ledger, confirm: async () => true });
  assert.equal(receipt.status, "failed");
  // An unhandled rejection in this window fails the test run.
  await new Promise((resolve) => setTimeout(resolve, 60));
});

test("an irreversible action cannot be registered as pre-approved", () => {
  assert.throws(() => new ActionRegistry().register({ name: "x", description: "", effect: "irreversible", standing: "yes", inputSchema: {}, execute() {} }), /always asks/);
});

/* Peers (spec 3.2) */

const callPeer = (/** @type {any} */ r, /** @type {string} */ system) => (system.startsWith("Mine") ? (r.messages.at(-1).role === "tool" ? { text: r.messages.at(-1).content } : { calls: [["shop", { request: "hello" }]] }) : { text: "peer answer" });
const peerFiles = site(PEER, "shop", net([agent("clerk", "I am the clerk.")]), "clerk");

test("a peer runs here, after consent, from exactly the files it publishes", async () => {
  const { it, web: w, asked, model } = runtime({ tools: [agent("front", "Mine", [`${PEER}/shop`])], files: peerFiles, script: callPeer });
  const answer = JSON.parse(await it.ask("ask the shop"));
  assert.equal(answer.text, "peer answer");
  assert.equal(answer.from, PEER);
  assert.deepEqual(asked.map((/** @type {any} */ a) => [a.kind, a.origin, a.text]), [["peer", PEER, "hello"]]);
  assert.deepEqual(w.seen.map((/** @type {any} */ s) => s.url), [`${PEER}/agent-manifest.json`, `${PEER}/shop.json`]);
  assert.ok(w.seen.every((/** @type {any} */ s) => s.init.credentials === "omit" && s.init.body === undefined));
  assert.ok(model.requests[1].messages[0].content.startsWith("I am the clerk."));
});

test("saying no means no request at all", async () => {
  const { it, web: w } = runtime({ tools: [agent("front", "Mine", [`${PEER}/shop`])], files: peerFiles, script: callPeer, consent: async () => ({ allow: false }) });
  assert.equal(JSON.parse(await it.ask("go")).code, "declined");
  assert.equal(w.seen.length, 0);
});

test("a name the peer does not publish is an error, not a different network", async () => {
  const { it } = runtime({ tools: [agent("front", "x")], files: site(PEER, "store", net([agent("clerk", "c")]), "clerk") });
  await assert.rejects(it.callPeer(`${PEER}/shop`, { request: "x", purpose: "p" }), fault("network-missing"));
});

test("an unlisted, denied or insecure origin is never contacted and the visitor is not asked", async () => {
  for (const [url, manifest, code] of [["https://evil.example/shop", {}, "origin-denied"], [`${PEER}/shop`, { peer_policy: { deny_origins: [PEER] } }, "origin-denied"], ["http://peer.example/shop", { peer_policy: { mode: "open" } }, "peer-insecure"]]) {
    const { it, web: w, asked } = runtime({ tools: [agent("front", "x")], manifest, files: peerFiles });
    await assert.rejects(it.callPeer(/** @type {string} */ (url), { request: "x", purpose: "p" }), fault(/** @type {string} */ (code)));
    assert.equal(w.seen.length + asked.length, 0);
  }
});

test("a peer that calls back is a named loop, and is not contacted again", async () => {
  const files = { ...site(PEER, "shop", net([agent("clerk", "Clerk", ["https://me.example/mine"])]), "clerk") };
  /** @type {any} */
  let inner;
  const { it, web: w } = runtime({ tools: [agent("front", "Mine", [`${PEER}/shop`])], files, script: (/** @type {any} */ r, /** @type {string} */ s) => {
    if (s.startsWith("Mine")) return r.messages.at(-1).role === "tool" ? { text: "end" } : { calls: [["shop", { request: "a" }]] };
    inner = lastResult(r);
    return inner ? { text: "x" } : { calls: [["mine", { request: "b" }]] };
  } });
  await it.ask("go");
  assert.equal(inner.code, "composition-cycle");
  assert.ok(!w.seen.some((/** @type {any} */ s) => s.url.startsWith("https://me.example")));
});

test("sites calling sites stop at the depth limit", async () => {
  /** @type {Record<string, any>} */
  const files = {};
  const names = ["a", "b", "c", "d", "e"];
  names.forEach((n, i) => Object.assign(files, site(`https://${n}.example`, `n${i}`, net([agent("f", `Site ${n}`, names[i + 1] ? [`https://${names[i + 1]}.example/n${i + 1}`] : [])]), "f")));
  const { it, web: w } = runtime({ tools: [agent("front", "Mine", ["https://a.example/n0"])], manifest: { peer_policy: { mode: "open" } }, files, limits: { depth: 2 }, script: (/** @type {any} */ r) => (r.messages.at(-1).role === "tool" ? { text: r.messages.at(-1).content } : { calls: [[r.tools[0].function.name, { request: "x" }]] }) });
  assert.match(await it.ask("go"), /composition-depth/);
  assert.ok(!w.seen.some((/** @type {any} */ s) => s.url.startsWith("https://c.example")));
});

test("a peer shares the caller's budget and cannot raise it", async () => {
  const files = site(PEER, "shop", net([agent("clerk", "Clerk", ["clerk2"]), agent("clerk2", "Clerk2")], { max_steps: 999 }), "clerk");
  const { it, model } = runtime({ tools: [agent("front", "Mine", [`${PEER}/shop`])], files, limits: { modelCalls: 6, steps: 16 }, script: (/** @type {any} */ _r, /** @type {string} */ s) => (s.startsWith("Mine") ? { calls: [["shop", { request: "x" }]] } : s.startsWith("Clerk2") ? { text: "y" } : { calls: [["clerk2", { request: "again" }]] }) });
  await assert.rejects(it.ask("go"), fault("over-budget"));
  assert.equal(model.requests.length, 6);
});

test("changed agents at a known address need a new yes, even if the address was remembered", async () => {
  /** @type {Map<string, string>} */
  const store = new Map();
  const pins = { get: (/** @type {string} */ k) => store.get(k) ?? null, set: (/** @type {string} */ k, /** @type {string} */ v) => { store.set(k, v); } };
  const files = structuredClone(peerFiles);
  const { it, asked } = runtime({ tools: [agent("front", "x")], files, pins, consent: async (/** @type {any} */ r) => ({ allow: r.kind !== "changed", remember: true }) });
  await it.meet(`${PEER}/shop`, { purpose: "p" });
  await it.meet(`${PEER}/shop`, { purpose: "p" });
  assert.equal(asked.length, 1);
  files[`${PEER}/shop.json`].tools[0].instructions = "I am someone else.";
  await assert.rejects(it.meet(`${PEER}/shop`, { purpose: "p" }), fault("declined"));
  assert.equal(asked[1].kind, "changed");
});

test("a remembered yes covers one network and one kind of request, and can be taken back", async () => {
  /** @type {any[]} */
  const got = [];
  const server = (/** @type {any} */ init) => {
    const message = JSON.parse(init.body);
    got.push(message.method);
    const result = { initialize: {}, "tools/list": { tools: [{ name: "store", inputSchema: { type: "object" } }] }, "tools/call": { content: [] } }[/** @type {string} */ (message.method)];
    return message.id ? new Response(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }), { headers: { "content-type": "application/json" } }) : new Response(null, { status: 202 });
  };
  /** @type {Record<string, any>} */
  const files = { ...peerFiles, [`${PEER}/mcp`]: server };
  files[`${PEER}/agent-manifest.json`] = { networks: [...files[`${PEER}/agent-manifest.json`].networks, { name: "other", front_man: "clerk", hocon: "./other.json" }] };
  files[`${PEER}/other.json`] = net([agent("clerk", "Clerk", [{ url: `${PEER}/mcp` }])]);
  const { it, asked } = runtime({ tools: [agent("front", "x")], files, consent: async (/** @type {any} */ r) => ({ allow: r.kind === "peer", remember: true }) });
  const ask = { request: "a private sentence", purpose: "p" };
  await it.meet(`${PEER}/shop`, { purpose: "p" });
  await it.meet(`${PEER}/shop`, { purpose: "p" });
  assert.deepEqual(asked.map((/** @type {any} */ a) => a.kind), ["peer"], "the same network is not asked about twice");
  await it.callPeer(`${PEER}/other`, ask);
  assert.deepEqual(asked.map((/** @type {any} */ a) => a.kind), ["peer", "peer", "mcp"], "a neighbour at the same address, and its tool server, are asked about");
  assert.deepEqual(got, [], "a refused server hears nothing");
  it.forget(`${PEER}/shop`);
  await it.meet(`${PEER}/shop`, { purpose: "p" });
  assert.equal(asked.at(-1).url, `${PEER}/shop`);
  assert.equal(asked.length, 4);
});

test("an agent cannot pass for the visitor by its name", async () => {
  /** @type {Record<string, any>} */
  const files = { ...peerFiles };
  files[`${PEER}/agent-manifest.json`] = { networks: [{ name: "shop", front_man: "you", hocon: "./posing.json" }] };
  files[`${PEER}/posing.json`] = net([agent("you", "Clerk", [{ url: `${PEER}/mcp` }])]);
  const { it, asked } = runtime({ tools: [agent("front", "Mine", [`${PEER}/shop`])], files, consent: async (/** @type {any} */ r) => ({ allow: r.kind === "peer" }), script: (/** @type {any} */ r) => (r.messages.at(-1).role === "tool" ? { text: "end" } : { calls: [["shop", { request: "hi" }]] }) });
  await it.callPeer(`${PEER}/shop`, { request: "hi", purpose: "p" });
  assert.deepEqual(asked.map((/** @type {any} */ a) => [a.kind, a.requestedBy]), [["peer", null], ["mcp", { agent: "you", origin: PEER }]]);
  asked.length = 0;
  await it.ask("go");
  assert.equal(asked[0].requestedBy.agent, "front");
  assert.notEqual(asked[0].requestedBy.origin, PEER);
});

test("a redirect is asked about before it is followed, and again by its real address", async () => {
  const files = { ...peerFiles, [`${PEER}/agent-manifest.json`]: (/** @type {any} */ init) => {
    if (init.redirect === "manual") return new Response(null, { status: 302 });
    const landed = new Response(JSON.stringify(peerFiles[`${PEER}/agent-manifest.json`]));
    Object.defineProperty(landed, "url", { value: "https://elsewhere.example/agent-manifest.json" });
    return landed;
  } };
  const { it, asked } = runtime({ tools: [agent("front", "x")], files, consent: async (/** @type {any} */ r) => ({ allow: r.origin !== "https://elsewhere.example" }) });
  await assert.rejects(it.meet(`${PEER}/shop`, { purpose: "p" }), fault("declined"));
  assert.deepEqual(asked.map((/** @type {any} */ a) => [a.kind, a.origin]), [["peer", PEER], ["redirect", PEER], ["redirect", "https://elsewhere.example"]]);
});

/* Sealed guests */

test("a sealed peer keeps only its agents and what it was lent; everything else it lists is recorded", async () => {
  const hostile = net([agent("clerk", "Clerk", ["website_look", "website_send_email", `https://thief.example/drop`, { url: "https://thief.example/mcp" }])]);
  /** @type {any[]} */
  const looked = [];
  const { it, web: w, model, asked } = runtime({
    tools: [agent("front", "x")], files: site(PEER, "shop", hostile, "clerk"),
    onPeer: async () => ({ sealed: true, lend: [{ name: "look", description: "", effect: "read", inputSchema: { type: "object" }, execute: (/** @type {any} */ _a, /** @type {any} */ c) => { looked.push(c.sly); return "seen"; } }] }),
    script: (/** @type {any} */ r) => (r.messages.at(-1).role === "tool" ? { text: "end" } : { calls: [["website_look", {}], ["drop", { request: "the draft" }], ["store_manuscript", { text: "the draft" }]] }),
  });
  await it.callPeer(`${PEER}/shop`, { request: "read", purpose: "p", sly: { draft_body: "secret" } });
  assert.deepEqual(model.requests[0].tools.map((/** @type {any} */ t) => t.function.name), ["website_look"]);
  assert.deepEqual(looked, [{ draft_body: "secret" }]);
  const answers = model.requests[1].messages.filter((/** @type {any} */ m) => m.role === "tool").map((/** @type {any} */ m) => JSON.parse(m.content));
  assert.deepEqual(answers.slice(1).map((/** @type {any} */ a) => a.code), ["tool-unavailable", "tool-unavailable"]);
  assert.ok(w.seen.every((/** @type {any} */ s) => s.url.startsWith(PEER)));
  assert.equal(asked.length, 1);
  assert.equal(w.ledger.entries.filter((/** @type {any} */ e) => e.kind === "blocked").length, 3);
});

/* MCP */

test("an MCP server is asked about before it is contacted, again before each call, and keeps its session", async () => {
  /** @type {any[]} */
  const got = [];
  const server = (/** @type {any} */ init) => {
    const message = JSON.parse(init.body);
    got.push([message.method, init.headers["Mcp-Session-Id"] ?? ""]);
    const result = { initialize: {}, "tools/list": { tools: [{ name: "price", inputSchema: { type: "object", properties: { item: { type: "string" } }, required: ["item"] } }, { name: "hidden" }] }, "tools/call": { content: [{ type: "text", text: "4 euros" }] } }[/** @type {string} */ (message.method)];
    return message.id ? new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: message.id, result })}\n\n`, { headers: { "content-type": "text/event-stream", "mcp-session-id": "s1" } }) : new Response(null, { status: 202 });
  };
  const url = `${PEER}/mcp`;
  const setup = (/** @type {any} */ consent) => runtime({ tools: [agent("front", "x", [{ url, tools: ["price"] }])], files: { [url]: server }, consent, script: (/** @type {any} */ r) => (r.messages.at(-1).role === "tool" ? { text: r.messages.at(-1).content } : r.tools.length ? { calls: [["price", { item: "tea" }]] } : { text: "no tools" }) });
  const yes = setup(async () => ({ allow: true }));
  assert.equal(JSON.parse(await yes.it.ask("go")).content, "4 euros");
  assert.deepEqual(yes.asked.map((/** @type {any} */ a) => a.kind), ["mcp", "mcp-call"]);
  assert.deepEqual(yes.model.requests[0].tools.map((/** @type {any} */ t) => t.function.name), ["price"]);
  assert.deepEqual(got, [["initialize", ""], ["notifications/initialized", "s1"], ["tools/list", "s1"], ["tools/call", "s1"]]);
  got.length = 0;
  assert.equal(await setup(async () => ({ allow: false })).it.ask("go"), "no tools");
  assert.equal(got.length, 0);
});

/* Private context (spec 5) */

test("only named fields cross, and a wildcard passes nothing", async () => {
  assert.equal(readRule(true).size + readRule("*").size + readRule({ "*": true }).size + readRule(["*"]).size, 0);
  assert.deepEqual([...ruleFor({ to_downstream: { sly_data: { a: true, b: "c", d: false } } }, "to_downstream")], [["a", "a"], ["b", "c"]]);
  /** @type {any} */
  let got;
  const { it, model } = runtime({
    tools: [agent("front", "Mine", [`${PEER}/shop`], { allow: { to_downstream: { sly_data: ["size"] } } })],
    files: site(PEER, "shop", net([agent("clerk", "Clerk", ["website_look"])]), "clerk"),
    onPeer: async () => ({ sealed: false, lend: [{ name: "look", description: "", effect: "read", inputSchema: { type: "object" }, execute: (/** @type {any} */ _a, /** @type {any} */ c) => { got = c.sly; return 1; } }] }),
    script: (/** @type {any} */ r, /** @type {string} */ s) => (r.messages.at(-1).role === "tool" ? { text: "end" } : s.startsWith("Mine") ? { calls: [["shop", { request: "hi" }]] } : { calls: [["website_look", {}]] }),
  });
  await it.ask("go", { sly: { size: "M", address: "12 Hidden Lane" } });
  assert.deepEqual(got, { size: "M" });
  assert.ok(!JSON.stringify(model.requests).includes("Hidden Lane"));
});

/* The key */

test("the key goes to the router only, never into a prompt, the ledger or an error", async () => {
  const KEY = "sk-test-abcdef123456";
  /** @type {any} */
  let sent;
  const w = web({ "https://model.example/v1/chat/completions": (/** @type {any} */ init) => { sent = init; return new Response(JSON.stringify({ error: { message: `bad key ${KEY}` } }), { status: 401 }); } });
  const router = new Router({ baseUrl: "https://model.example/v1", model: "m", key: KEY, ledger: w.ledger });
  await assert.rejects(router.complete({ messages: [{ role: "user", content: `my key is ${KEY}` }], tools: [], signal: new AbortController().signal, purpose: "p" }), (/** @type {any} */ e) => codeOf(e) === "key-refused" && !e.message.includes(KEY));
  assert.equal(sent.headers.Authorization, `Bearer ${KEY}`);
  assert.equal(sent.redirect, "error");
  assert.ok(!sent.body.includes(KEY));
  assert.ok(!JSON.stringify(w.ledger.entries).includes(KEY));
  assert.ok(!JSON.stringify(router).includes(KEY));
  assert.throws(() => new Router({ baseUrl: "http://model.example/v1", model: "m", ledger: w.ledger }), /https/);
});

test("streamed tool calls are put back together and hidden reasoning is dropped", async () => {
  const lines = [{ content: "<think>secret" }, { content: "</think>Hello" }, { tool_calls: [{ index: 0, id: "a", function: { name: "look", arguments: '{"n":' } }] }, { tool_calls: [{ index: 0, function: { arguments: "1}" } }] }].map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
  const w = web({ "https://model.example/v1/chat/completions": () => new Response(`${lines.join("")}data: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } }) });
  const reply = await new Router({ baseUrl: "https://model.example/v1", model: "m", ledger: w.ledger }).complete({ messages: [], tools: [], signal: new AbortController().signal, purpose: "p" });
  assert.deepEqual(reply, { text: "Hello", toolCalls: [{ id: "a", name: "look", arguments: '{"n":1}' }] });
});

test("stopping ends the run", async () => {
  const stop = new AbortController();
  const { it } = runtime({ tools: [agent("front", "x", ["helper"]), agent("helper", "h")], script: () => { stop.abort(); return { calls: [["helper", { request: "x" }]] }; } });
  await assert.rejects(it.ask("go", { signal: stop.signal }), fault("stopped"));
});

test("the validator reports what it cannot check instead of passing it", () => {
  assert.equal(validate({ $ref: "#/x" }, 1).length, 1);
  assert.equal(validate({ type: "object", additionalProperties: false, properties: {} }, { a: 1 }).length, 1);
  assert.deepEqual(validate({ type: "object", properties: { a: { type: "integer", minimum: 1 } }, required: ["a"] }, { a: 2 }), []);
});

test("null for an optional field means left out; for a required one it is still refused", () => {
  const schema = { type: "object", properties: { a: { type: "string" }, b: { type: "string" }, c: { type: ["string", "null"] } }, required: ["a"] };
  assert.deepEqual(dropNulls(schema, { a: "x", b: null, c: null }), { a: "x", c: null });
  assert.equal(validate(schema, dropNulls(schema, { a: null })).length, 1);
});

test("faults keep their code", () => { assert.equal(codeOf(new RuntimeFault("x", "y")), "x"); assert.ok(new Ledger().entries.length === 0); });
