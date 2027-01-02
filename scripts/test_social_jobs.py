import json
import unittest
from datetime import date, timedelta
from tempfile import TemporaryDirectory
from pathlib import Path

import ingest_social_jobs as social

FIX = social.ROOT / "scripts/fixtures/social"
DAY = date(2027, 1, 2)


class SocialJobs(unittest.TestCase):
    def setUp(self):
        self.muse = json.loads((FIX / "muse.json").read_text())
        self.review = json.loads((FIX / "verification.json").read_text())

    def ingest(self, day=DAY):
        return social.ingest(self.muse, self.review, day)

    def test_review(self):
        self.assertEqual([(p["id"], p["group"]) for p in self.ingest()],
                         [("1b", "unknown"), ("2", "eligible"), ("3", "eligible"),
                          ("4", "unknown"), ("6", "unknown"), ("7", "unknown")])
        self.review["decisions"]["2"]["decision"] = "exclude"
        del self.review["decisions"]["3"]
        self.muse["posts"][3]["postUrl"] = "https://www.instagram.com/"
        self.assertEqual([p["id"] for p in self.ingest()], ["1b", "6", "7"])

    def test_mask_dedupe(self):
        row = self.muse["posts"][0]
        row["text"] = "聯絡 王某 +61 412 345 678 (08) 9123 4567 x+y@example.org @demo ＠帳號 <tag>"
        self.review["decisions"]["1b"]["private"] = ["王某"]
        self.muse["posts"].append(dict(row, id="copy", postUrl=row["postUrl"]+"2"))
        self.review["decisions"]["copy"] = self.review["decisions"]["1b"]
        posts = self.ingest()
        self.assertEqual(len(posts), 6)
        self.assertEqual(posts[0]["text"], "聯絡 " + "［已遮蔽］ " * 6 + "<tag>")
        self.assertIn("&lt;tag&gt;", social.card(posts[0], False))

    def test_mixed_dates(self):
        self.assertEqual(social.mask("聯絡 test＠example.com"), "聯絡 ［已遮蔽］")
        self.muse["posts"][0]["capturedAt"] = "2026-12-09T10:30:00+08:00"
        self.review["decisions"]["1b"]["verifiedAt"] = "2026-12-10"
        old, new = self.ingest()[:2]
        self.assertEqual(old["capturedAt"], "2026-12-09T10:30:00+08:00")
        self.assertEqual(old["verifiedAt"], "2026-12-10")
        self.assertEqual(new["verifiedAt"], DAY.isoformat())

    def test_expiry(self):
        self.muse["posts"][0]["expiresAt"] = DAY.isoformat()
        self.assertEqual(len(self.ingest()), 6)
        self.assertEqual([p["id"] for p in self.ingest(DAY + timedelta(days=1))], ["2", "4", "6", "7"])

    def test_rules(self):
        for code, category, expected in [("", "regional", "unknown"), ("6251", None, "unknown"),
                                         ("6251", "not", "not"), ("6000", "regional", "not"),
                                         ("6161", "tourism", "eligible")]:
            self.assertEqual(social.classify(code, category), expected)
        self.assertTrue(social.pay_warning("32.17", "horticulture"))
        self.assertFalse(social.pay_warning("32.18", "horticulture"))
        self.assertFalse(social.pay_warning("32.17", None))
        self.assertTrue(social.pay_warning("32.23", "wine"))
        self.review["decisions"]["2"]["category"] = "not"
        posts = self.ingest()
        self.assertIn("Bluemoon", social.render(posts, "social-outside"))
        self.assertNotIn("Bluemoon", social.render(posts, "social-eligible"))

    def test_public_snapshot(self):
        posts = json.loads((social.ROOT / social.DATA).read_text())
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("jobs.html", "wa-live.html"):
                (root / name).write_bytes((social.ROOT / name).read_bytes())
                self.assertIn(str(social.DATA), (social.ROOT / "ai" / (name[:-5] + ".md")).read_text())
            social.publish(root, posts)
            for name in ("jobs.html", "wa-live.html"):
                self.assertEqual((root / name).read_bytes(), (social.ROOT / name).read_bytes())


if __name__ == "__main__":
    unittest.main()
