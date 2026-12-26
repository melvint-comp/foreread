import { RuntimeFault } from "./errors.js";

/**
 * The most any run may use. A page or a network may ask for less, never for more.
 */
export const CEILING = Object.freeze({
  depth: 4,          // sites composed inside one another
  agentCalls: 40,    // agent invocations, internal ones included
  modelCalls: 80,
  remoteCalls: 16,   // peer loads, MCP requests, bridge calls
  concurrency: 6,
  steps: 16,         // model turns for one agent
  ms: 600_000,
});

export const DEFAULTS = Object.freeze({ depth: 3, agentCalls: 24, modelCalls: 60, remoteCalls: 10, concurrency: 3, steps: 12, ms: 420_000 });

/** @typedef {{ depth: number, agentCalls: number, modelCalls: number, remoteCalls: number, concurrency: number, steps: number, ms: number }} Limits */

/** @param {Partial<Limits>} [wanted] @returns {Limits} */
export function limitsFrom(wanted = {}) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const key of /** @type {(keyof Limits)[]} */ (Object.keys(DEFAULTS))) {
    const value = wanted[key];
    out[key] = Math.min(Number.isFinite(value) && Number(value) > 0 ? Number(value) : DEFAULTS[key], CEILING[key]);
  }
  return /** @type {Limits} */ (/** @type {unknown} */ (out));
}

const LABEL = { agentCalls: "agent calls", modelCalls: "model calls", remoteCalls: "calls to other sites" };

/** One run's meter. Shared by every agent and every peer in the run, so a peer cannot get a fresh allowance. */
export class Budget {
  /** @param {Limits} limits @param {AbortSignal} [outer] */
  constructor(limits, outer) {
    this.limits = limits;
    this.used = { agentCalls: 0, modelCalls: 0, remoteCalls: 0 };
    this.controller = new AbortController();
    this.left = limits.ms;
    this.pauses = 0;
    this.active = 0;
    /** @type {(() => void)[]} */
    this.waiting = [];
    this.stop = () => this.controller.abort(new RuntimeFault("stopped", "You stopped this run. Nothing more was sent."));
    if (outer?.aborted) this.stop();
    outer?.addEventListener("abort", this.stop, { once: true });
    this.outer = outer;
    this.#arm();
  }

  get signal() {
    return this.controller.signal;
  }

  #arm() {
    this.startedAt = Date.now();
    this.timer = setTimeout(() => {
      this.controller.abort(new RuntimeFault("out-of-time", `This run used its ${Math.round(this.limits.ms / 1000)} seconds, so it was stopped.`));
    }, this.left);
  }

  /** Time a person spends reading a dialog does not count against the run. */
  pause() {
    this.pauses += 1;
    if (this.pauses > 1) return;
    clearTimeout(this.timer);
    this.left -= Date.now() - (this.startedAt ?? Date.now());
  }

  resume() {
    this.pauses -= 1;
    if (this.pauses === 0 && !this.signal.aborted) this.#arm();
  }

  /** @param {keyof Budget["used"]} what */
  spend(what) {
    this.signal.throwIfAborted();
    if (this.used[what] >= this.limits[what]) {
      throw new RuntimeFault("over-budget", `This run reached its limit of ${this.limits[what]} ${LABEL[what]}, so the call was not made.`, { what });
    }
    this.used[what] += 1;
  }

  /**
   * Run something under the concurrency limit.
   * @template T @param {() => Promise<T>} work @returns {Promise<T>}
   */
  async slot(work) {
    while (this.active >= this.limits.concurrency) await new Promise((resolve) => this.waiting.push(() => resolve(undefined)));
    this.active += 1;
    try {
      this.signal.throwIfAborted();
      return await work();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }

  close() {
    clearTimeout(this.timer);
    this.outer?.removeEventListener("abort", this.stop);
  }
}
