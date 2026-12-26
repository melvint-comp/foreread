import { ActionRegistry, RuntimeFault } from "../runtime/index.js";
import { locate } from "../engine/draft.js";
import { readDraft } from "../engine/reading.js";
import { changed, clashes, invited, setDraft, standing, state, tally } from "./state.js";

/** What Foreread's own agents can do. */
export function ownActions() {
  return new ActionRegistry()
    .register({
      name: "list_desks",
      description: "List the desks the author has invited, how the draft stands with each, and conflicts between them.",
      effect: "read",
      inputSchema: { type: "object", properties: {} },
      execute: () => ({
        invited: invited().map((entry) => ({
          desk: entry.id, name: entry.name, ...tally(entry),
          still_to_fix: standing(entry).filter((r) => r.status === "broken").map((r) => ({ rule: r.rule.title, found: r.found })),
        })),
        not_invited: state.entries.filter((e) => !e.desk).map((e) => e.name),
        conflicts: clashes().map((c) => ({ between: [c.a.desk, c.b.desk], rules: [c.a.rule.title, c.b.rule.title], why: c.why })),
      }),
    })
    .register({
      name: "get_findings",
      description: "Read every rule of one invited desk and what was found in the draft.",
      effect: "read",
      inputSchema: { type: "object", properties: { desk: { type: "string", description: "The desk id from website_list_desks." } }, required: ["desk"] },
      execute: ({ desk }) => {
        const entry = invited().find((e) => e.id === desk || e.name === desk);
        if (!entry) throw new RuntimeFault("no-such-desk", `No invited desk is called "${desk}". Invited: ${invited().map((e) => e.id).join(", ") || "none"}.`);
        return standing(entry).map((r) => ({ rule: r.rule.title, venue_says: r.rule.quote, status: r.status, found: r.found, quote: r.finding?.quote || undefined, settled_by: r.by === "check" ? "code" : "a reader agent" }));
      },
    })
    .register(readDraft())
    .register({
      name: "replace_passage",
      description: "Replace one passage of the draft. The author sees both versions and decides.",
      effect: "write",
      inputSchema: {
        type: "object",
        properties: {
          current: { type: "string", minLength: 8, maxLength: 4000, description: "The exact words now in the draft." },
          replacement: { type: "string", minLength: 1, maxLength: 4000, description: "The new words." },
          reason: { type: "string", maxLength: 200, description: "Why, in one sentence." },
        },
        required: ["current", "replacement"],
      },
      preview: ({ current, replacement, reason }) => ({ title: "Change these words in your draft?", lines: [`Now: ${current}`, `New: ${replacement}`, ...(reason ? [`Why: ${reason}`] : [])] }),
      execute: ({ current, replacement }) => {
        const span = locate(state.draft, current);
        if (!span) throw new RuntimeFault("passage-not-found", "Those words are not in the draft. Nothing changed. Read the part again and copy the passage exactly.");
        const { text } = state.draft;
        setDraft(text.slice(0, span.start) + replacement + text.slice(span.end), { undo: "Undo the change" });
        return { changed: true, undo: "The author can undo this." };
      },
    });
}
