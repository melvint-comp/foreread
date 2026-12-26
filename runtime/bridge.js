import { RuntimeFault, messageOf } from "./errors.js";
import { validate } from "./schema.js";

/**
 * Cross-site actions over the `nsdeploy-actions-v1` message protocol, so this runtime can
 * use the read actions other agent sites share, and they can use ours. Only reads cross
 * here. A write belongs in its owner's own window, which this runtime leaves to the visitor.
 */
const PROTOCOL = "nsdeploy-actions-v1";

/** @typedef {{ name: string, description: string, inputSchema: any, effect: string, availability?: string }} SharedAction */

export class BridgeClient {
  /** @param {string} url @param {import("./ledger.js").Ledger} ledger */
  constructor(url, ledger) {
    this.url = url;
    this.origin = new URL(url).origin;
    this.ledger = ledger;
    this.seq = 0;
    /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void, timer: ReturnType<typeof setTimeout> }>} */
    this.pending = new Map();
  }

  async connect() {
    this.ledger.add({ kind: "request", party: "peer", origin: this.origin, url: this.url, method: "FRAME", sent: 0, status: null, summary: "Open the site's shared actions in a hidden frame" });
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.title = `Shared actions of ${this.origin}`;
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.referrerPolicy = "no-referrer";
    frame.src = this.url;
    this.frame = frame;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        window.removeEventListener("message", receive);
        this.close();
        reject(new RuntimeFault("bridge-unavailable", `${this.origin} did not open its shared actions. Nothing was sent.`));
      }, 12_000);
      /** @param {MessageEvent} event */
      const receive = (event) => {
        if (event.source !== frame.contentWindow || event.origin !== this.origin) return;
        if (event.data?.protocol !== PROTOCOL || event.data?.type !== "ready") return;
        window.removeEventListener("message", receive);
        clearTimeout(timer);
        const channel = new MessageChannel();
        this.port = channel.port1;
        this.port.onmessage = ({ data }) => this.#settle(data);
        frame.contentWindow?.postMessage({ protocol: PROTOCOL, type: "connect" }, this.origin, [channel.port2]);
        resolve(undefined);
      };
      window.addEventListener("message", receive);
      document.body.append(frame);
    });
    const catalog = await this.#request("catalog", {});
    if (!Array.isArray(catalog) || catalog.length > 100) throw new RuntimeFault("bridge-invalid", `${this.origin} sent an unreadable list of actions.`);
    /** @type {SharedAction[]} */
    this.catalog = catalog.filter((a) => a?.effect === "read" && a.availability !== "top-level" && typeof a.name === "string");
    return this.catalog;
  }

  /** @param {string} name @param {unknown} args */
  async execute(name, args) {
    const body = JSON.stringify(args);
    this.ledger.add({ kind: "request", party: "peer", origin: this.origin, url: this.url, method: "MESSAGE", sent: new TextEncoder().encode(body).length, status: null, summary: `Run ${name}`, detail: { arguments: args } });
    return this.#request("execute", { name, args, requestId: crypto.randomUUID(), slyData: {} }, 60_000);
  }

  /** @param {any} data */
  #settle(data) {
    const waiting = this.pending.get(data?.id);
    if (!waiting) return;
    this.pending.delete(data.id);
    clearTimeout(waiting.timer);
    if (data.ok) waiting.resolve(data.value);
    else waiting.reject(new RuntimeFault("bridge-refused", `${this.origin} refused: ${String(data.error).slice(0, 240)}`));
  }

  /** @param {string} type @param {object} payload @param {number} [ms] @returns {Promise<any>} */
  #request(type, payload, ms = 15_000) {
    const id = (this.seq += 1);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new RuntimeFault("bridge-timeout", `${this.origin} did not answer in ${ms / 1000} seconds.`));
      }, ms);
      this.pending.set(id, { resolve, reject, timer });
      this.port?.postMessage({ ...payload, id, type });
    });
  }

  close() {
    this.port?.close();
    this.frame?.remove();
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new RuntimeFault("bridge-closed", `The connection to ${this.origin} closed.`));
    }
    this.pending.clear();
  }
}

/**
 * The other side: answer callers from a page that holds only public read actions.
 * @param {{ name: string, description: string, inputSchema: any, execute: (args: any, context: { caller: string }) => unknown }[]} actions
 */
export function serveBridge(actions) {
  const peer = window.parent !== window ? window.parent : window.opener;
  if (!peer) {
    document.body.textContent = "This page answers other agent sites. There is nothing to see here on its own.";
    return;
  }
  let connected = false;
  const announce = () => { if (!connected) peer.postMessage({ protocol: PROTOCOL, type: "ready" }, "*"); };
  const timer = setInterval(announce, 250);
  announce();
  window.addEventListener("message", (event) => {
    if (connected || event.source !== peer || event.origin === "null") return;
    if (event.data?.protocol !== PROTOCOL || event.data?.type !== "connect" || event.ports.length !== 1) return;
    connected = true;
    clearInterval(timer);
    const [port] = event.ports;
    port.onmessage = async ({ data }) => {
      if (!Number.isSafeInteger(data?.id)) return;
      try {
        if (data.type === "catalog") {
          const value = actions.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, effect: "read", availability: "bridge", slyData: { reads: [], writes: [] } }));
          port.postMessage({ id: data.id, ok: true, value });
          return;
        }
        const action = data.type === "execute" && actions.find((a) => a.name === data.name);
        if (!action) throw new Error("That action is not shared.");
        const problems = validate(action.inputSchema, data.args, "arguments");
        if (problems.length) throw new Error(problems.join("; "));
        port.postMessage({ id: data.id, ok: true, value: await action.execute(data.args, { caller: event.origin }) });
      } catch (error) {
        port.postMessage({ id: data.id, ok: false, error: messageOf(error) });
      }
    };
  });
}
