const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const [blocks, outside] = JSON.parse(execFileSync("python3", ["-c", `
import json
from test_jobs_daily import daily, browser_state
import ingest_social_jobs as social
state = browser_state()
post = dict(json.loads((social.ROOT / "scripts/fixtures/social/muse.json").read_text())["posts"][1],
            id="fixture", group="not", eligibility=social.LABELS["not"], payWarning="")
print(json.dumps([[daily.render(state, compact) for compact in (False, True)],
                  social.render([post], "social-outside")]))
`], {cwd: __dirname, encoding:"utf8"}).trim().split("\n").pop());
const social = require("../data/social-jobs/posts.json");
const sourceCount = require("../third-party-register.json").dailyJobs.filter(s => s.scope === "WA").length;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [390, 1280]) {
      for (const js of [true, false]) {
        const page = await browser.newPage({ viewport: {width, height: 900}, javaScriptEnabled: js });
        await page.route("**/*", route => {
          const url = new URL(route.request().url());
          if (url.host !== "fixture.test") return route.abort();
          const file = path.join(__dirname, "..", url.pathname);
          if (url.search === "?scenario" && url.pathname.endsWith(".html")) {
            const block = blocks[Number(url.pathname === "/wa-live.html")];
            const body = fs.readFileSync(file, "utf8")
              .replace(/<!-- daily:start -->[\s\S]*?<!-- daily:end -->/, block)
              .replace(/<!-- social-outside:start -->[\s\S]*?<!-- social-outside:end -->/, outside);
            return route.fulfill({body, contentType:"text/html; charset=utf-8"});
          }
          return route.fulfill({path: file});
        });
        await page.goto("https://fixture.test/jobs.html#daily");
        const section = page.locator(".daily-jobs");
        assert.match(await section.innerText(), /今日新增.*可集簽工作.*不可集簽工作.*待確認.*可能/s);
        assert.equal(await section.locator("li a").count(), sourceCount);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (process.env.DAILY_SCREENSHOTS && js)
          await section.screenshot({path: path.join(process.env.DAILY_SCREENSHOTS, "daily-" + width + ".png")});
        const cards = page.locator("#social");
        assert.equal(await cards.locator("article").count(), social.length);
        assert.equal(await cards.locator("h3").count(), 3);
        if (social.length) {
          await cards.locator("summary").first().click();
          const original = cards.locator("details p").first();
          assert(await original.isVisible());
          assert.equal(await original.evaluate(el => getComputedStyle(el).whiteSpace), "pre-wrap");
          for (const post of social)
            assert.equal(await page.textContent("#post-" + post.id + " details p"), post.text);
        }
        if (width === 390 && !js && process.env.SOCIAL_SCREENSHOT)
          await page.screenshot({path: process.env.SOCIAL_SCREENSHOT, fullPage: true,
            clip: await cards.evaluate(el => ({x: 0, y: el.getBoundingClientRect().top + scrollY,
              width: innerWidth, height: el.offsetHeight}))});
        await page.goto("https://fixture.test/wa-live.html#eligible");
        const mobile = width === 390 && js;
        const tabs = page.locator("#job-tabs button");
        for (const post of social) {
          const id = post.group === "not" ? "outside" : "eligible";
          if (mobile) await tabs.nth(Number(id === "outside")).click();
          assert(await page.locator(`section:has(#${id}) a[href="jobs.html#post-${post.id}"]`).isVisible());
        }
        if (mobile) await tabs.first().click();
        assert.equal(await page.locator("section:has(#outside) article:not(.social-cards article, #outside-list article)").count(),
          require("../data/jobs-eligible/latest.json").counts.not);
        assert(await page.locator('#eligible-list a[href="jobs.html#daily"]').isVisible());
        assert.match(await page.innerText('#eligible-list a[href="jobs.html#daily"]'), /「可能」職缺（2 筆）/);
        assert.doesNotMatch(await page.innerText("#eligible-list"), /尚無可列出的初篩職缺/);
        for (const [file, selector] of [["jobs.html", ".daily-jobs"], ["wa-live.html", "#eligible-list"]]) {
          await page.goto("https://fixture.test/" + file + "?scenario");
          const content = await page.innerText(selector);
          if (file === "wa-live.html") {
            const fixture = page.locator('section:has(#outside) a[href="jobs.html#post-fixture"]');
            if (mobile) {
              assert(!(await fixture.isVisible()));
              await tabs.last().click();
            }
            assert(await fixture.isVisible());
          }
          assert.match(content, /Fruit Picker.*可能已下架.*可集簽（依地點與行業判斷，仍以官方為準）/s);
          assert.match(content, /2027-01-05 10:00 未能讀取線上舊清單/);
          assert.match(content, /上次成功查核 2027-01-02 10:00.*2027-01-05 10:00 讀取失敗/);
          assert.doesNotMatch(content, /Expired role|清單更新/);
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
