/**
 * Run one real reading of the sample by Lantern Workshop and keep the model's replies:
 *   node scripts/record.mjs --base-url http://localhost:11434/v1 --model qwen2.5:3b [--save]
 * Serve the sites first. A key, if needed, is read from FOREREAD_KEY and is never written.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { ROOT } from "./files.mjs";

const { values } = parseArgs({ options: { "base-url": { type: "string", default: "http://localhost:11434/v1" }, model: { type: "string", default: "qwen2.5:3b" }, save: { type: "boolean", default: false } } });
const profile = { provider: "other", baseUrl: values["base-url"], model: values.model, key: process.env.FOREREAD_KEY ?? "" };
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("PAGE ERROR", e.message));
page.on("console", (m) => { if (m.text().startsWith("ledger")) console.error(m.text()); });
await page.goto("http://localhost:4170/");
await page.evaluate((p) => localStorage.setItem("foreread.model", JSON.stringify(p)), profile);
await page.reload();
await page.click("#lead");
await page.click("dialog .primary");
await page.waitForFunction(() => /** @type {any} */ (window).foreread.state.entries[0].desk !== null);
const out = await page.evaluate(async () => {
  const { state, runtime, ledger, read, RecordingRouter } = /** @type {any} */ (window).foreread;
  const recorder = new RecordingRouter(runtime.router);
  runtime.router = recorder;
  // A small model on a laptop needs longer than a visitor would wait.
  runtime.limits.ms = 3_000_000;
  const began = performance.now();
  ledger.watch((/** @type {any} */ e) => { if (e.kind !== "request" || e.status) console.log("ledger", Math.round((performance.now() - began) / 1000), e.summary); });
  await read(state.entries[0]);
  return {
    seconds: Math.round((performance.now() - began) / 1000), replies: recorder.replies, summary: state.entries[0].summary, problem: state.entries[0].problem,
    findings: [...state.entries[0].findings.values()].map(({ ruleId, verdict, quote, note }) => ({ ruleId, verdict, quote, note })),
    notes: ledger.entries.filter((/** @type {any} */ e) => e.kind === "note" || e.kind === "action").map((/** @type {any} */ e) => e.summary),
  };
});
await browser.close();
const { replies, ...shown } = out;
console.log(JSON.stringify({ ...shown, replies: Object.keys(replies).length }, null, 2));
if (values.save) {
  if (out.problem) throw new Error("Not saved: the reading was incomplete.");
  await writeFile(path.join(ROOT, "app/recording.json"), `${JSON.stringify({ model: values.model, date: new Date().toISOString().slice(0, 10), replies }, null, 1)}\n`);
}
