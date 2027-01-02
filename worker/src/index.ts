import { WorkerEntrypoint } from "cloudflare:workers";
import { getJobs, manualRetag, retagBatch, manualSync, syncJobs, MAX_JOB_CALLS, type JobBindings, type JobDependencies } from "./jobs";
import { answerAssistQuestion, type AssistBindings, type AssistDependencies } from "./assist";
import {
  searchLicensedAccommodation,
  type AccommodationDependencies,
  type AccommodationEnv,
} from "./accommodation";
import { parseAllowedOrigins, preflightResponse, requireAllowedOrigin, withCors } from "./cors";
import {
  createContactCase,
  deleteManagedContact,
  type ContactDependencies,
  updateManagedContact,
  viewManagedContactCase,
} from "./contact";
import { errorResponse, jsonResponse } from "./http";
import { recordAggregateMetric } from "./metrics";
import {
  getVerifiedNews,
  NEWS_RETENTION_DAYS,
  NEWS_SYNC_CRON,
  syncOfficialNews,
  type NewsDependencies,
} from "./news";
import { purgeOldNews } from "./news-repository";
import { purgeExpiredContactCases } from "./repository";

interface RuntimeSecrets {
  TURNSTILE_SECRET_KEY: string;
  RATE_LIMIT_HMAC_KEY: string;
}

// Assist bindings are re-declared as optional so the route fails closed when
// they are absent and existing test environments stay valid.
export type AppEnv = Omit<Env, keyof AssistBindings | keyof JobBindings> &
  JobBindings &
  AssistBindings &
  RuntimeSecrets &
  AccommodationEnv;

export interface AppDependencies
  extends ContactDependencies, AccommodationDependencies, AssistDependencies, NewsDependencies, JobDependencies {}

function logResult(requestId: string, request: Request, status: number): void {
  const url = new URL(request.url);
  console.log(
    JSON.stringify({
      event: "request_complete",
      requestId,
      method: request.method,
      pathname: url.pathname,
      status,
    }),
  );
}

function createFetchHandler(dependencies: AppDependencies) {
  return async function handleRequest(
    request: Request,
    env: AppEnv,
    _ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const isAggregateMetric = url.pathname === "/api/metrics";
    // Active and retired assist routes keep no request log line (CLARIFIER_SPEC §4).
    const skipRequestLog = isAggregateMetric || url.pathname === "/api/assist" || url.pathname === "/api/assist/cloudflare";
    const requestId = skipRequestLog ? "" : crypto.randomUUID();
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
    let origin: string | null = null;

    function logOperationalResult(status: number): void {
      if (!skipRequestLog) logResult(requestId, request, status);
    }

    try {
      origin = requireAllowedOrigin(request, allowedOrigins);
      if (request.method === "OPTIONS") {
        const response = preflightResponse(origin);
        logOperationalResult(response.status);
        return response;
      }

      let response: Response;
      if (request.method === "GET" && url.pathname === "/robots.txt") {
        response = new Response("User-agent: *\nAllow: /api/news\nDisallow: /\n", {
          headers: {
            "Cache-Control": "public, max-age=86400",
            "Content-Type": "text/plain; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
          },
        });
      } else if (request.method === "GET" && url.pathname === "/api/health") {
        response = jsonResponse({
          ok: true,
          service: "aussie-whv-compass-api",
          environment: env.ENVIRONMENT,
          deploymentState: env.ENVIRONMENT === "production" ? "live" : "local-scaffold",
          requestId,
        });
      } else if (request.method === "GET" && url.pathname === "/api/jobs") {
        response = await getJobs(url, env.DB);
      } else if (request.method === "POST" && url.pathname === "/api/jobs/sync") {
        response = await manualSync(request, env, dependencies);
      } else if (request.method === "POST" && url.pathname === "/api/jobs/retag") {
        response = await manualRetag(request, env, _ctx);
      } else if (request.method === "GET" && url.pathname === "/api/news") {
        response = await getVerifiedNews(request, env.DB, dependencies.now?.() ?? new Date());
      } else if (request.method === "POST" && url.pathname === "/api/contact") {
        response = await createContactCase(request, env, dependencies);
      } else if (request.method === "POST" && url.pathname === "/api/contact/manage") {
        response = await viewManagedContactCase(request, env, dependencies);
      } else if (request.method === "POST" && url.pathname === "/api/contact/update") {
        response = await updateManagedContact(request, env, dependencies);
      } else if (request.method === "POST" && url.pathname === "/api/contact/delete") {
        response = await deleteManagedContact(request, env, dependencies);
      } else if (request.method === "POST" && url.pathname === "/api/metrics") {
        response = await recordAggregateMetric(request, env);
      } else if (request.method === "POST" && url.pathname === "/api/accommodation/search") {
        response = await searchLicensedAccommodation(request, env, dependencies);
      } else if (request.method === "POST" && url.pathname === "/api/assist") {
        // Cached clients disclosed a different provider. Retire their endpoint
        // without reading the question or touching verification, D1 or AI.
        response = jsonResponse({
          ok: false,
          error: {
            code: "assist_endpoint_retired",
            message: "站內找答案已更新，請重新整理網頁，或改用站內搜尋。",
          },
        }, 410);
      } else if (request.method === "POST" && url.pathname === "/api/assist/cloudflare") {
        response = await answerAssistQuestion(request, env, dependencies);
      } else {
        response = jsonResponse(
          {
            ok: false,
            error: { code: "not_found", message: "找不到這個 API 路徑。" },
            requestId,
          },
          404,
        );
      }

      const corsResponse = withCors(response, origin);
      logOperationalResult(corsResponse.status);
      return corsResponse;
    } catch (error) {
      const response = withCors(errorResponse(error, requestId), origin);
      logOperationalResult(response.status);
      return response;
    }
  };
}

export function createApp(dependencies: AppDependencies = {}) {
  return {
    fetch: createFetchHandler(dependencies),
    async scheduled(controller, env): Promise<void> {
      if (controller.cron === NEWS_SYNC_CRON) {
        const scheduled = new Date(controller.scheduledTime);
        const now = dependencies.now?.() ?? new Date();
        // Ignore stale deliveries across UTC midnight. D1 serializes same-day retries.
        const jobsDue = scheduled.getUTCHours() === 0 &&
          scheduled.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
        const newsDependencies = {
          ...dependencies,
          maxNewsRequests: jobsDue ? 50 - MAX_JOB_CALLS : 50,
        };
        const news = async () => {
          const results = await syncOfficialNews(env.DB, newsDependencies);
          console.log(JSON.stringify({
            event: "official_news_sync",
            sources: results.map((result) => ({
              sourceId: result.sourceId,
              status: result.status,
              fetched: result.fetchedCount,
              candidates: result.candidateCount,
              verified: result.verifiedCount,
              rejected: result.rejectedCount,
              errorCode: result.errorCode,
            })),
          }));
        };
        if (!jobsDue) return news();

        // Await both before propagating an exception to Cron monitoring.
        const results = await Promise.allSettled([
          news(),
          syncJobs(env, "cron", dependencies).then((result) => {
            console.log(JSON.stringify({ event: "jobs_sync", ...result }));
          }),
        ]);
        for (const result of results) {
          if (result.status === "rejected") throw result.reason;
        }
        return;
      }
      const now = dependencies.now?.() ?? new Date();
      const purgedContacts = await purgeExpiredContactCases(env.DB, now.toISOString());
      const newsBefore = new Date(now.getTime() - NEWS_RETENTION_DAYS * 86_400_000).toISOString();
      const purgedNews = await purgeOldNews(env.DB, newsBefore);
      console.log(JSON.stringify({ event: "retention_purge", purgedContacts, purgedNews }));
    },
  } satisfies ExportedHandler<AppEnv>;
}

export default createApp();

// Internal loopback only. Each D1 page runs in its own Worker invocation.
export class JobMaintenance extends WorkerEntrypoint<AppEnv> {
  retagPage(after: number) {
    return retagBatch(this.env.DB, after);
  }
}
