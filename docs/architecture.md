# Architecture

Six static sites, each on its own origin. No server, no database, no build tool, no runtime dependency.

```
                         the author's browser tab
 ┌──────────────────────────────────────────────────────────────────────┐
 │  Foreread page                                                       │
 │                                                                      │
 │   draft ──► engine: rules that code can settle ──► margin            │
 │     │                                                ▲               │
 │     │ only the ticked parts                          │ findings with │
 │     ▼                                                │ verified      │
 │   lent tools ◄──► sealed desk agents ────────────────┘ quotes        │
 │   get_rules         front_desk ► close_reader                        │
 │   read_draft                                                         │
 │   file_finding                                                       │
 │                         │ prompts                                    │
 └─────────────────────────┼────────────────────────────────────────────┘
        ▲                  ▼
        │ public files   the author's own model
        │ (GET only)     (a service, or this computer)
   desk site: agent-manifest.json, <name>.network.json, desk.json
```

## The parts

| Folder | What it is | Depends on |
|---|---|---|
| `runtime/` | A browser runtime for the MVP Profile, written independently of the reference one. Networks, peers, consent, budgets, actions, MCP, bridge, ledger | Nothing. The HOCON parser is vendored |
| `engine/` | Manuscripts and rules: parse a draft, run a check, verify a quotation, find conflicts, open Word and LaTeX files | `runtime/errors.js` |
| `kit/` | Turns one `desk.json` into a complete agentic site | `engine/`, `ui/` |
| `app/` | Foreread itself | All of the above |
| `desks/` | The five desks: two invented, two unofficial readings of public guidelines, one hostile test desk | |

## One reading, step by step

1. The author presses **Invite**. The runtime checks the address against the site's list of peers, then asks. The dialog names the host and lists the parts of the draft that may be read.
2. After a yes, three public files are fetched: the manifest, the network and the desk's rules. The network name must match exactly. The network is validated, hashed and pinned.
3. The desk is sealed. Anything it lists beyond its own agents and the three lent tools is written down as withheld and never connected.
4. Rules that can be measured are measured at once by code, and again on every edit. No model is involved.
5. The author presses **Run AI review**. The desk's front agent runs on the author's model and starts one reader for each remaining rule. Up to three model calls run at once.
6. A reader fetches its rule, reads the parts it needs and files a finding. The page looks for the quotation in the lent text and refuses it if it is not there. The agent is told why and can try again.
7. If rules are still unread, they get one more pass. What remains after that is shown as unread, not as passed.

## Why an independent runtime

The reference runtime is good, and a site that needs no more should use it. This project needed three things it does not offer: running a peer **sealed**, **lending** a peer the caller's own tools, and a **ledger** that records every request with its size. A second implementation also tests whether the specification can be implemented from its text. The suite includes the reference runtime calling a desk here and reading its rules over the action bridge.

## Decisions worth knowing

- **Private context carries the draft.** Parts travel as named `sly_data` fields, not inside the request text. The consent dialog shows the text of a request, so it never needs to show a manuscript.
- **`file_finding` is pre-approved, not silent.** Writing a note in the margin is a write. The invitation is the approval, each write is recorded with its receipt, and an irreversible action cannot be registered this way.
- **The desk file is data.** Checks are chosen from a fixed list by name. A desk cannot supply a regular expression or code.
- **A write that fails halfway is "unknown".** The runtime never reports it as failed and never repeats it.
