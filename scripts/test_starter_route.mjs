import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const html = readFileSync("starter-route.html", "utf8");
const base = new URL("https://www.aussiewhvcompass.com/starter-route.html");
const stages = [
  ...html.matchAll(/<section class="route-stage"[^>]*>([\s\S]*?)<\/section>/g),
];

test("local links, fragments and assets resolve, external links are secure", () => {
  for (const [tag, kind, raw] of html.matchAll(
    /<(a|link|script|use)\b[^>]*?\b(?:href|src)="([^"]+)"[^>]*>/g,
  )) {
    if (kind === "link" && raw.startsWith("data:image/")) continue;
    const url = new URL(raw, base);
    assert.equal(url.protocol, "https:", raw);
    if (url.origin !== base.origin) {
      if (tag.includes('target="_blank"'))
        assert.match(tag, /rel="[^"]*\bnoopener\b/);
      continue;
    }
    const path = decodeURIComponent(url.pathname.slice(1)) || "index.html";
    assert.ok(existsSync(path), path);
    if (url.hash) {
      const source = readFileSync(
        kind === "use" ? "assets/main.js" : path,
        "utf8",
      );
      assert.ok(
        source.includes(`id="${decodeURIComponent(url.hash.slice(1))}"`),
        raw,
      );
    }
  }
});

test("four ordered static checklists with dated government sources", () => {
  assert.doesNotMatch(html, /保證|一定|aria-current/);
  assert.equal(stages.length, 4);
  const keys = new Set();
  for (const [index, [, stage]] of stages.entries()) {
    const anchor = ["prepare", "arrival", "jobs", "departure"][index];
    assert.ok(stage.includes(`<h2 id="${anchor}"`));
    const destinations = [
      "prep visa health cost english official-links",
      "prep simulator housing scam communities",
      "jobs wa-live job-guides visa-days harvest-calendar processor-directory resume-builder rules-2027 map bunbury faq",
      "leave free market pr",
    ];
    for (const page of destinations[index].split(" ")) {
      assert.ok(stage.includes(`href="${page}.html"`), anchor + " → " + page);
    }
    assert.ok(!stage.includes('href="starter-route.html"'));
    assert.match(stage, /官方來源.*2027-01-02 查核/);
    const sources = stage.match(
      /<ul class="route-sources">([\s\S]*?)<\/ul>/,
    )[1];
    const links = [...sources.matchAll(/href="([^"]+)"/g)];
    assert.ok(links.length);
    for (const [, href] of links)
      assert.ok(new URL(href).hostname.endsWith(".gov.au"));
    const tasks = [
      ...stage.matchAll(
        /<label><input type="checkbox" value="([^"]+)" disabled> [^<]+<\/label>/g,
      ),
    ];
    assert.ok(tasks.length >= 3);
    for (const [, key] of tasks) {
      assert.ok(!keys.has(key), key);
      keys.add(key);
    }
  }
  for (const term of [
    "417",
    "462",
    "英國護照",
    "登記",
    "獲邀",
    "2027-02-28",
    "2027-03-01",
    "88 天",
    "120 天",
    "179 天",
    "rules-2027.html",
  ]) {
    assert.ok(stages[2][1].includes(term), term);
  }
  assert.match(html, /<button [^>]*id="route-reset"/);
});

test("starter route guides include three takeaways, actions, pitfalls and dated official sources", () => {
  for (const [stage, href] of [
    [0, "visa.html#first"],
    [0, "visa.html#apply"],
    [0, "prep.html#lanrenbao-packing"],
    [1, "prep.html#lanrenbao-sim"],
    [1, "prep.html#lanrenbao-tfn"],
    [1, "housing.html#lanrenbao-rent"],
    [2, "work.html#lanrenbao-jobs"],
    [2, "visa.html#lanrenbao-evidence"],
    [2, "rules-2027.html#lanrenbao-transition"],
    [3, "leave.html#lanrenbao-move"],
    [3, "leave.html#lanrenbao-tax"],
    [3, "leave.html#lanrenbao-dasp"],
  ]) {
    assert.ok(stages[stage][1].includes(`href="${href}"`), href);
    const [file, id] = href.split("#");
    const page = readFileSync(file, "utf8");
    const article = page
      .split(`<article aria-labelledby="${id}">`)[1]
      ?.split("</article>")[0];
    assert.ok(article?.includes(`<h2 id="${id}">`), href);
    assert.doesNotMatch(article, /保證|一定/);
    const visible = article.replace(/<[^>]+>/g, "");
    if (id === "first") {
      assert.match(visible, /31 歲生日前送出申請.*澳洲東部時間.*凌晨零時/);
      assert.match(visible, /審理中滿 31 歲.*仍可獲核准/);
      assert.match(visible, /約 A\$5,000.*離澳.*機票或.*購票/);
      assert.match(visible, /可能須提供.*良民證/);
      assert.match(
        visible,
        /首次入境.*12 個月.*多次出入境.*讀書或受訓.*4 個月/,
      );
      assert.match(visible, /台灣護照.*417 首簽沒有名額上限.*不用抽籤/);
    }
    if (id === "first" || stage >= 1) {
      const main = page.split("<main ")[1].replace(/<[^>]+>/g, "");
      assert.match(main, /^(?:(?!集簽)[\s\S])*指定工作（俗稱集簽）/);
    }
    if (id === "apply") {
      assert.match(visible, /2026-07-01 起.*A\$840/);
      assert.match(visible, /護照.*父母雙方姓名的出生證明.*替代文件.*改名證明/);
      assert.match(visible, /財力證明.*生活費和離澳旅費/);
      assert.match(
        visible,
        /原文與英譯.*NAATI.*境外譯者.*全名、地址、電話.*資格與經驗/,
      );
      assert.match(visible, /收到足額申請費後才開始審理/);
      assert.match(visible, /若需健檢.*HAP ID/);
      assert.match(visible, /拿到書面核准前不要訂機票/);
      assert.match(visible, /自行申請，不必找代辦/);
    }
    if (id === "lanrenbao-transition") {
      const steps = visible.split("步驟")[1].split("常見地雷")[0];
      assert.match(steps, /2027-02-28 23:59 AEDT（伯斯及台灣 20:59）/);
      assert.match(steps, /二簽 88 天或三簽 179 天.*期限內.*有效送件/);
      assert.match(visible, /2027-03-01 起須先登記、獲邀.*二簽改為 120 天，三簽維持 179 天/);
      assert.match(visible, /持英國護照申請者免指定工作、登記和邀請/);
      assert.match(steps, /送出登記前.*護照資料.*電子信箱.*A\$25 登記費.*不退費/);
      assert.match(steps, /邀請自核發日起有效 12 個月/);
      assert.match(steps, /登記或獲邀都不會延長停留期限.*沒有其他允許停留的簽證.*須在到期前離澳/);
    }
    const guide = article.replace(/<h3 id="[^"]+">/g, "<h3>");
    const summary = guide.match(
      /<h3>三行摘要<\/h3>\s*<ul>([\s\S]*?)<\/ul>/,
    )[1];
    assert.equal([...summary.matchAll(/<li>.+?<\/li>/g)].length, 3);
    assert.match(guide, /<h3>步驟<\/h3>\s*<ol[^>]*>\s*<li>.+<\/li>\s*<li>/);
    assert.match(guide, /<h3>常見地雷<\/h3>\s*<p[^>]*>.+<\/p>/);
    assert.match(
      article,
      /官方來源｜2027-01-02 查核.*href="https:\/\/[\w.-]+\.gov\.au\//,
    );
    for (const [, link] of article.matchAll(/href="([^"]+)"/g)) {
      const url = new URL(link, new URL(file, base));
      assert.equal(url.protocol, "https:");
      if (url.origin !== base.origin) continue;
      const target = readFileSync(url.pathname.slice(1), "utf8");
      if (url.hash)
        assert.ok(target.includes(`id="${url.hash.slice(1)}"`), link);
    }
  }
});
