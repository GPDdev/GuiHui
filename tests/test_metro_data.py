import unittest

import city_names
from metro_data import catalog, compile_network, network_for, UNKNOWN, valid_date


def network(routes, *rules):
    def station(name):
        return dict(name=name, lng=119+(ord(name)-65)*.02, lat=31)
    lines = [dict(name="1号线", no="1", stations=list(map(station, names))) for names in routes]
    return compile_network(dict(city="测试", lines=lines), dict(lines={"1": rules}))


def names(s):
    return "".join(p.get("name", "") for p in s["points"])


class MetroDataTests(unittest.TestCase):
    def test_branch_and_infill(self):
        d = network(["ABCDEF", "HGD"],
                    {"date": "2000", "from": "A", "to": "H", "exclude": ["C"]},
                    {"date": "2006-07-01", "names": ["C"]},
                    {"date": "2012", "from": "D", "to": "F"})
        self.assertEqual(d["pending"], 0)
        self.assertEqual(d["stations"], 8)
        a, b, c = d["segments"]
        self.assertEqual((names(a), names(b), names(c)), ("ABDGH", "C", "DEF"))
        self.assertTrue(b["single"])
        self.assertEqual(len(a["points"]), 6)
        self.assertEqual(a["points"][2]["anchorKey"], b["points"][0]["key"])
        self.assertEqual(a["points"][3]["key"], c["points"][0]["key"])

    def test_named_late_station(self):
        d = network(["ABCD"], {"date": "2010", "names": list("ABD")},
                    {"date": "2016", "names": ["C"]})
        self.assertEqual([names(s) for s in d["segments"]], ["ABD", "C"])
        self.assertTrue(d["segments"][1]["single"])

    def test_clockwise_and_counterclockwise(self):
        d = network(["ABCDEA"],
                    {"date": "2004", "from": "B", "via": "E", "to": "D"},
                    {"date": "2007", "from": "B", "via": "C", "to": "D"})
        self.assertEqual(d["stations"], 5)
        self.assertEqual(d["pending"], 0)
        self.assertEqual(sum(len(s["points"])-1 for s in d["segments"]), 5)
        self.assertEqual(next(s for s in d["segments"] if "C" in names(s))["date"], "2007")

    def test_unverified_and_reversed(self):
        d = network(["ABCDEF"], {"date": "2010", "from": "D", "to": "C"},
                    {"date": "2015", "from": "A", "to": "C"},
                    {"date": "2021-02-29", "from": "D", "to": "F"})
        a, b, c = d["segments"]
        self.assertEqual(a["date"], "2010")
        self.assertEqual(names(b), "CBA")
        self.assertEqual((c["date"], d["pending"]), (UNKNOWN, 1))
        self.assertIsNone(network_for("徐州", 0, 0))
        self.assertIsNone(network_for("../metro", 117, 34))
        with self.assertRaises(ValueError):
            network_for("徐州", float("nan"), 0)

    def test_all_cities_match_offline_index(self):
        for item in catalog():
            with self.subTest(city=item["city"]):
                r = city_names.search(item["city"])[0]
                d = network_for(r["name"], r["lng"], r["lat"])
                self.assertEqual(d["city"], item["city"])
                self.assertGreater(d["lines"], 0)
                segments = d["segments"]
                self.assertEqual([s["date"] for s in segments], sorted(s["date"] for s in segments))
                ids = set()
                for s in segments:
                    self.assertTrue(valid_date(s["date"]) or s["date"] == UNKNOWN)
                    self.assertEqual(len(s["points"]) == 1, s["single"])
                    if s["source"] is not None:
                        self.assertTrue(d["sources"][s["source"]].startswith("https://"))
                    ids.update(p["key"] for p in s["points"] if "key" in p)
                self.assertEqual(len(ids), d["stations"])
