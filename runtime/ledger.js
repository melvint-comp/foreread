/**
 * What this tab did, in order. Every request the runtime makes goes through
 * `ledger.fetch`, so the page can show a visitor which origins were contacted, why, and
 * how many bytes went up. Keys and private context are never written here.
 *
 * @typedef {"site" | "peer" | "model" | "mcp" | "action"} Party
 * @typedef {{
 *   at: number, kind: "request" | "consent" | "call" | "blocked" | "action" | "note",
 *   party?: Party, origin?: string, url?: string, method?: string, sent?: number,
 *   status?: number | null, summary: string, detail?: Record<string, unknown>,
 * }} Entry
 */

const encoder = new TextEncoder();

export class Ledger {
  /** @param {{ fetch?: typeof fetch, now?: () => number }} [options] */
  constructor({ fetch: transport, now } = {}) {
    /** @type {Entry[]} */
    this.entries = [];
    /** @type {Set<(entry: Entry) => void>} */
    this.listeners = new Set();
    this.transport = transport ?? ((...args) => globalThis.fetch(...args));
    this.now = now ?? Date.now;
  }

  /** @param {Omit<Entry, "at">} entry @returns {Entry} */
  add(entry) {
    const full = { at: this.now(), ...entry };
    this.entries.push(full);
    if (this.entries.length > 2000) this.entries.shift();
    this.listeners.forEach((listener) => listener(full));
    return full;
  }

  /** @param {(entry: Entry) => void} listener @returns {() => void} */
  watch(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Fetch, recorded. Never sends cookies, and never sends a referrer.
   * @param {string} url
   * @param {RequestInit} init
   * @param {{ party: Party, purpose: string }} why
   * @returns {Promise<Response>}
   */
  async fetch(url, init, { party, purpose }) {
    const target = new URL(url);
    const entry = this.add({
      kind: "request",
      party,
      origin: target.origin,
      url: target.origin + target.pathname,
      method: init.method ?? "GET",
      sent: typeof init.body === "string" ? encoder.encode(init.body).length : 0,
      status: null,
      summary: purpose,
    });
    try {
      const response = await this.transport(url, { credentials: "omit", referrerPolicy: "no-referrer", ...init });
      entry.status = response.status;
      return response;
    } finally {
      this.listeners.forEach((listener) => listener(entry));
    }
  }

  /**
   * Bytes sent and requests made, by origin.
   * @returns {{ origin: string, party: Party, requests: number, sent: number }[]}
   */
  byOrigin() {
    /** @type {Map<string, { origin: string, party: Party, requests: number, sent: number }>} */
    const totals = new Map();
    for (const { kind, origin, party, sent } of this.entries) {
      if (kind !== "request" || !origin || !party) continue;
      const total = totals.get(origin) ?? { origin, party, requests: 0, sent: 0 };
      total.requests += 1;
      total.sent += sent ?? 0;
      totals.set(origin, total);
    }
    return [...totals.values()];
  }
}
