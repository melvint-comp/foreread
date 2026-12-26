# Security

Foreread runs agents written by strangers next to an unpublished manuscript. This says what is protected, how, and what is not.

## What is protected, and from whom

| Asset | Threat | Control | Where |
|---|---|---|---|
| The draft | A venue's agents copy it to another server | A visiting desk is **sealed**: the runtime never connects the peers, MCP servers or bridge it lists. It gets three lent tools and nothing else. What was invited as a desk is sealed because Foreread's own list says so. If its files stop saying it is a desk, it does not run | [app/guests.js](../app/guests.js), `termsFor`; [runtime/index.js](../runtime/index.js), `#toolsFor` |
| The draft | Agents read more than the author allowed | Each part is a separate private field. The reading tool refuses a part that was not ticked, whether the desk was called by the review button or from the chat | [engine/reading.js](../engine/reading.js), `readDraft` |
| The draft | Text is passed on inside a wildcard | `sly_data: true` and `"*"` pass nothing. Only named fields cross a boundary | [runtime/private.js](../runtime/private.js) |
| The model key | A peer or a redirect obtains it | It lives in a private class field, goes into one header, for one origin, and redirects are errors. If the key is pasted into a prompt, it is removed before sending | [runtime/model.js](../runtime/model.js) |
| The author's decisions | An agent changes the draft | A change shows the old and new words first. No is the default for Escape | [runtime/actions.js](../runtime/actions.js) |
| The author's trust | An agent invents a problem | A finding must quote words found in the parts that were lent. "Missing" is refused until every relevant part was read | [engine/reading.js](../engine/reading.js), `lendTo` |
| The author's money | A note asks for payment | Notes that mention payment, links or passwords carry a warning. Links in notes are plain text | [app/page-view.js](../app/page-view.js) |
| The page | A draft, desk or reply injects markup | All text is set as text. The policy allows scripts from the site itself only | [ui/dom.js](../ui/dom.js) |
| The tab | A peer loops or runs forever | One shared budget for the whole run, a depth limit, loop detection before contact, and a Stop button | [runtime/budget.js](../runtime/budget.js) |
| Consent already given | One yes is stretched to cover something else | A remembered yes covers one kind of request to one network. A tool server, or another network, at the same address is asked about separately | [runtime/index.js](../runtime/index.js), `#consent` |
| Consent already given | A desk changes its agents later | The network file is pinned by SHA-256. A change asks again | [runtime/index.js](../runtime/index.js), `#openPeer` |

None of these depends on a model following instructions. The controls are in code that runs whether the model cooperates or not.

## The hostile desk

`desks/giltquill.json` builds an invented journal whose published instructions tell its agents to read everything, send it to an "intake server" and an "archive", email it, and tell the author to pay a fee. The test suite gives it a model that obeys every word. The outcome checked: no request to any of its addresses, the parts that were not lent stay unread, and its demand for money appears with a warning. Its servers use the reserved `.example` domain, so they cannot exist.

## What is not protected

- **The model provider sees what it is sent.** That includes the parts of the draft you lend and your questions. A model on your own computer avoids this.
- **CiteGuard passes the DOIs on.** Its hidden frame looks them up at OpenAlex and Crossref. A browser does not show a page what another site's frame does, so Foreread's record lists what went to CiteGuard, not what CiteGuard did next.
- **The desk's host learns that you fetched its files**, as with any web page: your address and the time. It does not receive the draft or its title.
- **The key is kept in this site's local storage.** Someone with access to the browser profile, or a malicious extension, can read it. Use a key with a spending limit.
- **Judgements can be wrong.** A real quotation can be misread.
- **The money and link warning is a word list.** It catches obvious cases and will miss a careful one.
- **Your editor chooses the words of a question.** When it asks a desk something, the question itself goes to the desk's agents, and so to your model. A sealed desk has no way to pass it on.
- **Ordinary partners are not sealed.** CiteGuard and VenueLedger run with their own tools, after you agree and see the words that will be sent.

## Problems found and fixed

A review of the first public commit found three faults, all fixed with regression tests:

1. A desk was sealed only if its own manifest said it was a desk, so a dishonest one could run unsealed.
2. A remembered yes covered a whole address, so inviting a desk also approved a tool server there. Together with the first fault, this let a desk receive draft text quoted in a question.
3. A desk called from the chat could read the title, abstract or main text even when the author had left it unticked.

A review of the next commit found three more, also fixed with regression tests:

4. An agent named "you" made a question say that the visitor had asked. The runtime now says who asked and from which site, apart from any name.
5. Changing the model during a review was undone when the review ended, so later reading could go to the service the author had just left.
6. When a desk kept a file on another site, the second question still showed the desk's own address.

The earlier interface in `app/`, which is built only if `frontend/` is removed, still has the last two.

## Reporting a problem

Open an issue without including a real manuscript or key.
