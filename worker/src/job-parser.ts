import lists from "./job-postcodes.json";

const states = {
  WA: "Western Australia",
  SA: "South Australia",
  NSW: "New South Wales",
  VIC: "Victoria",
  QLD: "Queensland",
  NT: "Northern Territory",
  ACT: "Australian Capital Territory",
  TAS: "Tasmania",
  NORFOLK: "Norfolk Island",
};

const stateNames = new Map(
  Object.entries(states).flatMap(([abbr, name]) => [
    [abbr, abbr] as const,
    [name.toUpperCase(), abbr] as const,
  ]),
);

const stateSuffix = new RegExp(`(?:^| )(${[...stateNames.keys()].join("|")})$`);

function matches(table: Record<string, string | string[]>, state: string, code: string) {
  const rules = table[state];
  return (
    rules === "ALL" ||
    (Array.isArray(rules) &&
      rules.some((range) => {
        const [start = "", end = start] = range.split("-");
        return start <= code && code <= end;
      }))
  );
}

// Physical address ranges, following assets/tools.js stateOf. Check
// exceptions within NSW before using any state-wide ALL rule.
const ranges = {
  NT: ["0800-0999"],
  ACT: ["2600-2618", "2900-2920"],
  NSW: ["2000-2599", "2619-2898", "2921-2999"],
  VIC: ["3000-3999"],
  QLD: ["4000-4999"],
  SA: ["5000-5999"],
  WA: ["6000-6797"],
  TAS: ["7000-7999"],
  NORFOLK: ["2899"],
};

const tables = [lists.regional, ...lists.tourism];
function consistent(state: string, code: string) {
  return (
    /^\d{4}$/.test(code) &&
    (matches(ranges, state, code) ||
      tables.some(
        (table: Record<string, string | string[]>) =>
          Array.isArray(table[state]) && matches(table, state, code),
      ))
  );
}

// Like the postcode checker, scan explicit entries across state boundaries.
// ALL only applies to a state established by the physical postcode ranges.
function listed(table: Record<string, string | string[]>, code: string) {
  return Object.keys(table).some((key) =>
    table[key] === "ALL" ? matches(ranges, key, code) : matches(table, key, code),
  );
}

export function assess(
  state: string,
  postcode: string,
  specific: boolean,
  category: string,
  title: string,
): readonly ["eligible" | "not" | "maybe" | "unknown", string] {
  if (!specific || !consistent(state, postcode))
    return ["maybe", "地點不夠精確，請向雇主確認工作地與郵遞區號。"] as const;
  if (category === "unknown") return ["unknown", "職稱無法明確判斷工作類別。"] as const;
  const tourism = category === "hospitality";
  if (category === "factory") return ["unknown", "工廠職務範圍廣，無法從職稱判斷指定工作。"] as const;
  const included = tourism
    ? lists.tourism.some((table) => listed(table, postcode))
    : listed(lists.regional, postcode);
  if (!included) return ["not", "郵遞區號未列入此類工作的 417 地區清單。"] as const;
  const clear = tourism
    ? /\b(chef|waiter|waitress|barista|housekeeper|bartender)\b/i
    : /\b(farm hand|farmhand|fruit picker|harvester|harvest worker|vegetable picker)\b/i;
  if (!clear.test(title)) return ["maybe", "地區符合，請核對實際職務是否屬於指定工作。"] as const;
  return [
    "eligible",
    tourism ? "郵遞區號符合旅宿餐飲地區清單，職稱初步相符。" : "郵遞區號符合區域工作清單，職稱初步相符。",
  ] as const;
}

function clean(value: unknown) {
  if (typeof value !== "string") return "";
  let text = value.slice(0, 2048);
  if (text.includes("<")) text = text.replace(/<[^>]*>/g, " ");
  if (/[^\S ]|  /.test(text)) text = text.replace(/\s+/g, " ");
  return text.trim();
}

interface Ad {
  id?: string | number;
  title?: string;
  company?: { display_name?: string };
  location?: { display_name?: string; area?: string[]; postcode?: string };
  latitude?: number;
  longitude?: number;
  created?: string;
  redirect_url?: string;
  description?: string;
  salary_min?: number;
  salary_max?: number;
  salary_is_predicted?: string;
}

function hasContact(value: string) {
  // Most fields contain plain ASCII. Avoid allocating normalized copies for them.
  if (!/[^\x00-\x7f]|[@%&0-9]|\bat\b/i.test(value)) return false;
  const text = value
    .normalize("NFKC")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\p{Pd}•·−]/gu, "-");
  return /@|&#|&commat;|%40|\bat\b.{0,64}(?:\bdot\b|\.\s*[a-z]{2,}\b)|(?:\d[\s().+/_-]*){7}/i.test(text);
}

function decoded(value: string) {
  for (let depth = 0; depth < 3 && /%[\da-f]{2}/i.test(value); depth++) {
    try {
      value = decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  return /%[\da-f]{2}/i.test(value) ? null : value;
}

// Only the apex and www job sites are trusted, never arbitrary suffix matches.
const countries = new Set([
  "com.au", "com", "co.uk", "ca", "co.nz", "co.za", "co.in", "com.br",
  "at", "be", "de", "es", "fr", "it", "nl", "pl", "sg", "com.mx",
]);
export function officialHost(host: string) {
  const match = /^(?:www\.)?adzuna\.(.+)$/.exec(host);
  return !!match && countries.has(match[1]!);
}

export const trackingKeys = new Set([
  "se", "v", "w", "t", "utm_medium", "utm_source", "utm_campaign", "utm_content",
  "utm_term", "utm_id", "campaign_id", "ad_id", "click_id",
]);

// Preserve the exact encoding and order of other tracking parameters.
export function publicRedirect(href: string) {
  const end = href.indexOf("#");
  const base = end < 0 ? href : href.slice(0, end);
  const start = base.indexOf("?");
  if (start < 0) return href;
  const query = base.slice(start + 1).split("&").filter((pair) => {
    const key = decoded(pair.split("=", 1)[0]!);
    return key !== null && !/^(utm_source|app_id)$/i.test(key);
  }).join("&");
  return base.slice(0, start) + (query ? "?" + query : "") + href.slice(base.length);
}

function unsafeRedirect(url: URL) {
  // Common API link has only a fixed medium and a source we discard.
  if (/^\/(?:land\/ad|details)\/\d+$/.test(url.pathname) && !url.hash &&
      /^\?utm_medium=api&utm_source=[A-Za-z0-9-]+$/.test(url.search)) return false;
  const href = decoded(url.href);
  if (href === null || /app_key/i.test(href)) return true;
  const path = decoded(url.pathname)!;
  const fragment = decoded(url.hash)!;
  // Numeric IDs may coincide with an Australian phone format.
  if (hasContact(path.replace(/^\/(?:land\/ad|details)\/\d+\/?$/, "/id")) || hasContact(fragment))
    return true;
  for (const [rawKey, rawValue] of url.searchParams) {
    const key = decoded(rawKey);
    const value = decoded(rawValue);
    if (key === null || value === null || hasContact(key)) return true;
    if (/^(timestamp|ts)$/i.test(key) && /^1\d{9}(?:\d{3})?$/.test(value)) continue;
    // Opaque tokens can contain long digit runs. Screen free text and nested URLs normally.
    if (trackingKeys.has(key) && /^[\w.~+/=-]+$/.test(value) &&
        !/^\+?\d+[.-]\d+[.-]\d+$/.test(value)) continue;
    if (hasContact(value)) return true;
  }
  return false;
}

function classify(title: string) {
  const hospitality =
    /\b(hospitality|chef|waiter|waitress|barista|housekeeper|bartender|hotel|restaurant)\b/i.test(title);
  const harvest = /\b(harvest(?:er|ing)?|(?:fruit|vegetable) picker)\b/i.test(title);
  const farm = /\b(farm(?:hand|ing)?|orchard|agriculture)\b/i.test(title);
  const meat = /\b(meat|abattoir)\b/i.test(title);
  const factory = /\b(factory|manufacturing)\b/i.test(title);
  if (Number(hospitality) + Number(harvest || farm) + Number(meat || factory) !== 1) return "unknown";
  if (hospitality) return "hospitality";
  if (meat || factory) return meat ? "meat works" : "factory";
  return harvest ? "harvest" : "farm";
}

type Rejection = "invalid_id" | "missing_title" | "title_contact" | "invalid_redirect"
  | "untrusted_host" | "unsafe_redirect" | "location_contact";

export function parseAd(ad: Ad, onReject?: (reason: Rejection) => void) {
  function reject(reason: Rejection) {
    onReject?.(reason);
    return null;
  }
  if (!ad || (typeof ad.id !== "string" && typeof ad.id !== "number")) return reject("invalid_id");
  const source_id = String(ad.id);
  if (!/^[\w-]{1,100}$/.test(source_id)) return reject("invalid_id");
  const rawTitle = clean(ad.title);
  if (!rawTitle) return reject("missing_title");
  if (hasContact(rawTitle)) return reject("title_contact");
  const title = rawTitle.slice(0, 160);
  const category = classify(title);
  const url = typeof ad.redirect_url === "string" ? URL.parse(ad.redirect_url) : null;
  if (!url || !["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password)
    return reject("invalid_redirect");
  if (!officialHost(url.hostname)) return reject("untrusted_host");
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.href.length > 2048 || unsafeRedirect(url)) return reject("unsafe_redirect");
  const employer = clean(ad.company?.display_name);
  const company = hasContact(employer) ? "" : employer.slice(0, 120);
  const area = Array.isArray(ad.location?.area) ? ad.location.area.slice(0, 8).map(clean) : [];
  const display = clean(ad.location?.display_name);
  const evidence = [display, ...area, clean(ad.location?.postcode)];
  if (evidence.some(hasContact)) return reject("location_contact");
  const location = (display || area.at(-1) || "").slice(0, 160);
  const detected = new Set<string>();
  const codes = new Set<string>();
  let locality = "";
  for (const value of evidence) {
    for (const token of value.split(",")) {
      let part = token.trim().toUpperCase();
      if (/\d/.test(part)) {
        part = part.replace(/\b\d{4}\b/g, (code) => {
          codes.add(code);
          return "";
        }).trim();
      }
      // Also handle "Town SA 5000" without a comma before the state.
      const suffix = stateSuffix.exec(part);
      if (suffix) {
        detected.add(stateNames.get(suffix[1]!)!);
        part = part.slice(0, suffix.index).trim();
      }
      // Area runs from country to suburb. Prefer the first display token,
      // otherwise the deepest named area when display_name is absent.
      if (display ? value === display && !locality : !!part) locality = part;
    }
  }
  const postcode = codes.size === 1 ? [...codes][0]! : "";
  const state =
    detected.size === 1 ? [...detected][0]! : !detected.size && postcode === "2899" ? "NORFOLK" : "";
  const coordinates = Number.isFinite(ad.latitude) && Math.abs(ad.latitude!) <= 90 &&
    Number.isFinite(ad.longitude) && Math.abs(ad.longitude!) <= 180;
  const specific =
    !!postcode && !!locality &&
    /[A-Z]/.test(locality) &&
    !stateNames.has(locality) &&
    !/\b(REGION|DISTRICT|AREA|SHIRE|GREATER|OUTBACK|REGIONAL|AUSTRALIA|PILBARA|KIMBERLEY|WHEATBELT|SOUTH WEST|GOLDFIELDS|MID WEST|GASCOYNE|COAST|VALLEY|HIGHLANDS|RIVERINA|HUNTER|METRO|SURROUNDS|REMOTE|WIDE)\b/.test(
      locality,
    ) &&
    !evidence.some((value) =>
      /\b(near(?:by|est)?|various|multiple|surround(?:ing|ings|s)?|around|within|across|approx(?:imately|imate)?|vicinity|outskirts|environs|between|outside|close to|greater|several|different|locations|sites|anywhere|statewide|nationwide|radius|kms?|kilometres?|or|and)\b|[\/&~]/i.test(
        value.normalize("NFKC"),
      ),
    ) &&
    consistent(state, postcode);
  let uncertainty = "";
  if (codes.size > 1) uncertainty = "職缺列出多個郵遞區號，請確認實際工作地。";
  else if (detected.size > 1) uncertainty = "地點資料的州別不一致，請向雇主確認。";
  else if (!postcode) {
    if (!state) uncertainty = "缺少州別及郵遞區號，請確認實際工作地址。";
    else if (coordinates) uncertainty = "未提供郵遞區號，僅憑地名與座標無法確認，請向雇主查詢。";
    else uncertainty = "缺少郵遞區號及有效座標，請向雇主確認工作地址。";
  }
  const [eligibility, reason] = uncertainty
    ? ["maybe", uncertainty] as const
    : assess(state, postcode, specific, category, title);
  const text = clean(ad.description);
  // Omit contact-bearing text altogether. Only keep an excerpt, even for short ads.
  const snippet = hasContact(text)
    ? ""
    : text.slice(0, Math.min(179, Math.floor(text.length * 0.8))) + (text ? "…" : "");
  const amounts = [ad.salary_min, ad.salary_max].filter((n) => Number.isFinite(n)).map((n) => Math.round(n!));
  const salary = amounts.length
    ? (ad.salary_is_predicted === "1" ? "預估 " : "") + "AU$" + [...new Set(amounts)].join(" – ")
    : "";
  const fingerprint =
    !company || !specific
      ? "id:" + source_id
      : [company, title, location, state, postcode]
          .map((s) =>
            s
              .normalize("NFKC")
              .toLowerCase()
              .replace(/[^\p{L}\p{N}]+/gu, ""),
          )
          .join("|");
  const posted = typeof ad.created === "string" ? Date.parse(ad.created) : NaN;
  return {
    source: "adzuna",
    source_id,
    fingerprint,
    title,
    company,
    location,
    state,
    postcode,
    category,
    salary,
    snippet,
    redirect_url: publicRedirect(url.href),
    lat: coordinates ? ad.latitude! : null,
    lng: coordinates ? ad.longitude! : null,
    posted_at: Number.isFinite(posted) ? new Date(posted).toISOString() : null,
    eligibility,
    reason,
    list_date: lists.retrieved,
  };
}
