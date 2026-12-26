/**
 * Private context (`sly_data`): structured data that travels beside a call and never in
 * its text. Nothing crosses a network boundary unless a rule names the field (spec 5).
 */

/**
 * Read one of Neuro SAN's rule forms: a list of names, or a map of name to true, false or
 * a new name. `true` and "*" name no field, so they pass nothing.
 * @param {unknown} rule @returns {Map<string, string>} From the caller's name to the peer's.
 */
export function readRule(rule) {
  const fields = new Map();
  if (Array.isArray(rule)) {
    for (const name of rule) if (typeof name === "string" && name !== "*") fields.set(name, name);
  } else if (rule && typeof rule === "object") {
    for (const [name, to] of Object.entries(rule)) {
      if (name === "*") continue;
      if (to === true) fields.set(name, name);
      else if (typeof to === "string" && to) fields.set(name, to);
    }
  }
  return fields;
}

/** @param {any} allow @param {"to_downstream" | "from_downstream" | "to_upstream"} way */
export function ruleFor(allow, way) {
  const block = allow?.[way];
  if (block && typeof block === "object" && "sly_data" in block) return readRule(block.sly_data);
  return way === "to_downstream" ? readRule(allow?.sly_data) : new Map();
}

/**
 * @param {Record<string, unknown>} data @param {Map<string, string>} rule
 * @returns {Record<string, unknown>}
 */
export function pick(data, rule) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [from, to] of rule) if (Object.hasOwn(data, from)) out[to] = structuredClone(data[from]);
  return out;
}
