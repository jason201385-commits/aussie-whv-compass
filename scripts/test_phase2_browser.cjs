// Start python3 -m http.server 8181 --bind 127.0.0.1 at the repository root.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:8181/";
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    for (const width of [375, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 850 } });
      const errors = [],
        requests = [];
      page.setDefaultTimeout(5000);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (r) => {
        const url = r.request().url();
        requests.push(url);
        if (url.startsWith("https://unpkg.com/leaflet@1.9.4/dist/leaflet."))
          return r.fulfill({
            path: require.resolve("leaflet/dist/" + url.split("/").pop()),
            headers: { "Access-Control-Allow-Origin": "*" },
          });
        return url.startsWith(base) ? r.continue() : r.abort();
      });
      const fit = async () =>
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          page.url(),
        );
      await page.goto(base + "resume-builder.html");
      await fit();
      assert.equal(await page.locator("#role option").count(), 12);
      requests.length = 0;
      await page.fill("#person", "<img src=x onerror=alert(1)>");
      await page.check("#trained");
      await page.selectOption("#role", "4");
      assert.equal(await page.isChecked("#trained"), false);
      await page.check("#trained");
      await page.click("#save-draft");
      assert.equal(await page.locator(".application-output img").count(), 0);
      assert.deepEqual(requests, []);
      await page.reload();
      assert.match(await page.textContent("#resume-text"), /<img.*espresso/s);
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => {
        window.print = () => (window.printed = true);
      });
      for (const id of ["resume", "email"]) {
        await page.evaluate(
          (id) => document.getElementById("print-" + id).click(),
          id,
        );
        assert(await page.evaluate(() => window.printed));
        assert(await page.isVisible("#" + id + "-text"));
        assert.equal(
          await page.locator(".application-output:visible").count(),
          1,
        );
        assert.equal(await page.isVisible("#application-fields"), false);
        assert((await page.pdf()).length > 1000);
      }
      await page.emulateMedia({ media: "screen" });
      page.once("dialog", (d) => d.accept());
      await page.click("#clear-draft");
      await page.reload();
      assert.equal(await page.inputValue("#person"), "");
      for (const name of ["harvest-calendar", "map"]) {
        await page.goto(base + name + ".html");
        if (name === "map") {
          await page.waitForSelector(
            "#tm-leaflet-map .leaflet-overlay-pane path",
          );
          await page.selectOption("#tm-state-select", "WA");
          assert.match(await page.textContent("#tm-seasons"), /Eastbrook/);
          await page.click("summary:has-text('依月份比較')");
        }
        for (let i = 1; i <= 12; i++) {
          await page.selectOption("#harvest-month", String(i));
          const wa = page.locator("#harvest-results article").first();
          const text = await wa.textContent();
          assert.equal(text.includes("Eastbrook"), i <= 3 || i >= 10);
          assert.equal(text.includes("Manjimup"), i >= 6 && i <= 8);
          assert.equal(text.includes("Carnarvon"), [5, 7, 9].includes(i));
          if (i === 4) assert.match(text, /本月待確認/);
          if (i >= 6 && i <= 8) assert.match(text, /黑松露供應（採收待確認）/);
          if (i === 7) {
            assert.equal(await wa.locator("a").count(), 2);
            assert.match(text, /CC BY 4.0/);
          }
        }
        await fit();
      }
      for (const path of ["work.html", "lang/en/work/"]) {
        await page.goto(base + path);
        await page.click('[data-season-month="7"]');
        const wa = page.locator("#season-details article").filter({ hasText: "Carnarvon" });
        assert.match(await wa.textContent(), /Manjimup/);
        assert.equal(await wa.locator("a").count(), 2);
        await page.click('[data-season-month="4"]');
        assert.match(await page.textContent("#season-details"), /待確認|Pending verification/);
        await fit();
      }
      await page.goto(base + "faq.html");
      const count = await page.locator("main details p a").count();
      assert.equal(count, 44);
      assert.equal(
        await page.evaluate(
          () =>
            JSON.parse(
              document.querySelector('script[type="application/ld+json"]')
                .textContent,
            )["@graph"].find((x) => x["@type"] === "FAQPage").mainEntity.length,
        ),
        count,
      );
      await page.locator("main summary").first().click();
      await fit();
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        "PASS",
        width,
        "résumé privacy, print, calendar, Leaflet, FAQ",
      );
    }
  } finally {
    await browser.close();
  }
})();
