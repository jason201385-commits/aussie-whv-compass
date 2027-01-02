import { timingSafeEqual } from "node:crypto";
import { HttpError, jsonResponse } from "./http";
import { readBoundedResponse } from "./news";
import { redactDiagnostic, responseShape } from "./job-debug";
import { parseAd, publicRedirect, retag, type StoredJob } from "./job-parser";

export const MAX_JOB_CALLS = 4;
export interface JobBindings {
  DB: D1Database;
  JOBS_DAILY_CALLS?: string;
  JOBS_TRIAL_LIMIT?: string;
  ADZUNA_APP_ID?: string;
  ADZUNA_APP_KEY?: string;
  JOBS_SYNC_TOKEN?: string;
}
export interface JobDependencies {
  now?: () => Date;
  jobsFetch?: typeof fetch;
}
const day = 86400000;

const conflictReason = "同一職缺的集簽初篩結果不一致，請確認工作地與職務。";

const pageSize = 50;
const searches = [
  "farm farmhand harvest picker packing",
  "meat abattoir processing",
  "factory warehouse",
  "hospitality kitchen chef barista waiter",
  "cleaning housekeeping housekeeper",
  '"construction labourer" "trade assistant"',
];

type Listing = NonNullable<ReturnType<typeof parseAd>>;

function upsert(db: D1Database, ads: Listing[], now: string, cutoff: string) {
  if (!ads.length) return [];
  const payload = JSON.stringify(ads);
  const identities = JSON.stringify(ads.map(({ source, source_id, fingerprint }) => ({
    source, source_id, fingerprint,
  })));
  // Column names come exclusively from the parser. Resolve historical IDs
  // first, then recent reposts. Seed only one row per new fingerprint.
  const fields = Object.keys(ads[0]!);
  const values = fields.map((key) => `json_extract(value,'$.${key}')`).join(",");
  const resolved = `WITH incoming AS MATERIALIZED (
    SELECT key AS ordinal,value,json_extract(value,'$.fingerprint') AS fp,
      json_extract(value,'$.source') AS provider,json_extract(value,'$.source_id') AS sid
    FROM json_each(?)
  ), matches AS (
    SELECT incoming.*,a.job_id AS known,
      max(a.job_id) OVER (PARTITION BY fp) AS sibling,
      row_number() OVER (PARTITION BY fp ORDER BY ordinal) AS position
    FROM incoming LEFT JOIN job_source_ids a ON a.source=provider AND a.source_id=sid
  ), targets AS MATERIALIZED (
    SELECT *,coalesce(known,sibling,(
      SELECT id FROM jobs WHERE fingerprint=fp AND last_seen>=?
      ORDER BY last_seen DESC,id DESC LIMIT 1
    )) AS target FROM matches
  )`;
  // Once every ID has an alias, replay in caution order, including conflicts
  // between different IDs for the same job. All three statements are atomic.
  const conflict =
    "jobs.last_seen=excluded.last_seen AND jobs.eligibility IN ('eligible','maybe') AND excluded.eligibility='not'";
  const updates = fields.map((key) => {
    if (key === "eligibility")
      return `eligibility=CASE WHEN ${conflict} THEN 'maybe' ELSE excluded.eligibility END`;
    if (key === "reason")
      return `reason=CASE WHEN ${conflict} THEN ? ||
        CASE WHEN excluded.reason LIKE '依地點推估%' THEN '依地點推估郵遞區號 ' || excluded.postcode || '。'
        ELSE '' END ELSE excluded.reason END`;
    return key + "=excluded." + key;
  });
  return [
    db.prepare(`${resolved}
      INSERT INTO jobs(first_seen,last_seen,status,${fields.join(",")})
      SELECT ?,?,'active',${values} FROM targets
      WHERE target IS NULL AND position=1 ORDER BY ordinal`).bind(payload, cutoff, now, now),
    db.prepare(`${resolved}
      INSERT INTO job_source_ids(source,source_id,job_id)
      SELECT provider,sid,target FROM targets WHERE known IS NULL`).bind(identities, cutoff),
    db.prepare(`INSERT INTO jobs(id,first_seen,last_seen,status,${fields.join(",")})
      SELECT a.job_id,?,?,'active',${values} FROM json_each(?) j
      JOIN job_source_ids a ON a.source=json_extract(value,'$.source')
        AND a.source_id=json_extract(value,'$.source_id')
      ORDER BY j.key
      ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,status='active',
      ${updates.join(",")}`).bind(now, now, payload, conflictReason),
  ];
}

export async function syncJobs(env: JobBindings, trigger: "manual" | "cron", deps: JobDependencies = {}) {
  const { DB: db, ADZUNA_APP_ID: id, ADZUNA_APP_KEY: key } = env;
  const time = deps.now?.() ?? new Date();
  const now = time.toISOString();
  const before = (days: number) => new Date(+time - days * day).toISOString();
  // Claim the UTC day atomically, even if this attempt skips or fails.
  // Manual runs always insert a new row and share the same reservation rules.
  let claimId: number | null = null;
  if (trigger === "cron") {
    const claim = await db.prepare(
      `INSERT INTO job_sync_runs(started_at,trigger_type,status)
       SELECT ?,'cron','running' WHERE NOT EXISTS (
         SELECT 1 FROM job_sync_runs WHERE trigger_type='cron' AND started_at>=?
       ) RETURNING id`,
    ).bind(now, now.slice(0, 10)).first<{ id: number }>();
    if (!claim) return { status: "skipped", reason: "already_attempted" };
    claimId = claim.id;
  }
  // Independent, indexed maintenance. Only the age of a confirmed sighting
  // matters, never the number of failures or the provider's result count.
  await db.batch([
    db.prepare("UPDATE jobs SET status='pending' WHERE status='active' AND last_seen<=?").bind(before(14)),
    db.prepare("UPDATE jobs SET status='hidden' WHERE status='pending' AND last_seen<=?").bind(before(30)),
  ]);
  async function skip(reason: string) {
    await db
      .prepare(
        `INSERT INTO job_sync_runs(id,started_at,finished_at,trigger_type,status,reason) VALUES(?,?,?,?,'skipped',?)
         ON CONFLICT(id) DO UPDATE SET finished_at=excluded.finished_at,status='skipped',reason=excluded.reason`,
      )
      .bind(claimId, now, now, trigger, reason)
      .run();
    return { status: "skipped", reason };
  }
  if (!id?.trim() || !key?.trim()) return skip("missing_credentials");
  const daily = Number(env.JOBS_DAILY_CALLS ?? 2);
  const trial = Number(env.JOBS_TRIAL_LIMIT ?? 24);
  if (!Number.isInteger(trial) || trial < 1 || trial > 25) return skip("disabled");
  if (!Number.isInteger(daily) || daily < 1 || daily > 8) return skip("disabled");
  // Slots above four are manual-only, even if cron runs after a manual call.
  const limit = trigger === "cron" ? Math.min(daily, MAX_JOB_CALLS) : daily;
  // One atomic reservation shared across isolates. Never refund uncertain calls.
  const run = await db
    .prepare(
      `INSERT INTO job_sync_runs(id,started_at,trigger_type,status,reserved)
    SELECT ?,?,?,'running',min(?,?-used,?-total) FROM (
      SELECT coalesce(sum(CASE WHEN started_at>=? THEN reserved ELSE 0 END),0) used,
        coalesce(sum(reserved),0) total,max(started_at) latest FROM job_sync_runs WHERE reserved>0
    ) WHERE used<? AND total<? AND (latest IS NULL OR latest<?)
    ON CONFLICT(id) DO UPDATE SET reserved=excluded.reserved
    RETURNING id,reserved,
      (SELECT coalesce(sum(reserved),0) FROM job_sync_runs WHERE started_at>=? AND started_at<?) AS used,
      NOT EXISTS(SELECT 1 FROM job_sync_debug) AS capture`,
    )
    .bind(
      claimId,
      now,
      trigger,
      trigger === "manual" ? 1 : limit,
      limit,
      trial,
      now.slice(0, 10),
      limit,
      trial,
      new Date(+time - 120000).toISOString(),
      now.slice(0, 10),
      now,
    )
    .first<{ id: number; reserved: number; used: number; capture: number }>();
  if (!run) return skip("budget_or_cooldown");
  const counts: Record<string, number> = {};
  let filtered = 0;
  function rejected(code: string) {
    if (code === "irrelevant_role" || code === "uncategorized_role") filtered++;
    counts[code] = (counts[code] ?? 0) + 1;
  }
  let attempted = 0;
  let started = Date.now();
  let response: Response | undefined;
  let excerpt: string | undefined;
  let signal: AbortSignal | undefined;
  const credentials = [id, key];
  let reason = "request_construction_failed";
  try {
    const ads = new Map<string, Listing>();
    const verdicts = new Map<string, Set<string>>();
    const caution = { eligible: 0, not: 1, maybe: 2, unknown: 3 };
    for (let i = 0; i < run.reserved; i++) {
      started = Date.now();
      response = undefined;
      signal = undefined;
      reason = "request_construction_failed";
      const slot = run.used + i;
      const terms = searches[(Math.floor(+time / day) + slot) % searches.length]!;
      const query = new URLSearchParams({
        app_id: id,
        app_key: key,
        what_or: terms,
        results_per_page: String(pageSize),
        sort_by: "date",
      });
      if (slot === 0) query.set("where", "Western Australia");
      signal = AbortSignal.timeout(15000);
      const request = new Request(
        "https://api.adzuna.com/v1/api/jobs/au/search/1?" + query,
        { headers: { Accept: "application/json" }, redirect: "manual", signal },
      );
      reason = "fetch_failed";
      // Once handed to fetch, even a synchronous failure may have cost a call.
      attempted++;
      response = await (deps.jobsFetch ?? fetch)(request);
      const capture = run.capture && i === 0;
      reason = response.ok ? "invalid_response"
        : Number.isInteger(response.status) && response.status >= 100 && response.status <= 599
          ? `http_${response.status}`
          : "http_error";
      let body: { results: Parameters<typeof parseAd>[0][] } | undefined;
      try {
        const text = await readBoundedResponse(response, 512 * 1024, signal);
        try {
          body = JSON.parse(text);
        } catch (error) {
          const clean = redactDiagnostic(text, credentials);
          excerpt = Array.from(clean.slice(0, 400)).slice(0, 200).join("");
          throw error;
        }
      } finally {
        // Commit independently before validation or the listing transaction can fail.
        if (capture) {
          await db.prepare(
            "INSERT INTO job_sync_debug(id,run_id,response_shape) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING",
          ).bind(run.id, responseShape(body)).run();
        }
      }
      if (!response.ok || !body || !Array.isArray(body.results)) throw Error();
      filtered = 0;
      let usable = 0;
      for (const item of body.results.slice(0, pageSize)) {
        const ad = parseAd(item, rejected);
        if (!ad) continue;
        usable++;
        const seen = verdicts.get(ad.source_id) ?? new Set<string>();
        seen.add(ad.eligibility);
        verdicts.set(ad.source_id, seen);
        const prior = ads.get(ad.source_id);
        // Conflicting versions of one ad in this run use the more cautious
        // assessment, with a stable tie-break independent of search order.
        if (
          !prior ||
          caution[ad.eligibility] > caution[prior.eligibility] ||
          (ad.eligibility === prior.eligibility && JSON.stringify(ad) < JSON.stringify(prior))
        )
          ads.set(ad.source_id, ad);
      }
      if (body.results.length && !usable && !filtered) {
        reason = "unusable_ads";
        throw Error();
      }
    }
    for (const [id, seen] of verdicts) {
      if (seen.has("eligible") && seen.has("not")) {
        const ad = ads.get(id)!;
        ad.eligibility = "maybe";
        ad.reason = conflictReason +
          (ad.reason.startsWith("依地點推估") ? "依地點推估郵遞區號 " + ad.postcode + "。" : "");
      }
    }
    // Different IDs can also resolve to the same row by fingerprint or
    // alias. Write conservative versions last, with a stable ID tie-break.
    const ordered = Array.from(ads.values()).sort(
      (a, b) =>
        caution[a.eligibility] - caution[b.eligibility] ||
        (a.source_id < b.source_id ? -1 : a.source_id > b.source_id ? 1 : 0),
    );
    reason = "d1_write_failed";
    // Only a fully validated run can refresh listings or last success.
    await db.batch([
      ...upsert(db, ordered, now, before(14)),
      db
        .prepare("UPDATE job_sync_runs SET status='success',finished_at=?,rejection_counts=? WHERE id=?")
        .bind((deps.now?.() ?? new Date()).toISOString(), JSON.stringify(counts), run.id),
    ]);
    return { status: "success", reserved: run.reserved };
  } catch (error) {
    // Never persist exception messages, stacks, or arbitrary error names (may contain URLs).
    const name = error instanceof Error || error instanceof DOMException ? error.name : "Error";
    const type = response?.headers.get("content-type");
    const detail = JSON.stringify({
      reason,
      errorName: signal?.aborted && reason !== "d1_write_failed" ? "TimeoutError"
        : ["AbortError", "TimeoutError", "TypeError", "SyntaxError", "RangeError"].includes(name) ? name : "Error",
      elapsedMs: Date.now() - started,
      status: response?.status ?? null,
      contentType: type ? redactDiagnostic(type, credentials).slice(0, 200) : null,
      excerpt,
    });
    // Release only slots that never reached fetch, together with the failure record.
    await db
      .prepare("UPDATE job_sync_runs SET status='failed',finished_at=?,reason=?,reserved=?,rejection_counts=? WHERE id=?")
      .bind((deps.now?.() ?? new Date()).toISOString(), detail, attempted, JSON.stringify(counts), run.id)
      .run();
    return { status: "failed", reserved: attempted, reason };
  }
}

async function authorize(request: Request, env: JobBindings) {
  const token = env.JOBS_SYNC_TOKEN;
  const digest = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  if (
    !token?.trim() ||
    !timingSafeEqual(
      await digest("Bearer " + token),
      await digest(request.headers.get("Authorization") ?? ""),
    )
  )
    throw new HttpError(401, "unauthorized", "未授權。");
}

export async function manualSync(request: Request, env: JobBindings, deps: JobDependencies) {
  await authorize(request, env);
  const result = await syncJobs(env, "manual", deps);
  return jsonResponse(
    result,
    result.status === "failed"
      ? 502
      : "reason" in result && result.reason === "budget_or_cooldown"
        ? 429
        : 200,
  );
}

export async function getJobs(url: URL, db: D1Database) {
  const params = url.searchParams;
  const page = Number(params.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000)
    throw new HttpError(400, "invalid_page", "頁碼無效。");
  const filters = ["status='active'"];
  const values: string[] = [];
  for (const field of ["state", "eligibility", "category"]) {
    const value = params.get(field);
    if (value) {
      filters.push(field + "=?");
      values.push(field === "state" ? value.toUpperCase() : value);
    }
  }
  const keyword = params.get("keyword")?.trim();
  if (keyword) {
    filters.push("instr(lower(title||' '||company||' '||location||' '||snippet),lower(?))>0");
    values.push(keyword.slice(0, 80));
  }
  const size = 12;
  const [jobs, sync] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT id,title,company,location,state,postcode,category,salary,snippet,redirect_url,
      lat,lng,source,posted_at,last_seen,eligibility,reason,list_date FROM jobs WHERE ${filters.join(" AND ")}
      ORDER BY posted_at DESC,id DESC LIMIT ? OFFSET ?`,
      )
      .bind(...values, size + 1, (page - 1) * size),
    db.prepare("SELECT max(finished_at) updated FROM job_sync_runs WHERE status='success'"),
  ]);
  return jsonResponse({
    jobs: jobs!.results.slice(0, size).map((job) => ({
      ...job, redirect_url: publicRedirect(String(job.redirect_url)),
    })),
    page,
    hasMore: jobs!.results.length > size,
    lastSuccess: sync!.results[0]?.updated,
    visa462: "未評估",
  });
}

// One bounded read and one set-based write per invocation. The trial permits
// at most 25 * 50 listings, so 15 batches cover even a completely full trial.
const batchSize = 85;
export async function retagBatch(db: D1Database, after: number) {
  const { results } = await db.prepare(`SELECT id,source_id,company,title,category,snippet,location,state,postcode,
    reason,lat,lng,last_seen FROM jobs WHERE status!='hidden' AND id>? ORDER BY id LIMIT ?`)
    .bind(after, batchSize + 1).all<StoredJob>();
  const more = results.length > batchSize;
  if (more) results.pop();
  const changes = results.map(row => ({ id: row.id, seen: row.last_seen, edit: retag(row) }));
  // Never overwrite a newer sync or re-enable a hidden listing.
  const { results: written } = await db.prepare(`UPDATE jobs AS j SET
    status=CASE WHEN edit IS NULL THEN 'hidden' ELSE status END,
    company=coalesce(edit->>'company',company),
    fingerprint=coalesce(edit->>'fingerprint',fingerprint),
    category=coalesce(edit->>'category',category), postcode=coalesce(edit->>'postcode',postcode),
    eligibility=coalesce(edit->>'eligibility',eligibility), reason=coalesce(edit->>'reason',reason),
    list_date=coalesce(edit->>'list_date',list_date), snippet=coalesce(edit->>'snippet',snippet)
    FROM (SELECT value->>'id' AS target,value->>'seen' AS seen,value->>'edit' AS edit FROM json_each(?))
    WHERE j.id=target AND j.last_seen=seen AND j.status!='hidden' RETURNING status`)
    .bind(JSON.stringify(changes)).all<{status: string}>();
  const hidden = written.filter(row => row.status === "hidden").length;
  return { scanned: results.length, hidden, updated: written.length-hidden, next: more ? results.at(-1)!.id : 0 };
}

export async function manualRetag(request: Request, env: JobBindings, ctx: ExecutionContext) {
  await authorize(request, env);
  const counts = { ok: true, scanned: 0, updated: 0, hidden: 0 };
  let after = 0;
  do {
    const batch = await ctx.exports.JobMaintenance.retagPage(after);
    counts.scanned += batch.scanned;
    counts.updated += batch.updated;
    counts.hidden += batch.hidden;
    after = batch.next;
  } while (after);
  return jsonResponse(counts);
}
