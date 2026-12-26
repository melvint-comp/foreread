import { messageOf, openDesk } from "../../api/client.js";
import { chat, ready, showModel } from "../../components/chat.js";
import { askConfirm, askConsent } from "../../components/consent.js";
import { toast } from "../../components/dialog.js";
import { $, h, num } from "../../components/dom.js";
import { openModelPanel } from "../../components/model-panel.js";

/** A desk's own page. */

async function start() {
  const chooseModel = async () => { await openModelPanel(); desk.reconnect(); showModel(desk.model()); };
  const draw = () => $("#rules").replaceChildren(...desk.rules().map(({ rule, status, found, quote, source }) => h("li", null,
    h("h3", null, rule.title),
    h("div", null, h("blockquote", null, rule.quote), source && h("p", { class: "fine" }, h("a", { href: source, target: "_blank", rel: "noopener noreferrer" }, num(new URL(source).host)))),
    h("div", { class: `outcome ${status ?? ""}` }, h("p", null, status ? found : rule.check ? "Measured by code" : "Judged by a reading agent"), quote && h("p", null, `“${quote}”`)))));
  const desk = await openDesk({ consent: askConsent, confirm: askConfirm, chooseModel, changed: () => draw() });

  chat({ stop: desk.stop, waiting: "The desk is working.", ask: desk.ask });
  $("#draft").addEventListener("input", (/** @type {any} */ e) => desk.setDraft(e.target.value));
  $("#model-button").addEventListener("click", chooseModel);
  $("#copy").addEventListener("click", () => navigator.clipboard.writeText($("#address").textContent).then(() => toast("Address copied."), () => toast("The browser did not allow copying. Select the address instead.")));
  draw();
  showModel(desk.model());
  ready();
  toast(desk.greeting);
}

start().catch((error) => { $("#rules").replaceChildren(h("li", null, h("p", { class: "problem", role: "alert" }, `This desk could not start: ${messageOf(error)}`))); });
