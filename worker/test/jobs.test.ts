import fixture from "./fixtures/adzuna-au.json";
import { env } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import { createApp, type AppEnv } from "../src/index";
import { assess, parseAd } from "../src/job-parser";
import { retagBatch, syncJobs } from "../src/jobs";

// Entirely invented Adzuna-format data. Never pass through to the network.
const sample = {
  id: "fiction1",
  title: "Farm Hand",
  company: { display_name: "Example Orchard" },
  location: {
    display_name: "Exampleville, WA 6250",
    area: ["Australia", "Western Australia", "Exampleville"],
  },
  description: "Synthetic example picking imaginary fruit. Call +61 (0) 412 345 678.",
  salary_min: 50000,
  created: "2026-10-01T02:00:00Z",
  latitude: -33,
  longitude: 116,
  redirect_url: "https://www.adzuna.com.au/land/ad/fiction1",
};
const bindings = {
  ...env,
  TURNSTILE_SECRET_KEY: "fixture",
  RATE_LIMIT_HMAC_KEY: "fixture",
  ADZUNA_APP_ID: "fixture",
  ADZUNA_APP_KEY: "fixture",
  JOBS_SYNC_TOKEN: "fixture",
} as AppEnv;
const start = Date.parse("2026-10-02T00:00:00Z");
function mock(days: number, results: unknown[] = [sample]) {
  return {
    now: () => new Date(start + days * 86400000),
    jobsFetch: vi.fn(async (_request: RequestInfo | URL) => Response.json({ results })),
  };
}
const db = env.DB;
beforeEach(async () => {
  await db.batch(["job_source_ids", "jobs", "job_sync_debug", "job_sync_runs"].map((t) => db.prepare("DELETE FROM " + t)));
});
const row = () => db.prepare("SELECT status,first_seen,last_seen FROM jobs").first();
it("strips contact details, validates links and limits excerpts", () => {
  expect(parseAd(sample)).toMatchObject({
    snippet: "",
    state: "WA",
    postcode: "6250",
    eligibility: "eligible",
  });
  expect(parseAd({ ...sample, description: "email foo@example.invalid" })?.snippet).toBe("");
  expect(parseAd({ ...sample, description: "demo ".repeat(500) })?.snippet.length).toBe(180);
  expect(parseAd({ ...sample, redirect_url: "https://adzuna.com.au.invalid" })).toBeNull();
});
it("uses the 417 regional table and all three tourism lists conservatively", () => {
  for (const [state, code] of [
    ["WA", "6161"],
    ["WA", "6701"],
    ["QLD", "4406"],
  ] as const)
    expect(assess(state, code, true, "hospitality", "Chef")[0]).toBe("eligible");
  expect(assess("WA", "6000", true, "farm", "Farm Hand")[0]).toBe("not");
  expect(assess("WA", "", true, "farm", "Farm Hand")[0]).toBe("maybe");
  expect(assess("SA", "5000", true, "factory", "Operator")[0]).toBe("unknown");
  expect(
    parseAd({ ...sample, location: { display_name: "South West Region, WA 6250", area: [] } })?.eligibility,
  ).toBe("maybe");
});
it("merges recent reposts, remembers earlier IDs and separates late reposts", async () => {
  const repost = { ...sample, id: "fiction2", title: "FARM-hand" };
  await syncJobs(bindings, "cron", mock(0, [sample, repost]));
  await syncJobs(bindings, "cron", mock(2, [{ ...sample, title: "New farm hand" }]));
  expect((await db.prepare("SELECT title FROM jobs").all()).results).toEqual([{ title: "New farm hand" }]);
  await syncJobs(bindings, "cron", mock(17, [{ ...sample, id: "late", title: "New farm hand" }]));
  expect((await db.prepare("SELECT id FROM jobs").all()).results).toHaveLength(2);
});
it("ages listings independently of provider failures and serves active filtered jobs", async () => {
  const deps = mock(0);
  const app = createApp(deps);
  await syncJobs(bindings, "cron", deps);
  expect(deps.jobsFetch).toHaveBeenCalledTimes(2);
  expect(new Request(deps.jobsFetch.mock.calls[0]![0]).url).toContain("where=Western+Australia");
  const api = async (q = "") =>
    (
      await app.fetch(new Request("https://test.invalid/api/jobs?" + q), bindings, createExecutionContext())
    ).json<{ jobs: unknown[]; lastSuccess: string }>();
  expect((await api("state=wa&keyword=orchard&page=1")).jobs).toHaveLength(1);
  expect((await api("state=NSW")).jobs).toHaveLength(0);
  const failed = mock(13, []);
  failed.jobsFetch
    .mockResolvedValueOnce(Response.json({ results: [] }))
    .mockResolvedValueOnce(new Response("", { status: 429 }));
  expect((await syncJobs(bindings, "cron", failed)).status).toBe("failed");
  expect((await api()).lastSuccess).toBe(deps.now().toISOString());
  expect((await row())?.status).toBe("active");
  await syncJobs(bindings, "cron", mock(14, []));
  expect((await row())?.status).toBe("pending");
  expect((await api()).jobs).toHaveLength(0);
  await syncJobs(bindings, "cron", mock(30, []));
  expect((await row())?.status).toBe("hidden");
  await syncJobs(bindings, "cron", mock(31));
  expect((await row())?.status).toBe("active");
});
it("counts a missing-credentials skip as the daily automatic attempt", async () => {
  const deps = mock(0);
  expect(await syncJobs({ ...bindings, ADZUNA_APP_KEY: "" }, "cron", deps)).toMatchObject({
    status: "skipped",
  });
  expect(await syncJobs(bindings, "cron", deps)).toMatchObject({ reason: "already_attempted" });
  expect(deps.jobsFetch).not.toHaveBeenCalled();
});
it("fails closed on unauthorized requests and shares reservations", async () => {
  const deps = mock(0);
  const post = (token: string) =>
    createApp(deps).fetch(
      new Request("https://test.invalid/api/jobs/sync", {
        method: "POST",
        headers: { Origin: "https://www.aussiewhvcompass.com", Authorization: token },
      }),
      bindings,
      createExecutionContext(),
    );
  expect((await post("")).status).toBe(401);
  expect(deps.jobsFetch).not.toHaveBeenCalled();
  expect(
    (await Promise.all([post("Bearer fixture"), post("Bearer fixture")])).map((r) => r.status).sort(),
  ).toEqual([200, 429]);
  expect(deps.jobsFetch).toHaveBeenCalledTimes(1);
  expect(await syncJobs(bindings, "cron", mock(0.1))).toMatchObject({ reserved: 1 });
  expect(await syncJobs(bindings, "cron", mock(0.2))).toMatchObject({ status: "skipped" });
  await db
    .prepare(
      "INSERT INTO job_sync_runs(started_at,trigger_type,status,reserved) VALUES('2025','cron','failed',22)",
    )
    .run();
  expect(await syncJobs(bindings, "cron", mock(1))).toMatchObject({ status: "skipped" });
});
it("limits a four-query cron to the trial balance and rejects oversized data", async () => {
  const deps = mock(0);
  const limited = { ...bindings, JOBS_TRIAL_LIMIT: "3", JOBS_DAILY_CALLS: "4" };
  expect(await syncJobs(limited, "cron", deps)).toMatchObject({ reserved: 3, status: "success" });
  expect(deps.jobsFetch).toHaveBeenCalledTimes(3);
  expect(await syncJobs(limited, "cron", mock(1))).toMatchObject({ status: "skipped" });
  const oversized = mock(2, [{ ...sample, description: "x".repeat(524289) }]);
  expect(await syncJobs(bindings, "cron", oversized)).toMatchObject({ status: "failed" });
});
it("expires at exactly fourteen days and validates public filters", async () => {
  await syncJobs(bindings, "cron", mock(0));
  const stored = await db
    .prepare("SELECT category,eligibility FROM jobs")
    .first<{ category: string; eligibility: string }>();
  const app = createApp(mock(1));
  const get = (query: string) =>
    app.fetch(
      new Request("https://test.invalid/api/jobs?" + query, {
        headers: { Origin: "https://www.aussiewhvcompass.com" },
      }),
      bindings,
      createExecutionContext(),
    );
  const response = await get(new URLSearchParams(stored!).toString());
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://www.aussiewhvcompass.com");
  expect((await response.json<{ jobs: unknown[] }>()).jobs).toHaveLength(1);
  expect((await get("page=0")).status).toBe(400);
  expect((await (await get("category=other")).json<{ jobs: unknown[] }>()).jobs).toHaveLength(0);
  await syncJobs(bindings, "cron", mock(14, []));
  expect((await row())?.status).toBe("pending");
});

it("screens contacts before persistence or fingerprinting", () => {
  for (const contact of [
    "name@example.invalid",
    "name [at] example (dot) invalid",
    "0412-345-678",
    "0412–345•678",
    "0412&#8206;345&#8206;678",
    "0412\u2060345\ufe0f678",
    "+61 (0) 412 345 678",
    "name＠example.invalid",
  ]) {
    expect(parseAd({ ...sample, title: "Farm Hand " + contact })).toBeNull();
    expect(parseAd({ ...sample, location: { display_name: contact } })).toBeNull();
    expect(parseAd({ ...sample, company: { display_name: contact }, description: contact })).toMatchObject({
      company: "",
      snippet: "",
      fingerprint: "id:fiction1",
    });
    expect(
      parseAd({
        ...sample,
        redirect_url: sample.redirect_url + "?to=" + encodeURIComponent(encodeURIComponent(contact)),
      }),
    ).toBeNull();
  }
});

it("requires consistent, local evidence before using state-wide rules or fingerprints", () => {
  for (const location of [
    { display_name: "Central Coast, NSW 2250" },
    { display_name: "Exampleville, SA 6000" },
    { display_name: "Exampleville SA 6000", area: ["Western Australia"] },
    { display_name: "Exampleville South Australia 6000", area: ["WA"] },
    { display_name: "Exampleville, SA 5000", area: ["Western Australia"] },
    { display_name: "Exampleville, WA 6250", postcode: "6000" },
    { display_name: "WA 6250" },
    { display_name: "Exampleville, QLD 2899" },
  ])
    expect(parseAd({ ...sample, location })).toMatchObject({
      eligibility: "maybe",
      fingerprint: "id:fiction1",
    });
  expect(parseAd({ ...sample, location: { display_name: "Kingston, Norfolk Island 2899" } })).toMatchObject({
    state: "NORFOLK",
    eligibility: "eligible",
  });
});

it("keeps separate postcode and insufficient-location vacancies distinct", async () => {
  const results = ["6250", "6251", "", ""].map((postcode, i) => ({
    ...sample,
    id: String(i),
    location: { display_name: "Exampleville, WA", postcode },
  }));
  await syncJobs(bindings, "cron", mock(0, results));
  expect((await db.prepare("SELECT id FROM jobs").all()).results).toHaveLength(4);
});

it("ignores rotating search categories and resolves conflicting duplicates in either order", async () => {
  for (const day of [0, 1]) {
    const deps = mock(day);
    await syncJobs(bindings, "cron", deps);
    const queries = deps.jobsFetch.mock.calls.map(([input]) =>
      new URL(new Request(input).url).searchParams.get("what_or"),
    );
    expect(new Set(queries).size).toBe(2);
    expect((await db.prepare("SELECT category,eligibility FROM jobs").all()).results).toEqual([
      { category: "farm", eligibility: "eligible" },
    ]);
  }
  const ambiguous = { ...sample, title: "Farm Hand / Chef" };
  for (const day of [2, 3]) {
    const deps = mock(day);
    for (const item of day === 2 ? [sample, ambiguous] : [ambiguous, sample])
      deps.jobsFetch.mockResolvedValueOnce(Response.json({ results: [item] }));
    await syncJobs(bindings, "cron", deps);
    expect((await db.prepare("SELECT category,eligibility FROM jobs").all()).results).toEqual([
      { category: "farm", eligibility: "eligible" },
    ]);
  }
});

it("skips broken items but rolls back the entire refresh on a broken page", async () => {
  expect(
    await syncJobs(bindings, "cron", mock(0, [null, { id: {} }, sample, { ...sample, redirect_url: {} }])),
  ).toMatchObject({ status: "success" });
  const original = await row();
  for (const [i, body] of [{ results: [null, {}] }, { results: {} }, null].entries()) {
    const deps = mock(i + 1);
    deps.jobsFetch
      .mockResolvedValueOnce(Response.json({ results: [sample] }))
      .mockResolvedValueOnce(Response.json(body));
    expect(await syncJobs(bindings, "cron", deps)).toMatchObject({ status: "failed" });
    expect(await row()).toEqual(original);
  }
});

it("expires after trial exhaustion without requests or deleting records", async () => {
  const limited = { ...bindings, JOBS_TRIAL_LIMIT: "2" };
  await syncJobs(limited, "cron", mock(0));
  for (const [day, status] of [
    [13, "active"],
    [14, "pending"],
    [30, "hidden"],
  ] as const) {
    const deps = mock(day);
    expect(await syncJobs(limited, "cron", deps)).toMatchObject({ status: "skipped" });
    expect(deps.jobsFetch).not.toHaveBeenCalled();
    expect(await row()).toMatchObject({ status, last_seen: new Date(start).toISOString() });
  }
});

it("ages only stale rows during outages", async () => {
  await syncJobs(bindings, "cron", mock(0));
  await syncJobs(bindings, "cron", mock(12, [{ ...sample, id: "fresh", title: "Chef" }]));
  await syncJobs(bindings, "cron", mock(14, [null]));
  expect((await db.prepare("SELECT status FROM jobs ORDER BY id").all()).results).toEqual([
    { status: "pending" },
    { status: "active" },
  ]);
});

it("paginates by posted date then descending id, including an exact full last page", async () => {
  for (let i = 0; i < 6; i++) {
    await syncJobs(
      bindings,
      "manual",
      mock(
        i,
        Array.from({ length: 4 }, (_, j) => ({
          ...sample,
          id: String(i * 4 + j),
          title: "Farm Hand " + (i * 4 + j),
          created: i === 0 ? "2026-10-02T00:00:00Z" : sample.created,
        })),
      ),
    );
  }
  const ordered = [4, 3, 2, 1, ...Array.from({ length: 20 }, (_, i) => 24 - i)];
  for (const page of [1, 2, 3]) {
    const response = await createApp(mock(6)).fetch(
      new Request("https://test.invalid/api/jobs?page=" + page),
      bindings,
      createExecutionContext(),
    );
    const data = await response.json<{ jobs: { id: number }[] }>();
    expect(data).toMatchObject({ page, hasMore: page === 1 });
    expect(data.jobs.map((job) => job.id)).toEqual(ordered.slice((page - 1) * 12, page * 12));
  }
});

it("resolves matching fingerprints and historical aliases independently of search order", async () => {
  const repost = { ...sample, id: "other", title: "FARM-hand" };
  for (const day of [0, 1]) {
    const deps = mock(day);
    for (const item of day === 0 ? [sample, repost] : [repost, sample])
      deps.jobsFetch.mockResolvedValueOnce(Response.json({ results: [item] }));
    await syncJobs(bindings, "cron", deps);
    expect((await db.prepare("SELECT source_id,eligibility FROM jobs").all()).results).toEqual([
      { source_id: "other", eligibility: "maybe" },
    ]);
    expect((await db.prepare("SELECT * FROM job_source_ids").all()).results).toHaveLength(2);
  }
});

it("rejects contacts in redirect paths, keys, values and fragments after bounded decoding", () => {
  const base = "https://www.adzuna.com.au/land/ad/123";

  for (const suffix of [
    "/person%40example.invalid",
    "#person%2540example.invalid",
    "/person%252540example.invalid",
    "#person%25252540example.invalid",
    "/0412%2520345%2520678",
    "#0412345678",
    "?timestamp=0412345678",
    "?utm_campaign=person%2540example.invalid",
    "?person%2540example.invalid=x",
    "?phone=1700000000",
    "/%ff",
    "#%ff",
  ])
    expect(parseAd({ ...sample, redirect_url: base + suffix }), suffix).toBeNull();
});

it("keeps numeric redirect IDs and tracking data through sync and the public API", async () => {
  const redirect_url =
    "https://www.adzuna.com.au/land/ad/5123456789?utm_source=partner&utm_campaign=1234567890&timestamp=1700000000#apply";
  const deps = mock(0, [
    { ...sample, redirect_url },
    { ...sample, id: "unsafe", redirect_url: sample.redirect_url + "#person%2540example.invalid" },
  ]);
  expect(await syncJobs(bindings, "cron", deps)).toMatchObject({ status: "success" });
  expect((await db.prepare("SELECT redirect_url FROM jobs").all()).results).toEqual([
    { redirect_url: redirect_url.replace("utm_source=partner&", "") },
  ]);
  await db.prepare("UPDATE jobs SET redirect_url=?").bind(redirect_url).run();
  const response = await createApp(deps).fetch(
    new Request("https://test.invalid/api/jobs"),
    bindings,
    createExecutionContext(),
  );
  expect(await response.json()).toMatchObject({ jobs: [{ redirect_url: redirect_url.replace("utm_source=partner&", "") }] });
});

it("avoids definitive assessments and fingerprint merges for approximate locations", () => {
  for (const display_name of [
    "Near Bunbury, WA 6230",
    "Various locations, WA 6250",
    "Multiple farms, WA 6250",
    "Surrounding Bunbury, WA 6230",
    "Around Bunbury, WA 6230",
    "Within 20 km of Perth, WA 6000",
    "Bunbury, nearby towns, WA 6230",
    "Bunbury / Perth, WA 6230",
  ])
    expect(parseAd({ ...sample, location: { display_name } }), display_name).toMatchObject({
      eligibility: "maybe",
      fingerprint: "id:fiction1",
    });
});

it("recognises explicit cross-state entries without applying unrelated statewide rules", () => {
  for (const [display_name, title] of [
    ["Somewhere, WA 0872", "Chef"],
    ["Somewhere, WA 0872", "Farm Hand"],
    ["Somewhere, WA 6798", "Chef"],
    ["Somewhere, WA 6799", "Farm Hand"],
    ["Hall, NSW 2618", "Farm Hand"],
    ["Hall, ACT 2618", "Farm Hand"],
    ["Kingston, Norfolk Island 2899", "Chef"],
    ["Kingston, NSW 2899", "Chef"],
  ] as const)
    expect(parseAd({ ...sample, title, location: { display_name } }), display_name).toMatchObject({
      eligibility: "eligible",
    });
  expect(assess("SA", "2618", true, "farm", "Farm Hand")[0]).toBe("maybe");
  expect(assess("WA", "6000", true, "hospitality", "Chef")[0]).toBe("not");
});

it("marks contradictory versions and historical aliases maybe in either order", async () => {
  const negative = { ...sample, location: { display_name: "Perth, WA 6000" } };
  const alias = { ...sample, id: "alias" };
  await syncJobs(bindings, "cron", mock(0, [sample, alias]));
  for (const [i, items] of [
    [sample, negative],
    [negative, sample],
    [alias, negative],
    [negative, alias],
  ].entries()) {
    expect(await syncJobs(bindings, "cron", mock(i + 1, items))).toMatchObject({ status: "success" });
    expect((await db.prepare("SELECT eligibility,reason FROM jobs").all()).results).toEqual([
      { eligibility: "maybe", reason: expect.stringContaining("不一致") },
    ]);
  }
  await syncJobs(bindings, "cron", mock(5, [negative]));
  expect(await db.prepare("SELECT eligibility FROM jobs").first()).toEqual({ eligibility: "not" });
});

const lastRun = () =>
  db.prepare("SELECT status,json_extract(reason,'$.reason') AS reason,reserved FROM job_sync_runs ORDER BY id DESC LIMIT 1").first();

it.each([301, 302, 307, 308, 401, 429, 500])("stops at HTTP %i and charges the attempt", async (status) => {
  const jobsFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    expect(request.redirect).toBe("manual");
    return new Response('{"results":[]}', { status, headers: { Location: "https://other.invalid/" } });
  });
  const result = await syncJobs(bindings, "cron", { now: mock(0).now, jobsFetch });
  expect(jobsFetch).toHaveBeenCalledTimes(1);
  expect(result).toEqual({ status: "failed", reason: `http_${status}`, reserved: 1 });
  expect(await lastRun()).toEqual(result);
});

it.each([0, 1])("refunds unissued slots on construction failure after %i calls", async (sent) => {
  const deps = mock(0);
  const limited = { ...bindings, JOBS_TRIAL_LIMIT: "3", JOBS_DAILY_CALLS: "3" };
  // Reproduce the unsupported option in the Workers constructor, before fetch.
  vi.stubGlobal("Request", new Proxy(Request, {
    construct(target, [input, init]) {
      if (String(input).startsWith("https://api.adzuna.com/") && deps.jobsFetch.mock.calls.length === sent)
        return new target(input, { ...init, redirect: "error" });
      return new target(input, init);
    },
  }));
  try {
    expect(await syncJobs(limited, "cron", deps)).toEqual({
      status: "failed", reason: "request_construction_failed", reserved: sent,
    });
  } finally {
    vi.unstubAllGlobals();
  }
  expect(deps.jobsFetch).toHaveBeenCalledTimes(sent);
  expect(await lastRun()).toMatchObject({ reserved: sent, reason: "request_construction_failed" });
  expect(await syncJobs(limited, "cron", mock(1))).toEqual({ status: "success", reserved: 3 - sent });
});

it("charges ambiguous fetch failures without recording the credential-bearing error", async () => {
  const deps = mock(0);
  deps.jobsFetch.mockImplementationOnce(async (input) => {
    throw new TypeError("timeout " + new Request(input).url);
  });
  const result = await syncJobs(bindings, "manual", deps);
  expect(result).toEqual({ status: "failed", reason: "fetch_failed", reserved: 1 });
  expect(await lastRun()).toEqual(result);
  expect(await syncJobs({ ...bindings, JOBS_TRIAL_LIMIT: "1" }, "manual", mock(1))).toMatchObject({
    status: "skipped",
  });
});

it.each([
  ["invalid_response", "app_id=fixture&app_key=fixture"],
  ["unusable_ads", '{"results":[{}]}'],
])("charges the call on %s", async (reason, body) => {
  const deps = mock(0);
  deps.jobsFetch.mockResolvedValueOnce(new Response(body));
  expect(await syncJobs(bindings, "manual", deps)).toEqual({ status: "failed", reason, reserved: 1 });
  expect(await lastRun()).toEqual({ status: "failed", reason, reserved: 1 });
});

it("keeps both calls charged if D1 rejects the listing batch", async () => {
  await db.prepare(`CREATE TRIGGER reject_listing BEFORE INSERT ON jobs
    BEGIN SELECT RAISE(ABORT, 'synthetic write failure'); END`).run();
  try {
    const result = await syncJobs(bindings, "cron", mock(0));
    expect(result).toEqual({ status: "failed", reason: "d1_write_failed", reserved: 2 });
    expect(await lastRun()).toEqual(result);
    expect(await row()).toBeNull();
  } finally {
    await db.prepare("DROP TRIGGER reject_listing").run();
  }
});

const syntheticAd = {
  ...sample,
  id: "4123456789",
  category: { label: "Farming Jobs", tag: "farming-jobs" },
  location: { display_name: "Exampleville, Western Australia", area: ["Australia", "Western Australia", "Exampleville"] },
  salary_max: 62000,
  description: "Pick fictional fruit in a synthetic orchard near Exampleville.",
  redirect_url: "https://www.adzuna.com.au/land/ad/4123456789?se=demo_9876543210%3D&utm_medium=api&utm_source=12345678&v=abc1234567890&w=123456789&t=1234567890",
};

it("preserves official tracking tokens and upgrades only trusted HTTP links", () => {
  expect(parseAd(syntheticAd)).toMatchObject({
    source_id: syntheticAd.id, redirect_url: syntheticAd.redirect_url.replace("&utm_source=12345678", ""), state: "WA",
    salary: "AU$50000 – 62000", lat: -33, lng: 116,
  });
  for (const host of ["www.adzuna.co.uk", "adzuna.ca", "www.adzuna.com.au"]) {
    const redirect_url = syntheticAd.redirect_url.replace("www.adzuna.com.au", host);
    expect(parseAd({ ...syntheticAd, redirect_url: redirect_url.replace("https:", "http:") })?.redirect_url)
      .toBe(redirect_url.replace("&utm_source=12345678", ""));
  }
  for (const host of ["adzuna.com.au.evil.example", "fakeadzuna.com", "user@adzuna.com.au", "adzuna.com:8080"]) {
    expect(parseAd({ ...syntheticAd, redirect_url: "http://" + host + "/land/ad/123" })).toBeNull();
  }
  for (const suffix of ["&app_key=secret", "&APP%255fKEY=secret", "&se=app_key%3Dsecret",
    "&w=person%40example.invalid", "&other=0412345678", "#0412345678"]) {
    expect(parseAd({ ...syntheticAd, redirect_url: syntheticAd.redirect_url + suffix })).toBeNull();
  }
});

it("records rejection totals and a single masked first response even on total rejection", async () => {
  const invalid = {
    ...syntheticAd, title: "person@example.invalid", privateField: "privateValue",
    redirect_url: syntheticAd.redirect_url + "&app_key=secret&privateName=privateValue",
  };
  const deps = mock(0);
  deps.jobsFetch.mockResolvedValueOnce(Response.json({
    count: 4, results: [invalid, null, {}, { ...sample, redirect_url: "https://example.invalid" }],
  }));
  expect(await syncJobs(bindings, "cron", deps)).toMatchObject({ reason: "unusable_ads", reserved: 1 });
  const debug = () => db.prepare("SELECT response_shape FROM job_sync_debug").all<{response_shape: string}>();
  const first = await debug();
  expect(first.results).toHaveLength(1);
  const raw = first.results[0]!.response_shape;
  expect(JSON.parse(raw)).toMatchObject({
    fields: { count: "number", results: [{
      id: "string", location: { area: ["string"] }, category: { label: "string" }, latitude: "number",
    }] },
    redirect: { host: "www.adzuna.com.au", path: "/land/ad/:digits",
      query: ["se", "utm_medium", "utm_source", "v", "w", "t", "other"] },
  });
  expect(raw).not.toMatch(/private|secret|app_key|example|demo|@|\d/i);
  expect(await syncJobs(bindings, "manual", mock(1, [syntheticAd, { ...sample, title: "" }]))).toMatchObject({
    status: "success",
  });
  expect((await debug()).results).toEqual(first.results);
  const runs = await db.prepare("SELECT rejection_counts FROM job_sync_runs ORDER BY id").all<{rejection_counts: string}>();
  expect(runs.results.map(r => JSON.parse(r.rejection_counts))).toEqual([
    { title_contact: 1, invalid_id: 2, untrusted_host: 1 }, { missing_title: 1 },
  ]);
  const response = await createApp().fetch(new Request("https://api.example/api/jobs"), bindings, createExecutionContext());
  const page = await response.text();
  expect(page).toContain(syntheticAd.redirect_url.replace("&utm_source=12345678", ""));
  expect(page).not.toContain(syntheticAd.description);
  expect(page).not.toMatch(/response_shape|:digits|rejection_counts|title_contact/);
});

it("captures only structure when the first response is an HTTP error", async () => {
  const deps = mock(0);
  deps.jobsFetch.mockResolvedValueOnce(Response.json({ error: "private", count: 0 }, { status: 403 }));
  expect(await syncJobs(bindings, "manual", deps)).toMatchObject({ reason: "http_403" });
  const raw = await db.prepare("SELECT response_shape FROM job_sync_debug").first<string>("response_shape");
  expect(JSON.parse(raw!)).toEqual({ fields: { other: true, count: "number" }, redirect: null });
});

const details = fixture.results[0]!;
it("uses area evidence without guessing a postcode from a suburb or coordinates", () => {
  expect(parseAd(details)).toMatchObject({
    state: "WA", postcode: "", lat: -32.123, lng: 116.456,
    eligibility: "maybe", reason: expect.stringContaining("地名與座標"),
    redirect_url: "https://www.adzuna.com.au/details/0412000000?utm_medium=api",
  });
  const area = ["Australia", "WA", "Fiction Range Area", "Pearlet"];
  expect(parseAd({ ...details, latitude: NaN, location: { area } })).toMatchObject({
    state: "WA", location: "Pearlet", reason: expect.stringContaining("有效座標"),
  });
  expect(parseAd({ ...details, location: { ...details.location, area: [...area, "6250"] } }))
    .toMatchObject({ state: "WA", postcode: "6250", eligibility: "eligible" });
  expect(parseAd({ ...details, title: "Call " + details.id })).toBeNull();
  expect(parseAd({ ...details, redirect_url: details.redirect_url.replace("details", "phone") })).toBeNull();
  expect(parseAd({ ...details, redirect_url: details.redirect_url + "&%75TM_source=again&se=a%20b~#apply" })
    ?.redirect_url).toBe("https://www.adzuna.com.au/details/0412000000?utm_medium=api&se=a%20b~#apply");
});

it("ingests four full pages in one run and retains only excerpts and sanitized links", async () => {
  const deps = mock(0);
  for (let page = 0; page < 4; page++) {
    const results = Array.from({ length: 50 }, (_, index) => {
      const id = String(8000000000 + page * 50 + index);
      return { ...details, id, redirect_url: details.redirect_url.replace(details.id, id),
        description: "Imaginary pears. ".repeat(100) };
    });
    deps.jobsFetch.mockResolvedValueOnce(Response.json({ ...fixture, count: 50, results }));
  }
  expect(await syncJobs({ ...bindings, JOBS_DAILY_CALLS: "4" }, "cron", deps))
    .toEqual({ status: "success", reserved: 4 });
  const searches = deps.jobsFetch.mock.calls.map(([request]) => new URL(new Request(request).url).searchParams);
  expect(searches.map(q => q.get("where"))).toEqual(["Western Australia", null, null, null]);
  expect(new Set(searches.map(q => q.get("what_or"))).size).toBe(4);
  for (const query of searches) {
    expect(query.get("results_per_page")).toBe("50");
    expect(query.get("sort_by")).toBe("date");
  }
  expect(await db.prepare(`SELECT count(*) AS n,max(length(snippet)) AS len,
    max(instr(redirect_url,'utm_source')) AS leak FROM jobs JOIN job_source_ids ON job_id=jobs.id`).first())
    .toEqual({ n: 200, len: 180, leak: 0 });
});

async function failureDetail() {
  const raw = await db.prepare("SELECT reason FROM job_sync_runs ORDER BY id DESC LIMIT 1").first<string>("reason");
  return JSON.parse(raw!);
}

it.each(["TimeoutError", "AbortError", "TypeError"])("records %s and uses a 15 second deadline", async name => {
  const timer = vi.spyOn(AbortSignal, "timeout");
  const deps = mock(0);
  deps.jobsFetch.mockRejectedValueOnce(new DOMException("fixture private message", name));
  try {
    await syncJobs(bindings, "manual", deps);
    expect(timer).toHaveBeenCalledWith(15000);
    expect(await failureDetail()).toEqual({
      reason: "fetch_failed", errorName: name, elapsedMs: expect.any(Number), status: null, contentType: null,
    });
  } finally {
    timer.mockRestore();
  }
});

it("redacts non-JSON failures before truncation even after initial debug capture", async () => {
  const id = "private/id";
  const key = "private+key &more";
  const deps = mock(1);
  await syncJobs(bindings, "manual", mock(0));
  deps.jobsFetch.mockImplementationOnce(async input => new Response(
    `gateway ${new Request(input).url} ${id} ${key} ${encodeURIComponent(encodeURIComponent(id))} ` +
    `${new URLSearchParams({ x: key })} test@example.org 0412 345 678 ` + "a".repeat(220),
    { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
  ));
  const result = await syncJobs({ ...bindings, ADZUNA_APP_ID: id, ADZUNA_APP_KEY: key }, "manual", deps);
  expect(result).toEqual({ status: "failed", reason: "http_503", reserved: 1 });
  const detail = await failureDetail();
  expect(detail).toMatchObject({ reason: "http_503", status: 503, contentType: "text/html; charset=utf-8" });
  const publicJobs = await createApp(deps).fetch(
    new Request("https://test.invalid/api/jobs"), bindings, createExecutionContext(),
  );
  expect(publicJobs.status).toBe(200);
  expect(await publicJobs.text()).not.toMatch(/gateway|http_503|elapsedMs/);
  expect(detail.excerpt).toHaveLength(200);
  expect(detail.excerpt).toMatch(/^gateway .*aaa$/);
  expect(JSON.stringify(detail)).not.toMatch(/private|adzuna|example|0412|more|what_or/i);
});

it("masks a credential straddling character 200 and omits valid JSON bodies", async () => {
  const deps = mock(0);
  deps.jobsFetch.mockResolvedValueOnce(new Response("x".repeat(196) + "fixture"));
  await syncJobs(bindings, "manual", deps);
  expect((await failureDetail()).excerpt).toBe("x".repeat(196) + "[red");
  deps.jobsFetch.mockResolvedValueOnce(Response.json({ error: "private" }, { status: 403 }));
  await syncJobs(bindings, "manual", { ...deps, now: mock(0.1).now });
  expect(await failureDetail()).not.toHaveProperty("excerpt");
});

it("allows only one extra manual call after four, subject to cooldown and the 24-call cap", async () => {
  const temporary = { ...bindings, JOBS_DAILY_CALLS: "5" };
  await db.prepare("INSERT INTO job_sync_runs(started_at,trigger_type,status,reserved) VALUES('2025','cron','success',19)").run();
  expect(await syncJobs(temporary, "cron", mock(0))).toEqual({ status: "success", reserved: 4 });
  expect(await syncJobs(temporary, "manual", mock(0))).toMatchObject({ status: "skipped" });
  const deps = mock(0.1);
  await Promise.all([syncJobs(temporary, "manual", deps), syncJobs(temporary, "manual", deps)]);
  expect(deps.jobsFetch).toHaveBeenCalledTimes(1);
  expect(await syncJobs(temporary, "manual", mock(1))).toMatchObject({ status: "skipped" });
});

it("keeps the configured fifth slot manual-only and rejects settings above eight", async () => {
  const temporary = { ...bindings, JOBS_DAILY_CALLS: "5" };
  await syncJobs(temporary, "manual", mock(0));
  expect(await syncJobs(temporary, "cron", mock(0.1))).toMatchObject({ reserved: 3 });
  expect(await syncJobs(temporary, "manual", mock(0.2))).toMatchObject({ reserved: 1 });
  expect(await syncJobs(temporary, "manual", mock(0.3))).toMatchObject({ status: "skipped" });
  expect(await syncJobs({ ...bindings, JOBS_DAILY_CALLS: "9" }, "manual", mock(1))).toMatchObject({ reason: "disabled" });
});

it("cleans contractions and entities before contact screening and excerpting", () => {
  const description =
    "We' re &quot;ready&quot; , don&#39; t stop . A&amp;B&nbsp;it&apos;s &#x41; &#66; " + "xyz ".repeat(40);
  expect(parseAd({ ...sample, description })?.snippet).toContain(`We're "ready", don't stop. A&B it's A B`);
  expect(parseAd({ ...sample, description: description + "foo&#x40;example.invalid" })?.snippet).toBe("");
});

it("requires local evidence and discloses inference even for negative results", () => {
  const ad = (display_name: string, latitude = NaN, longitude = NaN) =>
    parseAd({ ...sample, location: { display_name }, latitude, longitude });
  expect(ad("Broomehill, WA")).toMatchObject({
    postcode: "6318",
    eligibility: "eligible",
    reason: expect.stringContaining("依地點推估郵遞區號 6318"),
  });
  expect(ad("Fictionville, WA", -33.843, 117.6401)?.postcode).toBe("6318");
  for (const job of [
    ad("Unknown, WA", -33.843, 117.64),
    ad("Peel, WA", -33.843, 117.64),
    ad("Great Southern, WA", -33.843, 117.64),
    ad("Broomehill, Kings Park, WA", -33.843, 117.64),
    ad("Near Broomehill, WA", -33.843, 117.64),
    ad("Glenroy, NSW", -35.877, 148.164),
    ad("Perth, WA"),
    ad("Perth, WA", -31.951, 115.86),
    ad("Unknown, WA", -20, 110),
    ad("South West Region, WA", -33.843, 117.64),
  ])
    expect(job).toMatchObject({ postcode: "", eligibility: "maybe" });
  expect(parseAd({ ...sample, location: { area: ["WA", "Kings Park, Broomehill"] } }))
    .toMatchObject({ postcode: "", eligibility: "maybe" });
  expect(ad("Kings Park, WA")).toMatchObject({ eligibility: "not", reason: expect.stringContaining("推估") });
});

it("classifies hands-on jobs and rejects senior or unsupported roles", () => {
  for (const [title, expected] of Object.entries({
    "Fruit Picker": "farm",
    "Meat Process Worker": "meat",
    "Warehouse Assistant": "factory",
    "Kitchen Hand": "hospitality",
    "Hotel Housekeeper": "cleaning",
    "Trade Assistant": "construction",
  }))
    expect(parseAd({ ...sample, title })?.category).toBe(expected);
  for (const title of ["Farm", "Warehouse", "Farm Economist", "Warehouse Risk Modeller"])
    expect(parseAd({ ...sample, title })).toBeNull();
  for (const category of [{ tag: "construction-jobs" }, { label: "Construction Jobs" }])
    expect(parseAd({ ...sample, title: "Labourer", category })?.category).toBe("construction");
  for (const title of [
    "Business Development Manager",
    "Farm Sales Officer",
    "Farm Agronomist",
    "Farm Underwriter",
    "Warehouse Buyer",
    "Warehouse IT Support",
    "Warehouse IT Assistant",
    "Farm Accounts Assistant",
    "Warehouse Helpdesk Assistant",
    "Farm Procurement Assistant",
    "Warehouse Systems Technician",
    "Farm Specialist",
    "Warehouse Team Lead",
    "Construction Engineer",
  ]) {
    const reject = vi.fn();
    expect(parseAd({ ...sample, title }, reject)).toBeNull();
    expect(reject).toHaveBeenCalledWith("irrelevant_role");
  }
  expect(assess("WA", "6250", true, "cleaning", "Hotel Cleaner")[0]).toBe("not");
  expect(assess("WA", "6250", true, "construction", "Construction Labourer")[0]).toBe("eligible");
  expect(assess("WA", "6250", true, "meat", "Abattoir Worker")[0]).toBe("eligible");
});

it("retags across pages without fetching, renewing, deleting, or shrinking existing excerpts", async () => {
  await syncJobs(bindings, "manual", mock(0));
  await db
    .prepare(
      `UPDATE jobs SET location='Broomehill, WA', postcode='', category='harvest',
    snippet='We'' re hiring .', status='pending'`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO jobs(source,source_id,fingerprint,title,company,location,state,postcode,category,
    salary,snippet,redirect_url,first_seen,last_seen,status,eligibility,reason,list_date)
    SELECT source,key,fingerprint,CASE WHEN key=1 THEN 'Farm Manager' ELSE 'Unrelated' END,
    company,location,state,postcode,category,salary,snippet,redirect_url,first_seen,last_seen,
    CASE WHEN key=0 THEN 'hidden' ELSE 'active' END,eligibility,reason,list_date FROM jobs,json_each(?)`,
    )
    .bind(JSON.stringify(Array(86).fill(0)))
    .run();
  const deps = mock(1);
  const post = (token = "Bearer fixture", origin = "https://www.aussiewhvcompass.com") =>
    createApp(deps).fetch(
      new Request("https://test.invalid/api/jobs/retag", {
        method: "POST",
        headers: { Origin: origin, Authorization: token },
      }),
      bindings,
      createExecutionContext(),
    );
  expect((await post("bad")).status).toBe(401);
  expect((await post(undefined, "https://test.invalid")).status).toBe(403);
  expect(await (await post()).json()).toEqual({ ok: true, scanned: 86, updated: 1, hidden: 85 });
  expect(await (await post()).json()).toEqual({ ok: true, scanned: 1, updated: 1, hidden: 0 });
  expect(
    await db.prepare("SELECT category,postcode,reason,snippet FROM jobs WHERE status='pending'").first(),
  ).toMatchObject({
    category: "farm",
    postcode: "6318",
    reason: expect.stringContaining("推估"),
    snippet: "We're hiring.",
  });
  expect(await db.prepare("SELECT count(*) n FROM jobs WHERE status='hidden'").first()).toEqual({ n: 86 });
  expect(deps.jobsFetch).not.toHaveBeenCalled();
});

it("permits manual reservations after five up through eight without increasing the cron limit", async () => {
  const temporary = { ...bindings, JOBS_DAILY_CALLS: "8" };
  expect(await syncJobs(temporary, "cron", mock(0))).toMatchObject({ reserved: 4 });
  for (let i = 1; i <= 4; i++)
    expect(await syncJobs(temporary, "manual", mock(i / 10))).toMatchObject({ reserved: 1 });
  expect(await syncJobs(temporary, "manual", mock(0.5))).toMatchObject({ status: "skipped" });
});

it("keeps conflicts unresolved when retag has less evidence than ingestion", async () => {
  const location = { display_name: "Broomehill, WA 6318", postcode: "6000" };
  await syncJobs(bindings, "manual", mock(0, [{ ...sample, location }]));
  await retagBatch(db, 0);
  expect(await db.prepare("SELECT postcode,eligibility FROM jobs").first()).toEqual({
    postcode: "",
    eligibility: "maybe",
  });
  await db.prepare("UPDATE jobs SET reason='同一職缺的集簽初篩結果不一致，請確認工作地與職務。'").run();
  await retagBatch(db, 0);
  expect(await db.prepare("SELECT eligibility FROM jobs").first()).toEqual({ eligibility: "maybe" });
});

it("uses the deepest area when only the state is displayed and detects contradictory suburbs", () => {
  const area = ["Australia", "WA", "Great Southern Region", "Broomehill"];
  expect(parseAd({ ...sample, location: { display_name: "WA", area } })?.postcode).toBe("6318");
  expect(parseAd({ ...sample, location: { display_name: "Kings Park, WA", area } })?.eligibility).toBe(
    "maybe",
  );
  expect(
    parseAd({ ...sample, title: "Process Worker", category: { tag: "meat-processing" } })?.category,
  ).toBe("meat");
  for (const title of [
    "Wind Farm Technician",
    "Solar Farm Electrician",
    "Warehouse Supervisors",
    "Kitchen Showroom Representative",
  ])
    expect(parseAd({ ...sample, title })).toBeNull();
});

it("rotates by daily reservation even after a fully filtered manual page", async () => {
  const first = mock(0, [
    { ...sample, title: "Warehouse Manager" },
    { ...sample, title: "Unrelated" },
  ]);
  expect(await syncJobs(bindings, "manual", first)).toMatchObject({ status: "success" });
  expect(await row()).toBeNull();
  const next = mock(0.1);
  await syncJobs(bindings, "cron", next);
  const queries = [first, next].map(
    (d) => new URL(new Request(d.jobsFetch.mock.calls[0]![0]).url).searchParams,
  );
  expect(queries.map((q) => q.get("where"))).toEqual(["Western Australia", null]);
  expect(new Set(queries.map((q) => q.get("what_or"))).size).toBe(2);
});

it("preserves unmatched angle brackets and screens the suffix across a full page", () => {
  const description = "<b>Work</b>" + "<".repeat(2000);
  expect(parseAd({ ...sample, description })?.snippet).toBe("Work " + "<".repeat(174) + "…");
  for (let i = 0; i < 50; i++)
    expect(parseAd({ ...sample, description: description + "0412345678" })?.snippet).toBe("");
});

it("keeps inferred postcode attribution for same-ID and historical alias conflicts", async () => {
  const positive = { ...sample, location: { display_name: "Broomehill, WA" } };
  const negative = { ...sample, location: { display_name: "Kings Park, WA" } };
  await syncJobs(bindings, "cron", mock(0, [positive, { ...positive, id: "alias" }]));
  for (const [day, id] of [sample.id, "alias"].entries()) {
    await syncJobs(bindings, "cron", mock(day + 1, [positive, { ...negative, id }]));
    const query = db.prepare("SELECT postcode,eligibility,reason FROM jobs");
    const result = await query.all();
    expect(result.results).toEqual([{
      postcode: parseAd(negative)!.postcode,
      eligibility: "maybe",
      reason: expect.stringMatching(/^同一職缺.*依地點推估郵遞區號 \d{4}/),
    }]);
    await retagBatch(db, 0);
    expect((await query.all()).results).toEqual(result.results);
  }
});

it("removes previously stored invisible phone numbers when retagging", async () => {
  await syncJobs(bindings, "cron", mock(0));
  await db.prepare("UPDATE jobs SET company=?,snippet=?").bind("0412\u200e345\u200e678", "0412&#8206;345&#8206;678").run();
  await retagBatch(db, 0);
  expect(await db.prepare("SELECT company,snippet,fingerprint FROM jobs").first()).toEqual({
    company: "",
    snippet: "",
    fingerprint: "id:fiction1",
  });
});
