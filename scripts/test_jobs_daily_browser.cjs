const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [390, 1280]) {
      for (const js of [true, false]) {
        const page = await browser.newPage({ viewport: {width, height: 900}, javaScriptEnabled: js });
        await page.route("**/*", route => {
          const url = new URL(route.request().url());
          if (url.host !== "fixture.test") return route.abort();
          return route.fulfill({ path: path.join(__dirname, "..", url.pathname) });
        });
        await page.goto("https://fixture.test/jobs.html#daily");
        const section = page.locator(".daily-jobs");
        assert.match(await section.innerText(), /今日新增.*全部初步符合.*可能.*請至招募頁確認/s);
        assert.equal(await section.locator("li a").count(), 6);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (process.env.DAILY_SCREENSHOTS && js)
          await section.screenshot({path: path.join(process.env.DAILY_SCREENSHOTS, "daily-" + width + ".png")});
        await page.goto("https://fixture.test/wa-live.html#eligible");
        assert(await page.locator('#eligible-list a[href="jobs.html#daily"]').isVisible());
        assert.match(await page.innerText("#eligible-list"), /請至招募頁確認/);
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
