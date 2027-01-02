// Run from the repo root. No requests leave the mock context.
const { chromium } = require("playwright");
const fs = require("node:fs");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    for (const [width, js, pending] of [
      [1280, true, false],
      [390, true, false],
      [390, false, false],
      [1280, true, true],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        javaScriptEnabled: js,
      });
      const errors = [],
        requests = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.clock.install({ time: new Date("2027-01-02T08:00:00Z") });
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        const json = (data) =>
          route.fulfill({
            json: data,
            headers: { "Access-Control-Allow-Origin": "*" },
          });
        if (url.host === "wa.test") {
          if (url.pathname === "/data/wa/places.json" && pending) {
            const places = JSON.parse(fs.readFileSync("." + url.pathname));
            places[0].openStatus = "unverified";
            places[1].openStatus = "open";
            places[1].openStatusDate = "2027-01-02";
            places[2].openStatus = "open";
            places[2].openStatusDate = "2027-01-03";
            return json(places);
          }
          if (url.pathname === "/data/wa/latest.json" && pending) {
            const data = JSON.parse(fs.readFileSync("." + url.pathname));
            data.sources.J.reviewState = data.sources.N.reviewState =
              "pending_review";
            return json(data);
          }
          return fs.existsSync("." + url.pathname)
            ? route.fulfill({ path: "." + url.pathname })
            : route.abort();
        }
        if (url.host === "api.aussiewhvcompass.com") {
          requests.push(url.pathname);
          if (url.pathname === "/api/news") return json({ items: [] });
          if (url.pathname === "/api/jobs") {
            const eligibility = url.searchParams.get("eligibility"),
              n = Number(url.searchParams.get("page"));
            return json({
              page: n,
              hasMore: n === 1,
              lastSuccess: "2026-12-20T00:00:00Z",
              jobs: Array.from({ length: 4 }, (_, i) => ({
                id: n + i,
                state: "WA",
                eligibility,
                title: "Mock " + (i + n),
                reason: "依地點推估 Perth",
                postcode: "6000",
                salary: "RESTRICTED",
                redirect_url: "https://example.org/job",
              })),
            });
          }
        }
        if (url.host === "api.open-meteo.com")
          return json({
            current: {
              time: "2027-01-02T15:45",
              temperature_2m: 22,
              weather_code: 0,
              wind_speed_10m: 4,
            },
            current_units: { temperature_2m: "°C" },
            daily: {
              time: ["2027-01-02"],
              temperature_2m_max: [30],
              temperature_2m_min: [16],
              precipitation_probability_max: [15],
            },
            daily_units: {},
          });
        return route.abort();
      });
      await page.goto("https://wa.test/wa-live.html");
      assert(
        await page.locator('main a[href="jobs.html"]').first().isVisible(),
      );
      if (js) {
        await page.locator("#eligible-api article").first().waitFor();
        assert.equal(await page.locator("#eligible-api article").count(), 3);
        assert.match(await page.innerText("#eligible-api"), /推估 6000/);
        assert.doesNotMatch(
          await page.innerText("#eligible-api"),
          /RESTRICTED/,
        );
        assert.match(await page.innerText("#eligible-api"), /72 小時/);
        if (width === 390) {
          const tabs = page.locator("#job-tabs button");
          await tabs.first().press("ArrowRight");
          assert(!(await page.locator("#eligible").isVisible()));
          await page.locator("#outside-list article").first().waitFor();
          await tabs.last().press("ArrowLeft");
        } else {
          await page.locator("#outside-list article").first().waitFor();
          assert(
            (await page.locator("#outside").boundingBox()).x >
              (await page.locator("#eligible").boundingBox()).x,
          );
        }
        await page.locator("#eligible-api button").click();
        await page.locator("#eligible-api button").click();
        await page.locator("#eligible-api article").nth(4).waitFor();
        assert.equal(await page.locator("#eligible-api article").count(), 5);
        const sizes = await page
          .locator(
            '.wa-columns a[href="https://www.adzuna.com.au/"] img:visible',
          )
          .evaluateAll(async (images) =>
            Promise.all(
              images.map(async (img) => {
                await img.decode();
                const { width, height } = img.getBoundingClientRect();
                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, width, height);
                const data = ctx.getImageData(0, 0, width, height).data,
                  x = [],
                  y = [];
                for (let i = 0; i < data.length; i += 4)
                  if (data[i + 3] > 100) {
                    x.push((i / 4) % width);
                    y.push(Math.floor(i / 4 / width));
                  }
                const span = (a) => Math.max(...a) - Math.min(...a) + 1;
                return [span(x), span(y)];
              }),
            ),
          );
        assert(
          sizes.length >= 6 && sizes.every(([w, h]) => w >= 116 && h >= 23),
          JSON.stringify(sizes),
        );
        await page.locator("#student-tabs button").last().click();
        assert.equal(
          await page.locator('[data-rule="N"]').isVisible(),
          !pending,
        );
        assert.equal(
          await page.locator(".wa-verdict").first().isVisible(),
          !pending,
        );
        assert.deepEqual(await page.locator("#job-tabs button").allTextContents(),
          pending ? ["待複核 A", "待複核 B"] : ["初步符合與待確認", "初篩不符"]);
        assert.equal(await page.locator("h3.wa-verdict:has(+ .social-cards)").first().isVisible(), !pending);
        assert.equal(await page.locator("#eligible-api .wa-verdict").first().isVisible(), !pending);
        await page.locator("#weather").scrollIntoViewIfNeeded();
        await page.locator("#forecast .temp").waitFor();
        assert.match(await page.innerText("#forecast"), /22°C/);
        await page.clock.fastForward("02:01:00");
        assert(!(await page.locator("#forecast .temp").isVisible()));
        const card = page.locator("#routes article").first();
        const [place] = JSON.parse(fs.readFileSync("data/wa/places.json"));
        const overview = await card.innerText();
        for (const field of ["name", "town", "why", "transport", "booking", "limits"])
          assert(overview.includes(place[field]), field);
        assert(overview.includes(place.months.join("、")));
        assert.match(overview, /開放狀態未驗證/);
        assert.doesNotMatch(overview, /第 1 天｜|備案｜/);
        for (const url of [...place.sources, "https://alerts.dbca.wa.gov.au/"])
          assert(await card.locator(`a[href="${url}"]`).isVisible());
        const summary = card.locator("details:not([open]) summary");
        assert.equal(
          await summary.innerText(),
          "參考順序（出發前須先向管理單位確認開放狀態）",
        );
        await summary.click();
        assert((await card.innerText()).includes(place.route[0]));
        assert((await card.innerText()).includes(place.alternative));
        const source = page.locator('[data-source="J"]').first();
        const second = page.locator("#routes article").nth(1);
        if (pending) assert.match(await second.innerText(), /第 1 天｜/);
        await page.clock.fastForward("23:00:00");
        if (pending) {
          assert.match(await second.innerText(), /開放狀態未驗證/);
          assert.doesNotMatch(await second.innerText(), /第 1 天｜|備案｜/);
        }
        assert.doesNotMatch(await source.innerText(), /更新延遲/);
        await page.clock.fastForward("00:30:00");
        assert.match(await source.innerText(), /更新延遲/);
        assert(!(await page.locator(".wa-verdict").first().isVisible()));
        assert(!(await page.locator('[data-rule="N"]').isVisible()));
        if (pending) {
          const third = page.locator("#routes article").nth(2);
          assert.match(await third.innerText(), /第 1 天｜/);
          await page.clock.fastForward(24 * 3600000);
          assert.match(await third.innerText(), /開放狀態未驗證/);
          assert.doesNotMatch(await third.innerText(), /第 1 天｜|備案｜/);
        }
        assert(requests.every((p) => ["/api/jobs", "/api/news"].includes(p)));
      } else {
        assert(await page.locator("#prepare").isVisible());
        assert(
          await page.locator('a[href*="homeaffairs"]').first().isVisible(),
        );
        assert(await page.locator('a[href*="alerts.dbca"]').isVisible());
        assert.equal(requests.length, 0);
      }
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
      await page.close();
      console.log("WA browser OK", width, js, pending);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
