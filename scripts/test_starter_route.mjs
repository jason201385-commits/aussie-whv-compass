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

test("stage one guides include three takeaways, actions, pitfalls and dated official sources", () => {
  for (const href of [
    "visa.html#first",
    "visa.html#apply",
    "prep.html#lanrenbao-packing",
  ]) {
    assert.ok(stages[0][1].includes(`href="${href}"`), href);
    const [file, id] = href.split("#");
    const page = readFileSync(file, "utf8");
    const article = page
      .split(`<article aria-labelledby="${id}">`)[1]
      ?.split("</article>")[0];
    assert.ok(article?.includes(`<h2 id="${id}">`), href);
    assert.doesNotMatch(article, /保證|一定/);
    const summary = article.match(
      /<h3>三行摘要<\/h3>\s*<ul>([\s\S]*?)<\/ul>/,
    )[1];
    assert.equal([...summary.matchAll(/<li>.+?<\/li>/g)].length, 3);
    assert.match(article, /<h3>步驟<\/h3>\s*<ol[^>]*>\s*<li>.+<\/li>\s*<li>/);
    assert.match(article, /<h3>常見地雷<\/h3>\s*<p[^>]*>.+<\/p>/);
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
