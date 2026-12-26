/**
 * A recorded reading: a model's real replies, saved once, played back into the same
 * runtime. The desk is really fetched, its agents really run, their findings are really
 * verified against the draft. Only the model is a recording, and the page says so.
 */
import { RuntimeFault } from "../runtime/index.js";

/** @param {{ messages: any[], tools: any[] }} request */
export async function keyOf({ messages, tools }) {
  const text = JSON.stringify([messages.map((m) => [m.role, m.content, (m.tool_calls ?? []).map((/** @type {any} */ c) => [c.function.name, c.function.arguments])]), tools.map((t) => t.function.name)]);
  // Receipts carry a random id, which must not decide whether a reply is found.
  const steady = text.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "id");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(steady));
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class ReplayRouter {
  /** @param {{ model: string, date: string, replies: Record<string, any> }} recording */
  constructor(recording) {
    this.recording = recording;
    this.label = "the recording";
    this.origin = "";
  }

  /** @param {any} request */
  async complete(request) {
    const reply = this.recording.replies[await keyOf(request)];
    if (!reply) throw new RuntimeFault("router-error", "The recording does not cover this. Set up a model to have the desk read your own draft.");
    await new Promise((resolve) => setTimeout(resolve, 700));
    request.signal.throwIfAborted();
    return structuredClone(reply);
  }
}

/** Wraps a live model and keeps its replies. Used by scripts/record.mjs only. */
export class RecordingRouter {
  /** @param {any} router */
  constructor(router) {
    this.router = router;
    /** @type {Record<string, any>} */
    this.replies = {};
  }

  /** @param {any} request */
  async complete(request) {
    const key = await keyOf(request);
    const reply = await this.router.complete(request);
    this.replies[key] = reply;
    return reply;
  }
}
