"""Public vacancy markup only. Never follow detail or application links."""
from datetime import datetime, date
import re
from urllib.parse import urljoin

from ai_reading import Tree, Node, walk, excluded


def text(node):
    return " ".join(" ".join(text(c) if isinstance(c, Node) else c for c in node.children).split())


def find(root, tag, css=None):
    return [n for n in walk(root) if n.tag == tag and
            (not css or css in n.attrs.get("class", "").split())]


def one(nodes):
    node, = nodes
    return node


def ceres(root, url):
    section = one(n for n in find(root, "section") if n.attrs.get("id") == "vacancies")
    empty = one(find(section, "p", "jobs__empty"))
    cards = find(section, "article", "job")
    if excluded(section) or text(one(find(section, "h2"))) != "Current Vacancies":
        raise ValueError("Unknown vacancy section")
    if not text(empty).startswith("We have no jobs advertised at the moment"):
        raise ValueError("Unknown empty state")
    if not excluded(empty):
        if cards:
            raise ValueError("Conflicting vacancy states")
        return
    box = one(find(section, "div", "jobs"))
    links = find(one(find(section, "ul", "jobs__list")), "a")
    if excluded(box) or len(find(box, "article")) != len(cards) or [n.attrs["href"] for n in links] != [
            "#" + n.attrs["id"] for n in cards]:
        raise ValueError("Incomplete vacancy cards")
    for card in cards:
        badge = text(one(find(card, "p", "job__badge")))
        if excluded(card) or badge == "Expressions of interest":
            continue
        meta = one(find(card, "p", "job__meta"))
        location = text(find(meta, "span")[-1])
        site = re.fullmatch(r"Kununurra WA(?: ([0-9]{4}))?", location)
        if badge != "Now hiring" or not site:
            raise ValueError("Unexpected opening")
        closes = date.fromisoformat(card.attrs["data-closes"]) if "data-closes" in card.attrs else None
        yield text(one(find(card, "h3", "job__title"))), "Kununurra", site[1] or "", url + "#" + card.attrs["id"], closes


def fletcher(root, url):
    blocks = [n for n in walk(root) if n.tag == "table" or
              (n.tag == "p" and "Plant," in text(n))]
    plant = one(n for n in blocks if n.tag == "p" and text(n) == "Albany Plant, WA")
    table = blocks[blocks.index(plant) + 1]
    if table.tag != "table" or excluded(table):
        raise ValueError("Missing Albany table")
    header, *rows = find(table, "tr")
    if [text(c) for c in find(header, "td")] != [
            "Position", "Details", "Requirements", "Expires", "Submission Method"] or not rows:
        raise ValueError("Unexpected Albany table")
    for row in rows:
        if not text(row):
            continue
        title, details, _, expiry, _ = find(row, "td")
        closes = datetime.strptime(text(expiry), "%d-%b-%Y").date()
        yield text(title), "Albany Plant（Narrikup）", "", urljoin(url, one(find(details, "a")).attrs["href"]), closes


def wammco(root, url):
    cards = []
    in_vacancies = False
    for node in walk(root):
        if node.tag == "h3":
            if in_vacancies:
                if text(node) != "Working in Katanning":
                    raise ValueError("Unknown vacancy section boundary")
                break
            in_vacancies = text(node) == "Current Vacancies"
        elif in_vacancies and node.tag == "div" and "card" in node.attrs.get("class", "").split():
            cards.append(node)
    else:
        raise ValueError("Missing Katanning section boundary")
    if not cards:
        raise ValueError("Missing Katanning vacancy cards")
    for card in cards:
        if excluded(card):
            continue
        title = text(one(find(card, "h5", "card-title")))
        link = one(find(card, "a"))
        if text(link) != "Apply Now" or "/vacancies/" not in link.attrs["href"]:
            raise ValueError("Unknown vacancy link")
        yield title, "Katanning", "", urljoin(url, link.attrs["href"]), None


def karragullen(root, url):
    # Only the empty layout has been observed. Never guess a new listing format.
    if "Current Jobs" not in [text(h) for h in find(root, "h2")]:
        raise ValueError("Unknown jobs page")
    one(n for n in find(root, "div", "elementor-widget-container")
        if not excluded(n) and text(n) == "We currently have no job openings")
    return []


PARSERS = {f.__name__: f for f in (ceres, fletcher, wammco, karragullen)}


def vacancies(html, source):
    tree = Tree(html)
    if any(n.tag in ("section", "table", "article", "body") for n in tree.stack):
        raise ValueError("Truncated page")
    return PARSERS[source["parser"]](tree.root, source["url"])
