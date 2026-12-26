# Foreread

**Let a journal's desk read your draft before you send it.**

Venues publish the agents that check a paper. Foreread runs those agents in your browser, on your draft. They come to the draft; the draft never goes to them.

**Live: [foreread.pages.dev](https://foreread.pages.dev)**

![A draft in Foreread, with a venue's note tied to the words it is about](docs/screenshots/2-notes.png)

## The problem

Every journal and workshop has its own rules about length, structure, anonymity, statements and evidence. Authors find out which ones they broke after they submit, then rework the paper for the next venue. One survey put formatting at a median of 14 hours per manuscript ([PLOS ONE, 2019](https://doi.org/10.1371/journal.pone.0223116)). A study of 302 biomedical journals found "huge diversity in submission requirements" ([BMC Medicine, 2023](https://doi.org/10.1186/s12916-023-02882-y)).

Checking tools exist, but they ask you to upload an unpublished paper. And the venue, which knows its rules best, is not the one checking.

## What it does

- **Invite a desk.** You choose which parts of the draft its agents may read. Rules that can be measured are settled at once by code, and again as you type.
- **Run AI review.** The desk's agents judge what needs a reader: scope, evidence, unsupported causes. Each note is pinned to words that are really in your draft, or it is refused.
- **Compare desks.** See which is closest, what each still needs, and which rules one version of the paper cannot satisfy together.
- **Fix and ask.** Your own editor agent proposes wording. You see both versions and decide.
- **Check your references.** CiteGuard Desk, an independent site by another team, looks up retractions. It sees the DOIs and nothing else.
- **See what left the tab.** Every request, in order, with its size and the exact words sent.
- **Try to break it.** Gilt Quill Review is a desk that misbehaves on purpose. Invite it and watch what it is refused.

Opens Word, LaTeX, Markdown and plain text. Nothing is uploaded.

## Try it

Open [foreread.pages.dev](https://foreread.pages.dev). To run it on your own computer you need Node 22 or later. There is nothing else to install.

```
npm start
```

Open http://localhost:4170. The desks run on ports 4171 to 4175, so each is a separate origin, as on the web.

Measured rules, comparison and the reference check work without a model. To have agents read, press **Set up model** and choose one:

- **OpenRouter:** sign in from the panel, or paste a key.
- **On this computer:** start [Ollama](https://ollama.com) with a model that can call tools. Nothing leaves your machine.
- Any service with an OpenAI-compatible address that allows calls from a browser.

Your key is stored in this browser and sent only to the service you chose.

## How the agents work

Foreread publishes its own network, `foreread`. A **managing editor** works for the author and hands work to a **venue comparer**, a **draft editor**, the desks, and two independent partner sites.

Each desk is a separate site with a separate network. Its **front desk** starts one **close reader** for each rule that needs judgement, and a **rules clerk** answers questions. When Foreread calls a desk, those agents run in the author's browser, on the author's model. They are *sealed*: the runtime connects none of the servers, peers or tools they ask for, and lends them three tools instead, to read the rules, to read the parts you ticked, and to file a finding.

More in [docs/architecture.md](docs/architecture.md) and [docs/security.md](docs/security.md).

## Reuse it

| You want to | Use |
|---|---|
| Publish a desk for your venue, style guide or rubric | [kit/](kit/README.md): one JSON file in, a complete agentic site out |
| Run another site's agents on private data without trusting them | [runtime/](runtime/README.md): a browser runtime with sealed peers and lent tools, no dependencies |
| Check manuscripts in your own tool | `engine/`: parsing, twelve kinds of check, quotation matching |

## Compliance

Foreread follows the Open Agentic Web MVP Profile 0.2 and 0.3. [docs/conformance.md](docs/conformance.md) lists each requirement with where it is met and how that was checked, including what is not yet verified.

## Test

```
npm install                 # development tools only
npm test                    # runtime and engine
npm run typecheck
npm start                   # then, in another terminal:
npm run test:browser        # add --browser=firefox or --browser=webkit
```

The browser suite includes a live call to CiteGuard, a hostile desk with a model that obeys it, and accessibility checks on desktop and phone. Set `REFERENCE_RUNTIME` to the reference runtime's folder to have it call a desk here.

`scripts/record.mjs` records one complete reading of the sample by a real model. Once `app/recording.json` exists, visitors without a model are offered a replay of it, labelled with the model and the date. None is included yet.

## Deploy

Six static sites, each on its own origin. On Cloudflare Pages:

```
npx wrangler login
npm run deploy
```

This creates the projects, builds with their real addresses, uploads and reads each one back. `npm run deploy -- --dry-run` shows the commands first. For another host, put your addresses under `production` in `sites.json`, run `npm run build:production`, and upload each folder in `dist/`. The host must use HTTPS and send `Access-Control-Allow-Origin: *`.

## What to know before relying on it

- A desk's reading is advice. It does not predict acceptance.
- Judgements depend on your model, and small models miss things. Each note says whether code or an agent made it.
- Lantern Workshop, Meridian Letters and Gilt Quill Review are invented. So are the sample paper and its authors. Its four references are real, and one of them was really retracted.
- The PLOS ONE and JOSS desks are unofficial readings of public guidelines, dated and linked. Neither journal made, reviewed or endorsed them.

## Licence

[MIT](LICENSE). The HOCON parser is Apache-2.0 and the typefaces are under the Open Font License: see [THIRD_PARTY.md](THIRD_PARTY.md).
