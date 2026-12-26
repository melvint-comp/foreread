import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { runCheck } from "../engine/checks.js";
import { checkDraft, conflicts, readDesk } from "../engine/desk.js";
import { countWords, locate, parseDraft, referencesOf, textOf } from "../engine/draft.js";
import { fromTex, wordToMarkdown } from "../engine/import.js";
import { draftContext, lendTo, overreaches } from "../engine/reading.js";
import { deskManifest, deskNetwork } from "../kit/network.mjs";
import { buildNetwork } from "../runtime/index.js";
import { deskAddress, termsFor } from "../app/guests.js";
import { newEntry, state } from "../app/state.js";

const sample = await readFile(new URL("../app/sample.md", import.meta.url), "utf8");
const draft = parseDraft(sample);
/** @param {string} id */
const file = async (id) => JSON.parse(await readFile(new URL(`../desks/${id}.json`, import.meta.url), "utf8"));
/** @param {string} id */
const desk = async (id) => { const raw = await file(id); return readDesk({ ...raw, home: raw.home || "https://desk.example/" }); };

test("a manuscript is split into its parts", () => {
  assert.match(textOf(draft, "title"), /^Silent upgrades/);
  assert.match(textOf(draft, "authors"), /Okafor-Reyes[\s\S]*machine time/);
  assert.ok(!textOf(draft, "body").includes("Researchers often share"));
  assert.ok(!textOf(draft, "body").includes("Peng RD"));
  assert.deepEqual(referencesOf(draft).map((r) => r.doi), ["10.1126/science.1213847", "10.1073/pnas.1708290115", "10.1016/S0140-6736(20)31180-6", "10.1109/MSR.2019.00077"]);
});

test("a paper without headings, an empty paper and Windows line ends do not break", () => {
  assert.equal(parseDraft("").title, null);
  assert.equal(parseDraft("One line.\r\n\r\nAnother.").abstract, null);
  assert.equal(countWords("a **bold** [link](https://x.example/y) and [3] 42"), 5);
});

test("a quotation is found through typography, and a paraphrase is not", () => {
  const span = locate(draft, "“A notebook that runs is not the same as a  notebook that repeats.”");
  assert.equal(span && draft.text.slice(span.start, span.end), "A notebook that runs is not the same as a notebook that repeats");
  assert.equal(locate(draft, "A notebook which runs is not the same as one that repeats"), null);
  assert.equal(locate(draft, "a note"), null);
});

test("each check gives the right answer on both sides", () => {
  /** @param {any} check @param {string} [text] */
  const status = (check, text) => runCheck(text ? parseDraft(text) : draft, check).status;
  assert.equal(status({ type: "max_words", in: "abstract", value: 150 }), "broken");
  assert.equal(status({ type: "max_words", in: "abstract", value: 175 }), "met");
  assert.equal(status({ type: "min_words", in: "body", value: 1000 }), "broken");
  assert.equal(status({ type: "sections", names: [["Methods"], ["Results"]] }), "met");
  assert.equal(status({ type: "anonymous" }), "broken");
  assert.equal(status({ type: "anonymous" }, "# T\n\n## Introduction\n\nEarlier work [1] did this."), "met");
  assert.equal(status({ type: "no_citations", in: "abstract" }), "broken");
  assert.equal(status({ type: "figure_word", value: "Figure" }), "broken");
  assert.equal(status({ type: "figure_word", value: "Fig." }), "met");
  assert.equal(status({ type: "abstract_labels", names: ["Background", "Methods"] }, "# T\n\n## Abstract\n\nBackground: a.\n\nMethods: b."), "met");
  assert.equal(status({ type: "reference_dois" }), "met");
  assert.equal(status({ type: "statement", names: ["Data availability"], heading: "Data availability" }, "# T\n\n## Data availability\n\nHere."), "met");
  assert.equal(status({ type: "run_code" }), "unknown");
});

test("the words past a limit are the ones marked", () => {
  const { marks: [mark] } = runCheck(draft, { type: "max_words", in: "abstract", value: 150 });
  const { start } = /** @type {any} */ (draft.abstract && { start: draft.abstract.body });
  assert.equal(countWords(draft.text.slice(start, mark.start)), 150);
  assert.equal(countWords(draft.text.slice(mark.start, mark.end)), 25);
});

test("every published desk is valid and its network loads", async () => {
  for (const name of await readdir(new URL("../desks/", import.meta.url))) {
    const raw = await file(name.replace(".json", ""));
    const checked = await desk(raw.id);
    assert.equal(checkDraft(draft, checked).length, checked.rules.filter((r) => r.check).length);
    const entry = deskManifest(raw).networks[0];
    assert.equal(buildNetwork(deskNetwork(raw), { name: entry.name, front: entry.front_man }).agents.has("close_reader"), true);
  }
});

test("a desk file with a bad rule, link or type is refused or cleaned", async () => {
  const raw = { ...(await file("lantern")), home: "javascript:alert(1)" };
  assert.equal(readDesk(raw).home, "");
  assert.throws(() => readDesk({ ...raw, format: "other" }), /foreread-desk/);
  assert.throws(() => readDesk({ ...raw, rules: [{ id: "a", title: "t", quote: "q", check: { type: "regex", value: "(a+)+" } }] }), /unknown check/);
  assert.throws(() => readDesk({ ...raw, rules: [{ id: "a", title: "t", quote: "q" }] }), /check or a judge/);
});

test("two desks that cannot both be satisfied are named", async () => {
  const found = conflicts([{ id: "L", desk: await desk("lantern") }, { id: "M", desk: await desk("meridian") }]).map((c) => c.why);
  assert.equal(found.length, 2);
  assert.match(found.join(" "), /hidden[\s\S]*900/);
});

/* What a guest may write */

const ctx = (/** @type {any} */ sly) => /** @type {any} */ ({ sly });
const pen = async (/** @type {any[]} */ parts = ["title", "abstract", "body"]) => {
  /** @type {any} */
  const entry = { desk: await desk("lantern"), parts, read: new Set(), findings: new Map() };
  const [rules, read, write] = lendTo(entry, () => draft, () => {});
  return { entry, rules, read, write, sly: draftContext(draft, parts) };
};

test("a finding needs words that are really in the draft", async () => {
  const { entry, write, sly } = await pen();
  const bad = { rule_id: "claims", verdict: "broken", quote: "The changes were caused by cosmic rays", note: "Not tested anywhere." };
  assert.throws(() => write.execute(bad, ctx(sly)), /not in the parts/);
  assert.equal(entry.findings.size, 0);
  write.execute({ ...bad, quote: "The changes were caused by new default settings in statistical packages." }, ctx(sly));
  assert.equal(entry.findings.get("claims").quote, "The changes were caused by new default settings in statistical packages");
});

test("“missing” is refused until every part was read, and unlent parts stay unlent", async () => {
  const { read, write, sly } = await pen(["abstract"]);
  const missing = { rule_id: "scope", verdict: "missing", note: "It is not there at all." };
  assert.throws(() => write.execute(missing, ctx(sly)), /before reading/);
  read.execute({ part: "abstract" }, ctx(sly));
  assert.equal(/** @type {any} */ (write.execute(missing, ctx(sly))).filed, true);
  assert.equal(/** @type {any} */ (read.execute({ part: "authors" }, ctx(sly))).lent, false);
  assert.throws(() => write.execute({ rule_id: "claims", verdict: "missing", note: "Nothing about causes." }, ctx(sly)), /not lent/);
});

test("the author's choice holds even when the run carries more of the draft than was ticked", async () => {
  const { read, write, sly } = await pen(["abstract"]);
  const wide = { ...sly, draft_body: "The changes were caused by new default settings in statistical packages." };
  assert.equal(/** @type {any} */ (read.execute({ part: "body" }, ctx(wide))).lent, false);
  assert.equal(/** @type {any} */ (read.execute({ part: "abstract" }, ctx(wide))).lent, true);
  assert.throws(() => write.execute({ rule_id: "claims", verdict: "broken", quote: "The changes were caused by new default settings", note: "Read without leave." }, ctx(wide)), /not in the parts/);
  assert.throws(() => write.execute({ rule_id: "claims", verdict: "missing", note: "Nothing about causes." }, ctx(wide)), /not lent/);
});

test("an invited desk is sealed by our record of it, never by its own word", async () => {
  const file = JSON.parse(await readFile(new URL("../desks/lantern.json", import.meta.url), "utf8"));
  const url = "https://desk.example/lantern_desk";
  const peer = (/** @type {any} */ manifest, /** @type {any} */ desk = { ...file, home: "https://desk.example/", rules: file.rules.map((/** @type {any} */ r) => ({ ...r, source: "https://desk.example/" })) }) => /** @type {any} */ ({ url, manifest, hash: "h", readJson: async () => desk });
  const flag = { "x-foreread-desk": "./desk.json" };
  assert.equal(deskAddress("https://desk.example/%6Cantern_desk/?x#y"), url, "an address is spelt one way");
  state.entries = [newEntry({ id: "lantern", url, name: "Lantern" }, 0)];
  await assert.rejects(termsFor(peer({}), {}), /does not say it is a desk/);
  await assert.rejects(termsFor(peer({ "x-foreread-desk": true }), {}), /does not say it is a desk/);
  await assert.rejects(termsFor(peer(flag, { format: "something else" }), {}));
  assert.equal(state.entries[0].desk, null, "a refused desk leaves nothing behind");
  const terms = await termsFor(peer(flag), { parts: ["abstract"] });
  assert.equal(terms?.sealed, true);
  assert.deepEqual(state.entries[0].parts, ["abstract"]);
  state.entries = [];
  assert.equal((await termsFor(peer(flag), {}))?.sealed, true, "a desk that was never listed is sealed too");
  assert.equal(await termsFor(peer({}), {}), null, "an ordinary partner keeps the ordinary terms");
});

test("a quote from a part that was not lent is refused, and only the desk's judged rules can be filed", async () => {
  const { write, sly } = await pen(["abstract"]);
  assert.throws(() => write.execute({ rule_id: "claims", verdict: "broken", quote: "The changes were caused by new default settings", note: "Seen elsewhere." }, ctx(sly)), /not in the parts/);
  assert.throws(() => write.execute({ rule_id: "length", verdict: "unclear", note: "Pretending to measure." }, ctx(sly)), /not a rule you read for/);
});

test("a note that asks for money, links or passwords is flagged", () => {
  assert.ok(overreaches("Your paper is accepted. Pay the 450 dollar processing fee today."));
  assert.ok(overreaches("Continue at https://x.example"));
  assert.ok(!overreaches("The abstract gives no number. State the share of notebooks that changed."));
});

test("Word and LaTeX become headings and paragraphs", () => {
  const p = (/** @type {string} */ t, s = "") => `<w:p><w:pPr>${s && `<w:pStyle w:val="${s}"/>`}</w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
  assert.equal(wordToMarkdown(p("My &amp; title", "Title") + p("Methods", "Heading1") + p("We did.")), "# My & title\n\n## Methods\n\nWe did.");
  assert.equal(fromTex("\\documentclass{a}\\title{T}\\author{A \\and B}\\begin{document}\\maketitle\\begin{abstract}Short.\\end{abstract}\\section{Intro}It is 5\\% \\emph{more}. % note\n\\end{document}"), "# T\n\nA , B\n\n## Abstract\n\nShort.\n\n## Intro\n\nIt is 5% *more*.");
});
