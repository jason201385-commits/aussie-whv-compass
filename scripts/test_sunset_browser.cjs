const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const [width, js] of [[1280, true], [390, true], [390, false]]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 }, javaScriptEnabled: js, timezoneId: "America/Los_Angeles",
      });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin === "https://sunset.test") return route.fulfill({ path: "." + url.pathname });
        if (width === 1280 && url.hostname === "unpkg.com") {
          return route.fulfill({
            path: require.resolve("leaflet/dist/" + path.basename(url.pathname)),
            headers: { "Access-Control-Allow-Origin": "*" },
          });
        }
        return route.abort();
      });
      if (js) await page.clock.setFixedTime(new Date("2027-01-01T17:00:00Z"));
      await page.goto("https://sunset.test/sunset.html");
      assert.equal(await page.locator("article[data-lat] > a:visible").count(), 13);
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await fits();
      if (!js) {
        assert.ok(await page.locator("noscript").isVisible());
        assert.ok(await page.locator("#sun-controls").isHidden());
        continue;
      }
      const date = page.locator("#sun-date");
      const first = page.locator("#cottesloe-beach dd").first();
      assert.equal(await date.inputValue(), "2027-01-02");
      assert.equal(await first.textContent(), "19:27");
      const logs = path.resolve("../aussie-whv-compass-jobs-logs");
      fs.mkdirSync(logs, { recursive: true });
      const file = path.join(logs, "local-sunset-" + (width === 390 ? "mobile" : "desktop") + ".png");
      if (!fs.existsSync(file)) fs.writeFileSync(file, await page.screenshot({ fullPage: true }), { flag: "wx" });
      await date.fill("2027-06-21");
      assert.equal(await page.locator("#cable-beach dd").first().textContent(), "17:24");
      await date.fill("");
      assert.equal(await page.locator("article dl:visible").count(), 0);
      await page.click("#sun-today");
      await page.click("#sun-map-button");
      if (width === 1280) {
        await page.waitForSelector("#sun-map .leaflet-interactive");
        assert.equal(await page.locator("#sun-map .leaflet-interactive").count(), 13);
        assert.match(await page.locator("#sun-map").innerText(), /OpenStreetMap/);
      } else {
        await page.getByText(/無法載入地圖/).waitFor();
        assert.ok(await page.locator("#sun-map-button").isEnabled());
      }
      await fits();
      assert.equal(await first.textContent(), "19:27");
      assert.deepEqual(errors, []);
    }
    console.log("Sunset browser passed (1280, 390, no JS)");
  } finally {
    await browser.close();
  }
})();
