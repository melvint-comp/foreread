import { PARTS, messageOf } from "../../api/client.js";
import { answer, ask, toast } from "../../components/dialog.js";
import { $, button, count, field, h, num, size } from "../../components/dom.js";

/** The workspace's own dialogs. */

/**
 * @typedef {import("../../api/client.js").Workspace} Workspace
 * @typedef {import("../../api/client.js").Entry} Entry
 * @typedef {import("../../api/client.js").Part} Part
 */

const PART_NAMES = { title: "Title", authors: "Authors and acknowledgements", abstract: "Abstract", body: "Main text", references: "References" };

/**
 * What a desk may read, and that nothing goes back. Returns the parts, or null for no.
 * @param {Workspace} ws @param {Entry} entry @param {string} text @returns {Promise<Part[] | null>}
 */
export async function invite(ws, entry, text) {
  const ticks = PARTS.map((part) => {
    const words = ws.words(part);
    const box = h("input", { type: "checkbox", value: part, checked: entry.parts.includes(part) && words > 0, disabled: words === 0 });
    return { part, box, row: h("label", { class: "tick" }, box, h("span", null, PART_NAMES[part], " ", h("span", { class: "fine" }, ...(words ? [num(words.toLocaleString("en")), " words"] : ["not in this draft"])))) };
  });
  const parts = await ask({
    title: `Invite ${entry.name}?`,
    body: [
      h("p", null, "Foreread will fetch this desk’s rules and agents from ", num(new URL(entry.url).host), ". They run here, sealed: they cannot call any address, and nothing goes back."),
      entry.hostile ? h("p", { class: "problem" }, entry.about) : entry.standing === "unofficial" && h("p", { class: "fine" }, entry.about),
      h("fieldset", { class: "lend" }, h("legend", null, "Its agents may read"), ...ticks.map((t) => t.row)),
      text && h("blockquote", { class: "exact" }, text),
      h("p", { class: "fine" }, "When an agent reads, the parts you tick go to the model you chose, and to no one else. The desk stays invited until you close this tab or remove it."),
    ],
    yes: "Invite this desk",
    read: () => ticks.filter((t) => t.box.checked).map((t) => t.part),
  });
  return Array.isArray(parts) ? parts : null;
}

/** @param {Workspace} ws @param {string} [address] */
export async function addDesk(ws, address = "") {
  const box = h("input", { type: "url", class: "num", value: address, placeholder: "https://desk.example.org/name_of_desk", spellcheck: "false" });
  const typed = await ask({
    title: "Add a desk by its address",
    body: [h("p", null, "Any venue can publish a desk. Paste its network address. You will be asked before anything is fetched."), field("Desk address", box)],
    yes: "Add this desk",
    read: () => {
      const problem = ws.addressProblem(box.value.trim());
      if (problem) { box.focus(); throw new Error(problem); }
      return box.value.trim();
    },
  });
  if (typeof typed === "string") await ws.addDesk(typed);
}

/** @param {Workspace} ws */
export async function openDraft(ws) {
  const box = h("textarea", { rows: "9", placeholder: "Paste the whole paper here. Headings can be Markdown (## Methods) or lines on their own." });
  const problem = h("p", { class: "problem", role: "alert" });
  const picker = $("#file");
  picker.onchange = async () => {
    const [file] = picker.files;
    picker.value = "";
    if (!file) return;
    problem.textContent = "";
    try {
      const note = await ws.openFile(file);
      answer(box, null);
      toast(note);
    } catch (error) { problem.textContent = messageOf(error); }
  };
  const text = await ask({
    title: "Open your own draft",
    body: [
      h("p", null, "It is read in this tab and kept only until you close it."),
      h("p", { class: "beside" }, button("Choose a file", () => picker.click()), h("span", { class: "fine" }, "Word, LaTeX, Markdown or plain text")), problem,
      field("Or paste it", box),
    ],
    yes: "Use this text",
    read: () => { if (!box.value.trim()) { box.focus(); throw new Error("Paste some text first, or choose a file."); } return box.value; },
  });
  if (typeof text === "string") ws.openText(text);
}

/** @param {Workspace} ws */
export function compare(ws) {
  const rows = ws.invited().filter((e) => !e.hostile).map((entry) => ({ entry, ...ws.tally(entry), open: ws.standing(entry).filter((r) => r.status === "broken") })).sort((a, b) => a.broken - b.broken);
  const [best, next] = rows;
  const unread = rows.reduce((sum, r) => sum + r.unread, 0);
  const found = ws.clashes();
  ask({
    title: best.broken === next?.broken ? `${best.entry.name} and ${next.entry.name} have equally many rules left to fix` : `${best.entry.name} has the fewest rules left to fix`,
    wide: true, yes: "Done", no: null,
    body: [
      unread > 0 && h("p", null, `${count(unread, "rule still needs", "rules still need")} AI review, so this can change. Run each desk’s review to settle them.`),
      h("table", { class: "compare" },
        h("thead", null, h("tr", null, ...["Desk", "To fix", "Met", "Not settled", "What to change"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, ...rows.map((r) => h("tr", null,
          h("th", { scope: "row" }, r.entry.name),
          ...[["To fix", r.broken], ["Met", r.met], ["Not settled", r.unread + r.unknown]].map(([label, n]) => h("td", { class: "num", "data-label": label }, String(n))),
          h("td", null, r.open.length ? h("ul", null, ...r.open.map((o) => h("li", null, `${o.rule.title}. ${o.found}`))) : "Nothing"))))),
      h("h3", null, found.length ? "One version cannot satisfy both" : "No rules conflict between these desks"),
      ...(found.length ? [h("div", null, ...found.map((c) => h("div", { class: "clash" }, h("p", null, h("strong", null, `${c.a.desk} and ${c.b.desk}. `), c.why), h("p", { class: "fine" }, `“${c.a.rule.quote}”`), h("p", { class: "fine" }, `“${c.b.rule.quote}”`))))] : []),
    ],
  });
}

/** Every request this tab made, for the visitor to check. @param {Workspace} ws */
export function record(ws) {
  const { sites, models, strays, entries } = ws.record();
  const totals = (/** @type {typeof sites} */ list) => h("table", { class: "sites" },
    h("thead", null, h("tr", null, h("th", { scope: "col" }, "Site"), h("th", { scope: "col", class: "size" }, "Requests"), h("th", { scope: "col", class: "size" }, "Sent"))),
    h("tbody", null, ...list.map((o) => h("tr", null, h("td", { class: "num" }, o.host), h("td", { class: "num size" }, String(o.requests)), h("td", { class: "num size" }, size(o.sent))))));
  ask({
    title: "What left this tab", wide: true, yes: "Done", no: null,
    body: [
      h("p", null, h("strong", null, num(size(ws.sent())), " of content sent to other sites."), " Fetching a desk’s public files tells its host that someone asked for them, as opening any web page does. It carries nothing from your draft."),
      sites.length ? totals(sites) : h("p", { class: "fine" }, "No other site has been contacted."),
      ws.sent() > 0 && h("p", { class: "fine" }, "Bytes sent to another site are requests you approved, such as the DOIs you asked CiteGuard to check. The list below has the exact words."),
      h("h3", null, "Your model"),
      models.length ? totals(models) : h("p", { class: "fine" }, "No model has been asked anything."),
      models.length > 0 && h("p", { class: "fine" }, "This includes the parts of the draft you lent, your questions and the desks’ instructions. Choose “On this computer” to keep it all here."),
      h("h3", null, "In order, newest first"),
      entries.length ? h("div", { class: "trail", tabindex: "0", role: "region", "aria-label": "Everything this tab did, newest first" }, h("table", null,
        h("thead", null, h("tr", null, h("th", { scope: "col" }, "Time"), h("th", { scope: "col" }, "What happened"), h("th", { scope: "col", class: "size" }, "Sent"))),
        h("tbody", null, ...entries.map((e) => h("tr", { class: e.blocked ? "blocked" : "" },
          h("td", { class: "num time" }, e.time),
          h("td", null, e.host && num(e.host), e.host && " ", e.text, e.words && " ", e.words && num(e.words)),
          h("td", { class: "num size" }, e.sent === null ? "" : size(e.sent))))))) : h("p", { class: "fine" }, "Nothing yet."),
      h("p", { class: "fine" }, strays.length ? `The browser also reports requests to ${strays.join(", ")}.` : "The browser’s own request list shows no other addresses."),
    ],
  });
}
