# The runtime

A browser runtime for the [Open Agentic Web MVP Profile](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md), as plain JavaScript modules. No dependencies and no build step: copy the folder and import `index.js`.

It was written from the specification, separately from the reference runtime. Use it when you want what the reference does not have:

- **Sealed peers.** Run another site's agents with none of the connections they ask for.
- **Lent tools.** Give a visiting peer tools of your own for one run.
- **A ledger.** Every request, with its origin, purpose and size, ready to show a visitor.

## Run your own network

```js
import { ActionRegistry, Ledger, Router, Runtime } from "./runtime/index.js";

const ledger = new Ledger();
const { manifest, network } = await Runtime.loadOwn("https://my.site", ledger);

const actions = new ActionRegistry().register({
  name: "find_recipe",                    // your agents list it as website_find_recipe
  description: "Search the recipe book.",
  effect: "read",                         // "write" and "irreversible" ask the visitor first
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  execute: ({ text }) => recipes.filter((r) => r.title.includes(text)),
});

const runtime = new Runtime({
  base: "https://my.site", manifest, network, actions, ledger,
  host: { consent: showConsentDialog, confirm: showConfirmDialog },
});
runtime.router = new Router({ baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-6-luna", key, ledger });

const answer = await runtime.ask("Something with lentils?", { onText: (words) => page.append(words) });
```

`consent` receives `{ kind, origin, url, network, purpose, text, requestedBy }` and returns `{ allow, remember?, grants? }`. `requestedBy` is null when the visitor asked, and otherwise `{ agent, origin }`: publishers choose their agents' names, so show the origin too. `confirm` receives the exact arguments and returns true or false.

## Borrow someone else's agents without trusting them

```js
const runtime = new Runtime({
  /* as above, and: */
  onPeer: async (peer, grants) => ({
    sealed: true,
    lend: [readLedgerRow, writeNote],     // actions, in the same shape as above
  }),
});

await runtime.callPeer("https://auditor.example/audit_desk", {
  request: "Check these entries.",
  purpose: "Have the auditor's agents look at my books",
  sly: { rows },                          // reaches your lent tools, never the prompt
});
```

The peer's agents run on the visitor's model. They can call one another and the tools you lent. Everything else they list is recorded in `ledger.entries` with `kind: "blocked"`.

## Limits

| | Default | Ceiling |
|---|---|---|
| Sites inside sites | 3 | 4 |
| Agent calls | 24 | 40 |
| Model calls | 60 | 80 |
| Calls to other sites | 10 | 16 |
| Model calls at once | 3 | 6 |
| Turns for one agent | 12 | 16 |
| Time, not counting open dialogs | 7 min | 10 min |

A peer shares the caller's allowance and cannot raise it.

## What it refuses

It never runs a publisher's code, so networks with coded tools (`class`) are refused by name, as are toolboxes it does not have. It does not follow `$ref` in a schema. It uses read actions that another site shares over the bridge. It does not run another site's writes, which belong in that site's own window. `include` files must be resolved before publishing.
