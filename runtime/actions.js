import { RuntimeFault, codeOf, messageOf } from "./errors.js";
import { validate } from "./schema.js";

/**
 * @typedef {"read" | "write" | "irreversible"} Effect
 * @typedef {{
 *   name: string, description: string, inputSchema: any, effect: Effect,
 *   standing?: string,
 *   timeoutMs?: number,
 *   preview?: (args: any) => { title: string, lines: string[] },
 *   execute: (args: any, context: ActionContext) => unknown,
 * }} Action
 * @typedef {{ caller: { origin: string, network: string, agent: string }, sly: Record<string, unknown>, signal: AbortSignal, requestId: string }} ActionContext
 * @typedef {{ status: "succeeded" | "declined" | "failed" | "unknown", request_id: string, result?: unknown, reason?: string }} Receipt
 * @typedef {(question: { action: string, origin: string, effect: Effect, args: any, preview: { title: string, lines: string[] }, requestId: string }) => Promise<boolean>} Confirm
 */

/**
 * The site's own functions, offered to its agents. The runtime, not the model, owns
 * confirmation: anything that is not a read shows the visitor the destination and the
 * exact arguments first. `standing` marks a write the visitor already allowed as part of
 * something they asked for, and says what that was; it is recorded with the receipt.
 */
export class ActionRegistry {
  constructor() {
    /** @type {Map<string, Action>} */
    this.actions = new Map();
  }

  /** @param {Action} action */
  register(action) {
    if (!/^[a-z][a-z0-9_]{0,55}$/.test(action.name)) throw new Error(`Action names are short snake_case: ${action.name}`);
    if (this.actions.has(action.name)) throw new Error(`Action registered twice: ${action.name}`);
    if (!["read", "write", "irreversible"].includes(action.effect)) throw new Error(`Unknown effect for ${action.name}`);
    if (action.effect === "irreversible" && action.standing) throw new Error(`${action.name} is irreversible, so it always asks`);
    this.actions.set(action.name, Object.freeze({ ...action }));
    return this;
  }

  /** @param {string} name */
  get(name) {
    return this.actions.get(name);
  }
}

/**
 * Run one proposed call. Never throws for an ordinary failure: the receipt says what is
 * known, so the calling agent cannot mistake a refusal for a success.
 *
 * @param {Action} action @param {unknown} proposed
 * @param {Omit<ActionContext, "requestId">} context
 * @param {{ origin: string, confirm: Confirm, ledger: import("./ledger.js").Ledger }} host
 * @returns {Promise<Receipt>}
 */
export async function runAction(action, proposed, context, { origin, confirm, ledger }) {
  const request_id = crypto.randomUUID();
  // The visitor reviews this copy and this copy is what runs.
  const args = structuredClone(proposed ?? {});
  /** @param {Receipt["status"]} status @param {object} rest @returns {Receipt} */
  const receipt = (status, rest) => {
    const made = { status, request_id, ...rest };
    ledger.add({
      kind: "action", party: "action", origin, summary: `${action.name}: ${status}`,
      detail: { request_id, effect: action.effect, caller: context.caller.network, agent: context.caller.agent, ...(action.standing ? { allowed_by: action.standing } : {}) },
    });
    return made;
  };

  const problems = validate(action.inputSchema, args, "arguments");
  if (problems.length) return receipt("failed", { reason: `Nothing ran. ${problems.slice(0, 4).join("; ")}.` });

  if (action.effect !== "read" && !action.standing) {
    const preview = action.preview?.(args) ?? { title: action.description, lines: [JSON.stringify(args, null, 2)] };
    const yes = await confirm({ action: action.name, origin, effect: action.effect, args, preview, requestId: request_id });
    if (!yes) return receipt("declined", { reason: "The visitor said no. Nothing ran. Do not ask again unless they do." });
  }

  const limit = AbortSignal.timeout(action.timeoutMs ?? 30_000);
  const signal = AbortSignal.any([context.signal, limit]);
  try {
    const stopped = new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    // An async wrapper, so an action that throws at once still reaches the race that handles `stopped`.
    const work = (async () => action.execute(args, { ...context, signal, requestId: request_id }))();
    const result = await Promise.race([work, stopped]);
    return receipt("succeeded", { result });
  } catch (error) {
    // Once a write has started, a timeout or a dropped connection says nothing about
    // whether it happened. A fault the action raised itself does.
    const known = error instanceof RuntimeFault && codeOf(error) !== "outcome-unknown";
    if (action.effect !== "read" && !known) {
      return receipt("unknown", { reason: `It may or may not have happened: ${messageOf(error)}. Check before trying again. It was not retried.` });
    }
    return receipt("failed", { reason: messageOf(error) });
  }
}
