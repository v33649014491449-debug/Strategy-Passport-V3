import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const root = path.resolve("v3/app");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".sol": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || "/").split("?")[0];
  const rel = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
  const file = path.resolve(root, rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const baseUrl = process.env.V3_URL || `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--disable-gpu"],
});

try {
  fs.mkdirSync(".qa", { recursive: true });

  // Verify bundled assets return HTTP 200
  for (const asset of ["legacy-v2.html", "StrategyPassportV3.sol"]) {
    const r = await fetch(`${baseUrl}${asset}`);
    assert.equal(r.status, 200, `Expected 200 for ${asset}`);
  }

  for (const [width, height] of [[1440, 960], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);

    // 1. Initial preview state (40.00 U, live BSC block if online)
    assert.equal(await page.locator("#balance").textContent(), "40.00");
    await page.screenshot({ path: `.qa/v3-${width}.png`, fullPage: true });

    // 2. Playback + Step + Fee Breakdown (no bare "—" label)
    await page.locator("#start").click();
    await page.waitForTimeout(260);
    await page.locator("#step").click();
    assert.notEqual(await page.locator("#instant").textContent(), "—");

    await page.locator("#tab-cost").click();
    assert.equal(await page.locator("#cost").getAttribute("hidden"), null);
    const dtLabels = await page.locator("#ledger dt").allTextContents();
    assert.equal(dtLabels.includes("—"), false, `Found bare dash row label: ${dtLabels}`);

    // 3. Replay + Next round
    await page.locator("#replay").click();
    await page.waitForTimeout(160);
    assert.match(await page.locator("#phase").textContent(), /回放|播完/);
    await page.locator("#next-round").click();
    assert.equal(await page.locator("#instant").textContent(), "—");

    // 4. Pool lane clean labels (no raw snake_case)
    await page.locator("#lane").selectOption("5");
    const poolPeriodText = await page.locator("#period option").first().textContent();
    assert.equal(poolPeriodText.includes("last_complete_month"), false, `Raw period key leaked: ${poolPeriodText}`);

    // 5. Agent ID Gate Dialog: Non-Holder revert, Overcap revert, Live BSC Probe, Holder pass
    await page.locator("#entry").click();
    await page.locator("#sim-guest").click();
    assert.match(await page.locator("#sandbox-feedback").textContent(), /AgentIdRequired/);
    await page.locator("#sim-overcap").click();
    assert.match(await page.locator("#sandbox-feedback").textContent(), /CapitalOutOfBounds/);
    await page.locator("#probe-bsc").click();
    await page.waitForTimeout(1500);
    assert.match(await page.locator("#wallet-feedback").textContent(), /AgentIdRequired|BSC/);
    await page.locator("#sim-holder").click();
    await page.locator("#entry-submit").click();
    assert.match(await page.locator("#entry-status").textContent(), /报名已保存/);

    // 6. Audit proof with SHA-256
    await page.locator("#audit").click();
    await page.waitForTimeout(250);
    assert.match(await page.locator("#proof-status").textContent(), /复算通过.*SHA-256 0x/);

    // 7. Bilingual toggle to English
    await page.locator("#lang-toggle").click();
    assert.match(await page.locator("h1").textContent(), /Strategy Passport/);
    assert.equal(
      await page.locator("body").evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      `Horizontal overflow detected in EN at ${width}px`
    );

    // Toggle back to ZH and check overflow
    await page.locator("#lang-toggle").click();
    assert.equal(
      await page.locator("body").evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      `Horizontal overflow detected in ZH at ${width}px`
    );

    assert.deepEqual(errors, [], `Page errors at ${width}px: ${errors.join("; ")}`);
    await page.close();
  }

  console.log("V3.2 browser verification passed (Desktop 1440 + Mobile 390 + EN/ZH + Live BSC RPC + Agent ID Gate)");
} finally {
  await browser.close();
  server.close();
}
