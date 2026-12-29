"""Checks for matching old station names to the shipped network snapshots."""
from datetime import date
import json
from pathlib import Path
import unittest
from urllib.parse import urlparse

import metro_data


class RenameTableTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = Path(__file__).resolve().parents[1] / "data" / "renames.json"
        cls.data = json.loads(source.read_text(encoding="utf-8"))

    @staticmethod
    def resolve(segments, record):
        return {
            p["key"] for s in segments
            if not record.get("no") or s["no"] == record["no"]
            for p in s["points"] if p.get("name") == record["name"]
        }

    def test_unique_operating_station_for_every_change(self):
        for city, changes in self.data.items():
            segments = metro_data.load("metro", city + ".json.gz")["segments"]
            renamed = set()
            for row in changes:
                with self.subTest(city=city, old=row["old"]):
                    self.assertTrue(row["old"].strip())
                    self.assertNotEqual(row["old"], row["name"])
                    self.assertIsInstance(row["oldEn"], str)
                    url = urlparse(row["source"])
                    self.assertEqual(url.scheme, "https")
                    self.assertTrue(url.hostname)
                    day = date.fromisoformat(row["date"])
                    ids = self.resolve(segments, row)
                    self.assertEqual(len(ids), 1)
                    self.assertFalse(renamed.intersection(ids))
                    renamed.update(ids)
                    before = [s for s in segments if s["date"] < day.isoformat()]
                    self.assertEqual(self.resolve(before, row), ids)

    def test_dongfang_road_station_closed_until_rename(self):
        segments = metro_data.load("metro", "上海.json.gz")["segments"]
        row = next(r for r in self.data["上海"] if r["old"] == "东方路")
        self.assertEqual(row["suspended"], "2005-10-22")
        self.assertTrue(row["suspensionSource"].startswith("https://"))
        self.assertEqual(row["date"], "2006-10-28")
        self.assertLess(date.fromisoformat(row["suspended"]), date.fromisoformat(row["date"]))
        before = [s for s in segments if s["date"] < row["suspended"] and s["no"] == "2"]
        self.assertEqual(self.resolve(before, row), self.resolve(segments, row))

    def test_shanghai_distinct_stations_and_shared_platforms(self):
        segments = metro_data.load("metro", "上海.json.gz")["segments"]
        changes = {row["old"]: row for row in self.data["上海"]}
        self.assertNotEqual(self.resolve(segments, changes["徐泾东"]),
                            self.resolve(segments, changes["诸光路"]))
        self.assertNotEqual(self.resolve(segments, changes["东昌路"]),
                            self.resolve(segments, {"name": "浦东南路", "no": "14"}))
        airport = self.resolve(segments, changes["浦东国际机场"])
        self.assertEqual({s["no"] for s in segments
                          if any(p.get("key") in airport for p in s["points"])},
                         {"2", "磁浮"})


if __name__ == "__main__":
    unittest.main()
