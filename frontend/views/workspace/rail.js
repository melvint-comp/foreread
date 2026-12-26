import { $, button, count, h, num, redraw } from "../../components/dom.js";

/** The list of desks, how the draft stands with each, and the reference check. */

/** @typedef {import("../../api/client.js").Entry} Entry */

/** @param {import("../../api/client.js").Workspace} ws */
export function rail(ws) {
  /** @param {Entry} entry */
  function standing(entry) {
    const { broken, unread, unknown } = ws.tally(entry);
    if (entry.status === "waiting") return [entry.hostile ? "Hostile test desk" : entry.kind || entry.about];
    if (entry.status === "failed") return ["Not invited"];
    if (entry.status === "meeting") return [ws.isFetching(entry) ? "Fetching its rules" : "Waiting for your answer"];
    if (entry.status === "reading") return ["Reading, ", num(`${entry.findings.size}/${entry.findings.size + unread}`), " rules settled"];
    return [...(broken ? [num(broken), " to fix"] : ["Nothing to fix"]), ...(unread ? [", ", num(unread), ` ${unread === 1 ? "needs" : "need"} AI review`] : unknown ? [", ", num(unknown), " unsettled"] : [])];
  }

  /** @param {Entry} entry */
  function row(entry) {
    const active = entry.id === ws.state.active;
    const key = (/** @type {string} */ what) => ({ small: true, focus: `desk:${entry.id}:${what}` });
    const replay = ws.canReplay(entry);
    const outside = entry.status === "waiting" || entry.status === "failed";
    return h("li", { class: `venue slot-${entry.slot}${active ? " active" : ""}` },
      h("button", { type: "button", class: "name", "aria-pressed": String(active), "data-focus": `desk:${entry.id}:name`, onclick: () => ws.select(entry.id) }, h("span", { class: "swatch" }), entry.name),
      h("p", { class: "state" }, ...standing(entry)),
      outside && h("span", { class: "invite" }, button(entry.status === "failed" ? "Try again" : "Invite", () => ws.meet(entry), key("invite"))),
      entry.problem && h("p", { class: "state problem" }, entry.problem),
      entry.status === "reading" && h("p", { class: "do" }, button("Stop", ws.stop, key("stop"))),
      entry.status === "invited" && active && h("p", { class: "do" },
        replay && button("Replay a recorded reading", () => ws.read(entry, { recorded: true }), { ...key("replay"), kind: "primary" }),
        button(entry.findings.size ? "Run AI review again" : "Run AI review", () => ws.read(entry), { ...key("read"), kind: entry.findings.size || replay ? "quiet" : "primary", disabled: ws.busy() }),
        button("Remove", () => ws.remove(entry), { ...key("remove"), disabled: ws.busy() })));
  }

  return {
    draw() {
      redraw($("#rail"), ws.state.entries.map(row));
      const refs = ws.references();
      redraw($("#outside"), [
        h("p", { class: "fine" }, "CiteGuard Desk is another team’s site. It looks up retractions and sees only the DOIs."),
        button(refs ? `Check ${count(refs, "reference")}` : "No DOIs in this draft", ws.checkReferences, { disabled: !refs || ws.busy(), focus: "refs:check" }),
      ]);
      $("#compare-button").disabled = ws.invited().filter((e) => !e.hostile).length < 2;
    },
  };
}
