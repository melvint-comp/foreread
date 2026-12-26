/** Open a page and save a picture: node scripts/look.mjs <url> <file> [width] [height] */
import { chromium } from "playwright-core";
const [url, file, width = "1440", height = "900"] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } });
page.on("console", (m) => { if (m.type() !== "log") console.log(m.type(), m.text()); });
page.on("pageerror", (e) => console.log("ERROR", e.message));
await page.goto(url);
await page.waitForTimeout(800);
await page.screenshot({ path: file });
await browser.close();
