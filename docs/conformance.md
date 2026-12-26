# Conformance

Checked against the Open Agentic Web MVP Profile 0.3 (18 November 2026, commit `a0ceda3`). Its text differs from Profile 0.2 only in the version, date, links and spelling, so the same evidence covers both.

**Status words.** *Verified* means a test or the official checker was run on 26 December 2026 and passed: every test against the sites served on this computer, and the official checker also against https://foreread.pages.dev and https://foreread-lantern.pages.dev. Nothing is marked verified from reading the code alone.

**Where the tests are.** `runtime` is [tests/runtime.test.mjs](../tests/runtime.test.mjs), `engine` is [tests/engine.test.mjs](../tests/engine.test.mjs), `browser` is [tests/browser/e2e.mjs](../tests/browser/e2e.mjs). "Checker" is the official `conformance/check_site.mjs`, run with `--local-site` on this computer and without it on the public addresses.

## Published files (sections 2, 3.2, 3.3)

| Requirement | Where it is met | How it was checked | Status |
|---|---|---|---|
| Public `agent-manifest.json` naming networks, router and peer policy | `app/network.mjs`, `kit/network.mjs` | Checker S1, M1 to M5 | Verified |
| Resolved network definition as JSON, no local includes or substitutions | Same | Checker N1 to N4 | Verified |
| Unique agents, every reference resolves, front agent exists | Same | Checker N5 to N9; `runtime` "a network with a coded tool…" | Verified |
| At least one grounded capability | Four site actions | Checker N10, P3 | Verified |
| Private-context rules name their fields | `managing_editor` passes three named fields | Checker N11 | Verified |
| No secret in a public file | | Checker F1 | Verified |
| Files readable from other origins | `scripts/files.mjs` headers | Checker M2, N2; `browser` "reference runtime" | Verified, also on the public address |
| HTTPS | Static host | Checker S2 on the public address | Verified |

## The runtime (sections 3.1, 3.2)

| Requirement | Where it is met | How it was checked | Status |
|---|---|---|---|
| Runs the published graph in a normal page, in JavaScript | `runtime/index.js` | Checker P1 in Chrome; `browser` in Chrome, Firefox and WebKit | Verified |
| Validates arguments before a tool runs | `runtime/schema.js` | `runtime` "bad arguments and invented tools…" | Verified |
| Shows destination and exact arguments before a write | `runtime/actions.js` | `runtime` "a write shows its exact arguments first"; `browser` "the editor proposes a change" | Verified |
| A write that breaks off is unknown, and is not repeated | `runtime/actions.js` | `runtime` "a write that breaks after it starts" | Verified |
| Limits on depth, calls, concurrency and time; peers cannot raise them | `runtime/budget.js` | `runtime` "a peer shares the caller's budget", "depth limit" | Verified |
| Loops are stopped and named | `runtime/index.js` | `runtime` "a peer that calls back"; `browser` "two desks compared" | Verified |
| Consent before each contact, with origin and purpose | `runtime/index.js`, `frontend/components/consent.js`, `frontend/api/client.js` | Checker P5; `runtime` "saying no means no request at all" | Verified |
| Exact network name, or failure | `runtime/index.js` | `runtime` "a name the peer does not publish" | Verified |
| A redirect to another origin is a new contact | `runtime/index.js` | `runtime` "a redirect is asked about" (simulated responses) | Verified in simulation |
| Coded tools are optional; undeclared code never runs | Refused by name | `runtime` "a network with a coded tool…" | Verified |
| Private context crosses only by named field | `runtime/private.js` | `runtime` "only named fields cross"; `browser` "a desk reads" | Verified |
| MCP over Streamable HTTP | `runtime/mcp.js` | `runtime` "an MCP server is asked about…" (simulated server) | Verified in simulation. No live server was called |

## Inference and keys (section 4)

| Requirement | Where it is met | How it was checked | Status |
|---|---|---|---|
| Visitor can enter router address, model and key | `frontend/components/model-panel.js`, `ui/model.js` | Checker (typed a key and ran); `browser` model panel | Verified |
| Key goes only to the chosen router; never in prompts, URLs, traces or peer requests | `runtime/model.js` | Checker P6; `runtime` "the key goes to the router only"; `browser` "a desk reads" inspects every request | Verified |
| A peer cannot replace the router | `runtime/index.js` ignores peer model settings | `browser` "a desk reads" | Verified |
| A missing key stops the call with a clear message | Opens the model panel | `browser` "without a key nothing is sent" | Verified |
| Stored profile can be deleted | **Remove my key** in the panel | `browser` "a saved key can be removed" | Verified |
| A real hosted model accepts the requests | | Checker P2 was skipped: it needs a key | **Not verified** with a hosted model. A real 3-billion-parameter local model (qwen2.5:3b) ran Lantern's agents through the same interface and filed findings, but never completed all three judged rules, and it misjudged the rule about causes each time |

## The section 6 list

| Check | Evidence | Status |
|---|---|---|
| Two-agent network and manifest on an ordinary HTTPS host | Three agents published at https://foreread.pages.dev; checker S1 to N7 there | Verified |
| Load and run it in a browser, with a user-chosen model | Checker P1 | Verified |
| Call an internal agent and a grounded capability | Checker P3 | Verified |
| After approval, run an exact named network from a second origin | `browser` "a desk reads"; reference runtime calling Lantern | Verified |
| The second site never receives the key or changes the router | `browser` "a desk reads" | Verified |
| Private context absent unless named | `runtime` "only named fields cross" | Verified |
| Stop an invalid network, a loop, an over-budget request and a denied origin, visibly | Four tests in `runtime` | Verified |

## Interoperability with sites and runtimes by others

| What | Evidence | Status |
|---|---|---|
| Foreread uses CiteGuard Desk, an independent live site | `browser` "CiteGuard…": four DOIs sent, one retraction found | Verified live |
| The reference runtime runs Lantern's agents and reads its rules over the bridge | `browser` "the reference runtime calls a desk here" | Verified |
| Foreread runs VenueLedger's agents, from its live site | `browser` "VenueLedger…", with a scripted model | Verified. Its answers with a real model were not judged |

## Competition rules

| Rule | Status |
|---|---|
| Public site with description, runtime and interface | https://foreread.pages.dev |
| Written description | [devpost.md](devpost.md) |
| Video under two minutes, on YouTube, with the entrant explaining | Script in [video-script.md](video-script.md). **To be recorded by the entrant** |
| Screenshots | [screenshots/](screenshots/) |
| New during the submission period | Built on 26 December 2026 |
| Open source | MIT, at https://github.com/melvint-comp/foreread |
| No Mozilla Otari | None in the code. The official checker types a stand-in Otari key as one of its own steps |
| No government system, data or partner | None. Data comes from the author, the desks and CiteGuard |
