"""Build static WA job lists. Only explicitly approved, complete feeds may replace state."""
import argparse
from datetime import datetime, timedelta, timezone
from html import escape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from jobs_employers import vacancies
import ingest_social_jobs as social
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
DATA = Path("data/jobs-eligible/latest.json")
LIVE = "https://www.aussiewhvcompass.com/" + str(DATA)
UA = "AussieWHVCompass (+https://www.aussiewhvcompass.com/about.html)"
AWST = timezone(timedelta(hours=8))
SOURCES = json.loads((ROOT / "third-party-register.json").read_text())["dailyJobs"]
REGIONS = json.loads((ROOT / "assets/postcodes.js").read_text().split(" = ", 1)[1].strip().rstrip(";"))["regional"]["WA"]
LABELS = {"eligible": "可集簽（依地點與行業判斷，仍以官方為準）", "possible": "可能",
          "not": "初篩不符，請再核對實際職務與工作地"}


def classify(title, postcode):
    if not re.fullmatch(r"(?:[0-9]{4})?", postcode):
        raise ValueError("Invalid work-site postcode")
    if not re.fullmatch(r"(?:fruit|vegetable) (?:picker|packer)|(?:meat|beef|lamb) (?:boner|slicer)"
                        r"|process workers?|abattoir worker|skilled meat worker|packing and admin assistant",
                        title, re.I):
        return "not", "未辨識出蔬果採收、包裝或肉品初級加工職務"
    regional = any(r.split("-")[0] <= postcode <= r.split("-")[-1] for r in REGIONS)
    if postcode and not regional:
        return "not", "郵遞區號不在 417 農牧業地區清單"
    # Restrict matches to explicit primary-production duties at meat/packing sites.
    if not re.fullmatch(r"(?:fruit|vegetable) (?:picker|packer)|(?:meat|beef|lamb) (?:boner|slicer)", title, re.I):
        return "possible", "請確認實際職務是否屬蔬果採收、包裝或肉品初級加工"
    if not postcode:
        return "possible", "請確認固定工作地郵遞區號"
    return "eligible", "職稱符合蔬果採收、包裝或肉品初級加工，固定工作地郵遞區號列於 417 地區清單"


class Listings(HTMLParser):
    """Require an explicit complete JobPosting ItemList, even for zero vacancies."""
    def __init__(self):
        super().__init__()
        self.lists = []
        self.script = None

    def handle_starttag(self, tag, attrs):
        if tag == "script" and dict(attrs).get("type") == "application/ld+json":
            self.script = ""

    def handle_data(self, data):
        if self.script is not None:
            self.script += data

    def handle_endtag(self, tag):
        if tag == "script" and self.script is not None:
            obj = json.loads(self.script)
            if isinstance(obj, dict) and obj.get("@type") == "ItemList":
                self.lists.append(obj)
            self.script = None


def official(url, source):
    parsed = urlsplit(url)
    return (parsed.scheme == "https" and parsed.netloc == urlsplit(source["url"]).netloc
            and not re.search(r"[\s\\]", url))


def parse(html, source, now):
    if source.get("parser"):
        jobs = {}
        for title, town, code, url, closes in vacancies(html, source):
            if closes and closes < now.date():
                continue
            if not title or not official(url, source) or url in jobs:
                raise ValueError("Invalid vacancy")
            status, reason = classify(title, code)
            jobs[url] = dict(title=title, location=town, postcode=code, url=url, status=status,
                             reason=reason, expires=closes.isoformat() if closes else None)
        return jobs
    parser = Listings()
    parser.feed(html)
    parser.close()
    listing, = parser.lists
    if listing.get("name") != source["listingName"]:
        raise ValueError("Not the reviewed vacancies list")
    items = listing["itemListElement"]
    if not isinstance(items, list) or listing["numberOfItems"] != len(items):
        raise ValueError("Incomplete list")
    jobs = {}
    for item in items:
        post = item.get("item", item)
        url = post["url"]
        if post["@type"] != "JobPosting" or not official(url, source) or url in jobs:
            raise ValueError("Unexpected listing")
        address = post["jobLocation"]["address"]
        if address["addressCountry"] not in ("AU", "Australia"):
            continue
        if post["hiringOrganization"]["name"] != source["name"]:
            continue
        if address["addressRegion"] not in ("WA", "Western Australia"):
            if address["addressRegion"] in ("NSW", "QLD", "VIC", "TAS", "SA", "NT", "ACT"):
                continue
            raise ValueError("Unknown region")
        if post.get("jobLocationType") or post.get("applicantLocationRequirements"):
            continue
        expiry = post.get("validThrough")
        if expiry and datetime.fromisoformat(expiry).date() < now.date():
            continue
        title = post["title"].strip()
        town = address["addressLocality"].strip()
        code = str(address.get("postalCode", "")).strip()
        if not title or not town or not re.fullmatch(r"(?:[0-9]{4})?", code):
            raise ValueError("Bad job data")
        status, reason = classify(title, code)
        jobs[url] = dict(title=title, location=town, postcode=code, url=url, status=status, reason=reason, expires=expiry)
    return jobs


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read(url):
    with build_opener(NoRedirect).open(Request(url, headers={"User-Agent": UA}), timeout=15) as response:
        body = response.read(2_000_001)
        if response.status != 200 or len(body) > 2_000_000:
            raise ValueError("Invalid response")
        return body.decode("utf-8-sig")


def robots_delay(policy, url):
    """Handle literal paths for the approved pages. Reject unsupported restrictions."""
    groups = []
    agents = []
    directives = []
    for raw in policy.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        key, sep, value = line.partition(":")
        key, value = key.strip().lower(), value.strip()
        if not sep:
            raise ValueError("Invalid robots policy")
        if key == "sitemap":
            continue
        if key == "user-agent":
            if not value:
                raise ValueError("Missing robots agent")
            if directives:
                groups.append((agents, directives))
                agents, directives = [], []
            agents.append(value.lower())
        elif agents and key in ("allow", "disallow", "crawl-delay", "request-rate"):
            directives.append((key, value))
        else:
            raise ValueError("Unsupported robots directive")
    groups.append((agents, directives))

    agent = UA.split()[0].lower()
    applicable = [rules for names, rules in groups if agent in names]
    if not applicable:
        applicable = [rules for names, rules in groups if "*" in names]
    delay = 0
    path = urlsplit(url).path
    matches = [(0, True)]
    for rules in applicable:
        for key, value in rules:
            if key == "crawl-delay" and value.isdecimal() and int(value) <= 10:
                delay = max(delay, int(value))
            elif key in ("allow", "disallow"):
                if not value:
                    continue
                if not value.startswith("/") or re.search(r"[*$%]", value):
                    raise ValueError("Unsupported robots path")
                if path.startswith(value):
                    matches.append((len(value), key == "allow"))
            else:
                raise PermissionError("Unsupported crawl rate")
    # Most specific rule wins, with Allow taking precedence on an exact tie.
    if not max(matches)[1]:
        raise PermissionError("robots.txt")
    return delay


def fetch(source, now):
    url = source["url"]
    try:
        policy = read("https://" + urlsplit(url).netloc + "/robots.txt")
    except HTTPError as error:
        if error.code != 404:
            raise
        policy = ""
    time.sleep(max(2, robots_delay(policy, url)))
    return parse(read(url), source, now)


def build(previous, now, check, sources=SOURCES):
    stamp = now.isoformat(timespec="seconds")
    state = dict(builtAt=stamp, attemptedCount=0, checkedCount=0, activeSources=0, sources=[], jobs=[], counts={"eligible": 0, "possible": 0, "not": 0})
    for source in sources:
        if source["scope"] != "WA":
            continue
        url = source["url"]
        entry = dict(name=source["name"], location=source["location"], url=url, linkOnly=True)
        state["sources"].append(entry)
        if source["allowFetch"] is not True or source["allowStore"] is not True:
            continue
        old = next((s for s in previous.get("sources", []) if s["url"] == url), {})
        prior = {j["url"]: j for j in previous.get("jobs", [])
                 if j["source"] == url and official(j["url"], source)}
        state["activeSources"] += 1
        entry.update(linkOnly=False, lastSuccess=old.get("lastSuccess"), lastAttempt=old.get("lastAttempt"), failedAt=old.get("failedAt"))
        removed = old.get("removedAt", {}).copy()
        rows = prior
        if check and (not entry["lastAttempt"] or entry["lastAttempt"][:10] < stamp[:10]):
            state["attemptedCount"] += 1
            entry["lastAttempt"] = stamp
            try:
                fresh = fetch(source, now)
                for key, job in fresh.items():
                    job.update(source=url, employer=entry["name"], firstSeen=prior.get(key, {}).get("firstSeen", stamp),
                               lastSeen=stamp, lastChecked=stamp)
                # JSON escapes can decode into invalid Unicode even from valid UTF-8.
                json.dumps(fresh, ensure_ascii=False).encode("utf-8")
                removed.update(dict.fromkeys(prior.keys() - fresh.keys(), stamp))
                rows = fresh
                entry["lastSuccess"] = stamp
                state["checkedCount"] += 1
                entry["failedAt"] = None
            except Exception as error:
                print(entry["name"], type(error).__name__)
                entry.update(failedAt=stamp, linkOnly=True)
        if removed:
            entry["removedAt"] = removed
        if entry["failedAt"]:
            entry["linkOnly"] = True
        for job in rows.values():
            if job.get("expires") and datetime.fromisoformat(job["expires"]).date() < now.date():
                continue
            job = job.copy()
            job["stale"] = now - datetime.fromisoformat(job["lastSeen"]) >= timedelta(hours=72)
            state["jobs"].append(job)
            state["counts"][job["status"]] += 1
    return state


def card(job, compact=False):
    attr = ' class="wa-verdict"' if compact else ""
    j = {k: escape(v) for k, v in job.items() if isinstance(v, str)}
    warning = " · 可能已下架" if job["stale"] else ""
    return (f'<article><strong><a href="{j["url"]}">{j["title"]}</a> · {j["employer"]}</strong>'
            f'<p>{j["location"]} WA · 郵遞區號 {j["postcode"] or "待確認"}{warning}</p>'
            f'<p{attr}>{LABELS[j["status"]]} · {j["reason"]}</p>'
            f'<small>首次發現 {j["firstSeen"][:10]} · 最後查核 {j["lastChecked"][:16].replace("T", " ")}</small></article>')


def render(state, compact):
    jobs = [j for j in state["jobs"] if j["status"] in LABELS]
    eligible = [j for j in jobs if j["status"] == "eligible"]
    date = state["builtAt"]

    def display(value):
        return escape(value[:16].replace("T", " "))

    if state["checkedCount"]:
        header = f'本次成功查核 {state["checkedCount"]} 家（西澳時間）'
    elif state.get("attemptedCount"):
        header = "本次沒有成功查核任何雇主，請至招募頁確認。"
    else:
        latest = max((s.get("lastSuccess") or "" for s in state["sources"]), default="")
        header = f"最近一次查核：{display(latest)} AWST" if latest else "尚未查核"
    parts = [f"<p>{header}</p>"]
    if state.get("mergeFailedAt"):
        parts.append(f'<p>{display(state["mergeFailedAt"])} 未能讀取線上舊清單，資料可能不完整。</p>')
    parts.append('<ul>')
    for s in state["sources"]:
        status = "僅提供連結，請至招募頁確認"
        if s.get("lastSuccess"):
            status = "上次成功查核 " + display(s["lastSuccess"])
        elif not s["linkOnly"] or s.get("failedAt"):
            status = "尚無成功查核紀錄"
        if s.get("failedAt"):
            status += " · " + display(s["failedAt"]) + " 讀取失敗，請至招募頁確認"
        parts.append(f'<li><a href="{escape(s["url"])}">{escape(s["name"])}</a> · {escape(s["location"])} · {status}</li>')
    parts.append('</ul>')
    if compact:
        parts.extend(card(j, True) for j in eligible)
        possible = [j for j in jobs if j["status"] == "possible"]
        if possible:
            parts.append('<h3 class="wa-verdict">雇主直徵 · 待確認</h3>')
            parts.extend(card(j, True) for j in possible)
            parts.append(f'<p><a href="jobs.html#daily">查看「可能」職缺（{len(possible)} 筆）</a>，請核對工作地與職務。</p>')
        else:
            parts.append('<p><a href="jobs.html#daily">查看每日職缺清單</a></p>')
        if not eligible and not possible:
            parts.append('<p>尚無可列出的初篩職缺，請至招募頁確認。</p>')

    else:
        added = sum(j["firstSeen"][:10] == date[:10] for j in jobs)
        parts.append(f'<p>今日新增（{added}）</p><div class="daily-groups">')
        for heading, rows in (("可集簽工作", eligible),
                              ("不可集簽工作（初篩不符）", [j for j in jobs if j["status"] == "not"]),
                              ("待確認", [j for j in jobs if j["status"] == "possible"])):
            parts.append(f'<div><h3>{heading}（{len(rows)}）</h3>')
            parts.extend(map(card, rows))
            parts.append('</div>')
        parts.append('</div><p>僅提供連結的雇主不列入統計，清單為空時仍可能有職缺。</p><p>其他求職管道 · <a href="https://www.workforceaustralia.gov.au/individuals/jobs/">Workforce Australia</a>（Harvest Trail 舊服務已結束）</p>')
    return "\n".join(parts)


def publish(root, state):
    path = root / DATA
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n")
    for page in ("jobs.html", "wa-live.html"):
        target = root / page
        start, end = "<!-- daily:start -->", "<!-- daily:end -->"
        before, rest = target.read_text().split(start)
        _, after = rest.split(end)
        html = before + start + render(state, page == "wa-live.html") + end + after
        if page == "wa-live.html" and "<!-- outside:start -->" in html:
            rows = [card(j, True) for j in state["jobs"] if j["status"] == "not"]
            block = f'<h3 class="wa-verdict">雇主直徵 · 不可集簽工作（初篩不符，{len(rows)} 筆）</h3>' + "\n".join(rows)
            html = re.sub(r"<!-- outside:start -->.*?<!-- outside:end -->",
                          lambda _: "<!-- outside:start -->" + block + "<!-- outside:end -->", html, flags=re.S)
        target.write_text(html)
    social_path = root / social.DATA
    if social_path.exists():
        today = datetime.fromisoformat(state["builtAt"]).astimezone(AWST).date()
        social.publish(root, [p for p in json.loads(social_path.read_text()) if social.active(p, today)])


def validate_saved(state):
    """Check all carried fields before making any requests to employer sites."""
    if not isinstance(state["sources"], list) or not isinstance(state["jobs"], list):
        raise ValueError("Invalid saved lists")
    json.dumps(state, ensure_ascii=False).encode("utf-8")
    if "builtAt" not in state:
        state["builtAt"] = state.pop("updated")
    datetime.fromisoformat(state["builtAt"])
    approved = {s["url"]: s for s in SOURCES if s["scope"] == "WA" and s["allowStore"]}
    for entry in state["sources"]:
        if not isinstance(entry["url"], str):
            raise ValueError("Invalid source")
        for key, stamp in entry.get("removedAt", {}).items():
            if not official(key, entry) or datetime.fromisoformat(stamp).utcoffset() != timedelta(hours=8):
                raise ValueError("Invalid saved removal")
        for field in ("failedAt", "lastAttempt", "lastSuccess"):
            if entry.get(field) is not None and datetime.fromisoformat(entry[field]).utcoffset() != timedelta(hours=8):
                raise ValueError("Invalid source timestamp")
    for job in state["jobs"]:
        source = approved.get(job["source"])
        if source is None:
            continue
        if not official(job["url"], source) or job["employer"] != source["name"]:
            raise ValueError("Invalid saved job")
        for field in ("title", "location", "postcode", "reason"):
            if not isinstance(job[field], str):
                raise ValueError("Invalid saved field")
        for field in ("firstSeen", "lastChecked", "lastSeen"):
            if datetime.fromisoformat(job[field]).utcoffset() != timedelta(hours=8):
                raise ValueError("Invalid saved timestamp")
        if job.get("expires") is not None:
            datetime.fromisoformat(job["expires"])
        job["status"], job["reason"] = classify(job["title"], job["postcode"])
    return state


def restore(local, url):
    if not url:
        return local, False
    try:
        live = validate_saved(json.loads(read(url)))
    except Exception as error:
        if isinstance(error, HTTPError) and error.code == 404:
            return local, False  # First deployment has no published JSON yet.
        print("Live state unavailable", type(error).__name__)
        return local, True

    # A failed attempt can be newer than the last complete list. Carry the
    # attempt guard separately, and prefer Pages on equal observations.
    snapshots = {}
    for state in (live, local):
        for source in state.get("sources", []):
            snapshots.setdefault(source["url"], []).append((source, state))

    merged = {"sources": [], "jobs": []}
    for source_url, candidates in snapshots.items():
        success, snapshot = max(candidates, key=lambda pair: pair[0].get("lastSuccess") or "")
        attempt = max((s for s, _ in candidates), key=lambda s: s.get("lastAttempt") or "")
        entry = attempt.copy()
        if success.get("lastSuccess"):
            entry["lastSuccess"] = success["lastSuccess"]
        merged["sources"].append(entry)

        # A confirmed absence ends continuity even if both copies now list the URL.
        removed = {}
        for source, _ in candidates:
            for key, stamp in source.get("removedAt", {}).items():
                removed[key] = max(removed.get(key, ""), stamp)

        # Independent and older-format snapshots may lack removal history.
        latest = {j["url"]: j for j in snapshot["jobs"] if j["source"] == source_url}
        checked = success.get("lastSuccess") or ""
        first_seen = {}
        for _, state in candidates:
            for job in state["jobs"]:
                if job["source"] != source_url:
                    continue
                key = job["url"]
                if key not in latest and job["lastSeen"] < checked:
                    removed[key] = max(removed.get(key, ""), checked)
                    continue
                cutoff = removed.get(key, "")
                if job["lastSeen"] > cutoff:
                    seen = job["firstSeen"] if job["firstSeen"] > cutoff else job["lastSeen"]
                    first_seen[key] = min(first_seen.get(key, seen), seen)
        if removed:
            entry["removedAt"] = removed
        for key, job in latest.items():
            if key in first_seen:
                merged["jobs"].append(dict(job, firstSeen=first_seen[key]))
    return merged, False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", type=Path, required=True)
    parser.add_argument("--merge-live-url", choices=[LIVE])
    parser.add_argument("--check", action="store_true", help="Check permitted sources once per AWST day")
    args = parser.parse_args()
    now = datetime.now(AWST)
    path = args.site / DATA
    local = {}
    if path.exists():
        try:
            local = validate_saved(json.loads(path.read_text()))
        except Exception as error:
            print("Invalid local state", type(error).__name__)
    previous, failed = restore(local, args.merge_live_url)
    state = build(previous, now, args.check)
    if failed:
        state["mergeFailedAt"] = state["builtAt"]
    publish(args.site, state)
    print(state["counts"])


if __name__ == "__main__":
    main()
