import { overreaches } from "../../api/client.js";
import { $, button, count, h, num, redraw, skeleton } from "../../components/dom.js";

/** What a desk and the reference check found, each note level with the words it is about. */

/**
 * @typedef {import("../../api/client.js").Entry} Entry
 * @typedef {import("../../api/client.js").Row} Row
 * @typedef {{ key: string, node: any, range: Range | null }} Note
 */

/** @param {import("../../api/client.js").Workspace} ws @param {ReturnType<typeof import("./manuscript.js").manuscript>} sheet */
export function notes(ws, sheet) {
  const margin = $("#margin");
  let chosen = "";
  /** @type {Note[]} */
  let shown = [];
  /** Notes whose rule is unfolded, so typing in the draft does not fold them. @type {Set<string>} */
  const unfolded = new Set();

  /** @param {string} key @param {string} label @param {...Node} children */
  const fold = (key, label, ...children) => h("details", { open: unfolded.has(key), ontoggle: (/** @type {any} */ e) => { if (e.target.open) unfolded.add(key); else unfolded.delete(key); place(); } }, h("summary", { "data-focus": `fold:${key}` }, label), ...children);

  /** @param {string} key @param {string} look @param {string} title @param {...any} children */
  const slip = (key, look, title, ...children) => h("article", { class: `slip ${look}${chosen === key ? " chosen" : ""}`, "data-key": key },
    h("h3", null, h("button", { type: "button", class: "note-title", "data-focus": `note:${key}`, "aria-pressed": String(chosen === key) }, title)), ...children);

  /** @param {Entry} entry @param {Row} row */
  function ruleNote(entry, { rule, found, finding, add, by, status, spans }) {
    return slip(rule.id, `slot-${entry.slot}`, rule.title,
      finding && overreaches(finding.note) && h("p", { class: "problem" }, "This note asks for something outside the desk’s rules. Do not act on it."),
      h("p", null, found),
      status === "unknown" && finding && h("p", { class: "fine" }, "The reader could not settle this."),
      finding?.quote && !spans.length && h("p", { class: "fine" }, "You have changed these words since. Run the review again."),
      add.length > 0 && button(add.length === 1 ? `Add “${add[0]}”` : `Add ${add.length} headings`, () => ws.addSections(add), { small: true, focus: `note:${rule.id}:add` }),
      h("p", { class: "fine" }, by === "check" ? "Measured by code" : finding?.verdict === "missing" ? "Judged by an agent that read every part it needed" : "Judged by an agent, quote verified"),
      fold(rule.id, "The rule", h("blockquote", null, rule.quote), rule.source && h("p", { class: "fine" }, h("a", { href: rule.source, target: "_blank", rel: "noopener noreferrer" }, num(new URL(rule.source).host)), entry.standing === "unofficial" ? `, read on ${entry.desk?.checked}` : "")));
  }

  /** @param {Entry | undefined} entry @param {Row[]} rows */
  function heading(entry, rows) {
    const clear = ws.state.references.filter((r) => r.tone === "good").length;
    const clearLine = clear > 0 && h("p", { class: "fine" }, `CiteGuard found no retraction for ${clear} of your references.`);
    if (entry && ws.isFetching(entry)) return [h("h2", null, `Fetching ${entry.name}’s rules`), skeleton(6)];
    if (!entry?.desk) {
      const idle = entry?.status === "failed" ? `${entry.name} could not be invited, so there are no notes from it.` : "Invite a desk. Its notes appear here, beside the words they are about.";
      return [clearLine || (!ws.state.references.length && h("p", { class: "fine" }, idle))];
    }
    const open = rows.filter((r) => r.status === "broken" || r.status === "unknown").length;
    const met = rows.filter((r) => r.status === "met");
    const unread = rows.filter((r) => r.status === "unread").length;
    const reading = entry.status === "reading";
    return [
      h("h2", null, open ? `${entry.name} has ${count(open, "note")}.` : unread ? `Nothing to fix yet for ${entry.name}.` : `${entry.name} has nothing more to fix.`),
      unread > 0 && h("p", { class: "fine" }, `${count(unread, "more rule needs", "more rules need")} judgement. ${reading ? "Agents are reading now." : "Use “Run AI review”."}`),
      reading && entry.activity.size > 0 && h("ul", { class: "activity fine", "aria-label": "Agents at work" }, ...[...entry.activity.values()].map((line) => h("li", null, line))),
      clearLine,
      entry.recorded && h("p", { class: "fine" }, entry.recorded),
      shown.length > 1 && h("button", { type: "button", class: "link", "data-focus": "notes:next", onclick: () => step(1) }, "Next note", h("kbd", { "aria-hidden": "true" }, "F8")),
      met.length > 0 && fold("met", `${count(met.length, "rule")} met`, h("ul", null, ...met.map((r) => h("li", null, r.rule.title, h("span", { class: "fine" }, ` ${r.found}`))))),
      entry.withheld.length > 0 && h("div", { class: "held" }, h("h3", null, "Kept from this desk"), h("ul", { class: "num" }, ...entry.withheld.map((w) => h("li", null, w)))),
    ];
  }

  function draw() {
    const entry = ws.active();
    const rows = entry ? ws.standing(entry) : [];
    /** @type {Range[]} */
    const marks = [];
    shown = [];
    for (const row of rows.filter((r) => r.status === "broken" || r.status === "unknown")) {
      const found = row.spans.map(sheet.rangeOf).filter((r) => r !== null);
      marks.push(...found);
      shown.push({ key: row.rule.id, node: ruleNote(/** @type {Entry} */ (entry), row), range: found[0] ?? null });
    }
    // References that are fine need one line, not a note each.
    for (const { doi, tone, text, span } of ws.state.references.filter((r) => r.tone !== "good")) {
      shown.push({ key: doi, range: sheet.rangeOf(span), node: slip(doi, `outside ${tone}`, tone === "bad" ? "This source was retracted" : "Not checked", h("p", { class: "fine num" }, doi), h("p", null, text), h("p", { class: "fine" }, "Checked by CiteGuard Desk, a site run by another team.")) });
    }
    shown.sort((a, b) => top(a.range) - top(b.range));
    for (let slot = 0; slot < 6; slot += 1) sheet.paint(`pencil-${slot}`, slot === entry?.slot ? marks : []);
    sheet.paint("outside", ws.state.references.filter((r) => r.tone === "bad").map((r) => sheet.rangeOf(r.span)).filter((r) => r !== null));
    sheet.paint("chosen", shown.filter((n) => n.key === chosen && n.range).map((n) => /** @type {Range} */ (n.range)));
    redraw(margin, [h("div", { class: "notes-head" }, ...heading(entry, rows)), ...shown.map((n) => n.node)]);
    place();
  }

  /** @param {Range | null} range */
  const top = (range) => range?.getBoundingClientRect().top ?? -Infinity;

  /** Set each note level with its mark, and push down any that would overlap. */
  function place() {
    const beside = getComputedStyle(margin).getPropertyValue("--beside").trim() === "1";
    margin.style.minHeight = "";
    if (!beside) { for (const { node } of shown) node.style.top = ""; return; }
    const origin = margin.getBoundingClientRect().top;
    let floor = margin.firstElementChild?.offsetHeight ?? 0;
    for (const { node, range } of shown) {
      const at = Math.max(range ? top(range) - origin : 0, floor);
      node.style.top = `${at}px`;
      floor = at + node.offsetHeight;
    }
    margin.style.minHeight = `${floor}px`;
  }

  /** @param {string} key */
  function choose(key) {
    chosen = key;
    draw();
    const note = shown.find((n) => n.key === key);
    const { top: y } = (note?.range ?? note?.node)?.getBoundingClientRect() ?? { top: 0 };
    if (note && (y < 110 || y > innerHeight - 220)) window.scrollBy({ top: y - innerHeight / 3, behavior: "smooth" });
  }

  /** @param {number} by */
  function step(by) {
    if (!shown.length) return;
    const at = shown.findIndex((n) => n.key === chosen);
    choose(shown[at < 0 ? (by > 0 ? 0 : shown.length - 1) : (at + by + shown.length) % shown.length].key);
  }

  margin.addEventListener("click", (/** @type {any} */ event) => {
    const key = event.target.closest(".slip")?.dataset.key;
    if (key && (event.target.closest(".note-title") || !event.target.closest("button, a, summary, details"))) choose(key);
  });
  // Clicking marked words picks the note about them.
  sheet.page.addEventListener("click", (/** @type {MouseEvent} */ event) => {
    const entry = ws.active();
    const at = sheet.offsetAt(event);
    const row = entry && at >= 0 && ws.standing(entry).find((r) => r.status !== "met" && r.spans.some((s) => at >= s.start && at <= s.end));
    if (row) { chosen = row.rule.id; draw(); }
  });
  window.addEventListener("keydown", (event) => {
    if (event.key !== "F8" || document.querySelector("dialog")) return;
    event.preventDefault();
    step(event.shiftKey ? -1 : 1);
  });
  let resizing = 0;
  window.addEventListener("resize", () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(place); });
  document.fonts?.ready.then(place);

  return { draw };
}
