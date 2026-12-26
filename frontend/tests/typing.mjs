/**
 * Real typing in the draft, and where the keyboard goes. Build and serve first, then:
 *   node frontend/tests/typing.mjs [chrome|firefox|webkit]
 */
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright-core";

const engine = process.argv[2] ?? "chrome";
const browser = await (engine === "firefox" ? firefox.launch() : engine === "webkit" ? webkit.launch() : chromium.launch({ channel: "chrome" }));
const page = await browser.newPage();
page.setDefaultTimeout(15_000);
/** @type {string[]} */
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const draft = () => page.evaluate(() => /** @type {any} */ (window).foreread.state.draft.text);
const focus = () => page.evaluate(() => /** @type {any} */ (document.activeElement)?.dataset.focus);

try {
  await page.goto("http://localhost:4170/");
  await page.locator("#lead:not([disabled])").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Invite this desk" }).press("Enter");
  await page.getByText("Lantern Workshop has 3 notes.").waitFor();
  assert.equal(await focus(), "desk:lantern:name", "the button that was used is gone, so focus moves to the desk");

  const before = await draft();
  const abstract = before.slice(before.indexOf("Researchers often"), before.indexOf("\n\n## Introduction"));
  await page.locator(".block").nth(3).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second one.");
  let expected = before.replace(abstract, `${abstract}\n\nSecond one.`);
  assert.equal(await draft(), expected, "a split paragraph adds only what was typed");

  await page.locator(".block").nth(5).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Tail.");
  expected = expected.replace("different values [2].", "different values [2]. Tail.");
  assert.equal(await draft(), expected, "typing next in another paragraph changes that paragraph");
  assert.ok(await page.evaluate(() => (CSS.highlights.get("pencil-0")?.size ?? 0) > 0), "marks stay while typing");

  await page.locator("#ask").focus();
  await page.waitForFunction(() => document.querySelectorAll(".block").length === /** @type {any} */ (window).foreread.state.draft.blocks.length);
  assert.equal(await draft(), expected, "leaving the draft changes nothing");

  await page.click("#reopen-button");
  await page.getByLabel("Or paste it").fill("Only words.");
  await page.getByRole("button", { name: "Use this text" }).click();
  await page.locator(".block").first().click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await page.locator("#ask").focus();
  await page.getByText("This draft is empty.").waitFor();
  await page.getByRole("button", { name: "Bring back the sample" }).click();
  await page.locator(".block").nth(5).waitFor();
  assert.deepEqual(errors, []);
  console.log(`ok      typing and focus (${engine})`);
} finally {
  await browser.close();
}
