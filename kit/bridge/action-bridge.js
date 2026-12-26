import { serveBridge } from "../runtime/bridge.js";

/** Shares this desk's published rules with any site that asks. Drafts never come here. */
serveBridge([{
  name: "get_rules",
  description: "Read this desk's published rules, or one rule by its id.",
  inputSchema: { type: "object", properties: { rule_id: { type: "string", maxLength: 48 } } },
  execute: async ({ rule_id }) => {
    const desk = await (await fetch(new URL("../desk.json", import.meta.url))).json();
    const rules = desk.rules.filter((/** @type {any} */ r) => !rule_id || r.id === rule_id);
    if (!rules.length) throw new Error("There is no such rule.");
    return rules.map((/** @type {any} */ r) => ({ rule_id: r.id, title: r.title, wording: r.quote, source: r.source, ...(r.judge ? { question: r.judge.question, parts_to_read: r.judge.read } : { settled_by: "code" }) }));
  },
}]);
