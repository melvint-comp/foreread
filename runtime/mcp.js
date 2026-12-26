import { RuntimeFault, messageOf } from "./errors.js";

const VERSION = "2025-11-25";

/**
 * A client for one MCP server over Streamable HTTP. The caller obtains consent before
 * `connect` and before each `call`; this class only speaks the protocol.
 */
export class McpClient {
  /** @param {string} url @param {import("./ledger.js").Ledger} ledger */
  constructor(url, ledger) {
    this.url = url;
    this.ledger = ledger;
    this.id = 0;
    this.session = "";
  }

  /** @param {AbortSignal} signal @returns {Promise<{ name: string, description: string, inputSchema: any, readOnly: boolean }[]>} */
  async connect(signal) {
    await this.#request("initialize", { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: "foreread-runtime", version: "1.0.0" } }, signal);
    await this.#post({ jsonrpc: "2.0", method: "notifications/initialized" }, signal, "Finish connecting");
    const { tools } = await this.#request("tools/list", {}, signal);
    if (!Array.isArray(tools)) throw new RuntimeFault("mcp-invalid", "The MCP server did not list its tools.");
    return tools.slice(0, 64).map((tool) => ({
      name: String(tool.name),
      description: String(tool.description ?? "").slice(0, 1000),
      inputSchema: tool.inputSchema ?? { type: "object" },
      readOnly: tool.annotations?.readOnlyHint === true,
    }));
  }

  /** @param {string} name @param {unknown} args @param {AbortSignal} signal */
  async call(name, args, signal) {
    const result = await this.#request("tools/call", { name, arguments: args }, signal);
    const text = (result.content ?? []).filter((/** @type {any} */ c) => c.type === "text").map((/** @type {any} */ c) => c.text).join("\n");
    return { isError: result.isError === true, content: result.structuredContent ?? text };
  }

  /** @param {string} method @param {object} params @param {AbortSignal} signal @returns {Promise<any>} */
  async #request(method, params, signal) {
    const id = (this.id += 1);
    const response = await this.#post({ jsonrpc: "2.0", id, method, params }, signal, `MCP ${method}`);
    const message = await readMessage(response, id);
    if (message.error) throw new RuntimeFault("mcp-error", `The MCP server refused ${method}: ${String(message.error.message).slice(0, 240)}`);
    return message.result ?? {};
  }

  /** @param {object} message @param {AbortSignal} signal @param {string} purpose */
  async #post(message, signal, purpose) {
    /** @type {Record<string, string>} */
    const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    if (this.session) {
      headers["Mcp-Session-Id"] = this.session;
      headers["MCP-Protocol-Version"] = VERSION;
    }
    let response;
    try {
      response = await this.ledger.fetch(this.url, { method: "POST", headers, body: JSON.stringify(message), signal, redirect: "error" }, { party: "mcp", purpose });
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      throw new RuntimeFault("mcp-unreachable", `${new URL(this.url).origin} did not answer, or does not allow this page: ${messageOf(error)}.`);
    }
    if (!response.ok) throw new RuntimeFault("mcp-error", `${new URL(this.url).origin} answered with error ${response.status}.`);
    this.session = response.headers.get("mcp-session-id") ?? this.session;
    return response;
  }
}

/** @param {Response} response @param {number} id */
async function readMessage(response, id) {
  const text = await response.text();
  const messages = (response.headers.get("content-type") ?? "").includes("event-stream")
    ? text.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => JSON.parse(line.slice(5)))
    : [JSON.parse(text)].flat();
  const found = messages.find((message) => message.id === id);
  if (!found) throw new RuntimeFault("mcp-invalid", "The MCP server answered without a reply to the request.");
  return found;
}
