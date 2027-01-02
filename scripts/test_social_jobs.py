import hashlib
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
        self.review["decisions"]["copy"] = dict(self.review["decisions"]["1b"], postUrl=row["postUrl"]+"2")
        posts = self.ingest()
        self.assertEqual(len(posts), 6)
        self.assertEqual(posts[0]["text"], "聯絡 " + "［已遮蔽］ " * 6 + "<tag>")
        self.assertIn("&lt;tag&gt;", social.card(posts[0], False))

    def test_unicode_contacts_and_dates(self):
        for number in ("0412\u00a0345\u00a0678", "+61\u202f412\u2009345\u3000678",
                       "9123\t4567", "9123-45-67", "@abc陳", "＠陳abc", "test@example.org"):
            self.assertEqual(social.mask("電話\n" + number + "\n\n開工"), "電話\n［已遮蔽］\n\n開工")
        text = "2027-01-04開工\n\n2027-01-25  另徵一人"
        self.assertEqual(social.mask(text), text)
        for value in ("6251\n2027-01-04開工", "2027-01-04\n2027-01-25開工"):
            self.assertEqual(social.mask(value), value)
        self.assertEqual(social.mask("2027-01-04\n0412 345 678"), "2027-01-04\n［已遮蔽］")

    def test_contact_spans(self):
        for contact in ("0412‑345‑678", "0412–345–678", "０４１２－３４５－６７８", "0412/345/678",
                        "+61‑412‑345‑678", "+61–412–345–678", "＋６１－４１２－３４５－６７８",
                        "+61/412/345/678", "+61 (0) 412/345/678", "＋６１（０）４１２－３４５－６７８",
                        "jo\u0301se@example.com", "jane.doe＠ｅｘａｍｐｌｅ．ｃｏｍ", "jane.doe＠example．com", "王小明@example.com"):
            with self.subTest(contact=contact):
                template = "Ａ班　２０２７－０１－０４\n聯絡：{}，A$32.18–38.50/hr  10/12/2026"
                self.assertEqual(social.mask(template.format(contact)), template.format("［已遮蔽］"))

        for rate in ("A$32.18", "$32.18–38.50", "32.18-38.50"):
            self.assertEqual(social.mask(rate + " 9123 4567"), rate + " ［已遮蔽］")

    def test_invisible_contacts(self):
        for char in "\u200b\u200c\u200d\ufeff\u2060":
            for contact in ("0412 345 678", "0412345678", "jane.doe@example.com", "王小明@例子.公司"):
                with self.subTest(char=repr(char), contact=contact):
                    text = "保留" + char + "：" + char.join(contact) + "，完"
                    self.assertEqual(social.mask(text), "保留" + char + "：［已遮蔽］，完")

    def test_landlines_and_email_addresses(self):
        for contact in ("0412\n345\n678", "9123/4567", "+61 (8) 9123/4567", "(08) 9123 4567",
                        "jane.doe @ example.com", "王小明@例子.公司", "jane@example。com",
                        "jane&doe@example.com", "jane@jobs.example。公司", "王&明　＠　例子。公司"):
            with self.subTest(contact=contact):
                self.assertEqual(social.mask("聯絡：" + contact + "，謝謝"), "聯絡：［已遮蔽］，謝謝")

    def test_phone_boundaries(self):
        for value in ("10-12-2026", "10/12/2026", "04.01.2027", "2027-01-04", "A$32.18", "$34.96"):
            with self.subTest(value=value):
                self.assertEqual(social.mask(value + " 9123/4567"), value + " ［已遮蔽］")
                self.assertEqual(social.mask(value + " @jane.doe"), value + " ［已遮蔽］")
        self.assertEqual(social.mask("6251\n9123 4567"), "6251\n［已遮蔽］")
        self.assertEqual(social.mask("31/02/2027"), "［已遮蔽］")

    def test_wrapped_contacts_and_surrounding_text(self):
        for original, expected in (
            ("jane @ example . com", "［已遮蔽］"),
            ("jane@\nexample.com", "［已遮蔽］"),
            ("jane @ example . com . au", "［已遮蔽］"),
            ("jane @ example . com . au。請附履歷", "［已遮蔽］。請附履歷"),
            ("9123\n4567 @jane.doe", "［已遮蔽］ ［已遮蔽］"),
            ("0412 345 678 @jane.doe", "［已遮蔽］ ［已遮蔽］"),
            ("DM @jane.doe", "DM ［已遮蔽］"),
            ("jane@example.com。請附履歷", "［已遮蔽］。請附履歷"),
            ("jane@example.com. Apply now", "［已遮蔽］. Apply now"),
            ("WA 6251 @jane.doe", "WA 6251 ［已遮蔽］"),
            ("WA 6251 9123 4567 32.18/hr", "WA 6251 ［已遮蔽］ 32.18/hr"),
            ("WA 9123 4567", "WA ［已遮蔽］"),
            ("9123\n4567", "［已遮蔽］"),
            ("WA 6251 9123 4567", "WA 6251 ［已遮蔽］"),
            ("WA 6251 9123\r\n 4567", "WA 6251 ［已遮蔽］"),
            ("3000\n9123 4567", "3000\n［已遮蔽］"),
        ):
            with self.subTest(original=original):
                self.assertEqual(social.mask(original), expected)
        for original in ("Start 2027/01/04", "Start 2027.01.04", "WA 6251 32.18/hr",
                         "6251\n2027", "3000\n2027", "WA 6251-6255"):
            with self.subTest(original=original):
                self.assertEqual(social.mask(original), original)

    def test_approval_identity(self):
        row = self.muse["posts"][0]
        decision = self.review["decisions"][row["id"]]
        for field in ("employer", "postUrl"):
            original = decision.pop(field)
            with self.assertRaisesRegex(ValueError, field):
                self.ingest()
            decision[field] = original + "x"
            with self.assertRaisesRegex(ValueError, field):
                self.ingest()
            decision[field] = original

    def test_approved_text(self):
        # Verified against the 2027-01-02 originals with only two emails masked.
        expected = {
            "1b": "20693b112d255bab6556cf2def89f4109546a56666c981b071c24a562c35987c",
            "2": "ee2c85d849e42444bb736be4d471b32ca2147dfffcbcb2752681a8b566a52568",
            "3": "6ce00fe9b3a7519c4702f0ee0acfb78d963a984451d1a9e6443304247cbb3b15",
            "4": "1758bd599af5fe3aa4431c51c129e460050b455a628092fb42c03450fe5d2e3b",
            "6": "247704add2f47379a2c2b86c53042f75a9aba854615487036eca0283280e8151",
            "7": "c838a5375bd3a84e05fc3b1d397cf736046384b186b11504e12ed0dbca289c19",
        }
        self.assertEqual({p["id"]: hashlib.sha256(p["text"].encode()).hexdigest()
                          for p in self.ingest()}, expected)

    def test_originals(self):
        posts = self.ingest()
        for row, post in zip(self.muse["posts"], posts, strict=True):
            self.assertEqual(row["text"], post["text"])
            self.assertEqual(post["excerpt"], post["platform"] == "Facebook")
            if post["excerpt"]:
                self.assertTrue(post["text"].endswith("..."))
                self.assertIn("原文節錄（Facebook 公開頁僅顯示開頭）", social.card(post, False))
            else:
                self.assertEqual(post["text"].count("［已遮蔽］"), 1)
        self.assertEqual(posts[0]["text"].count("NESTLABOUR WA"), 1)
        self.assertIn("10/12/2026", posts[0]["text"])
        self.assertIn("Proof of Q-Fever vaccination is required.", posts[3]["text"])

    def test_markdown(self):
        with TemporaryDirectory() as tmp:
            muse, review = Path(tmp) / "muse.md", Path(tmp) / "review.md"
            rows = self.muse["posts"]
            leads = ["# Muse run 2027-01-02 23:05 AWST — thread"]
            for row in rows:
                url = row["postUrl"]
                if row["id"] == "6":
                    url = url.rsplit("/", 2)[0] + "/10176887717865457/ and .../" + url.split("/")[-2] + "/"
                leads.append(f'{row["id"].rstrip("b")} {row["employer"]} | WA | {row["platform"]}\n'
                             f'  - {row["postedAt"]} summary\n    links: {url}')
            leads.append("5 Down to Earth Agribusiness | filled")
            muse.write_text("\n".join(leads))
            review.write_text("# 查核\n```json\n" + json.dumps({**self.muse, **self.review}) + "\n```\n")
            verified = social.read_review(review)
            self.assertEqual(social.ingest(social.read_muse(muse, verified), verified, DAY), self.ingest())
            muse.write_text(muse.read_text().replace("DgrNDzNGoBI", "DgrNDzNGoBIx"))
            with self.assertRaises(ValueError):
                social.read_muse(muse, verified)
            review.write_text("Publish.")
            with self.assertRaises(ValueError):
                social.read_review(review)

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
        self.assertEqual(self.ingest(), posts)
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
