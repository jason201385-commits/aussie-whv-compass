import json
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

import jobs_daily as daily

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
        with patch.object(daily, "read") as read:
            state = daily.build({}, NOW, True)
            read.assert_not_called()
        self.assertEqual(len(state["sources"]), 6)
        self.assertEqual(len(daily.SOURCES), 14)
        self.assertEqual(state["jobs"], [])
        for source in daily.SOURCES:
            self.assertTrue(source["robots"] and source["reason"])
            self.assertEqual(source["checked"], "2027-01-02")
        self.assertIn("jobs.html#daily", (daily.ROOT / "ai/jobs.md").read_text())

    def test_417(self):
        for code in ["6041", "6044", "6250"]:
            self.assertEqual(daily.classify("Meat Boner", code)[0], "eligible")
        self.assertEqual(daily.classify("Fruit Picker", "6000")[0], "not")
        self.assertEqual(daily.classify("Fruit Picker", "")[0], "possible")
        self.assertEqual(daily.classify("Meat Sales", "6250")[0], "possible")

    def test_merge_offline(self):
        saved = daily.build({}, NOW, False)
        with patch.object(daily, "read", return_value="{}"):
            self.assertEqual(daily.restore(saved, daily.LIVE), (saved, True))
        with patch.object(daily, "read", return_value=json.dumps(saved)):
            self.assertEqual(daily.restore({}, daily.LIVE), (saved, False))
            empty = daily.build({}, NOW + timedelta(days=1), False)
            empty["sources"][0]["lastAttempt"] = empty["updated"]
            self.assertEqual(daily.restore(empty, daily.LIVE), (empty, False))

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
        next_day = run(same, 24, fixture(POST))
        self.assertEqual(first["jobs"][0]["firstSeen"], next_day["jobs"][0]["firstSeen"])
        self.assertIn("今日新增（0）", daily.render(next_day, False))
        self.assertIn("Fruit Picker", daily.render(next_day, True))
        self.assertFalse(run(next_day, 95, TimeoutError())["jobs"][0]["stale"])
        failed = run(next_day, 96, "unparseable")
        self.assertIn("可能已下架", daily.render(failed, False))
        self.assertIn("讀取失敗", daily.render(failed, True))
        self.assertEqual(run(failed, 120, fixture())["jobs"], [])


if __name__ == "__main__":
    unittest.main()
