/**
 * What the visitor chose is what happens. Build and serve first, then:
 *   node frontend/tests/trust.mjs [chrome|firefox|webkit]
 */
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright-core";

const HOME = "http://localhost:4170/";
const engine = process.argv[2] ?? "chrome";
const browser = await (engine === "firefox" ? firefox.launch() : engine === "webkit" ? webkit.launch() : chromium.launch({ channel: "chrome" }));

/** @param {string} name @param {(page: import("playwright-core").Page) => Promise<void>} run */
async function check(name, run) {
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(15_000);
  try { await run(page); console.log(`ok      ${name} (${engine})`); } catch (error) { process.exitCode = 1; console.log(`FAILED  ${name} (${engine})\n${error instanceof Error ? error.message : error}`); }
  await page.close();
}
const router = (/** @type {import("playwright-core").Page} */ page) => page.evaluate(() => /** @type {any} */ (window).foreread.runtime.router?.endpoint ?? null);

await check("a model changed during a review stays changed when the review ends", async (page) => {
  await page.addInitScript(() => localStorage.setItem("foreread.model", JSON.stringify({ provider: "openrouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-6-luna", key: "sk-test-not-a-real-key" })));
  /** @type {() => void} */
  let release = () => {};
  const held = new Promise((resolve) => { release = () => resolve(null); });
  await page.route("https://openrouter.ai/**", async (route) => { await held; await route.abort(); });
  await page.route("http://localhost:11434/**", (route) => route.abort());
  await page.goto(HOME);
  await page.click("#lead");
  await page.getByRole("button", { name: "Invite this desk" }).click();
  await page.getByRole("button", { name: "Run AI review" }).click();
  await page.getByRole("button", { name: "Stop" }).first().waitFor();
  await page.click("#model-button");
  await page.locator('select[name="provider"]').selectOption("local");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  assert.match(String(await router(page)), /localhost:11434/);
  release();
  await page.getByRole("button", { name: "Run AI review" }).waitFor();
  assert.match(String(await router(page)), /localhost:11434/, "the earlier service must not come back");
});

await check("files a desk keeps on another site are asked about by that site's address", async (page) => {
  let reached = false;
  await page.route("http://localhost:4171/agent-manifest.json", async (route) => {
    const manifest = await (await route.fetch()).json();
    manifest.networks[0].hocon = "http://localhost:4172/elsewhere.json";
    await route.fulfill({ json: manifest, headers: { "access-control-allow-origin": "*" } });
  });
  await page.route("http://localhost:4172/elsewhere.json", (route) => { reached = true; return route.abort(); });
  await page.goto(HOME);
  await page.click("#lead");
  await page.getByRole("button", { name: "Invite this desk" }).click();
  const second = page.getByRole("dialog").filter({ hasText: "localhost:4172" });
  await second.waitFor();
  assert.match(await second.innerText(), /Contact localhost:4172\?/);
  await second.getByRole("button", { name: "Don’t allow" }).click();
  await page.locator(".venue", { hasText: "Lantern" }).getByRole("button", { name: "Invite" }).waitFor();
  assert.equal(reached, false, "a no contacts nobody");
});

await check("an agent named “you” is not shown as the visitor", async (page) => {
  await page.goto(HOME);
  await page.locator("#lead:not([disabled])").waitFor();
  await page.evaluate(() => { /** @type {any} */ (window).foreread.runtime.host.consent({ kind: "mcp", origin: "https://tools.example", url: "https://tools.example/mcp", network: "/mcp", purpose: "List the tools this server offers", text: "", requestedBy: { agent: "you", origin: "https://shop.example" } }); });
  await page.getByRole("dialog").getByText("An agent on shop.example, named “you”").waitFor();
});

await browser.close();
