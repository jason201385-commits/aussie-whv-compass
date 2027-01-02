"""Offline, reviewed snapshot import. See docs/social-jobs.md."""
import argparse
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from html import escape
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = Path("data/social-jobs/posts.json")
AWST = timezone(timedelta(hours=8))
GROUPS = {"eligible": "可集簽工作", "not": "不可集簽工作", "unknown": "待確認"}
LABELS = {"eligible": "可集簽（依地點與行業判斷）", "not": "不可集簽", "unknown": "可能"}
CODES = json.loads((ROOT / "assets/postcodes.js").read_text().split(" = ", 1)[1].strip().rstrip(";"))
LINKS = {
    "Threads": r"@[-.\w]+/post/[-\w]+",
    "Instagram": r"(?:p|reel)/[-\w]+",
    "Facebook": r"(?:groups/[^/]+/(?:permalink|posts)|[^/]+/posts)/[\w-]+",
}


def protect_date(match):
    try:
        date.fromisoformat(match[0])
    except ValueError:
        return match[0]
    return "X" * len(match[0])


# One-to-one substitutions keep match offsets valid in the original string.
CONTACT_CHARS = {code: code - 0xFEE0 for code in range(0xFF01, 0xFF5F)}
CONTACT_CHARS.update(str.maketrans("‐‑‒–—−", "------"))


def phone_copy(text):
    normalized = re.sub(r"\s", " ", text.translate(CONTACT_CHARS))
    # A match can start before a date or inside it, especially across lines.
    return re.sub(r"(?<!\d)\d{4}-\d\d-\d\d(?!\d)", protect_date, normalized)


def mask_matches(text, normalized, pattern):
    for match in reversed(list(re.finditer(pattern, normalized))):
        text = text[:match.start()] + "［已遮蔽］" + text[match.end():]
    return text


def mask(text, private=()):
    for token in sorted(private, key=len, reverse=True):
        if token:
            text = re.sub(re.escape(token), "［已遮蔽］", text, flags=re.I)
    text = re.sub(r"\[masked\]", "［已遮蔽］", text, flags=re.I)
    # Combining marks belong to the email local part but are outside regex \w.
    normalized = "".join("_" if unicodedata.category(c).startswith("M") else c
                         for c in text.translate(CONTACT_CHARS))
    text = mask_matches(text, normalized, r"[\w.+%'-]+@(?:[\w-]+\.)+[a-zA-Z]+|@[\w.-]+")
    australian = r"(?<!\d)(?:\+?61[ ./-]*(?:\(0\)[ ./-]*)?|0|\(0)[23478]\)?(?:[ ./-]*\d){8}(?!\d)"
    text = mask_matches(text, phone_copy(text), australian)
    # Keep the broad fallback from joining hourly rates to nearby numbers.
    rates = (r"\$\s*\d{1,3}(?:\.\d{2})?(?:\s*-\s*\$?\d{1,3}(?:\.\d{2})?)?(?!\d)"
             r"|(?<!\d)\d{2,3}\.\d{2}\s*-\s*\d{2,3}\.\d{2}(?!\d)")
    normalized = re.sub(rates, lambda m: "X" * len(m[0]), phone_copy(text))
    return mask_matches(text, normalized, r"(?<!\d)\+?\(?(?:\d[ ().-]*){7,14}\d(?!\d)")


def read_review(path):
    raw = path.read_text()
    if path.suffix.lower() == ".md":
        blocks = re.findall(r"^```json[ \t]*\n(.*?)^```[ \t]*$", raw, re.M | re.S)
        if len(blocks) != 1:
            raise ValueError("Verification Markdown requires one fenced json block")
        raw = blocks[0]
    return json.loads(raw)


def read_muse(path, review):
    raw = path.read_text()
    if path.suffix.lower() != ".md":
        return json.loads(raw)
    stamp = re.match(r"# Muse run (\d{4}-\d\d-\d\d \d\d:\d\d) AWST\b", raw)
    if not stamp:
        raise ValueError("Missing Muse capture timestamp")
    captured = datetime.fromisoformat(stamp[1]).replace(tzinfo=AWST)
    if captured != datetime.fromisoformat(review["capturedAt"]):
        raise ValueError("Muse and review capture times differ")
    # Muse bullets are summaries. Require the reviewer to supply the actual post.
    leads = {}
    for block in re.split(r"(?=^\d+ )", raw, flags=re.M)[1:]:
        number, rest = block.split(" ", 1)
        if number in leads:
            raise ValueError("Duplicate Muse lead")
        leads[number] = rest
    rows = reviewed_posts(review)
    posts = []
    for key, decision in review["decisions"].items():
        if decision.get("decision") != "publish":
            continue
        row = rows[key]
        number = re.fullmatch(r"(\d+)[a-z]?", key)
        lead = leads.get(number[1], "") if number else ""
        url = row["postUrl"]
        # Muse may abbreviate a repost in the same group as .../post-id/.
        prefix, _, slug = url.rstrip("/").rpartition("/")
        links = {token.rstrip("/") for token in lead.split()}
        linked = url.rstrip("/") in links or (
            any(link.startswith(prefix + "/") for link in links) and ".../" + slug in links)
        if (lead.partition("|")[0].strip() != row["employer"] or row["postedAt"] not in lead
                or not linked or not row["text"].strip()):
            raise ValueError(f"Missing original or mismatched Muse lead {key}")
        posts.append(row)
    return {"capturedAt": captured.isoformat(), "posts": posts}


def valid_link(platform, url):
    link = urlsplit(url)
    return (platform in LINKS and link.scheme == "https" and not (link.query or link.fragment)
            and link.netloc.removeprefix("www.") == platform.lower() + ".com"
            and re.fullmatch(LINKS[platform], link.path.strip("/")))


def classify(code, category):
    if category == "not":
        return "not"
    if not re.fullmatch(r"6[0-9]{3}", code):
        return "unknown"
    if category == "regional":
        ranges = CODES["regional"]["WA"]
    elif category == "tourism":
        ranges = [r for group in CODES["northern_remote_tourism"].values()
                  if isinstance(group, dict) for r in group.get("WA", [])]
    else:
        return "unknown"
    return "eligible" if any(r.split("-")[0] <= code <= r.split("-")[-1] for r in ranges) else "not"


def pay_warning(hourly, award):
    if not hourly or not award:
        return ""
    page = {"horticulture": "packing-shed", "wine": "vineyard"}[award]
    guide = (ROOT / f"job-guide-{page}.html").read_text()
    minimum = re.search(r'casual <strong>A\$([\d.]+)</strong>', guide)[1]
    if Decimal(str(hourly)) < Decimal(minimum):
        return f"刊登時薪低於本站成人臨時工起薪參考值 A${minimum}，請核對適用的薪資裁定與職級。"
    return ""


def active(post, today):
    return date.fromisoformat(post["postedAt"]) <= today <= min(
        date.fromisoformat(post["postedAt"]) + timedelta(days=60), date.fromisoformat(post["expiresAt"]))


def reviewed_posts(review):
    posts = review.get("posts", [])
    rows = {row["id"]: row for row in posts}
    if len(rows) != len(posts):
        raise ValueError("Duplicate reviewed post")
    return rows


def ingest(muse, review, today):
    reviewed = reviewed_posts(review)
    result = []
    seen = set()
    ids = set()
    for row in muse["posts"]:
        key = row["id"]
        if key in ids or not re.fullmatch(r"[A-Za-z0-9_-]+", key):
            raise ValueError("Invalid or duplicate id")
        ids.add(key)
        decision = review["decisions"].get(key, {})
        if decision.get("decision") != "publish" or not decision.get("verification", "").strip():
            continue
        if not valid_link(row["platform"], row.get("postUrl", "")):
            continue
        # Combined reviews already carry the approved originals in posts.
        approved = reviewed.get(key, {})
        for field in ("employer", "postUrl"):
            if decision.get(field, approved.get(field)) != row[field]:
                raise ValueError(f"Mismatched approval for {key}: {field}")
        captured = datetime.fromisoformat(row.get("capturedAt", muse["capturedAt"]))
        if captured.tzinfo is None:
            raise ValueError("Capture timestamp requires UTC offset")
        verified = date.fromisoformat(decision.get("verifiedAt", review["verifiedAt"]))
        if not captured.astimezone(AWST).date() <= verified <= today:
            raise ValueError("Invalid verification date")
        posted = date.fromisoformat(row["postedAt"])
        if posted > captured.astimezone(AWST).date() or not re.fullmatch(r"(?:6[0-9]{3})?", row["postcode"]):
            raise ValueError("Invalid post date or WA postcode")
        expiry = min(posted + timedelta(days=60), date.fromisoformat(row.get("expiresAt") or "9999-12-31"))
        group = classify(row["postcode"], decision.get("category"))
        post = {field: mask(row[field], decision.get("private", []))
                for field in ("employer", "town", "industry", "text")}
        post.update(id=key, platform=row["platform"], postUrl=row["postUrl"], postcode=row["postcode"],
                    postedAt=posted.isoformat(), capturedAt=captured.isoformat(), verifiedAt=verified.isoformat(),
                    verification=mask(decision["verification"], decision.get("private", [])),
                    group=group, eligibility=LABELS[group], expiresAt=expiry.isoformat(),
                    excerpt=row.get("excerpt") is True, payWarning=pay_warning(row.get("hourly"), decision.get("award")))
        pair = tuple(" ".join(post[field].casefold().split()) for field in ("employer", "text"))
        if not all(pair) or pair in seen or not active(post, today):
            continue
        seen.add(pair)
        result.append(post)
    return result


def card(post, compact):
    j = {k: escape(v) for k, v in post.items() if isinstance(v, str)}
    place = j["town"] or "西澳，城鎮待確認"
    title = f'{j["employer"]} · {j["industry"]}'
    verdict = f' · {j["eligibility"]}'
    if compact:
        verdict = f'<span class="wa-verdict">{verdict}</span>'
    body = f'<p>{place} {j["postcode"] or "（郵遞區號待確認）"}{verdict}</p>'
    if j["payWarning"]:
        body += f'<p>{j["payWarning"]}</p>'
    if compact:
        return f'<article><a href="jobs.html#post-{j["id"]}">{title}</a>{body}</article>'
    source = "（日期依 Muse）" if j["platform"] == "Facebook" else ""
    label = "貼文原文（已遮蔽個資）"
    if post["excerpt"]:
        label = "原文節錄（Facebook 公開頁僅顯示開頭）" if source else "原文節錄"
    original = j["text"].replace(" \n", "&#32;\n")
    stamp = datetime.fromisoformat(j["capturedAt"]).astimezone(AWST).strftime("%Y-%m-%d %H:%M")
    return (f'<article id="post-{j["id"]}"><strong>{title}</strong>{body}'
            f'<small>{j["platform"]} · {j["postedAt"]} 刊登{source}<br>擷取於 {stamp} AWST</small>'
            f'<p>{j["verifiedAt"]} · {j["verification"]}</p>'
            f'<details><summary>{label}</summary><p class="social-original">{original}</p></details>'
            f'<a href="{j["postUrl"]}" rel="noopener noreferrer">查看 {j["platform"]} 原文 ↗</a></article>')


def render(posts, section):
    parts = []
    for key, heading in GROUPS.items():
        if section != "social" and (key == "not") != (section == "social-outside"):
            continue
        rows = [post for post in posts if post["group"] == key]
        prefix = "" if section == "social" else "社群職缺 · "
        attr = ' class="wa-verdict"' if prefix else ""
        parts.append(f'<h3{attr}>{prefix}{heading}（{len(rows)}）</h3><div class="social-cards">')
        parts.extend(card(post, section != "social") for post in rows)
        parts.append('</div>')
    return "\n".join(parts)


def publish(root, posts):
    path = root / DATA
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(posts, ensure_ascii=False, indent=2) + "\n")
    for page, sections in (("jobs.html", ["social"]), ("wa-live.html", ["social-eligible", "social-outside"])):
        target = root / page
        html = target.read_text()
        for section in sections:
            start, end = f"<!-- {section}:start -->", f"<!-- {section}:end -->"
            before, rest = html.split(start)
            _, after = rest.split(end)
            html = before + start + render(posts, section) + end + after
        target.write_text(html)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("muse", type=Path)
    parser.add_argument("verification", type=Path)
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(AWST).date())
    args = parser.parse_args()
    review = read_review(args.verification)
    publish(ROOT, ingest(read_muse(args.muse, review), review, args.as_of))
