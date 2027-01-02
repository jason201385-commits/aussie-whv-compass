"""Offline checks for the published WA snapshot and static guide."""
from collections import Counter
from datetime import date
import json
import re
import unittest

from build_kangaroo import ROOT, DATA, SPECIES, START, END, clean, aggregate, credits


class Kangaroo(unittest.TestCase):
    def test_filter(self):
        obs = dict(taxon=dict(min_species_taxon_id=42881, threatened=False), quality_grade="research",
                   license_code="cc-by", geoprivacy=None, taxon_geoprivacy="open", obscured=False,
                   positional_accuracy=10, public_positional_accuracy=10, place_ids=[6827], captive=False,
                   geojson=dict(coordinates=[115.83333, -31.91234]), observed_on=START,
                   id=1, user=dict(login="test"))
        self.assertEqual(clean(obs)["lat"], -31.9)
        self.assertEqual(clean(dict(obs, license_code="cc0"))["lon"], 115.8)
        for value in (None, "cc-by-nc", "cc-by-sa", "cc-by-nd", "all-rights-reserved"):
            self.assertIsNone(clean(dict(obs, license_code=value)))
        for update in [dict(quality_grade="casual"), dict(captive=True), dict(obscured=True),
                       dict(geoprivacy="private"), dict(taxon_geoprivacy="obscured"),
                       dict(positional_accuracy=None), dict(public_positional_accuracy=1001),
                       dict(taxon=dict(obs["taxon"], threatened=True)), dict(place_ids=[]),
                       dict(taxon=dict(min_species_taxon_id=1, threatened=False)), dict(geojson=None)]:
            self.assertIsNone(clean({**obs, **update}), update)

    def test_snapshot(self):
        snapshot = json.loads((DATA / "credits.json").read_text())
        grid = json.loads((DATA / "grid.json").read_text())
        self.assertEqual(snapshot, credits(snapshot["downloaded"], snapshot["records"]))
        self.assertEqual(grid, aggregate(snapshot))
        rows = snapshot["records"]
        self.assertEqual(len(rows), len({r["id"] for r in rows}))
        for r in rows:
            self.assertEqual(set(r), {"id", "observer", "date", "license", "species", "lat", "lon"})
            self.assertTrue(r["observer"] and r["id"] > 0)
            self.assertIn(r["license"], ("cc0", "cc-by"))
            self.assertIn(r["species"], SPECIES.values())
            self.assertTrue(date.fromisoformat(START) <= date.fromisoformat(r["date"]) <= date.fromisoformat(END))
            for key in ("lat", "lon"):
                self.assertEqual(round(r[key], 1), r[key])
        page = (ROOT / "kangaroo.html").read_text()
        self.assertIn("資料日期 <time datetime=\"" + grid["downloaded"] + "\">" + grid["downloaded"], page)
        counts = Counter(r["species"] for r in rows)
        for name in SPECIES.values():
            self.assertRegex(page, re.escape(name) + r"）(?:僅 )?" + str(counts[name]) + " 筆")
        register = json.loads((ROOT / "third-party-register.json").read_text())
        dataset = next(d for d in register["datasets"] if d["placement"].endswith("/kangaroo.html"))
        self.assertEqual(dataset["downloadedAt"], grid["downloaded"])
        self.assertTrue(dataset["attribution"] and dataset["licenseNotice"])
        self.assertTrue(dataset["credits"].endswith("/data/kangaroo/credits.json"))

    def test_sources(self):
        page = (ROOT / "kangaroo.html").read_text()
        places = re.findall(r'<li data-park="([^"]+)">(.*?)</li>', page, re.S)
        self.assertTrue(8 <= len(places) <= 15)
        for point, content in places:
            lat, lon = map(float, point.split(","))
            self.assertTrue(-36 < lat < -13 and 112 < lon < 130)
            self.assertRegex(content, r'href="https://exploreparks\.dbca\.wa\.gov\.au/[^"]+"')
        for text in ("tel:0894749055", "(08) 9474 9055", "dbca.wa.gov.au/caring-our-parks",
                     "www.accc.gov.au/", "moneysmart.gov.au/", "report-traffic-crash",
                     "data/kangaroo/grid.json", "data/kangaroo/credits.json"):
            self.assertIn(text, page)
        for name in ("index", "map", "wa-live"):
            self.assertIn('href="kangaroo.html"', (ROOT / (name + ".html")).read_text())
        self.assertNotIn("api.inaturalist.org", (ROOT / "assets/kangaroo.js").read_text() + page)


if __name__ == "__main__":
    unittest.main()
