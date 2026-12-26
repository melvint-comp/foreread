import { messageOf, openWorkspace } from "../../api/client.js";
import { chat, ready, showModel } from "../../components/chat.js";
import { askConfirm, askConsent } from "../../components/consent.js";
import { toast } from "../../components/dialog.js";
import { $, button, h, refocus, size } from "../../components/dom.js";
import { openModelPanel } from "../../components/model-panel.js";
import { addDesk, compare, invite, openDraft, record } from "./dialogs.js";
import { manuscript } from "./manuscript.js";
import { notes } from "./notes.js";
import { rail } from "./rail.js";

/** Foreread's page: one draft in the middle, desks on the left, their notes on the right. */

async function start() {
  const chooseModel = async () => { await openModelPanel(); ws.reconnect(); };
  const ws = await openWorkspace({
    invite: (entry, text) => invite(ws, entry, text), consent: askConsent, confirm: askConfirm, chooseModel, say: toast,
  });
  const sheet = manuscript(ws, { openDraft: () => openDraft(ws) });
  const views = [rail(ws), sheet, notes(ws, sheet)];
  const draw = () => {
    const settled = ws.invited().length > 0 || !ws.state.sample;
    // The button just used goes away with the introduction, so the keyboard moves on to the desk.
    const leaving = settled && $("#opening").contains(document.activeElement);
    $("#opening").hidden = settled;
    $("#reopen-button").hidden = !settled;
    $("#lead").textContent = `Invite ${ws.active()?.name ?? "a desk"}`;
    showModel(ws.model());
    for (const view of views) view.draw();
    if (leaving) refocus(`desk:${ws.state.active}:name`);
  };

  chat({ ask: ws.ask, stop: ws.stop, waiting: "Your editor is thinking.", title: "Your editor" });
  /** @type {[string, () => void][]} */
  const does = [
    ["#lead", () => { const entry = ws.active(); if (entry) ws.meet(entry); }],
    ["#open-button", () => openDraft(ws)], ["#reopen-button", () => openDraft(ws)], ["#add-button", () => addDesk(ws)], ["#compare-button", () => compare(ws)],
    ["#ledger-button", () => record(ws)], ["#model-button", chooseModel],
  ];
  for (const [selector, run] of does) $(selector).addEventListener("click", run);
  ws.onSent(() => { $("#sent").textContent = size(ws.sent()); });
  ws.onChange(draw);
  draw();
  ready();
  toast(ws.greeting);
  // A link may suggest an unlisted desk. The visitor still has to add it, and is asked again before contact.
  if (ws.unlisted) addDesk(ws, ws.unlisted);
}

start().catch((error) => {
  $("#rail").replaceChildren();
  $("#source").textContent = "Foreread did not start";
  $("#page").replaceChildren(h("div", { class: "empty" }, h("p", { role: "alert" }, "Some of Foreread’s own files did not load. Nothing was sent. Check your connection, then load the page again."), button("Load again", () => location.reload()), h("p", { class: "fine" }, messageOf(error))));
});
