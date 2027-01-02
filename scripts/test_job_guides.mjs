import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const index = read("job-guides.html");
const categories = {
  farm: "picking packing-shed vineyard",
  meat: "meat-works",
  factory: "warehouse",
  hospitality: "barista front-of-house kitchen housekeeping fifo-camp tourism",
  cleaning: "cleaning",
  construction: "construction",
  "": "seafood care au-pair delivery retail",
};

test("18 static job pages, comparison links, cards, questions and category filters", () => {
  assert.equal(
    readdirSync(root).filter((name) => /^job-guide-.*\.html$/.test(name))
      .length,
    18,
  );
  for (const [category, slugs] of Object.entries(categories)) {
    for (const slug of slugs.split(" ")) {
      const page = "job-guide-" + slug + ".html";
      const html = read(page);
      assert.ok(index.includes('<td><a href="' + page + '">'));
      assert.ok(index.includes('<a class="card" href="' + page + '">'));
      const url = "jobs.html" + (category ? "?category=" + category : "");
      assert.ok(html.includes('href="' + url + '"'), slug);
      const list = html.match(/<ul data-job="([^"]+)">([\s\S]*?)<\/ul>/);
      assert.equal(list[1], slug);
      assert.equal(list[2].match(/<li>/g).length, 7);
      assert.match(html, /勾選只存在你的瀏覽器/);
      assert.ok(html.includes('href="job-guides.html#集簽怎麼看"'));
    }
  }
});

// CI lacks the sibling drafts. Pin their ordered URL lists, including duplicates.
test("each page preserves all draft links and local anchors", () => {
  const hashes = JSON.parse(read("scripts/job-guide-sources.json"));
  assert.equal(Object.keys(hashes).length, 19);
  for (const [page, digest] of Object.entries(hashes)) {
    const main = read(page).split("<main ")[1].split("</main>")[0];
    const links = [];
    for (const [, href, attrs] of main.matchAll(
      /<a [^>]*?href="([^"]+)"([^>]*)>/g,
    )) {
      if (href.startsWith("https://")) {
        assert.match(attrs, /rel="noopener noreferrer"/);
        links.push(href.replaceAll("&amp;", "&"));
      } else {
        const [path, anchor] = href.split("#");
        assert.doesNotMatch(path, /\.md$/);
        if (anchor)
          assert.ok(read(path || page).includes('id="' + anchor + '"'), href);
      }
    }
    const draft =
      page === "job-guides.html"
        ? "README.md"
        : page.replace("job-guide-", "jobs/").replace(".html", ".md");
    const path = new URL("../whv-job-guides/" + draft, root);
    if (existsSync(path)) {
      assert.deepEqual(links, read(path).match(/https:\/\/[^\s)>]+/g), draft);
      assert.equal(
        main.replace(/<[^>]+>/g, "").match(/待確認/g)?.length,
        read(path).match(/待確認/g)?.length,
        draft,
      );
    }
    assert.equal(
      createHash("sha256").update(links.join("\n")).digest("hex"),
      digest,
      page,
    );
  }
});

test("checklist restores only its own job, resets, and survives blocked storage", () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  function open(job, localStorage = storage) {
    const boxes = [],
      output = {};
    const list = {
      dataset: { job },
      children: Array.from({ length: 7 }, () => ({ replaceChildren() {} })),
      addEventListener(type, fn) {
        this[type] = fn;
      },
      querySelector: (tag) => (tag === "output" ? output : list),
    };
    const document = {
      querySelector: () => list,
      getElementById: (id) => (id === "guide-progress" ? list : null),
      createElement: () => ({ append: (box) => boxes.push(box) }),
    };
    runInNewContext(read("assets/job-guides.js"), { document, localStorage });
    return { boxes, output, list };
  }
  const first = open("picking");
  first.boxes[3].checked = true;
  first.list.change();
  assert.equal(data.size, 1);
  assert.equal(open("picking").boxes[3].checked, true);
  assert.equal(open("barista").boxes[3].checked, false);
  assert.match(first.output.textContent, /1 \/ 7/);
  first.list.click();
  assert.equal(data.size, 0);
  assert.match(first.output.textContent, /0 \/ 7/);
  const blocked = open("picking", null);
  blocked.list.change();
  assert.match(blocked.output.textContent, /無法儲存/);
});
