# Why Foreread

This records how the project was chosen: what was considered, how it was scored, what came second, and what could still go wrong.

## The decision

**Foreread lets a journal or workshop publish its own reading agents, and runs them in the author's browser on a draft that never leaves the tab.**

The idea comes from a property of the specification that few sites use. Under the MVP Profile (section 3.2), when site A calls site B, B's agents run in *A's visitor's* browser. Most entries use this to fetch an answer from B. Read the other way round, it means expertise can travel to private data instead of private data travelling to the expert. An unpublished manuscript is private data that people hesitate to upload, and a venue's submission rules are expertise that the venue already owns.

## Method

1. Read the specification (Profile 0.2 of 6 November 2026, commit `fd872b9`, and 0.3 of 18 November 2026, commit `a0ceda3`), the README, the judging notes and the conformance checker in the official repository.
2. Read the list of more than 370 agentic sites in `docs/agentic_websites.md` of that repository, to see which ideas are already crowded.
3. Generate concepts across unrelated domains, then score each from 1 to 10 on the four equally weighted judging criteria. The score is their mean: S = 0.25 × (T + D + I + Q), where T is technological implementation, D design, I potential impact and Q quality of the idea.
4. Record feasibility separately: could it be built, tested and explained by one person before the deadline, without paid services or government sources?
5. Take the leaders and argue against them.

The choice was made before building and the scores were written up afterwards. They are one person's judgement, not measurements, and nobody else reviewed them.

**A gap in the evidence.** Devpost blocks automated reading, so its project gallery was not reviewed. The view of the competition comes from the repository's list alone.

## Concepts considered

| # | Concept | T | D | I | Q | S | Feasible | What decided it |
|---|---|---|---|---|---|---|---|---|
| 1 | **Venue desks that read a private draft in the author's browser (Foreread)** | 9 | 9 | 8 | 9 | **8.75** | Yes | Uses the specification's own inversion; the result is visible on the page |
| 2 | Runtime behaviour lab: tests other sites for the section 6 behaviour the Stage 1 checker does not reach | 9 | 6 | 8 | 7 | 7.50 | Yes | Strong engineering, but at least eight trust and conformance tools are already listed |
| 3 | Classroom rubric agents that read a student's essay locally | 8 | 8 | 7 | 8 | 7.75 | Yes | The same architecture as 1, with minors' data and weaker evidence of need |
| 4 | Undo coordinator for tasks that span several sites | 9 | 6 | 7 | 8 | 7.50 | Partly | Needs partner sites that offer reversible writes; almost none do |
| 5 | Library maintainers' migration agents, run on private source code | 9 | 6 | 8 | 8 | 7.75 | Partly | Compelling, but coding assistants already do this well, and a browser tab is the wrong place for a repository |
| 6 | "Sealed peer" library alone, without an application | 8 | 4 | 7 | 7 | 6.50 | Yes | Hard to judge without a use; became the reusable part of 1 |
| 7 | Mediator that compares conflicting claims from several sites | 7 | 7 | 6 | 7 | 6.75 | Yes | Hard to show correct; close to existing fact and citation sites |
| 8 | Agent that rebuilds an inaccessible page for one person's needs | 7 | 8 | 8 | 6 | 7.25 | Partly | Needs to read arbitrary sites, which cross-origin rules prevent |
| 9 | Private scheduling between people, with calendars kept local | 7 | 7 | 6 | 6 | 6.50 | Yes | Several entries already do scheduling and overlap |
| 10 | Product compatibility checks across makers' sites | 7 | 7 | 6 | 6 | 6.50 | Partly | Needs makers to publish data; a demonstration would be mostly invented |
| 11 | Catering an event across several suppliers' agents | 6 | 8 | 4 | 4 | 5.50 | Yes | Procurement and negotiation are crowded |
| 12 | Dated archive of agent networks, to show what changed | 7 | 6 | 7 | 7 | 6.75 | Partly | Needs a server and storage; pinning by hash covers the main risk |
| 13 | Brand glossary agents that check marketing copy | 7 | 7 | 5 | 6 | 6.25 | Yes | Same architecture as 1, lower stakes |
| 14 | Blind second opinions from several juries | 7 | 7 | 5 | 6 | 6.25 | Yes | Interesting but no clear user |
| 15 | In-browser model that partners can borrow | 8 | 5 | 6 | 7 | 6.50 | Partly | Large downloads and weak small models would dominate the experience |

## The strongest alternatives, and why they lost

- **Runtime behaviour lab (2).** The most useful to other entrants, and the safest technically. It lost on the idea and on design: the repository already lists several checkers and trust desks, and a report is a report. Part of it survives in this project's test suite.
- **Classroom rubrics (3).** The same machine with a different subject. Research manuscripts won because the cost of getting it wrong has been measured, and because the author owns the text and can consent for themselves. The desk format fits rubrics without change.
- **Migration agents (5).** The best argument for "expertise travels to private data" after manuscripts, but the reader would compare it with their editor's assistant, not with other agentic websites.

## Evidence that the problem is real

- A survey published in *PLOS ONE* in 2019 put formatting work at a median of 14 hours per manuscript and 52 hours per person per year, or about US$477 per manuscript. Papers took a median of two attempts before acceptance. The sample was self-selected and its authors say it may not represent all researchers. ([10.1371/journal.pone.0223116](https://doi.org/10.1371/journal.pone.0223116))
- A 2023 study in *BMC Medicine* of 302 leading biomedical journals found a "huge diversity in submission requirements", and estimated that reformatting after a first rejection cost about US$230 million in 2021. ([10.1186/s12916-023-02882-y](https://doi.org/10.1186/s12916-023-02882-y))
- The Journal of Open Source Software lists conditions in its author guide that lead to a desk rejection if they are not met.

These show that the work is costly. They do not show that Foreread reduces it. No author or editor has tested this project, and nothing here claims otherwise.

## Arguing against it

| Objection | Answer |
|---|---|
| Journals will not publish desks. | They may not at first. Anyone can publish an unofficial desk from public rules, marked as such, as the two included here are. A desk is one JSON file and static hosting. |
| Upload-based manuscript checkers exist. | They do, and some work with publishers. The difference here is structural: each venue owns its reader, the reader comes to the draft, and one draft can be read by several venues that do not know about each other. |
| The draft still goes to a model. | True, and the page says so in the invitation. The author chooses the model, which can run on their own computer. It does not go to the venue. |
| A venue could publish a dishonest desk. | That is the main threat, so it is the main test. A deliberately hostile desk ships with the project. See [security.md](security.md). |
| Checklists could be plain code. | Most rules are, and code settles them without a model. Agents read only what needs judgement: scope, evidence, unsupported causes. |

## Assumptions

- Authors would rather lend a draft to agents in their own tab than upload it to each venue. This is plausible and untested.
- A venue's rules can be separated into measurable ones and ones that need a reader. This held for all four real and invented rule sets here.
- Models good enough to follow the three-step reading are cheap or free to the visitor. Small local models manage some of it and miss some.

## Risks that remain

1. **Model quality.** A weak model can judge a rule wrongly. Quotes are verified; judgements cannot be. Each note says whether code or an agent produced it.
2. **Rules go out of date.** The unofficial desks carry the date they were read and a link to the source.
3. **Peers go away.** CiteGuard Desk and VenueLedger belong to another team. If either is down, that one feature says so and the rest works.
4. **An unseen rival.** Because the Devpost gallery was not reviewed, a similar entry may exist.
