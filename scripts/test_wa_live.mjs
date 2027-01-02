import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import wa from "../assets/wa-live.js";
const read = (p) =>
  fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const hour = 3600000,
  now = Date.parse("2027-01-02T10:00:00+08:00");
test("daily sources expire only after 26 hours", () => {
  const row = { checkedAt: new Date(now - 26 * hour).toISOString() };
  assert(!wa.dailyDelayed(row, now));
  assert(wa.dailyDelayed(row, now + 1));
  assert(wa.dailyDelayed({ ...row, failures: 1 }, now));
  assert(wa.dailyDelayed({}, now));
});
test("only explicit opening information for today in Perth allows a route", () => {
  const place = { openStatus: "open", openStatusDate: "2027-01-02" };
  assert(wa.openToday(place, now));
  assert(!wa.openToday(place, now + 14 * hour));
  assert(!wa.openToday({ openStatus: "open" }, now));
  assert(!wa.openToday({ ...place, openStatus: "unverified" }, now));
  assert(!wa.openToday({}, now));
});
test("WA active results, deduplication and age", () => {
  const j = {
    state: "WA",
    eligibility: "eligible",
    id: 1,
    postcode: "6000",
    reason: "依地點推估 Perth",
  };
  const seen = new Set();
  assert.equal(
    wa.jobs(
      [j, j, { ...j, state: "SA" }, { ...j, id: 2, eligibility: "maybe" }],
      "eligible",
      seen,
    ).length,
    1,
  );
  assert.deepEqual(wa.jobs([j], "eligible", seen), []);
  assert.equal(wa.jobs([{ ...j, eligibility: "not" }], "not").length, 1);
  assert.deepEqual(wa.jobs([{ ...j, eligibility: "unknown" }], "unknown"), []);
  assert.equal(Object.keys(wa.categories).length, 6);
  assert.equal(wa.postcode(j), "推估 6000");
  const last = new Date(now - 72 * hour).toISOString();
  assert(!wa.staleJobs(last, now));
  assert(wa.staleJobs(last, now + 1));
});
test("AU verified news only", () => {
  const n = {
    source: { id: "jobs-skills-au" },
    topics: ["work"],
    jurisdiction: "AU",
    url: "https://example.org/",
    verification: { checkedAt: "2027-01-02" },
  };
  assert.deepEqual(
    wa.news([
      n,
      n,
      { ...n, url: n.url + "a", jurisdiction: "WA" },
      { ...n, url: n.url + "b", topics: ["health"] },
      { ...n, url: n.url + "c", source: { id: "other" } },
    ]),
    [n],
  );
  assert.deepEqual(wa.news([n], [n.url]), []);
});
test("weather expiry and shared rate limit", async () => {
  let time = now,
    count = 0;
  const client = wa.weatherClient(
    async (url) => {
      count++;
      assert.equal(new URL(url).searchParams.get("forecast_days"), "7");
      if (count === 2)
        throw { status: 429, headers: new Headers({ "Retry-After": "90" }) };
      return {
        current: { time: "2027-01-02T08:00" },
        daily: { time: ["2027-01-02"] },
      };
    },
    () => time,
  );
  const cities = JSON.parse(read("data/wa/weather-cities.json"));
  assert.equal(cities.length, 9);
  const first = await client(cities[0]);
  time += hour / 2 - 1;
  assert.equal(await client(cities[0]), first);
  time++;
  await assert.rejects(client(cities[0]));
  time += 89999;
  await assert.rejects(client(cities[1]));
  assert.equal(count, 2);
  time++;
  await client(cities[1]);
  assert.equal(count, 3);
  assert(!wa.staleModel(first.data.current.time, now));
  assert(wa.staleModel(first.data.current.time, now + 1));
});
test("Perth calendar clamps month end and leap years", () => {
  for (const [start, span, end] of [
    ["2027-01-31", "1", "2027-02-28"],
    ["2028-02-29", "12", "2029-02-28"],
    ["2027-08-31", "6", "2028-02-29"],
    ["2027-01-02", "week", "2027-01-09"],
  ]) {
    const perth = (s) => Date.parse(s + "T00:00:00+08:00");
    assert.equal(wa.endWindow(perth(start) + hour, span), perth(end));
  }
  const e = {
    id: "x",
    start: "2027-01-01",
    end: "2027-01-02",
    checkedAt: "2027-01-01T10:00:00+08:00",
    region: "WA",
  };
  const delayed = {
    ...e,
    start: "2027-01-08",
    end: "2027-01-08",
    status: "postponed",
    originalStart: e.start,
  };
  const rows = wa.events(
    [
      delayed,
      e,
      e,
      { ...e, id: "c", status: "cancelled" },
      { ...delayed, start: "2027-01-09", end: "2027-01-10" },
    ],
    "week",
    now,
  );
  assert.equal(rows.length, 3);
  assert(rows[0].ongoing && !rows[0].warn);
  assert(rows[1].cancelled);
  assert.equal(rows[2].originalStart, e.start);
  assert(wa.events([e], "week", now + 1)[0].warn);
  assert(!wa.events([e], "week", now + 14 * hour).length);
});
test("itineraries and public indexes", () => {
  const p = JSON.parse(read("data/wa/places.json"));
  assert(p.length >= 10);
  assert.deepEqual(
    wa.places(p, {
      region: "Perth",
      days: "1",
      season: "春",
      transport: "渡輪",
    }),
    [p[0]],
  );
  const src = read("assets/search-index.js"),
    window = {};
  assert(Buffer.byteLength(src) <= 232580);
  vm.runInNewContext(src, { window });
  const entries = window.WHV_SEARCH_INDEX.entries.filter(
    (e) => e.page === "wa-live.html",
  );
  assert(entries.length >= 7);
  for (const s of [JSON.stringify(entries), read("ai/wa-live.md")])
    assert.doesNotMatch(
      s,
      /Adzuna|Open-Meteo|295,000|Essential Report|GeoNames|BRAG Meets/,
    );
});
test("coalesce only in-flight no-store requests", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.cache, "no-store");
    return new Response("[]");
  });
  const get = () =>
    wa.request("https://example.org/jobs", { cache: "no-store" });
  await Promise.all([get(), get()]);
  assert.equal(fetch.mock.callCount(), 1);
  await get();
  assert.equal(fetch.mock.callCount(), 2);
});
test("permissions, references and independent approval dates", () => {
  const sources = JSON.parse(read("data/wa/sources.json"));
  const ids = new Set(sources.map((s) => s.id));
  assert.equal(ids.size, sources.length);
  for (const s of sources) {
    for (const op of ["Fetch", "Store", "Translate", "AI", "Publish"])
      assert.equal(typeof s["allow" + op], "boolean");
    assert.equal(new URL(s.url).protocol, "https:");
  }
  const latest = JSON.parse(read("data/wa/latest.json"));
  assert.equal(Object.keys(latest.sources).length, 6);
  for (const [id, row] of Object.entries(latest.sources)) {
    const entry = sources.find((s) => s.id === id);
    assert(entry.allowFetch && entry.url === row.url);
    if (row.reviewState === "approved") {
      assert.match(row.contentHash, /^[a-f0-9]{64}$/);
      assert(Date.parse(row.reviewedAt) <= Date.parse(row.checkedAt));
    }
  }
  for (const e of JSON.parse(read("data/wa/events.json")).events)
    assert(sources.some((s) => s.url === e.url));
  for (const p of JSON.parse(read("data/wa/places.json"))) {
    assert.equal(p.route.length, p.days);
    for (const u of p.sources) assert(sources.some((s) => s.url === u));
  }
});
