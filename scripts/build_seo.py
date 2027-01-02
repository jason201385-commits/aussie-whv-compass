#!/usr/bin/env python3
"""Build deterministic SEO discovery files and per-page JSON-LD."""

from __future__ import annotations

import argparse
from datetime import date
import hashlib
import html
import json
import re
import struct
import sys
from pathlib import Path
from job_guides import JOB_GUIDES
from ai_reading import build_assets, build_robots, decorate_page, reading_path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent.parent
MODIFICATIONS = ROOT / "scripts" / "page-modifications.json"
PAGE_METADATA = json.loads(MODIFICATIONS.read_text(encoding="utf-8"))
ORIGIN = "https://www.aussiewhvcompass.com"
ASSET_VERSION = "20270102-03"
LICENSE_URL = "https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hant"
OG_IMAGE = f"{ORIGIN}/assets/og-cover.png"
I18N_DATA = ROOT / "assets" / "i18n-locales.json"
FULL_TRANSLATION_SLUGS = ["visa", "prep", "cost", "housing", "work", "scam", "health"]
FULL_TRANSLATION_URLS = [f"{ORIGIN}/lang/en/{slug}/" for slug in FULL_TRANSLATION_SLUGS]
PAGES = [
    "index.html",
    "why.html",
    "visa.html",
    "resume-builder.html",
    "harvest-calendar.html",
    "faq.html",
    "visa-days.html",
    "rules-2027.html",
    "official-links.html",
    "prep.html",
    "simulator.html",
    "cost.html",
    "housing.html",
    "bunbury.html",
    "kangaroo.html",
    "market.html",
    "free.html",
    "work.html",
    "map.html",
    "jobs.html",
    "processor-directory.html",
    *JOB_GUIDES,
    "scam.html",
    "english.html",
    "health.html",
    "leave.html",
    "pr.html",
    "communities.html",
    "starter-route.html",
    "forum.html",
    "sunset.html",
    "wa-live.html",
    "news.html",
    "about.html",
]

BEGIN = "<!-- SEO_DISCOVERY_BEGIN -->"
END = "<!-- SEO_DISCOVERY_END -->"

RISK_LEVELS = {
    "processor-directory.html": "high",
    "faq.html": "high",
    "harvest-calendar.html": "medium",
    "resume-builder.html": "medium",
    **dict.fromkeys(JOB_GUIDES, "high"),
    "visa.html": "high",
    "visa-days.html": "high",
    "rules-2027.html": "high",
    "official-links.html": "high",
    "cost.html": "high",
    "bunbury.html": "high",
    "kangaroo.html": "high",
    "housing.html": "high",
    "market.html": "high",
    "free.html": "medium",
    "work.html": "high",
    "scam.html": "high",
    "health.html": "high",
    "leave.html": "high",
    "pr.html": "high",
    "prep.html": "medium",
    "simulator.html": "medium",
    "why.html": "medium",
    "news.html": "medium",
    "jobs.html": "high",
    "starter-route.html": "high",
    "wa-live.html": "high",
}

def page_modified(page: str) -> str:
    return date.fromisoformat(PAGE_METADATA[page]["lastModified"]).isoformat()


def main_digest(source: str) -> str:
    # Exclude generated head metadata, navigation, footer and asset versions.
    main = re.search(r"<main\b.*?</main>", source, re.DOTALL)
    if not main:
        raise ValueError("Missing main content")
    return hashlib.sha256(main.group().encode("utf-8")).hexdigest()


def sitemap_pages() -> dict[str, str]:
    pages = {page_url(page): page for page in PAGES}
    for url in i18n_urls():
        pages[url] = urlsplit(url).path.lstrip("/") + "index.html"
    return pages


def refresh_dates(modified: date | None) -> None:
    # Only an explicit editorial date may advance a changed page, even in CI.
    changed = {}
    for page in sitemap_pages().values():
        digest = main_digest((ROOT / page).read_text(encoding="utf-8"))
        if PAGE_METADATA.get(page, {}).get("sha256") != digest:
            changed[page] = digest
    if changed and modified is None:
        raise SystemExit("Run build_seo.py --modified YYYY-MM-DD for " + ", ".join(changed))
    if modified:
        for page, digest in changed.items():
            PAGE_METADATA[page] = {"lastModified": modified.isoformat(), "sha256": digest}


def page_url(page: str) -> str:
    return f"{ORIGIN}/" if page == "index.html" else f"{ORIGIN}/{page}"


def extract(pattern: str, source: str, page: str) -> str:
    match = re.search(pattern, source, re.IGNORECASE | re.DOTALL)
    if not match:
        raise ValueError(f"{page}: missing required head field for {pattern}")
    return html.unescape(match.group(1).strip())


def short_title(title: str) -> str:
    return re.sub(r"[｜|]\s*澳打指南針.*$", "", title).strip()


def seo_block(page: str, source: str) -> str:
    title = extract(r"<title>(.*?)</title>", source, page)
    description = extract(r'<meta name="description" content="(.*?)">', source, page)
    url = page_url(page)
    webpage = {
        "@type": "WebPage",
        "@id": f"{url}#webpage",
        "url": url,
        "name": title,
        "description": description,
        "inLanguage": "zh-Hant",
        "isPartOf": {"@id": f"{ORIGIN}/#website"},
        "isAccessibleForFree": True,
        "license": LICENSE_URL,
        "publishingPrinciples": f"{ORIGIN}/crawler-policy.txt",
        "subjectOf": f"{ORIGIN}/content-status.json",
        "image": OG_IMAGE,
        "dateModified": page_modified(page),
    }
    if page == "faq.html":
        # Derive structured answers from the visible text, excluding the guide links.
        pairs = re.findall(r"<summary>([^<]+)</summary>\s*<p>([^<]+) <a href=", source)
        if not pairs or len(pairs) != source.count("<details>"):
            raise ValueError("Every FAQ needs a question, plain answer and guide link")
        webpage["@type"] = "FAQPage"
        webpage["mainEntity"] = [
            {"@type": "Question", "name": html.unescape(question),
             "acceptedAnswer": {"@type": "Answer", "text": html.unescape(answer)}}
            for question, answer in pairs
        ]
    graph = [
        {
            "@type": "WebSite",
            "@id": f"{ORIGIN}/#website",
            "url": f"{ORIGIN}/",
            "name": "澳打指南針",
            "alternateName": "Aussie WHV Compass",
            "description": "給台灣打工度假者的澳洲開源攻略與本地互動工具。",
            "inLanguage": "zh-Hant",
            "license": LICENSE_URL,
            "publishingPrinciples": f"{ORIGIN}/crawler-policy.txt",
            "sameAs": "https://github.com/jason201385-commits/aussie-whv-compass",
        },
        webpage,
    ]
    if page != "index.html":
        graph.append(
            {
                "@type": "BreadcrumbList",
                "@id": f"{url}#breadcrumb",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": "澳打指南針",
                        "item": f"{ORIGIN}/",
                    },
                    {
                        "@type": "ListItem",
                        "position": 2,
                        "name": short_title(title),
                        "item": url,
                    },
                ],
            }
        )
    structured = json.dumps(
        {"@context": "https://schema.org", "@graph": graph},
        ensure_ascii=False,
        indent=2,
    ).replace("</", "<\\/")
    return "\n".join(
        [
            BEGIN,
            '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">',
            '<meta property="og:site_name" content="澳打指南針">',
            f'<meta property="og:image" content="{OG_IMAGE}">',
            '<meta property="og:image:type" content="image/png">',
            '<meta property="og:image:width" content="1200">',
            '<meta property="og:image:height" content="630">',
            '<meta property="og:image:alt" content="澳打指南針：淡藍條紋與手繪檸檬風格的澳洲打工度假開源攻略">',
            '<meta name="twitter:card" content="summary_large_image">',
            f'<meta name="twitter:title" content="{html.escape(title, quote=True)}">',
            f'<meta name="twitter:description" content="{html.escape(description, quote=True)}">',
            f'<meta name="twitter:image" content="{OG_IMAGE}">',
            '<meta name="twitter:image:alt" content="澳打指南針：澳洲打工度假開源攻略">',
            f'<link rel="license" href="{LICENSE_URL}">',
            f'<link rel="alternate" type="text/markdown" href="{ORIGIN}/llms.txt" title="澳打指南針 AI 導覽">',
            f'<link rel="alternate" type="application/json" href="{ORIGIN}/content-status.json?v={ASSET_VERSION}" title="澳打指南針內容狀態">',
            '<script type="application/ld+json">',
            structured,
            "</script>",
            END,
        ]
    )


def update_page(page: str, source: str) -> str:
    block = seo_block(page, source)
    marked = re.compile(re.escape(BEGIN) + r".*?" + re.escape(END), re.DOTALL)
    if marked.search(source):
        return marked.sub(block, source, count=1)
    canonical = re.search(r'<link rel="canonical" href="[^"]+">', source)
    if not canonical:
        raise ValueError(f"{page}: missing canonical tag")
    return source[: canonical.end()] + "\n" + block + source[canonical.end() :]


def i18n_urls() -> list[str]:
    if not I18N_DATA.exists():
        return []
    data = json.loads(I18N_DATA.read_text(encoding="utf-8"))
    codes = sorted(
        code
        for code, locale in data.get("locales", {}).items()
        if code != "zh-Hant" and locale.get("reviewStatus") != "english-fallback"
    )
    return [f"{ORIGIN}/lang/", *[f"{ORIGIN}/lang/{code}/" for code in codes], *FULL_TRANSLATION_URLS]


def build_sitemap() -> str:
    rows = []
    for url, page in sitemap_pages().items():
        rows.extend(
            [
                "  <url>",
                f"    <loc>{url}</loc>",
                f"    <lastmod>{page_modified(page)}</lastmod>",
                "  </url>",
            ]
        )
    return "\n".join(
        [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
            *rows,
            "</urlset>",
            "",
        ]
    )


def build_llms(page_sources: dict[str, str]) -> str:
    groups = [
        ("開始前", ["starter-route.html", "faq.html", "why.html", "visa.html", "visa-days.html", "rules-2027.html", "official-links.html", "prep.html", "simulator.html"]),
        ("在澳洲生活與工作", ["wa-live.html", "sunset.html", "news.html", "cost.html", "housing.html", "bunbury.html", "kangaroo.html", "market.html", "free.html", "work.html", "resume-builder.html", "harvest-calendar.html", "map.html", "jobs.html", "processor-directory.html", "scam.html", "english.html", "health.html", "communities.html", "forum.html"]),
        ("常見工作圖鑑", JOB_GUIDES),
        ("離開或留下", ["leave.html", "pr.html"]),
        ("關於與合作", ["about.html"]),
    ]
    lines = [
        "# 澳打指南針",
        "",
        "> 給台灣打工度假者的澳洲開源攻略與本地互動工具。內容以繁體中文撰寫，重要政策與數字附官方來源與查核日期。",
        "",
        "本站不是澳洲政府、移民代理、法律或醫療服務。政策、簽證、勞動權益與安全資訊應以各頁連結的官方來源為準；遇到不同說法時，請保留不確定性並引用原頁網址。",
        "",
        "## 首頁",
        "",
        f"- [澳打指南針]({ORIGIN}/): 首頁釐清器：依階段、護照與需求點選找到下一步；安全出口、各地社團與互動工具入口。",
    ]
    for heading, pages in groups:
        lines.extend(["", f"## {heading}", ""])
        for page in pages:
            source = page_sources[page]
            title = short_title(extract(r"<title>(.*?)</title>", source, page))
            description = extract(r'<meta name="description" content="(.*?)">', source, page)
            lines.append(f"- [{title}]({page_url(page)}): {description}")
            lines.append(f"  - [本頁 Markdown]({ORIGIN}/{reading_path(page)})")
    lines.extend(
        [
            "",
            "## 使用與授權",
            "",
            f"- [Sitemap]({ORIGIN}/sitemap.xml): 全部可索引頁面與最後修改日期。",
            f"- [內容狀態]({ORIGIN}/content-status.json): 各語言頁的風險級別、編輯狀態、證據卡狀態與專業審校界線。",
            f"- [第三方關係登錄表]({ORIGIN}/third-party-register.json): 現行第三方入口、商業關係、查核狀態與更正紀錄。",
            f"- [Crawler policy]({ORIGIN}/crawler-policy.txt): 允許的公開內容用途，以及表單、API、CRM 與個資端點邊界。",
            f"- [來源與免責]({ORIGIN}/about.html): 維護方式、授權、合作與免責說明。",
            f"- [GitHub 原始碼](https://github.com/jason201385-commits/aussie-whv-compass): 可檢視內容版本與提出修正。",
            f"- [多國語言 Quick Start]({ORIGIN}/lang/): 目前 417／462 護照國家的主要語言入口；機器翻譯需社群校對，官方來源優先。",
            f"- [English visa and specified-work guide]({ORIGIN}/lang/en/visa/): passport-neutral 417／462 guidance, a subclass 417 postcode checker and official source links; editorial beta, not government advice.",
            f"- [English preparation and arrival guide]({ORIGIN}/lang/en/prep/): passport-neutral departure checks, border declarations, first-week setup and a private local checklist; editorial beta, not government or professional advice.",
            f"- [English cost-of-living and money guide]({ORIGIN}/lang/en/cost/): current wage and WHM tax references, a local savings planner, food, clothing, transport and used-car safety routes; editorial beta, not tax or financial advice.",
            f"- [English accommodation and renting guide]({ORIGIN}/lang/en/housing/): first-stay booking routes, inspection and bond safeguards, all eight state and territory authorities, work-linked housing and dispute preparation; editorial beta, not booking or legal advice.",
            f"- [English work and workplace-rights guide]({ORIGIN}/lang/en/work/): job-search routes, employer and pay checks, harvest timing and official help paths; editorial beta, not legal or tax advice.",
            f"- [English scam-safety and exploitation guide]({ORIGIN}/lang/en/scam/): job, visa, rental, identity and payment red flags, an English practice quiz and official reporting routes; editorial beta, not legal or emergency advice.",
            f"- [English healthcare, insurance and personal-safety guide]({ORIGIN}/lang/en/health/): Medicare and visitor-cover checks, care routing, medicines, workplace injury, mental-health and violence-support contacts; editorial beta, not medical, insurance, legal or emergency advice.",
            "- 文字內容採 CC BY-SA 4.0；程式碼採 MIT。轉載或改作時請註明澳打指南針與原頁網址，並遵守相同方式分享的授權條件。",
            "- 不要把社群經驗、估算值或互動工具輸出描述成官方判定；請保留頁面上的查核日期與限制。",
            "",
        ]
    )
    lines.extend(["", "## 純文字閱讀與機器索引", "",
        f"- [首頁 Markdown]({ORIGIN}/ai/index.md): 主頁公開內容的靜態閱讀版本。",
        f"- [逐頁與段落索引 JSON]({ORIGIN}/ai-index.json): 原頁、語言、段落連結、來源連結、審校範圍與內容雜湊。",
        f"- [公開攻略合併文字]({ORIGIN}/llms-full.txt): 繁中主頁與完整英文攻略的閱讀摘錄；建議先讀單頁，避免載入不相關內容。",
        "- 純文字由公開 HTML 自動產生，不是另一套改寫內容；沒有表單、個資、動態二手刊登或試算結果。",
        "- 來源查核日期沿用原頁，匯出不代表重新查核；Markdown 只是補充格式，不保證任何 AI 收錄或引用。",
        "", "### Full English reading copies", ""])
    for slug in FULL_TRANSLATION_SLUGS:
        lines.append(f"- [{slug} (Markdown)]({ORIGIN}/ai/en/{slug}.md): static reading copy; original English guide and official sources govern.")
    return "\n".join(lines)


def build_content_status(page_sources: dict[str, str]) -> str:
    data = json.loads(I18N_DATA.read_text(encoding="utf-8"))
    primary_pages = []
    for page in PAGES:
        source = page_sources[page]
        evidence = re.search(
            r'<section class="(?:evidence-card|answer-card)" data-evidence-status="([^"]+)" '
            r'data-evidence-scope="([^"]+)"[\s\S]*?<time datetime="([^"]+)">',
            source,
        )
        risk_level = RISK_LEVELS.get(page, "general")
        page_review_status = "human-edited-unreviewed-by-domain-professional"
        evidence_status = (
            evidence.group(1)
            if evidence
            else "pending-rollout" if risk_level == "high" else "not-applicable"
        )
        evidence_scope = evidence.group(2) if evidence else "no-evidence-card"
        evidence_checked_at = evidence.group(3) if evidence else None
        primary_pages.append(
            {
                "url": page_url(page),
                **({"socialJobs": ORIGIN + "/data/social-jobs/posts.json", "dailyJobs": ORIGIN + "/data/jobs-eligible/latest.json"} if page in {"jobs.html", "wa-live.html"} else {}),
                "language": "zh-Hant",
                "title": short_title(extract(r"<title>(.*?)</title>", source, page)),
                "riskLevel": risk_level,
                "pageReviewStatus": page_review_status,
                "editorialStatus": page_review_status,
                "reviewedByDomainProfessional": False,
                "officialVerificationRequired": risk_level == "high",
                "evidenceCardStatus": evidence_status,
                "evidenceCardScope": evidence_scope,
                "evidenceCardCheckedAt": evidence_checked_at,
                "evidenceStatus": evidence_status,
                "evidenceCheckedAt": evidence_checked_at,
                "lastModified": page_modified(page),
            }
        )

    full_english_guides = []
    for slug in FULL_TRANSLATION_SLUGS:
        relative = f"lang/en/{slug}/index.html"
        source = (ROOT / relative).read_text(encoding="utf-8")
        page_review_status = "editorial-draft-unreviewed-by-native-domain-professional"
        evidence_status = "pending-rollout" if slug in {"visa", "cost", "housing", "work", "scam", "health"} else "not-applicable"
        full_english_guides.append(
            {
                "url": f"{ORIGIN}/lang/en/{slug}/",
                "language": "en",
                "title": short_title(extract(r"<title>(.*?)</title>", source, relative)),
                "riskLevel": RISK_LEVELS.get(f"{slug}.html", "medium"),
                "pageReviewStatus": page_review_status,
                "editorialStatus": page_review_status,
                "reviewedByDomainProfessional": False,
                "officialVerificationRequired": slug in {"visa", "cost", "housing", "work", "scam", "health"},
                "evidenceCardStatus": evidence_status,
                "evidenceCardScope": "no-evidence-card",
                "evidenceCardCheckedAt": None,
                "evidenceStatus": evidence_status,
                "evidenceCheckedAt": None,
                "lastModified": page_modified(relative),
            }
        )

    quick_start_locales = []
    for code, locale in sorted(data.get("locales", {}).items()):
        if code == "zh-Hant":
            continue
        quick_start_locales.append(
            {
                "url": f"{ORIGIN}/lang/{code}/",
                "language": code,
                "autonym": locale.get("autonym"),
                "englishName": locale.get("englishName"),
                "reviewStatus": locale.get("reviewStatus"),
                "fallbackReason": locale.get("fallbackReason"),
                "scope": "quick-start",
                "officialVerificationRequired": True,
            }
        )

    manifest = {
        "schemaVersion": 2,
        "generatedAt": max(map(page_modified, sitemap_pages().values())),
        "canonicalOrigin": ORIGIN,
        "siteEditorialStatus": "independent-open-source-community-guide",
        "isOfficialGovernmentService": False,
        "providesMigrationLegalMedicalOrTaxAdvice": False,
        "publicContentCrawlable": True,
        "formsApiCrmAndPersonalDataCrawlable": False,
        "license": {
            "content": LICENSE_URL,
            "code": "https://opensource.org/license/mit",
            "attributionRequired": True,
            "canonicalLinkRequested": True,
        },
        "statusVocabulary": {
            "checked": "Only the adjacent first-action evidence card and its official exit were checked on evidenceCardCheckedAt; this is not a whole-page or professional review.",
            "pending-rollout": "This high-risk page does not yet use the layered evidence-card component.",
            "not-applicable": "No high-risk evidence-card rollout is currently assigned to this page.",
            "first-action-only": "The evidence status applies only to the visible first-action card, not to every claim on the page.",
            "no-evidence-card": "No evidence-card scope is claimed for this page.",
            "human-edited-unreviewed-by-domain-professional": "Human-edited Traditional Chinese page not reviewed by a relevant domain professional.",
            "editorial-draft-unreviewed-by-native-domain-professional": "English editorial draft not reviewed by a native-speaking relevant domain professional.",
            "source": "Human-authored source-language quick start; not an official translation.",
            "machine-unreviewed": "Machine translation not yet reviewed by a fluent human.",
            "english-fallback": "English fallback is shown because a reviewed translation is not available.",
        },
        "legacyFieldPolicy": "editorialStatus, evidenceStatus and evidenceCheckedAt are retained for compatibility; use pageReviewStatus and evidenceCard* fields for scope-aware status.",
        "sectionAnswerRegistry": {
            "url": f"{ORIGIN}/answers.json",
            "scope": "Source/operation checks apply only to the named task card, not the entire page or an individual case.",
            "reviewDuePolicy": "Editorial maintenance deadline, not a guarantee of unchanged rules; sourceCheckedAt is not automatically refreshed by a build.",
        },
        "primaryPages": primary_pages,
        "fullEnglishGuides": full_english_guides,
        "quickStartCoverageVersion": data.get("version"),
        "quickStartLocales": quick_start_locales,
    }
    return json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"


def build_crawler_policy() -> str:
    return "\n".join(
        [
            "# Aussie WHV Compass crawler policy",
            "",
            f"Canonical site: {ORIGIN}/",
            f"Machine-readable content status: {ORIGIN}/content-status.json",
            f"Machine-readable third-party register: {ORIGIN}/third-party-register.json",
            f"Sitemap: {ORIGIN}/sitemap.xml",
            "",
            "## Public guide content",
            "",
            "Public HTML guide pages, llms.txt, sitemap.xml, content-status.json and third-party-register.json may be discovered, indexed, summarised and reasonably cited.",
            "The read-only public endpoint https://api.aussiewhvcompass.com/api/news may be fetched at a reasonable rate for verified official-news metadata. Preserve each item's original source URL and verification timestamp; do not imply the endpoint covers all Australian news.",
            "Keep the canonical page URL, visible source dates, editorial status and uncertainty boundaries with any summary or citation.",
            "Do not present this independent guide, community experience, estimates or interactive-tool output as an Australian Government decision or professional advice.",
            "Text content is CC BY-SA 4.0 and code is MIT; reuse remains subject to those licences and attribution requirements.",
            "",
            "## Reading copies and discovery",
            "",
            f"Per-page Markdown: {ORIGIN}/ai-index.json (explicit public-page allowlist).",
            f"Combined public reading collection: {ORIGIN}/llms-full.txt; prefer relevant single-page copies.",
            "Reading copies are generated from the same public HTML, not AI rewrites or privileged bot-only answers. They retain sources, original dates and review scope.",
            "Forms, private data, live giveaway listings and interactive-tool results are not exported. A listing-free export is not an empty-stock claim.",
            "Claude-SearchBot and Claude-User have explicit robots groups with the same private-route exclusions as the wildcard group. Training preferences are separate; this change does not grant a new training licence.",
            "Readability is not a promise of crawling, indexing, ranking or citation by any AI service.",
            "",
            "## Non-content and personal-data boundaries",
            "",
            "Do not submit or automate forms, create cases, enumerate identifiers, or crawl any API other than the public GET /api/news endpoint; admin, CRM, confirmation, receipt and deletion endpoints remain non-content.",
            "Do not collect form-submitted email addresses, form responses, case records, tokens or other personal data even if a future application error exposes them.",
            "The public robots.txt disallows these route families. Absence of a disallow rule never grants access to authenticated, private or personal data.",
            "",
            "## Freshness",
            "",
            "For visa, pay, tax, housing, work, health, safety and migration topics, inspect content-status.json and follow the adjacent official source before relying on a claim.",
            "A stale or pending-rollout status means the official source is the safe current route; it does not mean the old claim remains valid.",
            "",
        ]
    )


def expected_files(modified: date | None = None) -> dict[Path, str]:
    refresh_dates(modified)
    sources = {page: (ROOT / page).read_text(encoding="utf-8") for page in PAGES}
    output = {ROOT / page: decorate_page(page, update_page(page, sources[page]), ORIGIN) for page in PAGES}
    output[MODIFICATIONS] = json.dumps(PAGE_METADATA, sort_keys=True, indent=2) + "\n"
    output[ROOT / "sitemap.xml"] = build_sitemap()
    # Keep the named AI bot groups and give only the public news endpoint an API exception.
    output[ROOT / "robots.txt"] = build_robots(ORIGIN).replace(
        "Disallow: /api/\n", "Allow: /api/news\nDisallow: /api/\n"
    )
    output[ROOT / "llms.txt"] = build_llms(sources)
    output[ROOT / "content-status.json"] = build_content_status(sources)
    output[ROOT / "crawler-policy.txt"] = build_crawler_policy()
    reading_sources = {page: output[ROOT / page] for page in PAGES}
    for slug in FULL_TRANSLATION_SLUGS:
        page = f"lang/en/{slug}/index.html"
        # English guides maintain their own WebPage JSON-LD outside update_page().
        source, count = re.subn(
            r'"dateModified": "[^"]+"',
            f'"dateModified": "{page_modified(page)}"',
            (ROOT / page).read_text(encoding="utf-8"),
        )
        if count != 1:
            raise ValueError(f"{page}: expected one WebPage dateModified")
        output[ROOT / page] = decorate_page(page, source, ORIGIN)
        reading_sources[page] = output[ROOT / page]
    for relative, text in build_assets(reading_sources, json.loads(output[ROOT / "content-status.json"]), ORIGIN).items():
        output[ROOT / relative] = text
    return output


def validate_share_assets() -> list[str]:
    errors = []
    svg_path = ROOT / "assets" / "og-cover.svg"
    png_path = ROOT / "assets" / "og-cover.png"
    if not svg_path.exists():
        errors.append("missing assets/og-cover.svg")
    if not png_path.exists():
        errors.append("missing assets/og-cover.png")
        return errors
    header = png_path.read_bytes()[:24]
    if len(header) < 24 or header[:8] != b"\x89PNG\r\n\x1a\n":
        errors.append("assets/og-cover.png is not a PNG")
    else:
        width, height = struct.unpack(">II", header[16:24])
        if (width, height) != (1200, 630):
            errors.append(f"assets/og-cover.png is {width}x{height}, expected 1200x630")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="fail if generated SEO files are stale")
    parser.add_argument("--modified", type=date.fromisoformat, help="content date for changed pages (YYYY-MM-DD)")
    args = parser.parse_args()
    if args.check and args.modified:
        parser.error("--check cannot update page dates")
    stale = []
    for path, expected in expected_files(args.modified).items():
        current = path.read_text(encoding="utf-8") if path.exists() else None
        if current == expected:
            continue
        stale.append(path.relative_to(ROOT).as_posix())
        if not args.check:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(expected, encoding="utf-8", newline="\n")
    asset_errors = validate_share_assets()
    if args.check and (stale or asset_errors):
        if stale:
            print("STALE SEO FILES: " + ", ".join(stale), file=sys.stderr)
        for error in asset_errors:
            print("SEO ASSET ERROR: " + error, file=sys.stderr)
        return 1
    print(("SEO FILES CURRENT" if args.check else "SEO FILES BUILT") + f" ({len(PAGES)} pages)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
