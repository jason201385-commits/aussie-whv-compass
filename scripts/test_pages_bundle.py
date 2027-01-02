"""Regression tests for the public Pages artifact."""

from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from urllib.parse import unquote, urljoin, urlsplit

from build_pages_site import ROOT, build


class SiteLinks(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.base = f"https://www.aussiewhvcompass.com/{page}"
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ("href", "src", "poster", "action", "data-src") and value:
                url = urlsplit(urljoin(self.base, value))
                if url.hostname in ("www.aussiewhvcompass.com", "aussiewhvcompass.com"):
                    self.paths.add(unquote(url.path).lstrip("/"))


class PagesBundleTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.out = Path(temp.name) / "site"

    def test_public_site(self):
        build(self.out)
        self.assertEqual((self.out / "CNAME").read_text().strip(), "www.aussiewhvcompass.com")
        for name in (
            "data/jobs-eligible/latest.json", "data/social-jobs/posts.json", "assets/jobs.css",
            "kangaroo.html", "data/kangaroo/grid.json", "data/kangaroo/credits.json",
            "index.html", ".nojekyll", "robots.txt", "sitemap.xml", "llms.txt",
            "llms-full.txt", "ai-index.json", "answers.json", "community-directory.json",
            "content-status.json", "third-party-register.json", "crawler-policy.txt",
        ):
            self.assertTrue((self.out / name).is_file(), name)
        for page in ROOT.glob("*.html"):  # Includes wa-live.html when present.
            if not page.name.startswith(".") and not page.is_symlink() and page.is_file():
                self.assertTrue((self.out / page.name).is_file(), page.name)
        for name in ("assets", "ai", "lang"):
            self.assertTrue(any((self.out / name).iterdir()), name)
        for name in ("worker", ".github", "scripts", "docs", ".git", "node_modules",
                     ".env", "README.md", "LICENSE"):
            self.assertFalse((self.out / name).exists(), name)

    def test_local_links_resolve_in_bundle(self):
        build(self.out)
        for page in self.out.rglob("*.html"):
            links = SiteLinks(page.relative_to(self.out).as_posix())
            links.feed(page.read_text(encoding="utf-8"))
            links.close()
            for target in links.paths:
                self.assertTrue((self.out / target).exists(), f"{page} links to missing {target}")

    def test_optional_data_and_nested_exclusions(self):
        root = self.out.parent / "source"
        root.mkdir()
        for name in ("assets", "ai", "lang", "data/wa"):
            (root / name).mkdir(parents=True)
        for source in ROOT.iterdir():
            if source.is_file() and source.suffix in (".txt", ".json", ".xml"):
                (root / source.name).touch()
        (root / "CNAME").write_text("www.aussiewhvcompass.com")
        (root / "index.html").touch()
        (root / "wa-live.html").touch()
        (root / ".private.html").touch()
        data = root / "data/wa"
        (data / "latest.json").write_text("{}")
        for name in (".env", ".env.local", "secret.env", ".hidden", "worker",
                     "scripts", "docs", ".github", ".git", "node_modules"):
            (data / name).mkdir()
            (data / name / "private.txt").touch()
        (data / "linked.txt").symlink_to(root / "CNAME")
        build(self.out, root)
        self.assertTrue((self.out / "wa-live.html").is_file())
        self.assertFalse((self.out / ".private.html").exists())
        self.assertEqual([p.name for p in (self.out / "data/wa").iterdir()], ["latest.json"])
        (root / "CNAME").write_text("incorrect.example")
        with self.assertRaisesRegex(ValueError, "CNAME"):
            build(self.out.parent / "invalid", root)

    def test_reject_stale_output(self):
        self.out.mkdir()
        (self.out / "worker").mkdir()
        with self.assertRaisesRegex(ValueError, "empty"):
            build(self.out)


if __name__ == "__main__":
    unittest.main()
