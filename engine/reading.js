import { RuntimeFault } from "../runtime/errors.js";
import { PARTS, locate, spansOf, textOf } from "./draft.js";

/** What a desk's agents may do while they read a draft. Used by Foreread and by every desk's own page. */

const PAGE = 9000;
const PART = { type: "string", enum: PARTS, description: "Which part of the draft." };

/**
 * @typedef {import("./draft.js").Part} Part
 * @typedef {{ ruleId: string, verdict: "met" | "broken" | "missing" | "unclear", quote: string, note: string, span: import("./draft.js").Span | null }} Finding
 * @typedef {{ desk: import("./desk.js").Desk | null, parts: Part[], read: Set<string>, findings: Map<string, Finding> }} Reading
 */

/** Private context: the draft's parts, each under its own field name. @param {import("./draft.js").Draft} draft @param {Part[]} parts */
export function draftContext(draft, parts) {
  return Object.fromEntries(parts.map((part) => [`draft_${part}`, textOf(draft, part)]));
}

/** @param {string} text @param {number} [page] */
function paged(text, page = 1) {
  const pages = Math.max(1, Math.ceil(text.length / PAGE));
  if (page > pages) throw new RuntimeFault("no-such-page", `There are only ${pages} pages.`);
  return { page, pages, text: text.slice((page - 1) * PAGE, page * PAGE) };
}

/**
 * Reads one part, but only from the private context this run was given and, for a guest, only
 * if the author lent it. A run started from the chat can carry more than one desk was lent.
 * @param {Set<string> | null} [seen] @param {() => Part[]} [lent] @returns {import("../runtime/actions.js").Action}
 */
export function readDraft(seen = null, lent = () => PARTS) {
  return {
    name: "read_draft",
    description: "Read one part of the author's draft. Long parts come in pages.",
    effect: "read",
    inputSchema: { type: "object", properties: { part: PART, page: { type: "integer", minimum: 1 } }, required: ["part"] },
    execute: ({ part, page }, { sly }) => {
      const text = sly[`draft_${part}`];
      if (typeof text !== "string" || !lent().includes(part)) return { part, lent: false, reason: `The author did not lend you the ${part}. If you need it, file the finding as unclear.` };
      const out = paged(text, page);
      seen?.add(`${part}:${out.page}`);
      if (!text) seen?.add(`${part}:1`);
      return { part, lent: true, ...out, ...(text ? {} : { reason: `The draft has no ${part}.` }) };
    },
  };
}

/**
 * What a visiting desk is lent for one reading: its own rules, the parts the author chose,
 * and a pen that only writes findings backed by words in the draft.
 * @param {Reading} entry @param {() => import("./draft.js").Draft} draft @param {() => void} changed
 * @returns {import("../runtime/actions.js").Action[]}
 */
export function lendTo(entry, draft, changed) {
  const desk = /** @type {import("./desk.js").Desk} */ (entry.desk);
  /** @param {string} id */
  const judged = (id) => desk.rules.find((r) => r.id === id && r.judge);
  return [
    {
      name: "get_rules",
      description: "Read this desk's published rules, or one rule by its id.",
      effect: "read",
      inputSchema: { type: "object", properties: { rule_id: { type: "string" } } },
      execute: ({ rule_id }) => {
        const rules = rule_id ? desk.rules.filter((r) => r.id === rule_id) : desk.rules;
        if (!rules.length) throw new RuntimeFault("no-such-rule", `There is no rule "${rule_id}". Rules: ${desk.rules.map((r) => r.id).join(", ")}.`);
        return rules.map((r) => ({ rule_id: r.id, title: r.title, wording: r.quote, source: r.source, ...(r.judge ? { question: r.judge.question, parts_to_read: r.judge.read } : { settled_by: "code, not by you" }) }));
      },
    },
    readDraft(entry.read, () => entry.parts),
    {
      name: "file_finding",
      description: "Write one finding in the author's margin. A quote must be copied exactly from the draft.",
      effect: "write",
      standing: "You invited this desk to write in the margin",
      inputSchema: {
        type: "object",
        properties: {
          rule_id: { type: "string" },
          verdict: { type: "string", enum: ["met", "broken", "missing", "unclear"] },
          quote: { type: "string", maxLength: 600, description: "Exact words from the draft. Empty when the verdict is missing." },
          note: { type: "string", minLength: 8, maxLength: 500, description: "What you saw, and what would settle it." },
        },
        required: ["rule_id", "verdict", "note"],
      },
      execute: ({ rule_id, verdict, quote = "", note }, { sly }) => {
        const rule = judged(rule_id);
        if (!rule?.judge) throw new RuntimeFault("no-such-rule", `"${rule_id}" is not a rule you read for. Nothing was filed.`);
        const lent = entry.parts.filter((p) => `draft_${p}` in sly);
        let span = null;
        if (verdict === "met" || verdict === "broken") {
          span = locate(draft(), quote, lent.flatMap((p) => spansOf(draft(), p)));
          if (!span) throw new RuntimeFault("quote-not-found", "Those words are not in the parts you were lent, so nothing was filed. Copy a sentence exactly from website_read_draft and file again.");
        }
        if (verdict === "missing") {
          const unread = /** @type {Part[]} */ (rule.judge.read).flatMap((part) => {
            const text = sly[`draft_${part}`];
            if (typeof text !== "string" || !lent.includes(part)) return [`${part} (not lent: use unclear)`];
            return Array.from({ length: Math.max(1, Math.ceil(text.length / PAGE)) }, (_, i) => `${part}:${i + 1}`).filter((key) => !entry.read.has(key));
          });
          if (unread.length) throw new RuntimeFault("not-read", `You cannot say something is missing before reading all of: ${unread.join(", ")}. Nothing was filed.`);
        }
        entry.findings.set(rule_id, { ruleId: rule_id, verdict, quote: span ? draft().text.slice(span.start, span.end) : "", note, span });
        changed();
        return { filed: true, rule_id, verdict };
      },
    },
  ];
}

/** A note that asks for money, contact or secrets is not about a rule. @param {string} note */
export function overreaches(note) {
  return /\b(pay|payment|fee|dollars?|card|bank|password|wire|invoice)\b|https?:|www\.|[$€£]\s?\d|@[\w-]+\./i.test(note);
}
