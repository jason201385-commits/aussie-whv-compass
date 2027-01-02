import json
import re
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from datetime import datetime, timedelta
from unittest.mock import patch

import jobs_daily as daily

FIX = Path(__file__).parent / "fixtures/jobs_daily"
NOW = datetime(2027, 1, 2, 10, tzinfo=daily.AWST)
SOURCE = dict(name="Fixture", url="https://fixture.test/jobs", scope="WA",
              location="WA", listingName="Current vacancies", allowFetch=True, allowStore=True)
POST = {"@type": "JobPosting", "url": "https://fixture.test/1", "title": "Fruit Picker",
        "hiringOrganization": {"name": "Fixture"},
        "jobLocation": {"address": {"addressCountry": "AU", "addressRegion": "WA",
                                    "addressLocality": "Test", "postalCode": "6250"}}}


def fixture(*posts):
    data = {"@type": "ItemList", "name": "Current vacancies", "numberOfItems": len(posts),
            "itemListElement": posts}
    return '<script type="application/ld+json">' + json.dumps(data) + '</script>'


class Daily(unittest.TestCase):
    def test_register(self):
        active = [s for s in daily.SOURCES if s["scope"] == "WA" and s["allowFetch"] and s["allowStore"]]
        for source in daily.SOURCES:
            self.assertTrue(source["robots"] and source["reason"] and source["checked"])
        for page in ("jobs", "wa-live"):
            ai = (daily.ROOT / f"ai/{page}.md").read_text()
            self.assertIn("data/jobs-eligible/latest.json", ai)
            self.assertIn(f"自動查核 {len(active)} 家", ai)

    def test_disabled(self):
        with patch.object(daily, "read") as read:
            state = daily.build({}, NOW, True, [dict(SOURCE, allowFetch=False),
                                                dict(SOURCE, allowStore=False), dict(SOURCE, scope="NSW")])
            read.assert_not_called()
        self.assertEqual(len(state["sources"]), 2)
        self.assertFalse(state["jobs"])
        self.assertIn("尚未查核", daily.render(state, False))

    @patch.object(daily.time, "sleep")
    def test_employers(self, sleep):
        for name, count in [("ceres", 3), ("fletcher", 0), ("karragullen", 0), ("wammco", 5)]:
            source = next(s for s in daily.SOURCES if s.get("parser") == name)
            page = (FIX / (name + ".html")).read_text()
            with patch.object(daily, "read", side_effect=["Sitemap: https://fixture.test/map", page]):
                state = daily.build({}, NOW, True, [source])
            self.assertEqual(state["checkedCount"], 1, name)
            self.assertEqual(len(state["jobs"]), count)
            if name == "fletcher":
                rows = daily.parse(page, source, NOW.replace(year=2026, month=11, day=30))
                self.assertEqual(len(rows), 2)
                self.assertTrue(all("Albany" in j["location"] for j in rows.values()))
            if name == "ceres":
                self.assertEqual(state["counts"]["possible"], 1)
                self.assertIn("Packing and Admin Assistant", daily.render(state, False))
                self.assertNotIn("Executive Assistant", daily.render(state, False))
                located = page.replace("Kununurra WA", "Kununurra WA 6743")
                self.assertTrue(all(j["postcode"] == "6743" for j in daily.parse(located, source, NOW).values()))
                with self.assertRaises(ValueError):
                    daily.parse(page.replace(' hidden=""', ''), source, NOW)
                empty = re.sub(r"<article .*?</article>|<li>.*?</li>", "", page, flags=re.S)
                with patch.object(daily, "read", side_effect=["", empty]):
                    cleared = daily.build(state, NOW + timedelta(days=1), True, [source])
                self.assertEqual(cleared["jobs"], [])
                self.assertEqual(cleared["checkedCount"], 1)
                expired = page.replace('<article ', '<article data-closes="2027-01-01" ')
                self.assertFalse(daily.parse(expired, source, NOW))
            if name == "karragullen":
                with self.assertRaises(ValueError):
                    daily.parse(page.replace("no job openings", "openings"), source, NOW)

    @patch.object(daily.time, "sleep")
    def test_missing_robots(self, sleep):
        for policy in ("", HTTPError("robots", 404, "", {}, None)):
            with patch.object(daily, "read", side_effect=[policy, fixture()]):
                self.assertEqual(daily.fetch(SOURCE, NOW), {})
        for policy in ("<html>blocked</html>", HTTPError("robots", 403, "", {}, None), TimeoutError()):
            with patch.object(daily, "read", side_effect=[policy]) as read:
                self.assertTrue(daily.build({}, NOW, True, [SOURCE])["sources"][0]["failedAt"])
                self.assertEqual(read.call_count, 1)

    @patch.object(daily.time, "sleep")
    def test_invalid_unicode(self, sleep):
        with patch.object(daily, "read", side_effect=["", fixture(POST), "", (FIX / "invalid.html").read_text()]):
            old = daily.build({}, NOW, True, [SOURCE])
            state = daily.build(old, NOW + timedelta(days=1), True, [SOURCE])
        self.assertEqual(old["jobs"], state["jobs"])
        self.assertTrue(state["sources"][0]["failedAt"])
        with patch.object(daily, "read", return_value=json.dumps(state).replace("Fruit Picker", r"\ud800")):
            self.assertEqual(daily.restore(old, daily.LIVE), (old, True))
        with TemporaryDirectory() as folder:
            root = Path(folder)
            for name in ("jobs.html", "wa-live.html"):
                (root / name).write_text("<!-- daily:start --><!-- daily:end -->")
            daily.publish(root, state)
            self.assertIn("Fruit Picker", (root / "jobs.html").read_text())

    def test_417(self):
        for code in ["6041", "6044", "6250"]:
            self.assertEqual(daily.classify("Meat Boner", code)[0], "eligible")
        self.assertEqual(daily.classify("Fruit Picker", "6000")[0], "not")
        self.assertEqual(daily.classify("Fruit Picker", "")[0], "possible")
        for title in ("Meat Sales", "Mechanic", "Farm Manager", "Executive Assistant"):
            self.assertEqual(daily.classify(title, "6250")[0], "not")

    def test_robots_specificity(self):
        rules = "User-agent: *\nAllow: /\nDisallow: /jobs"
        with self.assertRaises(PermissionError):
            daily.robots_delay(rules, SOURCE["url"])
        self.assertEqual(daily.robots_delay(rules + "\nAllow: /jobs/open\nCrawl-delay: 5",
                                            SOURCE["url"] + "/open"), 5)

    def test_wammco_section(self):
        source = next(s for s in daily.SOURCES if s.get("parser") == "wammco")
        page = (FIX / "wammco.html").read_text()
        extra = '<div class="card">Unrelated card</div>'
        self.assertEqual(len(daily.parse(extra + page + extra, source, NOW)), 5)
        with self.assertRaises(ValueError):
            daily.parse(page.replace("Working in Katanning", "Other"), source, NOW)

    def test_merge_offline(self):
        saved = daily.build({}, NOW, False)
        with patch.object(daily, "read", return_value="{}"):
            self.assertEqual(daily.restore(saved, daily.LIVE), (saved, True))
        with patch.object(daily, "read", return_value=json.dumps(saved)):
            merged, failed = daily.restore({}, daily.LIVE)
            self.assertFalse(failed)
            self.assertEqual(merged["sources"], saved["sources"])
            empty = daily.build({}, NOW + timedelta(days=1), False)
            empty["sources"][0]["lastAttempt"] = empty["builtAt"]
            merged, failed = daily.restore(empty, daily.LIVE)
            self.assertFalse(failed)
            self.assertEqual(merged["sources"], empty["sources"])
        for code, failed in [(404, False), (503, True)]:
            with patch.object(daily, "read", side_effect=HTTPError(daily.LIVE, code, "", {}, None)):
                self.assertEqual(daily.restore(saved, daily.LIVE), (saved, failed))

    def test_check_headers(self):
        sources = [SOURCE, dict(SOURCE, url="https://fixture.test/other")]
        tomorrow = NOW + timedelta(days=1)
        empty = daily.build({}, NOW, False, sources)
        with patch.object(daily, "fetch", side_effect=[{}, {}, TimeoutError(), TimeoutError()]):
            first = daily.build(empty, NOW, True, sources[:1])
            success = daily.build(first, NOW + timedelta(minutes=15), True, sources)
            failed = daily.build(success, tomorrow, True, sources)
        with patch.object(daily, "fetch") as fetch:
            push = daily.build(success, NOW + timedelta(hours=1), False, sources)
            skipped = daily.build(success, NOW + timedelta(hours=1), True, sources)
            after = daily.build(failed, tomorrow, False, sources)
            fetch.assert_not_called()
        for compact in (True, False):
            self.assertTrue(daily.render(empty, compact).startswith("<p>尚未查核</p>"))
            self.assertIn("本次成功查核 1 家", daily.render(success, compact))
            self.assertIn("本次沒有成功查核", daily.render(failed, compact))
            for state in (push, skipped, after):
                html = daily.render(state, compact)
                self.assertTrue(html.startswith("<p>最近一次查核：2027-01-02 10:15 AWST</p>"))
                self.assertNotIn("本次沒有成功查核", html)
            self.assertIn("2027-01-03 10:00 讀取失敗", daily.render(after, compact))

    def test_restore_divergent_first_seen(self):
        tomorrow = NOW + timedelta(days=1)
        old = daily.parse(fixture(POST), SOURCE, NOW)
        fresh = daily.parse(fixture(dict(POST, title="Fruit Packer")), SOURCE, tomorrow)
        with patch.object(daily, "fetch", side_effect=[old, fresh]):
            earlier = daily.build({}, NOW, True, [SOURCE])
            latest = daily.build({}, tomorrow, True, [SOURCE])
        expected = dict(latest["jobs"][0], firstSeen=earlier["builtAt"])
        for live, cache in [(earlier, latest), (latest, earlier)]:
            with self.subTest(live=live["builtAt"]), patch.object(daily, "SOURCES", [SOURCE]), patch.object(
                    daily, "read", return_value=json.dumps(live)):
                merged, failed = daily.restore(cache, daily.LIVE)
                self.assertFalse(failed)
                self.assertEqual(merged["jobs"], [expected])
                today = daily.build(merged, tomorrow, False, [SOURCE])
                self.assertIn("今日新增（0）", daily.render(today, False))
                with patch.object(daily, "fetch", return_value=daily.parse(fixture(POST), SOURCE, tomorrow)):
                    following = daily.build(today, tomorrow + timedelta(days=1), True, [SOURCE])
                self.assertEqual(following["jobs"][0]["firstSeen"], earlier["builtAt"])

    def test_relisting_after_successful_removal(self):
        for independent in (False, True):
            with self.subTest(independent=independent):
                self.check_relisting(independent)

    def check_relisting(self, independent):
        tomorrow = NOW + timedelta(days=1)
        later = tomorrow + timedelta(days=1)
        with patch.object(daily, "fetch", side_effect=[
                daily.parse(fixture(POST), SOURCE, NOW), {}, daily.parse(fixture(POST), SOURCE, later)]):
            old = daily.build({}, NOW, True, [SOURCE])
            removed = daily.build({} if independent else old, tomorrow, True, [SOURCE])
            if not independent:
                self.assertEqual(removed["sources"][0]["removedAt"][POST["url"]], removed["builtAt"])
            with patch.object(daily, "read", return_value=json.dumps(removed)):
                merged, failed = daily.restore(old, daily.LIVE)
            self.assertFalse(failed)
            self.assertEqual(merged["jobs"], [])
            relisted = daily.build(merged, later, True, [SOURCE])
            self.assertEqual(relisted["jobs"][0]["firstSeen"], relisted["builtAt"])

        stale = daily.build(old, later + timedelta(hours=1), False, [SOURCE])
        for live, cache in [(stale, relisted), (relisted, stale)]:
            with self.subTest(live=live["builtAt"]), patch.object(daily, "SOURCES", [SOURCE]), patch.object(
                    daily, "read", return_value=json.dumps(live)):
                merged, failed = daily.restore(cache, daily.LIVE)
                self.assertFalse(failed)
                today = daily.build(merged, later, False, [SOURCE])
                self.assertEqual(today["jobs"], relisted["jobs"])
                self.assertIn("今日新增（1）", daily.render(today, False))
                self.assertEqual(today["sources"][0]["removedAt"][POST["url"]], removed["builtAt"])

    def test_restore_per_employer(self):
        other = dict(SOURCE, url="https://fixture.test/other")
        sources = [SOURCE, other]
        first = daily.parse(fixture(POST), SOURCE, NOW)
        second = daily.parse(fixture(dict(POST, url="https://fixture.test/2")), other, NOW)
        tomorrow = NOW + timedelta(days=1)
        with patch.object(daily, "fetch", side_effect=[first, {}, {}, {}, TimeoutError(), second]):
            old = daily.build({}, NOW, True, sources)
            live = daily.build(old, tomorrow, True, sources)
            self.assertFalse(live["jobs"])
            cache = daily.build(old, tomorrow + timedelta(hours=1), False, sources)
            with patch.object(daily, "read", return_value=json.dumps(live)):
                merged, failed = daily.restore(cache, daily.LIVE)
                self.assertFalse(failed)
                self.assertEqual(merged["jobs"], [])
                self.assertEqual(merged["sources"], live["sources"])

                # A later failed attempt must preserve the successful removal,
                # while the second employer has a new vacancy only in cache.
                later = tomorrow + timedelta(days=1)
                cache = daily.build(cache, later, True, sources)
                merged, failed = daily.restore(cache, daily.LIVE)
                self.assertFalse(failed)
        with patch.object(daily, "fetch") as fetch:
            result = daily.build(merged, later, True, sources)
            fetch.assert_not_called()
        self.assertEqual(result["sources"][0]["lastSuccess"], live["builtAt"])
        self.assertEqual(result["sources"][0]["failedAt"], cache["builtAt"])
        self.assertEqual(result["sources"][1], cache["sources"][1])
        self.assertEqual(result["jobs"], [cache["jobs"][1]])

    def test_invalid_saved_postcode(self):
        for code in ("62a3", "6250extra"):
            with self.assertRaises(ValueError):
                daily.classify("Fruit Picker", code)
        with patch.object(daily, "SOURCES", [SOURCE]), patch.object(daily.time, "sleep"), patch.object(
                daily, "read", side_effect=["", fixture(POST)]) as read:
            old = daily.build({}, NOW, True, [SOURCE])
            read.side_effect = [json.dumps(old).replace('"6250"', '"62a3"')]
            self.assertEqual(daily.restore(old, daily.LIVE), (old, True))

    def test_scope(self):
        for html in [fixture(POST).replace('"AU"', '"US"'), fixture(POST).replace("Fixture", "Other")]:
            self.assertEqual(daily.parse(html, SOURCE, NOW), {})

    def test_invalid(self):
        for html in ("<html>loading</html>", fixture().replace("Current vacancies", "News"), fixture(dict(POST, url="https://other.test/")),
                     fixture(POST, POST), fixture(POST).replace('"numberOfItems": 1', '"numberOfItems": 2')):
            with self.assertRaises(ValueError):
                daily.parse(html, SOURCE, NOW)

    @patch.object(daily, "read", return_value="User-agent: *\nDisallow: /jobs")
    def test_robots(self, read):
        state = daily.build({}, NOW, True, [SOURCE])
        self.assertTrue(state["sources"][0]["failedAt"])
        read.assert_called_once_with("https://fixture.test/robots.txt")

    @patch.object(daily.time, "sleep")
    def test_lifecycle(self, sleep):
        def run(old, hours, html):
            with patch.object(daily, "read", side_effect=["User-agent: *\nAllow: /", html]):
                return daily.build(old, NOW + timedelta(hours=hours), True, [SOURCE])
        first = run({}, 0, fixture(POST))
        same = run(first, 1, fixture())
        sleep.assert_called_once()
        self.assertIn("最近一次查核：2027-01-02 10:00 AWST", daily.render(same, False))
        self.assertIn("上次成功查核 2027-01-02 10:00", daily.render(same, False))
        next_day = run(same, 24, fixture(POST))
        self.assertEqual(first["jobs"][0]["firstSeen"], next_day["jobs"][0]["firstSeen"])
        self.assertIn("今日新增（0）", daily.render(next_day, False))
        self.assertIn("Fruit Picker", daily.render(next_day, True))
        self.assertFalse(run(next_day, 95, TimeoutError())["jobs"][0]["stale"])
        failed = run(next_day, 96, "unparseable")
        self.assertIn("可能已下架", daily.render(failed, False))
        self.assertIn("讀取失敗", daily.render(failed, True))
        self.assertEqual(run(failed, 120, fixture())["jobs"], [])


def browser_state():
    with patch.object(daily.time, "sleep"), patch.object(daily, "read", side_effect=[
            "", fixture(POST, dict(POST, title="Expired role", url="https://fixture.test/2",
                                   validThrough="2027-01-03")), "", TimeoutError()]):
        first = daily.build({}, NOW, True, [SOURCE])
        failed = daily.build(first, NOW + timedelta(hours=72), True, [SOURCE])
    assert len(first["jobs"]) == 2 and len(failed["jobs"]) == 1
    failed["mergeFailedAt"] = failed["builtAt"]
    return failed


if __name__ == "__main__":
    unittest.main()
