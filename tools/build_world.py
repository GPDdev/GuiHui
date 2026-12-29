"""Build the Sydney Metro M1 snapshot from the two public OSM directions."""
import argparse
import gzip
import json
from pathlib import Path
import re
import tempfile

if __package__:
    from .build_network import ROOT, encode, fetch, parse_osm
else:
    from build_network import ROOT, encode, fetch, parse_osm


QUERY = ('[out:json][timeout:60];rel(id:9470134,8631621)->.r;'
         '.r out geom;node(r.r);out;')
CITY = "悉尼"


def sydney(payload):
    routes = {}
    for line in parse_osm(payload):
        if line["no"] != "M1" or line["mode"] != "地铁":
            continue
        for stop in line["stations"]:
            stop["name"] = re.sub(r", Platform \d+$|(?<=Gadigal) \d$", "", stop["name"])
        routes[line["stations"][0]["name"]] = line
    # Keep geometry in the direction of the historical extensions. Stop when
    # either mapping changes so the snapshot and opening events can be reviewed.
    forward = routes.get("Tallawong")
    reverse = routes.get("Bankstown")
    if not forward or not reverse:
        raise ValueError("缺少悉尼 M1 的一个行车方向")
    names = [s["name"] for s in forward["stations"]]
    if (len(names) != 31 or len(set(names)) != 31
            or names != [s["name"] for s in reversed(reverse["stations"])]
            or names[12] != "Chatswood" or names[20] != "Sydenham"):
        raise ValueError("悉尼 M1 站序已变化，请对照开通资料复核")
    return forward


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path, default=Path(tempfile.gettempdir()) / "guihui-world")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "data/world")
    args = parser.parse_args()
    cities = json.loads(gzip.decompress((ROOT / "data/cities.json.gz").read_bytes()))
    city = next(c for c in cities if c[0] == CITY and c[5] == "AU")
    payload = fetch(args.cache_dir, CITY, QUERY)
    line = sydney(payload)
    as_of = payload["osm3s"]["timestamp_osm_base"][:10]
    entry = {"city": CITY, "lng": city[2], "lat": city[3]}
    snapshot = {**entry, "asOf": as_of, "source": "OpenStreetMap", "lines": [line]}
    filename = CITY + ".json.gz"
    index = [{**entry, "file": filename, "lines": 1, "aliases": ["Sydney", "雪梨"]}]
    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / filename).write_bytes(gzip.compress(encode(snapshot), mtime=0))
    (args.output_dir / "index.json").write_bytes(encode(index) + b"\n")
    print(f"{as_of} {CITY} M1: {len(line['stations'])} stations")


if __name__ == "__main__":
    main()
