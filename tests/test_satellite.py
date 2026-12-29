"""Editor imagery isolation. The tests never contact external map services."""
import base64
import math
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

import server


class SatelliteTest(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(server, "OUTPUT", self.folder / "成片"))
        app = self.enterContext(server.Server(0))
        threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(app.shutdown)
        runner = self.enterContext(sync_playwright())
        browser = runner.chromium.launch(channel="msedge")
        self.addCleanup(browser.close)
        self.page = p = browser.new_page(viewport={"width": 1200, "height": 740})
        self.errors = []
        p.on("pageerror", lambda error: self.errors.append(str(error)))
        p.set_default_timeout(8000)
        p.goto(f"http://127.0.0.1:{app.server_port}/")
        p.locator("#welcome:not([inert])").wait_for()
        # A blue road map and red satellite tiles make a leaked image easy to detect.
        satellite = p.evaluate("""async () => {
          const road=document.createElement('canvas');
          road.width=160;road.height=90;
          const c=road.getContext('2d');
          c.fillStyle='#1041fd'; c.fillRect(0,0,160,90);
          const line={...newLine(),seconds:1,points:[
            point('station',640,450,'西站'),point('station',960,450,'东站')
          ]};
          const {geo,meters}=CityMap.layout({name:'徐州',lat:34.26,lng:117.18},40,false);
          await loadProject({...emptyProject('测试地图'),geo,meters,events:[line],
            introSec:1,titleSec:0,outroSec:0,opacity:100,baseType:'image',image:road.toDataURL()});
          c.fillStyle='#ff0000';c.fillRect(0,0,160,90);
          return road.toDataURL().split(',')[1];
        }""")
        self.tile = base64.b64decode(satellite)
        self.requests = []
        self.broken = False
        p.route("https://titiler.terrascope.be/**", self.respond)

    def respond(self, route):
        bbox = parse_qs(urlparse(route.request.url).query)["BBOX"][0]
        self.requests.append(tuple(map(float, bbox.split(","))))
        route.fulfill(status=503 if self.broken else 200, headers={"Access-Control-Allow-Origin": "*"},
                      body=self.tile, content_type="image/png")

    def click(self, action):
        self.page.locator(f'[data-act="{action}"]:visible').first.click()

    def loaded(self):
        self.page.wait_for_function(
            "()=>document.querySelector('#satelliteStatus').textContent.includes('仅供编辑')"
        )

    def pixel(self):
        return self.page.evaluate("""() => {
          const m=document.getElementById('map');
          return [...m.getContext('2d').getImageData(m.width*.5,m.height*.4,1,1).data].slice(0,3)
        }""")

    def test_editor_only(self):
        p = self.page
        self.assertFalse(self.requests)
        before = p.evaluate("JSON.stringify(project)")
        base = self.pixel()
        self.assertGreater(base[2], base[0])
        self.click("preview")
        road_frame = p.evaluate("film.toDataURL()")
        self.click("edit")
        self.click("satellite")
        self.loaded()
        self.assertEqual(self.pixel(), [255, 0, 0])
        self.assertTrue(p.locator("#satelliteCredit").is_visible())
        x = math.radians(117.18) * 6378137
        y = math.asinh(math.tan(math.radians(34.26))) * 6378137
        self.assertTrue(any(a <= x <= c and b <= y <= d for a, b, c, d in self.requests))
        self.assertLessEqual(len(self.requests), 24)
        requests = len(self.requests)
        for _ in range(3):
            self.click("in")
        self.loaded()
        self.assertGreater(len(self.requests), requests)
        self.click("preview")
        self.assertFalse(p.locator("#satelliteCredit").is_visible())
        self.assertFalse(p.locator("#satelliteStatus").is_visible())
        self.assertEqual(road_frame, p.evaluate("film.toDataURL()"))
        self.click("edit")
        self.loaded()
        self.assertEqual(self.pixel(), [255, 0, 0])
        self.assertEqual(before, p.evaluate("JSON.stringify(project)"))
        self.click("export")
        p.locator('dialog [data-key="size"]').select_option("1280")
        p.locator('dialog [data-key="fps"]').select_option("24")
        self.click("render")
        p.get_by_text("视频已导出").wait_for(timeout=45000)
        movie, = server.OUTPUT.glob("*.mp4")
        data = subprocess.check_output([server.FFMPEG, "-v", "error", "-i", str(movie), "-vf",
                                        "scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])
        self.assertEqual(len(data), 48 * 3)
        for r, _, b in zip(data[::3], data[1::3], data[2::3]):
            self.assertGreater(b, r, "Every frame must use the blue road map")
        self.assertEqual(self.errors, [])

    def test_retry_and_restore(self):
        p = self.page
        self.broken = True
        self.click("satellite")
        p.wait_for_function("() => document.querySelector('#satelliteStatus').textContent.includes('加载失败')")
        self.assertGreater(self.pixel()[2], self.pixel()[0])
        self.broken = False
        p.locator("#satelliteStatus").click()
        self.loaded()
        self.assertEqual(self.pixel(), [255, 0, 0])
        # Reframe the current city as the crop editor does, without changing layer.
        n = len(self.requests)
        p.evaluate("""() => {
          const {geo,meters}=CityMap.layout({name:'徐州',lat:34.26,lng:117.18},100,true);
          Object.assign(project,{geo,meters});refresh();
        }""")
        self.loaded()
        self.assertGreater(len(self.requests), n)
        self.assertEqual(self.pixel(), [255, 0, 0])
        self.click("satellite")
        self.assertGreater(self.pixel()[2], self.pixel()[0])
        self.assertFalse(p.locator("#satelliteCredit").is_visible())
        self.assertEqual(self.errors, [])


if __name__ == "__main__":
    unittest.main()
