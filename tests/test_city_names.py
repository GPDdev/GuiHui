"""Offline city lookup regression tests. No network requests are needed."""
import unittest
from unittest.mock import patch

from city_names import search


class CityNamesTest(unittest.TestCase):
    def test_city_centres(self):
        expected = {
            "徐州": (117.18, 34.27), "上海": (121.46, 31.22), "石家庄": (114.48, 38.04),
            "西安": (108.93, 34.26), "苏州": (120.60, 31.30), "深圳": (114.07, 22.55),
            "北京": (116.40, 39.91), "武汉": (114.27, 30.58), "成都": (104.07, 30.67),
            "南京": (118.78, 32.06), "广州": (113.25, 23.12), "杭州": (120.16, 30.29),
            "香港": (114.17, 22.28), "澳门": (113.55, 22.20), "台北": (121.53, 25.05),
            "东京": (139.69, 35.69), "伦敦": (-.13, 51.51), "巴黎": (2.35, 48.85),
            "重庆": (106.56, 29.56), "新加坡": (103.85, 1.29), "纽约": (-74.01, 40.71),
        }
        with patch("socket.getaddrinfo", side_effect=AssertionError("lookup must be offline")):
            for name, (lng, lat) in expected.items():
                with self.subTest(name=name):
                    first = search(name)[0]
                    self.assertEqual(name, first["name"])
                    self.assertAlmostEqual(first["lat"], lat, delta=.07)
                    self.assertAlmostEqual(first["lng"], lng, delta=.07)
                    self.assertIsInstance(first["population"], int)

    def test_spelling_and_qualifiers(self):
        for q, name in (
            ("江苏省徐州市", "徐州"), ("苏州昆山市", "昆山"), ("上海市浦东新区", "浦东"),
            ("Xī’ān", "西安"), ("XIAN", "西安"), ("  shang hai ", "上海"),
            ("Ｐａｒｉｓ", "巴黎"), ("Urumqi", "乌鲁木齐"), ("Taipei", "台北"),
            ("蘇州", "苏州"), ("Tokyo", "东京"), ("London", "伦敦"),
            ("New York", "纽约"), ("SINGAPORE", "新加坡"), ("邳州市", "邳州"),
        ):
            with self.subTest(query=q):
                self.assertEqual(search(q)[0]["name"], name)

    def test_homonyms(self):
        names = search("suzhou")
        self.assertIn("江苏", names[0]["label"])
        self.assertIn("安徽", names[1]["label"])
        self.assertEqual(search("Paris")[0]["country"], "FR")
        self.assertIn("US", {v["country"] for v in search("Paris")})
        self.assertEqual(search("宝安")[0]["name"], "宝安")
        self.assertEqual(search("徐州")[0]["label"], "徐州，江苏，中国")

    def test_partial_and_invalid(self):
        self.assertEqual(len(search("s")), 8)
        self.assertEqual(len({v["label"] for v in search("s")}), 8)
        for q in ("", "…", None, 0, "x" * 161, "并不存在的架空城市"):
            self.assertEqual(search(q), [])


if __name__ == "__main__":
    unittest.main()
