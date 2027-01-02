const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/google-chrome",
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const externalScripts = [];
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === "https://forum.test") return route.fulfill({ path: "." + url.pathname });
      if (route.request().resourceType() === "script") externalScripts.push(url.href);
      return route.abort();
    });
    await page.goto("https://forum.test/forum.html");
    await page.locator("#rules").waitFor();
    assert.deepEqual(externalScripts, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "forum overflows the 390px viewport");
    const logs = path.resolve("../aussie-whv-compass-jobs-logs");
    fs.mkdirSync(logs, { recursive: true });
    const file = path.join(logs, "local-forum-mobile.png");
    const screenshot = await page.screenshot({ fullPage: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, screenshot, { flag: "wx" });
    console.log("Forum mobile layout passed at 390px");
  } finally {
    await browser.close();
  }
})();
