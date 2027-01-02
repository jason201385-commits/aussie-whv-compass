// Offline fixture mode. Playwright serves local files and intercepts every request.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const dir = process.env.QA_DIR || "/tmp/jobs-qa";
const origin = "http://127.0.0.1:4175";
const fixture = {
  page: 1,
  hasMore: false,
  lastSuccess: "2027-01-01T00:00:00Z",
  visa462: "未評估",
  jobs: [
    {
      title: "Farm Hand (synthetic)",
      company: "Example Orchard",
      category: "farm",
      location: "Exampleville, WA 6250",
      state: "WA",
      postcode: "6250",
      snippet: "Pick imaginary fruit in this fictional orchard…",
      salary: "AU$50000",
      lat: -33,
      lng: 116,
      eligibility: "eligible",
      reason: "郵遞區號符合區域工作清單，職稱初步相符。",
    },
    {
      title: "Harvest Worker (synthetic)",
      company: "Example Fields",
      category: "farm",
      location: "Western Australia",
      state: "WA",
      postcode: "",
      eligibility: "maybe",
      reason: "地點不夠精確，請向雇主確認工作地與郵遞區號。",
    },
  ].map((job, i) => ({
    ...job,
    posted_at: "2026-12-31T12:00:00Z",
    last_seen: "2027-01-01T00:00:00Z",
    list_date: "2026-08-29",
    redirect_url: "https://www.adzuna.com.au/land/ad/synthetic" + i,
  })),
};
(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage();
    await page.clock.setFixedTime(new Date("2027-01-04T00:00:00Z"));
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin && /^\/(jobs\.html|assets\/[\w.-]+)$/.test(url.pathname))
        return route.fulfill({ path: path.join(__dirname, "..", url.pathname) });
      if (url.href.startsWith("https://unpkg.com/leaflet@1.9.4/dist/leaflet."))
        return route.fulfill({
          path: require.resolve("leaflet/dist/" + path.basename(url.pathname)),
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      if (url.hostname === "api.aussiewhvcompass.com" && url.pathname === "/api/jobs")
        return route.fulfill({
          json: { ...fixture, jobs: url.searchParams.get("state") === "SA" ? [] : fixture.jobs },
          headers: { "Access-Control-Allow-Origin": origin },
        });
      return route.abort();
    });
    await page.goto(origin + "/jobs.html");
    await page.waitForSelector("#job-map .leaflet-interactive", { timeout: 5000 });
    assert.equal(await page.locator("#job-list a[rel='noopener nofollow'][target='_blank']").count(), 2);
    assert.equal(await page.getByText("Jobs by Adzuna").count(), 2);
    assert.deepEqual(await page.locator("select[name=category] option").evaluateAll(options => options.map(o => o.value)),
      ["", "farm", "meat", "factory", "hospitality", "cleaning", "construction"]);
    assert.equal(await page.getByText(/農場與採收/).and(page.locator("#job-list small")).count(), 2);
    assert.doesNotMatch(await page.locator("#job-status").innerText(), /暫停/);
    fs.writeFileSync(path.join(dir, "jobs.html"), await page.content());
    fs.writeFileSync(path.join(dir, "jobs.json"), JSON.stringify(fixture, null, 2));
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.clock.setFixedTime(new Date("2027-01-04T00:00:01Z"));
    await page.click("#job-filter button");
    await page.getByText(/已超過 3 天未更新/).waitFor({ timeout: 3000 });
    fs.writeFileSync(path.join(dir, "jobs-stale.html"), await page.content());
    await page.selectOption("select[name=state]", "SA");
    await page.click("#job-filter button");
    await page.getByText(/目前沒有符合條件/).waitFor({ timeout: 3000 });
    assert.deepEqual(errors, []);
    console.log("Jobs browser fixture passed", dir);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
