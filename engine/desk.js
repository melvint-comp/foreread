import { CHECK_TYPES, runCheck } from "./checks.js";

/**
 * A desk: one venue's published rules (`desk.json`). Each rule carries the venue's own
 * words and where they are written, and is settled either by a check or by a reader.
 *
 * @typedef {{
 *   id: string, title: string, source: string, quote: string, weight: "required" | "advised",
 *   check?: import("./checks.js").Check, judge?: { question: string, read: string[] },
 * }} Rule
 * @typedef {{
 *   format: "foreread-desk/1", name: string, kind: string, standing: "official" | "unofficial" | "fictional",
 *   about: string, home: string, checked: string, rules: Rule[],
 * }} Desk
 */

const READABLE = ["title", "authors", "abstract", "body", "references"];

/**
 * Accept a desk file or say what is wrong with it. The file comes from another site, so
 * nothing in it is trusted: unknown fields are dropped and links must be https.
 * @param {any} raw @returns {Desk}
 */
export function readDesk(raw) {
  /** @type {string[]} */
  const errors = [];
  /** @param {unknown} value @param {number} max @param {string} what */
  const text = (value, max, what) => {
    if (typeof value === "string" && value.trim() && value.length <= max) return value.trim();
    errors.push(`${what} is missing or longer than ${max} characters`);
    return "";
  };
  /** @param {unknown} value */
  const link = (value) => {
    try {
      const url = new URL(String(value));
      return url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1" ? url.href : "";
    } catch { return ""; }
  };
  if (raw?.format !== "foreread-desk/1") throw new Error("This is not a foreread-desk/1 file.");
  if (!Array.isArray(raw.rules) || !raw.rules.length || raw.rules.length > 60) throw new Error("A desk lists between 1 and 60 rules.");

  const seen = new Set();
  /** @type {Rule[]} */
  const rules = raw.rules.map((/** @type {any} */ rule, /** @type {number} */ i) => {
    const id = String(rule?.id ?? "");
    if (!/^[a-z0-9-]{1,48}$/.test(id) || seen.has(id)) errors.push(`rule ${i + 1} needs its own short id`);
    seen.add(id);
    if (Boolean(rule?.check) === Boolean(rule?.judge)) errors.push(`rule "${id}" needs either a check or a judge`);
    if (rule?.check) {
      if (!CHECK_TYPES.includes(rule.check.type)) errors.push(`rule "${id}" uses an unknown check "${String(rule.check.type)}"`);
      if ("value" in rule.check && rule.check.type !== "figure_word" && !(Number.isFinite(rule.check.value) && rule.check.value > 0)) errors.push(`rule "${id}" needs a positive number`);
    }
    return {
      id,
      title: text(rule?.title, 160, `the title of rule "${id}"`),
      quote: text(rule?.quote, 600, `the wording of rule "${id}"`),
      source: link(rule?.source) || link(raw.home),
      weight: rule?.weight === "advised" ? "advised" : "required",
      ...(rule?.check ? { check: rule.check } : {}),
      ...(rule?.judge ? {
        judge: {
          question: text(rule.judge.question, 400, `the question of rule "${id}"`),
          read: Array.isArray(rule.judge.read) ? rule.judge.read.filter((/** @type {string} */ p) => READABLE.includes(p)) : ["abstract"],
        },
      } : {}),
    };
  });
  const desk = {
    format: /** @type {const} */ ("foreread-desk/1"),
    name: text(raw.name, 60, "the name"),
    kind: text(raw.kind, 40, "the kind"),
    standing: ["official", "unofficial", "fictional"].includes(raw.standing) ? raw.standing : "unofficial",
    about: text(raw.about, 400, "the description"),
    home: link(raw.home),
    checked: String(raw.checked ?? "").slice(0, 10),
    rules,
  };
  if (errors.length) throw new Error(`This desk file has problems: ${errors.slice(0, 4).join("; ")}.`);
  return desk;
}

/**
 * Run every rule code can settle.
 * @param {import("./draft.js").Draft} draft @param {Desk} desk
 * @returns {{ rule: Rule, outcome: import("./checks.js").Outcome }[]}
 */
export function checkDraft(draft, desk) {
  return desk.rules.flatMap((rule) => (rule.check ? [{ rule, outcome: runCheck(draft, rule.check) }] : []));
}

/**
 * Pairs of rules from two desks that one version of a paper cannot both satisfy.
 * @param {{ id: string, desk: Desk }[]} desks
 * @returns {{ a: { desk: string, rule: Rule }, b: { desk: string, rule: Rule }, why: string }[]}
 */
export function conflicts(desks) {
  const found = [];
  for (const [i, one] of desks.entries()) {
    for (const two of desks.slice(i + 1)) {
      for (const a of one.desk.rules) {
        for (const b of two.desk.rules) {
          const why = a.check && b.check && (clash(a.check, b.check) || clash(b.check, a.check));
          if (why) found.push({ a: { desk: one.id, rule: a }, b: { desk: two.id, rule: b }, why });
        }
      }
    }
  }
  return found;
}

/** @param {any} a @param {any} b */
function clash(a, b) {
  if (a.type === "anonymous" && b.type === "authors") return "One wants the authors hidden, the other wants them listed.";
  if (a.type === "max_words" && b.type === "min_words" && a.value < b.value && (a.in === b.in || (a.in !== "abstract" && b.in !== "abstract"))) {
    return `One stops at ${a.value.toLocaleString("en")} words, the other starts at ${b.value.toLocaleString("en")}.`;
  }
  if (a.type === "figure_word" && b.type === "figure_word" && a.value !== b.value) return `One writes “${a.value} 1”, the other “${b.value} 1”.`;
  return "";
}
