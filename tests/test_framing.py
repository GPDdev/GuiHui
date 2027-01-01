"""Exercise city framing in the editor and in real MP4 export, using offline tiles."""
import base64
import subprocess
import unittest
from unittest.mock import patch

import server
if __package__:
    from . import test_editor
else:
    import test_editor


class FramingTest(unittest.TestCase):
    click = test_editor.StudioTest.click
    upload = test_editor.StudioTest.upload
    project = test_editor.StudioTest.project

    def setUp(self):
        test_editor.StudioTest.setUp(self)
        p = self.page
        self.tiles = self.enterContext(patch("map_tiles.tile", return_value=test_editor.water_tile()))
        p.fill("#startCity", "徐州")
        p.press("#startCity", "Enter")
        p.locator("#cross").wait_for()

    def pan(self):
        p = self.page
        box = p.locator("#cityPreview").bounding_box()
        x, y = box["x"] + 200, box["y"] + 120
        p.mouse.move(x, y)
        p.mouse.down()
        p.mouse.move(x + 72, y + 20)
        p.mouse.up()
        p.locator("#cross").wait_for()

    def assert_frame(self):
        p = self.page
        camera = {"x": 800, "y": 450, "z": .8}
        self.assertEqual(p.evaluate("overview(book,'title')"), camera)
        self.assertEqual(p.evaluate("overview(book,'outro')"), camera)
        self.assertEqual(p.evaluate("[cam.x,cam.y]"), [800, 450])
        self.assertTrue(p.evaluate("cam.z===Math.min(mapCanvas.clientWidth/1600,mapCanvas.clientHeight/900)"))
        self.assertTrue(p.evaluate("""() => book.scenes.every(scene=>{
          for(let i=0;i<=100;i++){
            const {x,y,z}=phaseState(book,scene,i/100).cam;
            if(!(x-640/z>=-1e-6 && x+640/z<=1600.000001 &&
                 y-360/z>=-1e-6 && y+360/z<=900.000001))return false;
          }
          return true;
        })"""))

    def test_pan_expand_reopen_and_restore(self):
        p = self.page
        self.click("city-new")
        p.locator("#welcome").wait_for(state="hidden")
        self.assertIsNone(p.evaluate("FilmFrame.overview(book)"))
        self.assertTrue(p.evaluate("()=>{const a={x:0,y:0,z:.3};return FilmFrame.constrain(book,a)===a}"))
        initial = p.evaluate("()=>{window.originalMap=project.image;return [project.geo.lng,project.zoom,book.km]}")
        self.click("locate-city")
        p.select_option("#cityWidth", "100")
        p.check("#cityDetail")
        p.locator("#cross").wait_for()
        self.assertTrue(p.is_checked("#cityFilmFrame"))
        p.uncheck("#cityFilmFrame")
        self.pan()
        self.assertTrue(p.is_checked("#cityFilmFrame"))
        self.click("city-current")
        p.locator("dialog").wait_for(state="hidden")
        self.assertTrue(p.evaluate("project.image!==originalMap&&assets.images.has(project.image)&&!assets.images.has(originalMap)"))
        self.assertNotEqual(p.evaluate("project.geo.lng"), initial[0])
        self.assertEqual(p.evaluate("project.zoom"), initial[1])
        self.assertAlmostEqual(p.evaluate("book.km"), initial[2], places=6)
        self.assert_frame()
        saved = self.project()
        self.assertTrue(saved["geo"]["filmFrame"])
        self.assertTrue(saved["geo"]["detail"])
        self.assertEqual(saved["geo"]["span"], 100)
        self.click("undo")
        p.wait_for_function("project.image===originalMap&&assets.images.has(originalMap)&&book.project===project")
        self.assertIsNone(p.evaluate("FilmFrame.overview(book)"))
        self.click("redo")
        p.wait_for_function("project.geo.filmFrame&&book.project===project&&assets.images.has(project.image)")
        self.assert_frame()
        self.tiles.reset_mock()
        self.click("project")
        self.upload("load", self.dir / "本地工程.rail.json")
        p.locator("dialog").wait_for(state="hidden")
        self.assert_frame()
        self.click("locate-city")
        p.uncheck("#cityFilmFrame")
        self.click("city-current")
        p.locator("dialog").wait_for(state="hidden")
        self.assertIsNone(p.evaluate("FilmFrame.overview(book)"))
        self.click("undo")
        p.wait_for_function("project.geo.filmFrame&&book.project===project")
        self.assert_frame()
        self.tiles.assert_not_called()
        self.assertEqual(self.errors, [])

    def test_detail_and_satellite_do_not_change_frame(self):
        p = self.page
        p.check("#cityFilmFrame")
        self.click("city-new")
        p.locator("#welcome").wait_for(state="hidden")
        before = p.evaluate("JSON.stringify(project.events)")
        tile = p.evaluate("""()=>{
          const c=document.createElement('canvas').getContext('2d');
          c.fillStyle='red';c.fillRect(0,0,300,150);
          return c.canvas.toDataURL().split(',')[1];
        }""")
        p.route("https://titiler.terrascope.be/**", lambda route: route.fulfill(
            headers={"Access-Control-Allow-Origin": "*"}, content_type="image/png", body=base64.b64decode(tile)))
        self.click("satellite")
        p.wait_for_function("$('satelliteStatus').textContent.includes('仅供编辑')")
        self.click("locate-city")
        p.check("#cityDetail")
        p.locator("#cross").wait_for()
        self.click("city-current")
        p.locator("dialog").wait_for(state="hidden")
        self.assertEqual(p.evaluate("JSON.stringify(project.events)"), before)
        self.assertTrue(p.evaluate("project.geo.detail&&project.geo.filmFrame"))
        self.assert_frame()
        self.click("preview")
        first = p.evaluate("film.toDataURL()")
        self.click("edit")
        self.click("satellite")
        self.click("preview")
        self.assertEqual(first, p.evaluate("film.toDataURL()"))
        self.assertEqual(self.errors, [])

    def test_manual_initial_frame_and_render(self):
        p = self.page
        p.select_option("#cityWidth", "100")
        p.locator("#cross").wait_for()
        self.click("city-export")
        p.locator("#destination").wait_for()
        self.assertEqual(p.evaluate("[project.geo.span,project.filmSpeed]"), [100, .75])
        self.assert_frame()
        self.click("close")
        # Shorten the fixture and inspect the actual road raster drawn into every encoder frame.
        p.evaluate("""()=>{
          const line=project.events.find(e=>e.type==='line');
          line.seconds=1;
          Object.assign(project,{events:[line],introSec:1,titleSec:1,outroSec:1,zoom:.3});
          refresh();
          const draw=CanvasRenderingContext2D.prototype.drawImage;
          window.shots=[];
          CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
            if(this.canvas.width===1280&&img===assets.images.get(project.image))shots.push(args);
            return draw.call(this,img,...args);
          };
        }""")
        self.click("export")
        p.select_option('dialog [data-key="size"]', "1280")
        p.select_option('dialog [data-key="fps"]', "24")
        self.click("render")
        p.get_by_text("视频已导出").wait_for(timeout=45000)
        self.assertGreaterEqual(p.evaluate("shots.length"), 90)
        self.assertTrue(p.evaluate("shots.every(([x,y,w,h])=>x===0&&y===0&&w===1280&&h===720)"))
        output, = server.OUTPUT.glob("*.mp4")
        subprocess.run([server.FFMPEG, "-v", "error", "-xerror", "-i", str(output), "-f", "null", "-"], check=True)
        self.assertEqual(self.errors, [])
