import unittest
from tools.history_coverage import ROOT, build
from metro_data import catalog, history_index, load


class HistoricalDataTest(unittest.TestCase):
    def test_full_coverage_and_documented_counts(self):
        index, doc = build()
        self.assertEqual(index, history_index())
        self.assertEqual(len(index), len(catalog()))
        self.assertEqual(doc, (ROOT / "docs/history-coverage.md").read_text("utf-8"))
        for city in index:
            self.assertGreater(city["openings"], 0)

    def test_teda_old_alignment(self):
        past = load("metro", "天津.json.gz")["past"]
        old = [(int(i), s) for i, s in past["patches"].items() if s["no"] == "泰达1"]
        self.assertEqual(len(old), 2)
        self.assertEqual(len({p["key"] for _, s in old for p in s["points"] if "key" in p}), 14)
        for i, _ in old:
            dates = {(c["date"], c["kind"]) for c in past["changes"] if c["target"] == i}
            self.assertIn(("2023-06-01", "suspend"), dates)
            self.assertIn(("2025-11", "demolish"), dates)

    def test_original_station_names_per_line(self):
        city = load("metro", "西安.json.gz")
        earlier = city["past"]["patches"]
        for no, name in [("2", "北客站"), ("4", "北客站（北广场）")]:
            self.assertTrue(any(p.get("name") == name for s in earlier.values()
                                if s.get("originNo", s["no"]) == no for p in s["points"]))

    def test_old_route_keeps_replacement_geometry(self):
        city = load("metro", "上海.json.gz")
        event = next(c for c in city["past"]["changes"] if c["kind"] == "reroute")
        old = city["past"]["patches"][str(event["target"])]
        self.assertNotEqual(old["points"][event["start"]+1:event["end"]], event["points"])
        self.assertEqual({old["points"][i]["name"] for i in (event["start"], event["end"])},
                         {"龙阳路", "张江高科"})
