"""Run from the project root with Python 3.11+, Playwright, Edge and FFmpeg."""
import json
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import server
from playwright.sync_api import sync_playwright


class StudioTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(server, "OUTPUT", self.dir / "成片"))
        app = self.enterContext(server.Server(0))
        threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(app.shutdown)
        runner = self.enterContext(sync_playwright())
        browser = runner.chromium.launch(channel="msedge")
        self.addCleanup(browser.close)
        p = self.page = browser.new_context(viewport={"width": 1440, "height": 875}).new_page()
        self.errors = []
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        p.set_default_timeout(6000)
        p.goto("http://127.0.0.1:%d" % app.server_port)
        p.get_by_text("已存至本机").wait_for()

    def click(self, name):
        self.page.locator('[data-act="%s"]:visible' % name).first.click()

    def field(self, name, value, scope="#inspector"):
        x = self.page.locator(scope+' [data-key="%s"]' % name)
        x.fill(str(value))
        x.press("Tab")

    def upload(self, name, file):
        with self.page.expect_file_chooser() as fc:
            self.click(name)
        fc.value.set_files(file)

    def project(self):
        with self.page.expect_download() as task:
            self.click("save")
        path = self.dir / "本地工程.rail.json"
        task.value.save_as(path)
        return json.loads(path.read_text("utf-8"))

    def blank(self):
        self.click("project")
        self.click("new")
        self.field("title", "海城地铁", "dialog")
        self.click("create")

    def test_edit(self):
        p = self.page
        self.blank()
        rect = p.locator("#map").bounding_box()
        x, y = rect['x']+180, rect['y']+220
        def add(dx, dy):
            p.mouse.click(x+dx, y+dy)
        add(0, 0)
        self.field("name", "山口")
        self.field("en", "Mountain Pass")
        add(350, 0)
        self.field("name", "海城东")
        add(165, 0)
        self.field("name", "林园")
        self.click("back")
        p.locator('[data-tool="bend"]').click()
        add(400, 140)
        p.locator('[data-tool="depot"]').click()
        add(410, 230)
        self.field("name", "西苑车辆段")
        self.click("back")
        p.locator('[data-tool="select"]').click()
        p.mouse.move(x, y)
        p.mouse.down()
        p.mouse.move(x-50, y+22, steps=8)
        p.mouse.up()
        self.click("new-line")
        add(-50, 22)
        add(-50, 152)
        self.field("name", "南港")
        self.click("back")
        self.click("extend")
        add(175, 180)
        self.click("new-plan")
        self.field("name", "海城轨道二期规划")
        data = self.project()
        self.assertEqual(data["title"], "海城地铁")
        l1, l2, extension, plan = data["events"]
        self.assertEqual([n["name"] for n in l1["points"][:3]], ["山口", "林园", "海城东"])
        self.assertEqual(l1["points"][0]["en"], "Mountain Pass")
        self.assertEqual(l1["points"][-2]["kind"], "bend")
        self.assertEqual(l1["points"][-1]["name"], "西苑车辆段")
        self.assertEqual(l1["points"][0]["link"], l2["points"][0]["link"])
        self.assertEqual(l2["points"][1]["link"], extension["points"][0]["link"])
        self.assertEqual(plan["name"], "海城轨道二期规划")
        self.assertEqual(p.locator("#overview b").nth(1).inner_text(), "5")
        self.click("delete")
        self.click("confirm-delete")
        self.click("undo")
        self.assertEqual(p.locator(".event").count(), 4)
        self.click("redo")
        self.assertEqual(p.locator(".event").count(), 3)
        self.click("project")
        self.upload("load", self.dir / "本地工程.rail.json")
        p.locator(".event").nth(3).wait_for()
        p.wait_for_timeout(400)
        p.reload()
        p.locator(".event").nth(3).wait_for()
        self.assertEqual(self.project(), data)
        self.assertEqual(self.errors, [])

    def test_intro_and_preview(self):
        p = self.page
        self.click("settings")
        intro = p.locator("dialog [data-key=introId]")
        intro.select_option(index=0)
        p.locator("dialog [data-key=from]").select_option(index=2)
        p.locator("dialog [data-key=to]").select_option(index=6)
        self.field("introSec", 4, "dialog")
        self.click("apply-settings")
        data = self.project()
        line = data["events"][0]
        stations = [v for v in line["points"] if v["kind"] == "station"]
        self.assertEqual(data["introId"], line["id"])
        self.assertEqual((data["from"], data["to"]), (stations[2]["id"], stations[7]["id"]))
        self.assertEqual(data["introSec"], 4)
        self.click("preview")
        self.assertEqual(p.locator("#caption").inner_text(), "线路片头")
        opening = p.locator("#film").screenshot()
        self.click("next")
        self.assertEqual(p.locator("#caption").inner_text(), "片名")
        self.assertNotEqual(opening, p.locator("#film").screenshot())
        self.click("next")
        self.assertIn("1号线", p.locator("#caption").inner_text())
        self.click("scene-edit")
        self.assertEqual(p.locator("#inspector [data-key=no]").input_value(), "1")
        self.assertEqual(self.errors, [])

    def test_city_project(self):
        # One synthetic water polygon repeated in each tile. No network needed.
        def field(tag, value):
            return bytes([tag * 8 + 2, len(value)]) + value

        geometry = bytes([9, 0, 0, 26, 128, 32, 0, 0, 128, 32, 255, 31, 0, 15])
        feature = b'\x18\x03' + field(4, geometry)
        data = field(3, field(1, b'water') + field(2, feature) + b'\x78\x02')
        p = self.page
        with patch('map_tiles.tile', return_value=data) as loader:
            p.fill('#quickCity', '徐州')
            p.press('#quickCity', 'Enter')
            p.locator('#cross').wait_for()
            self.assertTrue(loader.called)
            self.click("city-new")
            p.locator("dialog").wait_for(state="hidden")
            self.assertIn('徐州', p.locator('#cityTitle').inner_text())
            self.assertTrue(p.locator('#osmCredit').is_visible())
            for x in (210, 500):
                p.locator('#map').click(position={'x': x, 'y': 330})
            self.field('name', '新城站')
            coords = [float(p.locator('#inspector [data-key='+k+']').input_value()) for k in ('lng','lat')]
            self.click('locate-city')
            p.locator('#cross').wait_for()
            p.select_option('#cityWidth', '64')
            p.locator('#cross').wait_for()
            self.click('city-current')
            p.locator('dialog').wait_for(state='hidden')
            self.assertIn('64 km', p.locator('#cityTitle').inner_text())
            after = [float(p.locator('#inspector [data-key='+k+']').input_value()) for k in ('lng','lat')]
            self.assertEqual(coords, after)
            doc = self.project()
            self.assertTrue(doc['image'].startswith('data:image/png'))
        with patch('map_tiles.tile', side_effect=AssertionError('Unexpected offline tile request')) as loader:
            self.blank()
            self.click('project')
            self.upload('load', self.dir/'本地工程.rail.json')
            p.locator('#cityTitle').wait_for()
            self.click('preview')
            self.assertEqual(self.project(), doc)
            loader.assert_not_called()
        self.assertEqual(self.errors, [])

    def test_render(self):
        p = self.page
        self.blank()
        p.locator("#map").click(position={"x": 162, "y": 186})
        p.locator("#map").click(position={"x": 470, "y": 327})
        self.click("back")
        self.field("seconds", 1.5)
        self.click("settings")
        for key, value in (("introSec", 1), ("titleSec", 0), ("outroSec", 0)):
            self.field(key, value, "dialog")
        self.click("apply-settings")
        self.click("export")
        p.locator('dialog [data-key="size"]').select_option("1280")
        p.locator('dialog [data-key="fps"]').select_option("24")
        self.click("render")
        p.get_by_text("视频已导出").wait_for(timeout=45000)
        output, = server.OUTPUT.glob("*.mp4")
        meta = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", output]))["streams"][0]
        self.assertEqual((meta["codec_name"], meta["width"], meta["nb_frames"]), ("h264", 1280, "60"))
        self.assertEqual(self.errors, [])

    def test_map_and_document(self):
        p = self.page
        self.click("layers")
        geo = {"type":"FeatureCollection","features":[{"type":"Feature","properties":{"highway":"primary"},"geometry":{"type":"LineString","coordinates":[[121.1,31.1],[121.3,31.5],[121.7,31.9]]}}]}
        self.upload("map-geo", {"name":"道路.geojson","mimeType":"application/json","buffer":json.dumps(geo).encode()})
        p.locator("dialog .thumb").wait_for()
        self.click("apply-map")
        self.click("new-plan")
        doc = p.context.new_page()
        doc.set_content("<p>海城 2015</p>")
        pdf = doc.pdf()
        doc.close()
        self.upload("plan-image", {"name":"规划.pdf","mimeType":"application/pdf","buffer":pdf})
        p.locator("#pdf-preview img").wait_for()
        self.click("pdf-apply")
        p.locator("#inspector img.thumb").wait_for()
        p.locator("#inspector [data-key=pageMode]").select_option("full")
        self.click("clip")
        p.wait_for_timeout(1400)
        self.click("play")
        self.click("edit")
        data = self.project()
        self.assertEqual(data["events"][-1]["pageMode"], "full")
        self.assertAlmostEqual(data["geo"]["lng"], 121.4)
        self.assertTrue(data["events"][-1]["image"].startswith("data:image/png"))
        self.assertEqual(self.errors, [])


if __name__ == "__main__":
    unittest.main()
