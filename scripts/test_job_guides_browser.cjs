// Run from the repository root with Playwright. All requests are intercepted.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    const base = "http://localhost:8181/",
      errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.context().route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/jobs") {
        requests.push(url.searchParams);
        return route.fulfill({
          json: { jobs: [], hasMore: false },
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      }
      if (!url.href.startsWith(base) || !fs.existsSync("." + url.pathname))
        return route.abort();
      return route.fulfill({ path: "." + url.pathname });
    });
    await page.goto(base + "job-guides.html");
    const assertResults = async (count) => {
      for (const s of [
        "#guide-table tbody tr:visible",
        "#guide-cards .card:visible",
      ])
        assert.equal(await page.locator(s).count(), count, s);
    };
    await assertResults(18);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      375,
    );
    for (const [name, value, count] of [
      ["v417", "✅", 4],
      ["v462", "✅", 4],
      ["effort", "高", 3],
      ["entry", "低", 1],
    ]) {
      await page.selectOption("#guide-filters [name=" + name + "]", value);
      await assertResults(count);
    }
    await page.reload();
    await assertResults(1);
    await page.click("#guide-filters button");
    await assertResults(18);
    await page.fill("#guide-filters input", "barista");
    await assertResults(1);
    await page.fill("#guide-filters input", "abcdxyz");
    await assertResults(0);
    console.log(
      "PASS mobile filters, cards, URL reload, reset and text search",
    );
    for (const name of ["v417", "v462", "q"]) {
      for (const [symbol, count] of [["✅", 4], ["⚠️", 9], ["❌", 5]]) {
        await page.goto(base + "job-guides.html?" + new URLSearchParams({ [name]: symbol }));
        await assertResults(count);
        assert.equal(await page.inputValue(`#guide-filters [name="${name}"]`), symbol);
      }
    }
    for (const [q, count] of [
      ["✅ 限 Regional Australia", 4],
      ["✅ 限北澳或另列 regional 區 蔬果包裝", 1],
      ["⚠️ 採收等限 Regional，釀酒排除", 1],
      ["一般不列入", 4],
      ["❌ 一般不列入", 4],
      ["❌ 一般保母、無薪換宿不列", 1],
      ["通常不列入", 5],
    ]) {
      await page.goto(base + "job-guides.html?" + new URLSearchParams({ q }));
      await assertResults(count);
    }
    console.log("PASS legacy visa filter and free-text URLs");
    await page.goto(base + "job-guide-picking.html");
    const box = page.locator("ul[data-job] input").first();
    await box.check();
    await page.reload();
    assert(await box.isChecked());
    assert.match(await page.innerText("#guide-progress"), /1 \/ 7/);
    await page.click("#guide-progress button");
    await page.reload();
    assert(!(await box.isChecked()));
    console.log("PASS checklist reload, count and reset");
    async function openJobs(query) {
      // Navigation can complete before the mocked fetch reaches the route handler.
      await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === "/api/jobs"),
        page.goto(base + "jobs.html?" + query),
      ]);
    }
    await openJobs("category=farm");
    assert.equal(
      await page.innerText("#job-filter [name=category] option:checked"),
      "農場與採收",
    );
    assert.equal(requests[0].get("category"), "farm");
    await openJobs("category=invalid&state=WA");
    assert.equal(requests[1].get("state"), "WA");
    assert.equal(requests[1].get("category"), "");
    console.log("PASS jobs preselection and first mocked API request");
    assert.deepEqual(errors, []);
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setScriptExecutionDisabled", { value: true });
    await page.goto(base + "job-guide-picking.html");
    assert.equal(await page.locator("ul[data-job] li:visible").count(), 7);
    console.log("PASS seven questions without JavaScript");
  } finally {
    await browser.close();
  }
})();
