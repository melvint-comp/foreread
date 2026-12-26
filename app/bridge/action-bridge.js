import { serveBridge } from "../runtime/bridge.js";

/** Shares the public list of desks. The draft and its findings are never offered here. */
serveBridge([{
  name: "list_desks",
  description: "List the reading desks Foreread knows, with their addresses. Contains nothing about any draft.",
  inputSchema: { type: "object", properties: {} },
  execute: async () => (await (await fetch(new URL("../desks.json", import.meta.url))).json())
    .filter((/** @type {any} */ d) => !d.hostile).map((/** @type {any} */ d) => ({ desk: d.id, name: d.name, kind: d.kind, standing: d.standing, network: d.url })),
}]);
