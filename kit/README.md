# Publish a desk

A desk is a small agentic site that reads drafts against your rules. You write one JSON file. The kit makes the agents, the manifest, the page and the bridge.

```
node kit/make-desk.mjs my-desk.json out/my-desk --url https://desk.example.org
```

Put the output folder on any static host that can send `Access-Control-Allow-Origin: *`. `_headers` (Cloudflare Pages, Netlify) and `vercel.json` are included. The address other sites call is `https://desk.example.org/<network>`. Anyone can add it in Foreread with **Add a desk by address**.

Keep each desk on its own origin. Browsers and consent dialogs both work by origin.

## The file

```json
{
  "format": "foreread-desk/1",
  "network": "harbour_desk",
  "name": "Harbour Workshop",
  "kind": "Workshop",
  "standing": "official",
  "about": "A workshop on port logistics.",
  "home": "https://harbour.example/authors",
  "checked": "2026-12-26",
  "pencil": "#0b6f85",
  "rules": [
    {
      "id": "abstract-length",
      "title": "Abstract of 200 words or fewer",
      "quote": "Abstracts must not exceed 200 words.",
      "check": { "type": "max_words", "in": "abstract", "value": 200 }
    },
    {
      "id": "data-source",
      "title": "Says where the data came from",
      "quote": "Authors name the port or authority that supplied the data.",
      "judge": { "question": "Does the main text name who supplied the data?", "read": ["body"] }
    }
  ]
}
```

- `standing` is `official`, `unofficial` or `fictional`. Use `official` only if you are the venue. Unofficial desks are labelled wherever they appear.
- `quote` is your own published wording. Authors see it beside every note.
- Each rule has either a `check`, settled by code, or a `judge`, settled by an agent.
- Write each `question` so that **yes** means the rule is met. "Does it name a source?" works. "Does it fail to name a source?" confuses models.

## Checks

| `type` | Also needs | Settles |
|---|---|---|
| `max_words`, `min_words` | `in`, `value` | Length of `abstract`, `body`, `whole` or `references` |
| `max_characters` | `in: "title"`, `value` | Title length |
| `sections` | `names`: a list of lists of accepted headings | Required sections |
| `statement` | `names`, `heading` | A declaration, as a section or a labelled paragraph |
| `no_citations` | `in` | No citations in a part |
| `anonymous` | | Names, acknowledgements, addresses, repository links, "our previous work" |
| `authors` | | An author block under the title |
| `abstract_labels` | `names` | A structured abstract |
| `reference_dois`, `max_references` | `value` for the second | The reference list |
| `figure_word` | `value`, such as `Fig.` | How figures are cited |

Not only journals: a style guide, a grant template, a contribution policy or a marking rubric fits the same file.
