import { officialHost, trackingKeys } from "./job-parser";

// Keys can themselves contain personal data. Emit only known schema names,
// bounded nesting and one representative element per array.
const fields = new Set([
  "__CLASS__", "count", "mean", "results", "id", "title", "description", "redirect_url",
  "company", "location", "area", "display_name", "postcode", "latitude", "longitude",
  "created", "category", "tag", "label", "salary_min", "salary_max", "salary_is_predicted",
  "contract_time", "contract_type", "adref",
]);

function shape(value: unknown, depth = 0): unknown {
  if (value === null) return "null";
  if (depth >= 5 || typeof value !== "object") return typeof value;
  if (Array.isArray(value)) return value.length ? [shape(value[0], depth + 1)] : [];
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (fields.has(key)) result[key] = shape(child, depth + 1);
    else result.other = true;
  }
  return result;
}

export function responseShape(body: unknown) {
  const results = (body as { results?: unknown } | null)?.results;
  const raw = Array.isArray(results) ? results[0]?.redirect_url : undefined;
  const url = typeof raw === "string" ? URL.parse(raw) : null;
  return JSON.stringify({
    fields: shape(body),
    redirect: url && {
      host: officialHost(url.hostname) ? url.hostname : "other",
      path: /^\/land\/ad\/\d+\/?$/.test(url.pathname) ? "/land/ad/:digits"
        : /^\/details\/\d+\/?$/.test(url.pathname) ? "/details/:digits" : "other",
      query: [...new Set(Array.from(url.searchParams.keys(), (key) =>
        trackingKeys.has(key) || key === "ts" || key === "timestamp" ? key : "other",
      ))],
    },
  });
}

// Treat both provider text and headers as untrusted. Mask before taking any prefix.
export function redactDiagnostic(text: string, credentials: string[]): string {
  const masks = credentials.flatMap(value => [value, value.replaceAll(" ", "+")])
    .sort((a, b) => b.length - a.length);
  for (let depth = 0; ; depth++) {
    for (const mask of masks) text = text.replaceAll(mask, "[redacted]");
    if (!/%[\da-f]{2}/i.test(text)) break;
    if (depth === 4) return "[redacted]";
    try {
      text = decodeURIComponent(text.replace(/%(?![\da-f]{2})/gi, "%25"));
    } catch {
      return "[redacted]";
    }
  }
  return text
    .replaceAll("\\/", "/")
    .replace(/(?:https?:\/\/|api\.adzuna\.com\/)[^\s<>"']*/gi, "[url]")
    .replace(/app_(?:id|key)["']?\s*[:=]\s*["']?[^\s&<>"']*/gi, "[redacted]")
    .replace(/[^\s<>"]+/g, token => token.includes("@") ? "[email]" : token)
    .replace(/\+?\d(?:[ ().-]*\d){7,}/g, "[phone]");
}
