import { parseHocon } from "./vendor/hocon.js";
import { RuntimeFault, messageOf } from "./errors.js";

/**
 * @typedef {{
 *   name: string, description: string, parameters: any, instructions: string,
 *   tools: unknown[], allow: any, toolbox: string | null, maxSteps: number | null,
 * }} Agent
 * @typedef {{
 *   name: string, front: string, agents: Map<string, Agent>, metadata: any,
 *   maxSteps: number | null, links: Record<string, string>, linkSlots: string[], bytes: number,
 * }} Network
 * @typedef {(
 *   { kind: "agent", name: string } | { kind: "action", name: string } |
 *   { kind: "peer", url: string, label: string } | { kind: "mcp", url: string, only: string[] | null }
 * )} ToolRef
 */

const MAX_BYTES = 2_000_000;
const MAX_AGENTS = 64;
const ACTION_PREFIX = /^(?:website_|action:|site_action:|site_action_)/;

/** @param {string} text @returns {any} */
export function parseDocument(text) {
  if (text.length > MAX_BYTES) {
    throw new RuntimeFault("network-too-large", `This network file is over ${MAX_BYTES / 1e6} MB, so it was not read.`);
  }
  try {
    return JSON.parse(text);
  } catch (jsonError) {
    if (/^\s*</.test(text)) throw new RuntimeFault("network-unreadable", "The address returned a web page, not a network file.");
    try {
      return parseHocon(text);
    } catch {
      throw new RuntimeFault("network-unreadable", `The network file is neither JSON nor HOCON: ${messageOf(jsonError)}`);
    }
  }
}

/**
 * Turn a published document into a runnable network, or refuse it. Nothing here talks to
 * a model: every structural fault is found before the first call (spec 3.1).
 *
 * @param {any} raw
 * @param {{ name: string, front: string, links?: Record<string, string> }} entry
 * @returns {Network}
 */
export function buildNetwork(raw, { name, front, links = {} }) {
  /** @type {string[]} */
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new RuntimeFault("network-invalid", "The network file is not an object.");
  }
  const document = /** @type {any} */ (applyCommonDefs(raw));
  if (!Array.isArray(document.tools) || document.tools.length === 0) {
    throw new RuntimeFault("network-invalid", 'The network has no "tools" list, so it defines no agents.');
  }
  if (document.tools.length > MAX_AGENTS) errors.push(`it defines ${document.tools.length} agents; the limit is ${MAX_AGENTS}`);

  /** @type {Map<string, Agent>} */
  const agents = new Map();
  for (const [i, item] of document.tools.entries()) {
    if (!item || typeof item !== "object" || typeof item.name !== "string" || !item.name.trim()) {
      errors.push(`entry ${i + 1} has no name`);
      continue;
    }
    if (agents.has(item.name)) errors.push(`two agents are named "${item.name}"`);
    if (item.class) errors.push(`"${item.name}" is a coded tool (${String(item.class)}), and this runtime never runs publisher code`);
    if (item.toolbox && !ACTION_PREFIX.test(String(item.toolbox))) {
      errors.push(`"${item.name}" needs the "${String(item.toolbox)}" toolbox, which this runtime does not have`);
    }
    if (item.tools !== undefined && !Array.isArray(item.tools)) errors.push(`the tools of "${item.name}" are not a list`);
    if (JSON.stringify(item).includes("${")) errors.push(`"${item.name}" still has an unresolved \${...} substitution`);
    agents.set(item.name, {
      name: item.name,
      description: String(item.function?.description ?? item.description ?? ""),
      parameters: item.function?.parameters ?? null,
      instructions: typeof item.instructions === "string" ? item.instructions : "",
      tools: Array.isArray(item.tools) ? item.tools : [],
      allow: item.allow ?? {},
      toolbox: item.toolbox ? String(item.toolbox) : null,
      maxSteps: positive(item.max_steps),
    });
  }

  const network = {
    name, front, agents,
    metadata: document.metadata ?? {},
    maxSteps: positive(document.max_steps),
    links: { ...(document.links ?? {}), ...links },
    linkSlots: Array.isArray(document.link_slots) ? document.link_slots.map(String) : [],
    bytes: 0,
  };

  const frontAgent = agents.get(front);
  if (!frontAgent) errors.push(`the front agent "${front}" is not in the network`);
  else if (!frontAgent.instructions) errors.push(`the front agent "${front}" has no instructions`);

  for (const agent of agents.values()) {
    if (!agent.toolbox && !agent.instructions) errors.push(`"${agent.name}" has no instructions`);
    for (const entry of agent.tools) {
      try {
        resolveTool(network, entry);
      } catch (error) {
        errors.push(`"${agent.name}" ${messageOf(error)}`);
      }
    }
  }
  if (errors.length) {
    throw new RuntimeFault("network-invalid", `The network "${name}" was refused: ${errors.slice(0, 4).join("; ")}.`, { errors });
  }
  return network;
}

/**
 * Say what one entry of an agent's `tools` list points to.
 * @param {Network} network @param {unknown} entry @returns {ToolRef}
 */
export function resolveTool(network, entry) {
  if (entry && typeof entry === "object") {
    const { url, tools } = /** @type {{url?: unknown, tools?: unknown}} */ (entry);
    if (typeof url !== "string" || !/^(https?:\/\/|\/|\.\.?\/)/.test(url)) throw new Error("lists an MCP server without a usable url");
    if (tools !== undefined && (!Array.isArray(tools) || tools.some((t) => typeof t !== "string"))) {
      throw new Error("lists an MCP server whose tools are not names");
    }
    return { kind: "mcp", url, only: /** @type {string[] | undefined} */ (tools) ?? null };
  }
  if (typeof entry !== "string" || !entry) throw new Error("lists a tool that is not a name");
  const own = network.agents.get(entry);
  if (own) return own.toolbox ? { kind: "action", name: own.toolbox.replace(ACTION_PREFIX, "") } : { kind: "agent", name: entry };
  if (/^https?:\/\//.test(entry)) {
    return /\/mcp$|\/mcp\/|\/\/mcp\.|\.mcp\./.test(entry)
      ? { kind: "mcp", url: entry, only: null }
      : { kind: "peer", url: entry, label: entry.split("/").pop() ?? entry };
  }
  if (Object.hasOwn(network.links, entry)) return { kind: "peer", url: network.links[entry], label: entry };
  if (/^\/[^/]/.test(entry)) return { kind: "peer", url: entry, label: entry.slice(1) };
  if (ACTION_PREFIX.test(entry)) return { kind: "action", name: entry.replace(ACTION_PREFIX, "") };
  throw new Error(`calls "${entry}", which is not in the network or its links`);
}

/** @param {unknown} value */
function positive(value) {
  return Number.isInteger(value) && /** @type {number} */ (value) > 0 ? /** @type {number} */ (value) : null;
}

/**
 * Neuro SAN's `commondefs`: replacement_strings fill {name} inside strings, and
 * replacement_values stand in for a whole value.
 * @param {any} raw
 */
function applyCommonDefs(raw) {
  const strings = raw.commondefs?.replacement_strings ?? {};
  const values = raw.commondefs?.replacement_values ?? {};
  /** @param {unknown} node @returns {unknown} */
  const walk = (node) => {
    if (typeof node === "string") {
      if (Object.hasOwn(values, node)) return structuredClone(values[node]);
      let text = node;
      for (let pass = 0; pass < 3; pass += 1) {
        const next = text.replace(/\{([A-Za-z_][\w-]*)\}/g, (whole, key) => (typeof strings[key] === "string" ? strings[key] : whole));
        if (next === text) break;
        text = next;
      }
      return text;
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      return Object.fromEntries(Object.entries(node).filter(([k]) => k !== "commondefs").map(([k, v]) => [k, walk(v)]));
    }
    return node;
  };
  return walk(raw);
}
