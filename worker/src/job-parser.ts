import { infer, hasLocality } from "./localities";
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
function compileList(tables: Record<string, string | string[]>[]) {
  const included = new Uint8Array(10000);
  for (const table of tables) {
    for (const [state, rules] of Object.entries(table)) {
      const codes = rules === "ALL" ? ranges[state as keyof typeof ranges] : rules;
      for (const range of codes) {
        const [start, end = start] = range.split("-");
        included.fill(1, Number(start), Number(end) + 1);
      }
    }
  }
  return included;
}

const tourismCodes = compileList(lists.tourism);
const regionalCodes = compileList([lists.regional]);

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
  const tourism = category === "hospitality" || category === "cleaning";
  if (category === "factory") return ["unknown", "工廠職務範圍廣，無法從職稱判斷指定工作。"] as const;
  const included = (tourism ? tourismCodes : regionalCodes)[Number(postcode)];
  if (!included) return ["not", "郵遞區號未列入此類工作的 417 地區清單。"] as const;
  const clear =
    category === "cleaning"
      ? /\b(hotel|motel|resort|hostel)\b/i
      : category === "construction"
        ? /\b(construction labourer|bricklayer|concreter)\b/i
        : category === "meat"
          ? /\b(abattoir worker|slaughterer)\b/i
          : tourism
            ? /\b(chef|waiter|waitress|barista|housekeeper|bartender)\b/i
            : /\b(farm hand|farmhand|fruit picker|harvester|harvest worker|vegetable picker)\b/i;
  if (!clear.test(title)) return ["maybe", "地區符合，請核對實際職務是否屬於指定工作。"] as const;
  return [
    "eligible",
    tourism ? "郵遞區號符合旅宿餐飲地區清單，職稱初步相符。" : "郵遞區號符合區域工作清單，職稱初步相符。",
  ] as const;
}

const entities: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lt: "<",
  gt: ">",
  rsquo: "’",
  lsquo: "‘",
  ndash: "–",
  mdash: "—",
};
function stripTags(text: string) {
  let from = 0;
  const parts: string[] = [];
  for (;;) {
    const start = text.indexOf("<", from);
    if (start < 0) break;
    const end = text.indexOf(">", start + 1);
    if (end < 0) break; // Preserve unmatched text without rescanning its suffix.
    parts.push(text.slice(from, start), " ");
    from = end + 1;
  }
  parts.push(text.slice(from));
  return parts.join("");
}

function clean(value: unknown) {
  if (typeof value !== "string") return "";
  let text = value.slice(0, 2048);
  if (text.includes("&"))
    text = text.replace(/&(#[xX][a-f\d]+|#\d+|[a-z]+);/gi, (raw, key: string) => {
      if (!key.startsWith("#")) {
        const name = key.toLowerCase();
        return Object.hasOwn(entities, name) ? entities[name]! : raw;
      }
      const n = Number(key.slice(1).replace(/^x/i, "0x"));
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "�";
    });
  if (text.includes("<")) text = stripTags(text);
  if (/[^\S ]|  /.test(text)) text = text.replace(/\s+/g, " ");
  if (/['’]/.test(text)) text = text.replace(/(\w)\s*(['’])\s*(re|ve|ll|d|s|m|t)\b/gi, "$1$2$3");
  return text.trim().replace(/ +([,.!?;:])/g, "$1");
}

interface Ad {
  id?: string | number;
  title?: string;
  category?: { tag?: string; label?: string };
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
    .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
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
  "com.au",
  "com",
  "co.uk",
  "ca",
  "co.nz",
  "co.za",
  "co.in",
  "com.br",
  "at",
  "be",
  "de",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "sg",
  "com.mx",
]);
export function officialHost(host: string) {
  const match = /^(?:www\.)?adzuna\.(.+)$/.exec(host);
  return !!match && countries.has(match[1]!);
}

export const trackingKeys = new Set([
  "se",
  "v",
  "w",
  "t",
  "utm_medium",
  "utm_source",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
  "campaign_id",
  "ad_id",
  "click_id",
]);

// Preserve the exact encoding and order of other tracking parameters.
export function publicRedirect(href: string) {
  const end = href.indexOf("#");
  const base = end < 0 ? href : href.slice(0, end);
  const start = base.indexOf("?");
  if (start < 0) return href;
  const query = base
    .slice(start + 1)
    .split("&")
    .filter((pair) => {
      const key = decoded(pair.split("=", 1)[0]!);
      return key !== null && !/^(utm_source|app_id)$/i.test(key);
    })
    .join("&");
  return base.slice(0, start) + (query ? "?" + query : "") + href.slice(base.length);
}

function unsafeRedirect(url: URL) {
  // Common API link has only a fixed medium and a source we discard.
  if (
    /^\/(?:land\/ad|details)\/\d+$/.test(url.pathname) &&
    !url.hash &&
    /^\?utm_medium=api&utm_source=[A-Za-z0-9-]+$/.test(url.search)
  )
    return false;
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
    if (trackingKeys.has(key) && /^[\w.~+/=-]+$/.test(value) && !/^\+?\d+[.-]\d+[.-]\d+$/.test(value))
      continue;
    if (hasContact(value)) return true;
  }
  return false;
}

const professional =
  /\b(manager|management|business development|engineer(?:ing)?|lead(?:er|ing)?|director|executive|accountant|lawyer|solicitor|nurs(?:e|ing)|doctor|analyst|consultant|coordinator|architect|developer|head of|principal|superintendent|sales|marketing|hr|human resources|finance|officer|senior|supervisor|administrator|administration|recruiter|specialist|estimator|planner|advisor|adviser|inspector|trainer|teacher|strategist|receptionist|bookkeeper|payroll|designer|software|data|project|procurement|surveyor|foreman|clerk|professional services|auditor|representative|technician|wind farm|solar farm|showroom|admin|accounting|recruitment|business partner|broker|psychologist|therapist|pharmacist|scientist|researcher|veterinarian|managerial|agronomist|agronomy|underwriter|underwriting|buyer|purchasing|account|i\.?t|ict|information technology|help ?desk|service desk|office|clerical|insurance|compliance)s?\b/i;

function classify(title: string, hint: string) {
  title = title.replace(/[-_\s]+/g, " ");
  if (professional.test(title)) return "irrelevant_role";
  if (/\b(cleaners?|cleaning|housekeep(?:ing|ers?)|room attendants?)\b/i.test(title)) return "cleaning";
  const handsOn =
    /\b(?:attendant|crew|hand|labourer|worker|picker|packer|operator|team member|driver|loader|sorter|pruner|harvester|farmhand|storeperson|storeman)s?\b|\b(?:picking|packing|pruning|harvesting|milking|forklift)\b/i.test(title) ||
    /(?:^|\b(?:farm|warehouse|factory|kitchen|hospitality|bar|meat|abattoir|production|orchard|vineyard|harvest|food (?:and|&) beverage) )(?:assistants?|staff)\b/i.test(title);
  const hospitality =
    /\b(chefs?|cooks?|wait(?:ers?|ress(?:es)?|staff)|baristas?|bartenders?|dishwashers?|front of house)\b/i.test(title) ||
    (handsOn && /\b(hospitality|kitchen|bar|food (?:and|&) beverage)\b/i.test(title));
  const farm =
    /\b(farm(?:hand|ing|s)?|orchard|agricultur(?:e|al)|harvest(?:er|ing)?|(?:fruit|vegetable|berry|grape|apple|citrus) (?:pick|pack)\w*|vineyard|station hand|horticulture)\b/i.test(
      title,
    );
  if (farm && hospitality) return "uncategorized_role";
  if (hospitality) return "hospitality";
  if (
    /\b(boner|slaughterer|butcher)s?\b/i.test(title) ||
    (handsOn && /\b(meat|abattoir|poultry process\w*)\b/i.test(title))
  )
    return "meat";
  if (farm && handsOn) return "farm";
  if (
    /\b(process|production|processing) (?:worker|operator|hand)s?\b/i.test(title) &&
    /\b(meat|abattoir|poultry)\b/i.test(hint)
  )
    return "meat";
  if (
    /\b(construction (?:worker|labourer|hand)s?|civil labourers?|trade[s']* assistants?|bricklayer|concreter|scaffolder|carpenter|builder'?s labourer)\b/i.test(
      title,
    )
  )
    return "construction";
  if (
    handsOn &&
    /\b(factory|warehouse|pick packer|storeperson|forklift|production (?:worker|operator|hand)|process worker|assembly worker)\b/i.test(
      title,
    )
  )
    return "factory";
  // A sector alone doesn't establish hands-on duties.
  if (handsOn) {
    if (/\b(farm(?:ing)?|agriculture|harvest|orchard)\b/i.test(hint)) return "farm";
    if (/\b(meat|abattoir)\b/i.test(hint)) return "meat";
    if (/\b(construction|civil works)\b/i.test(hint)) return "construction";
    if (/\b(hospitality|catering|kitchen|restaurant)\b/i.test(hint)) return "hospitality";
    if (/\b(factory|manufacturing|warehouse|logistics)\b/i.test(hint)) return "factory";
    if (/\b(cleaning|housekeeping)\b/i.test(hint)) return "cleaning";
  }
  return "uncategorized_role";
}

type Rejection =
  | "irrelevant_role"
  | "uncategorized_role"
  | "invalid_id"
  | "missing_title"
  | "title_contact"
  | "invalid_redirect"
  | "untrusted_host"
  | "unsafe_redirect"
  | "location_contact";

function identify(
  source_id: string,
  company: string,
  title: string,
  location: string,
  state: string,
  postcode: string,
  specific: boolean,
) {
  return !company || !specific
    ? "id:" + source_id
    : [company, title, location, state, postcode]
        .map((s) =>
          s
            .normalize("NFKC")
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, ""),
        )
        .join("|");
}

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
  const url = typeof ad.redirect_url === "string" ? URL.parse(ad.redirect_url) : null;
  if (!url || !["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password)
    return reject("invalid_redirect");
  if (!officialHost(url.hostname)) return reject("untrusted_host");
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.href.length > 2048 || unsafeRedirect(url)) return reject("unsafe_redirect");
  const text = clean(ad.description);
  const sector = clean(ad.category?.tag) + " " + clean(ad.category?.label);
  const category = classify(rawTitle, sector + " " + text.slice(0, 180));
  if (category === "irrelevant_role" || category === "uncategorized_role") return reject(category);
  const employer = clean(ad.company?.display_name);
  const company = hasContact(employer) ? "" : employer.slice(0, 120);
  const place = locate(ad, category, title);
  if (!place) return reject("location_contact");
  const { location, state, postcode, specific, coordinates, eligibility, reason } = place;
  // Omit contact-bearing text altogether. Only keep an excerpt, even for short ads.
  const snippet = hasContact(text)
    ? ""
    : text.slice(0, Math.min(179, Math.floor(text.length * 0.8))) + (text ? "…" : "");
  const amounts = [ad.salary_min, ad.salary_max].filter((n) => Number.isFinite(n)).map((n) => Math.round(n!));
  const salary = amounts.length
    ? (ad.salary_is_predicted === "1" ? "預估 " : "") + "AU$" + [...new Set(amounts)].join(" – ")
    : "";
  const fingerprint = identify(source_id, company, title, location, state, postcode, specific);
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

function locate(ad: Ad, category: string, title: string) {
  const area = Array.isArray(ad.location?.area) ? ad.location.area.slice(0, 8).map(clean) : [];
  const display = clean(ad.location?.display_name);
  const evidence = [display, ...area, clean(ad.location?.postcode)];
  if (evidence.some(hasContact)) return null;

  const detected = new Set<string>();
  const codes = new Set<string>();
  let multiple = false;
  let displayed = "",
    deepest = "";
  for (const [index, value] of evidence.entries()) {
    let firstPart = "";
    for (const token of value.split(",")) {
      let part = token.trim().toUpperCase();
      if (/\d/.test(part)) {
        part = part
          .replace(/\b\d{4}\b/g, (code) => {
            codes.add(code);
            return "";
          })
          .trim();
      }
      // Also handle "Town SA 5000" without a comma before the state.
      const suffix = stateSuffix.exec(part);
      if (suffix) {
        detected.add(stateNames.get(suffix[1]!)!);
        part = part.slice(0, suffix.index).trim();
      }
      if (!part || part === "AUSTRALIA") continue;
      if (index === 0) {
        // A parent region repeated in the area hierarchy is not a second suburb.
        if (
          displayed && part !== displayed &&
          !(/\b(?:AREA|REGION|DISTRICT|SHIRE)$/.test(part) && area.some((name) => name.toUpperCase() === part))
        )
          multiple = true;
        displayed ||= part;
      } else if (index <= area.length) {
        if (!displayed && firstPart && firstPart !== part) multiple = true;
        firstPart ||= part;
        deepest = part;
      }
    }
  }
  const locality = displayed || deepest;
  let postcode = codes.size === 1 ? [...codes][0]! : "";
  const state =
    detected.size === 1 ? [...detected][0]! : !detected.size && postcode === "2899" ? "NORFOLK" : "";
  const coordinates =
    Number.isFinite(ad.latitude) &&
    Math.abs(ad.latitude!) <= 90 &&
    Number.isFinite(ad.longitude) &&
    Math.abs(ad.longitude!) <= 180;
  const location = (displayed ? display : area.at(-1) || display).slice(0, 160);
  const conflicting =
    displayed &&
    deepest &&
    displayed !== deepest &&
    hasLocality(state, displayed) &&
    hasLocality(state, deepest);
  const local =
    !multiple &&
    !conflicting &&
    !!locality &&
    /[A-Z]/.test(locality) &&
    !stateNames.has(locality) &&
    !/^(?:UNKNOWN|UNSPECIFIED|UNDEFINED|VARIES|TBA|TBD|TBC|NA|NULL|NORTH|SOUTH|EAST|WEST)$/.test(locality) &&
    !/\b(REGION|DISTRICT|AREA|SHIRE|GREATER|OUTBACK|REGIONAL|AUSTRALIA|GREAT SOUTHERN|GIPPSLAND|SUNRAYSIA|WIMMERA|RIVERLAND|BAROSSA|MALLEE|PEEL|PILBARA|KIMBERLEY|WHEATBELT|SOUTH WEST|GOLDFIELDS|MID WEST|GASCOYNE|COAST|VALLEY|HIGHLANDS|RIVERINA|HUNTER|METRO|SURROUNDS|REMOTE|WIDE)\b/.test(
      locality,
    ) &&
    !evidence.some((value) =>
      /\b(near(?:by|est)?|various|multiple|surround(?:ing|ings|s)?|around|within|across|approx(?:imately|imate)?|vicinity|roughly|outskirts|environs|between|outside|close to|greater|several|different|locations|sites|anywhere|statewide|nationwide|radius|kms?|kilometres?|or|and)\b|[\/&~;|+]/i.test(
        value.normalize("NFKC"),
      ),
    );
  let prefix = "";
  if (!codes.size && state && local) {
    const code = infer(state, locality, ad.latitude, ad.longitude);
    if (code && consistent(state, code)) {
      postcode = code;
      prefix = `依地點推估郵遞區號 ${code}，`;
    }
  }
  const specific = local && consistent(state, postcode);
  let uncertainty = "";
  if (codes.size > 1) uncertainty = "職缺列出多個郵遞區號，請確認實際工作地。";
  else if (detected.size > 1) uncertainty = "地點資料的州別不一致，請向雇主確認。";
  else if (conflicting) uncertainty = "地點資料的地名不一致，請確認實際工作地。";
  else if (!postcode) {
    if (!state) uncertainty = "缺少州別及郵遞區號，請確認實際工作地址。";
    else if (!local) uncertainty = "僅有廣域或多處地點，請向雇主確認工作地。";
    else if (coordinates) uncertainty = "地名與座標未能在 8 公里內確認唯一郵遞區號，請向雇主查詢。";
    else uncertainty = "地名無唯一郵遞區號，且缺少有效座標，請向雇主確認工作地址。";
  }
  const [eligibility, reason] = uncertainty
    ? (["maybe", uncertainty] as const)
    : assess(state, postcode, specific, category, title);
  return { location, state, postcode, specific, coordinates, eligibility, reason: prefix + reason };
}

export interface StoredJob {
  id: number;
  source_id: string;
  company: string;
  title: string;
  category: string;
  snippet: string;
  location: string;
  state: string;
  postcode: string;
  reason: string;
  lat: number | null;
  lng: number | null;
  last_seen: string;
}

export function retag(row: StoredJob) {
  const title = clean(row.title);
  const text = clean(row.snippet);
  const company = hasContact(clean(row.company)) ? "" : row.company;
  const category = classify(title, row.category + " " + text);
  if (!title || hasContact(title) || category === "irrelevant_role" || category === "uncategorized_role")
    return null;
  const place = locate(
    {
      location: {
        display_name: row.location,
        area: [row.state],
        postcode: row.reason.startsWith("依地點推估") ? "" : row.postcode,
      },
      latitude: row.lat ?? NaN,
      longitude: row.lng ?? NaN,
    },
    category,
    title,
  );
  if (!place) return null;
  // Legacy rows do not retain the area hierarchy or conflicting versions.
  // A partial display string cannot resolve contradictions seen at ingestion.
  const preserve = /^(職缺列出多個|地點資料的|同一職缺|僅有廣域|地點不夠精確)/.test(row.reason);
  const { postcode, eligibility, reason } = preserve
    ? { postcode: row.postcode, eligibility: "maybe", reason: row.reason }
    : place;
  const fingerprint = identify(
    row.source_id,
    company,
    row.title,
    row.location,
    row.state,
    postcode,
    !preserve && place.specific,
  );
  return {
    company,
    category,
    postcode,
    fingerprint,
    eligibility,
    reason,
    list_date: lists.retrieved,
    snippet: hasContact(text) ? "" : text.slice(0, 180),
  };
}
