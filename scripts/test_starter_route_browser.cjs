const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/google-chrome",
  });
  const logs = path.resolve("../aussie-whv-compass-jobs-logs");
  fs.mkdirSync(logs, { recursive: true });
  try {
    for (const [width, mode] of [
      [1280, "normal"],
      [390, "normal"],
      [390, "blocked"],
      [390, "no-js"],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        javaScriptEnabled: mode !== "no-js",
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.host !== "route.test") return route.abort();
        return route.fulfill({ path: "." + url.pathname });
      });
      if (mode === "blocked")
        await page.addInitScript(() => {
          Object.defineProperty(window, "localStorage", {
            get() {
              throw new DOMException("Blocked", "SecurityError");
            },
          });
        });
      await page.goto("https://route.test/starter-route.html");
      const boxes = page.locator(".route-list input");
      const count = page.locator("#route-count");
      assert.equal(await page.locator(".route-stage:visible").count(), 4);
      assert.equal(
        await page.locator(".route-list label:visible").count(),
        await boxes.count(),
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (mode === "no-js") {
        assert.ok(await boxes.first().isDisabled());
        assert.ok(await page.locator("#route-controls").isHidden());
        assert.equal(await page.locator(".route-sources:visible").count(), 4);
      } else {
        if (mode === "normal") {
          await page.screenshot({
            path: path.join(
              logs,
              `local-starter-route-${width === 390 ? "mobile" : "desktop"}.png`,
            ),
            fullPage: true,
          });
        } else
          assert.match(
            await page.locator("#route-storage").textContent(),
            /無法存取/,
          );
        await boxes.first().check();
        await boxes.last().check();
        assert.match(await count.textContent(), /2 \//);
        if (mode === "normal") {
          assert.equal(
            await page.evaluate(
              () => JSON.parse(localStorage.getItem("starter-route:v1")).length,
            ),
            2,
          );
          await page.reload();
          assert.ok(await boxes.first().isChecked());
          assert.ok(await boxes.last().isChecked());
          assert.match(
            await page.locator(".route-done").first().textContent(),
            /1 \//,
          );
        }
        page.once("dialog", (dialog) => dialog.accept());
        await page.locator("#route-reset").click();
        assert.match(await count.textContent(), /0 \//);
        await page.reload();
        assert.equal(
          await page.locator(".route-list input:checked").count(),
          0,
        );
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
