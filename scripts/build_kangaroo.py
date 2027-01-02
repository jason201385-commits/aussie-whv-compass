"""Refresh with --download. Default rebuild uses the committed coarse snapshot only."""
import argparse
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
from time import sleep
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/kangaroo"
SPECIES = {42881: "Macropus fuliginosus", 1453439: "Osphranter rufus"}
START, END = "2023-01-01", "2026-12-31"
API = "https://api.inaturalist.org/v1/observations"


def clean(obs):
    taxon = obs.get("taxon") or {}
    species = SPECIES.get(taxon.get("min_species_taxon_id"))
    if (not species or taxon.get("threatened") is not False
            or obs.get("quality_grade") != "research" or obs.get("captive") is not False
            or obs.get("license_code") not in ("cc0", "cc-by")
            or obs.get("obscured") is not False or obs.get("taxon_geoprivacy") != "open"
            or obs.get("geoprivacy") not in (None, "open")
            or 6827 not in obs.get("place_ids", [])
            or not (obs.get("user") or {}).get("login")):
        return
    for key in ("positional_accuracy", "public_positional_accuracy"):
        accuracy = obs.get(key)
        if type(accuracy) not in (float, int) or not 0 < accuracy <= 1000:
            return
    try:
        day = date.fromisoformat(obs["observed_on"]).isoformat()
        lon, lat = obs["geojson"]["coordinates"]
        if START <= day <= END and -36 < lat < -13 and 112 < lon < 130:
            return dict(id=obs["id"], observer=obs["user"]["login"], license=obs["license_code"],
                        species=species, date=day, lat=round(lat, 1), lon=round(lon, 1))
    except (TypeError, ValueError, KeyError):
        return


def download():
    records = {}
    for name in SPECIES.values():
        for page in range(1, 51):
            query = urlencode(dict(taxon_name=name, place_id=6827, quality_grade="research",
                                   license="cc0,cc-by", d1=START, d2=END, per_page=200,
                                   order_by="id", order="desc", page=page))
            sleep(2)
            request = Request(API + "?" + query, headers={
                "User-Agent": "AussieWHVCompass/1.0 (+https://www.aussiewhvcompass.com/about.html)"})
            with urlopen(request, timeout=90) as response:
                result = json.load(response)
            for obs in result["results"]:
                row = clean(obs)
                if row:
                    records[row["id"]] = row
            if page * 200 >= result["total_results"]:
                break
        else:
            raise ValueError("Use a bulk export for over 10k results")
    if {r["species"] for r in records.values()} != set(SPECIES.values()):
        raise ValueError("Incomplete species coverage")
    return credits(date.today().isoformat(), sorted(records.values(), key=lambda r: r["id"]))


def credits(day, rows):
    return dict(downloaded=day, observationUrl="https://www.inaturalist.org/observations/{id}",
                licenses={"cc0": "https://creativecommons.org/publicdomain/zero/1.0/",
                          "cc-by": "https://creativecommons.org/licenses/by/4.0/"},
                records=rows)


def aggregate(snapshot):
    groups = defaultdict(lambda: defaultdict(list))
    for row in snapshot["records"]:
        groups[row["lat"], row["lon"]][row["species"]].append(row["date"])
    cells = []
    for (lat, lon), species in sorted(groups.items()):
        stats = [dict(species=name, count=len(days), first=min(days), last=max(days))
                 for name, days in sorted(species.items())]
        cells.append(dict(lat=lat, lon=lon, observations=stats))
    return dict(downloaded=snapshot["downloaded"], cells=cells)


def save(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    DATA.mkdir(parents=True, exist_ok=True)
    source = DATA / "credits.json"
    if args.download:
        save(source, download())
    save(DATA / "grid.json", aggregate(json.loads(source.read_text(encoding="utf-8"))))
