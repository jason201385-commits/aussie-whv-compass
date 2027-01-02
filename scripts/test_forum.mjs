import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(file, "utf8");
const html = read("forum.html");
const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
const base = new URL("https://www.aussiewhvcompass.com/forum.html");
const discussions = "https://github.com/jason201385-commits/aussie-whv-compass/discussions";
const links = [...main.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(m => m[1]);

test("forum links and anchors resolve locally, with no embedded discussion scripts", () => {
  assert.doesNotMatch(html, /giscus|<iframe/i);
  for (const [, tag, href] of html.matchAll(/<(a|link|script)\b[^>]*?\b(?:href|src)="([^"]+)"/g)) {
    if (tag === "link" && href.startsWith("data:image/")) continue;
    const url = new URL(href, base);
    assert.equal(url.protocol, "https:", href);
    if (tag === "script") assert.equal(url.origin, base.origin);
    if (url.origin !== base.origin) continue;
    const file = url.pathname.slice(1) || "index.html";
    assert.ok(existsSync(file), href);
    if (url.hash) assert.ok(read(file).includes(`id="${url.hash.slice(1)}"`), href);
  }
});

test("only the six available categories, Discussions home and welcome post", () => {
  const categories = ["announcements", "general", "ideas", "q-a", "polls", "show-and-tell"];
  assert.deepEqual(links.filter(href => new URL(href, base).hostname === "github.com").sort(),
    [discussions, discussions + "/33", ...categories.map(slug => discussions + "/categories/" + slug)].sort());
});

test("public access, account requirements and community rules", () => {
  for (const phrase of ["免費、非商業", "任何人都能閱讀，不需要帳號", "發文或回覆須登入 GitHub 帳號",
    "貼文和回覆都會公開", "禁止廣告、招募詐騙", "請勿公開自己或他人的個人資料",
    "不構成專業移民或稅務建議", "指定工作（俗稱集簽）", "每次都要以", "官方規定"]) {
    assert.ok(main.includes(phrase), phrase);
  }
  for (const href of ["scam.html", "visa.html", "rules-2027.html", "about.html#maintain",
    "https://immi.homeaffairs.gov.au/what-we-do/whm-program/specified-work-conditions"]) {
    assert.ok(links.includes(href), href);
  }
});

test("home and starter route link from main, outside the 13-link navigation", () => {
  for (const file of ["index.html", "starter-route.html", "forum.html"]) {
    const source = read(file);
    const nav = source.match(/<div class="nav-links">([\s\S]*?)<\/div>/)[1];
    assert.equal(nav.match(/<a /g).length, 13);
    assert.doesNotMatch(nav, /forum\.html/);
    if (file !== "forum.html") assert.match(source.split("</main>")[0].split("<main")[1], /href="forum\.html"/);
  }
});
