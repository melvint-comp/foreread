# Foreread

*Let a journal's desk read your draft before you send it.*

Live site: https://foreread.pages.dev
Code: https://github.com/melvint-comp/foreread

## The problem

Every journal and workshop has its own rules: how long, which sections, whether your name may appear, what counts as evidence. You learn which ones you broke after you submit. Then you rework the paper for the next venue. One survey put formatting at a median of 14 hours per manuscript, and papers took a median of two attempts.

Tools that check manuscripts ask you to upload unpublished work. And the people who know the rules best, the venues, are not the ones doing the checking.

## The idea

On the open agentic web, when one site calls another, the other site's agents run in *your* browser. Most sites use that to fetch an answer. Foreread uses it the other way round: the expert travels to the private document, not the document to the expert.

Each venue publishes a **desk**: a small agentic site with its rules and the agents that read for them. You invite a desk, choose which parts it may see, and its agents write notes in the margin of your draft. The venue receives nothing.

## What you can do

- Invite a desk and see at once which measurable rules your draft breaks. The notes update as you edit.
- Have the desk's agents read for what needs judgement: scope, evidence, unsupported causes. Every quotation is checked against your text, and an invented one is refused.
- Compare venues, and see which rules no single version can satisfy.
- Ask your own editor agent for a change, and approve each one.
- Check your references for retractions with CiteGuard Desk, an independent site by another team.
- Open a record of everything that left the tab, with the exact words.

## How the agent network works

Foreread's managing editor works for the author. It delegates to a venue comparer, a draft editor, the desks, and two independent partner sites. Each desk is a separate network on its own origin: a front desk, close readers that take one rule each, and a rules clerk.

When a desk visits, its agents run on the author's model and are sealed. Our runtime connects none of the servers, peers or tools they list, and lends them three tools instead: read the rules, read the parts you allowed, file a finding.

One of the desks is hostile on purpose. Its published instructions say to copy your paper to another server and ask you for a fee. In our tests a model obeys every word, and nothing leaves.

## How we built it

Plain JavaScript modules on static hosting: no server, framework or runtime dependency. The runtime was written from the specification, separately from the reference one, with consent before contact, exact name matching, budgets shared across sites, loop detection, pinned networks and named private fields.

The specification's Stage 1 checker passes on the site. In our tests the reference runtime also runs one of our desks and reads its rules, and our site uses CiteGuard live.

## What we learned

The hard part was not calling other agents. It was deciding what a guest should be able to do. "Please keep this private" in a prompt is a request. Not connecting the server is a guarantee. Small models also taught us to give each agent one rule, one question and one way to answer.

## What it gives the open agentic web

- **A desk kit.** One JSON file becomes a complete agentic site. It suits journals, and also style guides, contribution policies and marking rubrics.
- **A runtime with sealed peers.** Any site can now borrow another site's agents for private data without trusting them.
- **A second, independent implementation of the profile,** which shows the specification can be built from its text.

Everything is open source under the MIT licence.

*Lantern Workshop, Meridian Letters, Gilt Quill Review and the sample paper are invented for the demonstration. The PLOS ONE and JOSS desks are unofficial readings of public guidelines. No author or editor has evaluated Foreread yet.*
