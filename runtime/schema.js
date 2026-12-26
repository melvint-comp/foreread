/**
 * A small JSON Schema validator: the keywords agent tools use, and nothing that runs
 * publisher-supplied code. `pattern` is reported as unsupported rather than compiled,
 * because a peer's regular expression is untrusted and can hang the tab.
 */

/** @param {unknown} value */
function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (Number.isInteger(value)) return "integer";
  return typeof value;
}

/** @param {string} wanted @param {string} actual */
function typeMatches(wanted, actual) {
  return wanted === actual || (wanted === "number" && actual === "integer");
}

/**
 * @param {any} schema
 * @param {unknown} value
 * @param {string} [path]
 * @returns {string[]} One message per problem; empty when the value is valid.
 */
export function validate(schema, value, path = "value") {
  if (schema === undefined || schema === true) return [];
  if (schema === false) return [`${path} is not allowed`];
  if (typeof schema !== "object" || schema === null) return [`${path} has an unreadable schema`];
  if (schema.$ref) return [`${path} uses $ref, which this runtime does not resolve`];
  /** @type {string[]} */
  const errors = [];
  const actual = typeOf(value);

  if (schema.type !== undefined) {
    const wanted = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!wanted.some((/** @type {string} */ t) => typeMatches(t, actual))) {
      return [`${path} must be ${wanted.join(" or ")}, not ${actual}`];
    }
  }
  if (schema.enum && !schema.enum.some((/** @type {unknown} */ v) => same(v, value))) {
    errors.push(`${path} must be one of ${schema.enum.map((/** @type {unknown} */ v) => JSON.stringify(v)).join(", ")}`);
  }
  if ("const" in schema && !same(schema.const, value)) errors.push(`${path} must be ${JSON.stringify(schema.const)}`);

  if (typeof value === "string") {
    if (value.length < (schema.minLength ?? 0)) errors.push(`${path} is shorter than ${schema.minLength} characters`);
    if (value.length > (schema.maxLength ?? Infinity)) errors.push(`${path} is longer than ${schema.maxLength} characters`);
  }
  if (typeof value === "number") {
    if (value < (schema.minimum ?? -Infinity)) errors.push(`${path} is below ${schema.minimum}`);
    if (value > (schema.maximum ?? Infinity)) errors.push(`${path} is above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (value.length < (schema.minItems ?? 0)) errors.push(`${path} needs at least ${schema.minItems} items`);
    if (value.length > (schema.maxItems ?? Infinity)) errors.push(`${path} allows at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((item, i) => errors.push(...validate(schema.items, item, `${path}[${i}]`)));
  }
  if (actual === "object") {
    const object = /** @type {Record<string, unknown>} */ (value);
    const properties = schema.properties ?? {};
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(object, key)) errors.push(`${path}.${key} is missing`);
    }
    for (const [key, item] of Object.entries(object)) {
      if (Object.hasOwn(properties, key)) errors.push(...validate(properties[key], item, `${path}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${path}.${key} is not a known field`);
      else if (typeof schema.additionalProperties === "object") errors.push(...validate(schema.additionalProperties, item, `${path}.${key}`));
    }
  }
  if (schema.anyOf && !schema.anyOf.some((/** @type {any} */ s) => validate(s, value, path).length === 0)) {
    errors.push(`${path} matches none of the allowed shapes`);
  }
  return errors;
}

/**
 * Models often send null for a field they mean to leave out. Drop it where the schema
 * makes the field optional and does not itself allow null.
 * @param {any} schema @param {any} value @returns {any}
 */
export function dropNulls(schema, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([key, item]) => {
    const type = schema?.properties?.[key]?.type;
    return item !== null || !type || [type].flat().includes("null") || (schema.required ?? []).includes(key);
  }));
}

/** @param {unknown} a @param {unknown} b */
function same(a, b) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
