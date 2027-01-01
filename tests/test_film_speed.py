"""Run python -B -m unittest discover -s tests -p test_film_speed.py -v."""
import json
import subprocess
import unittest
from array import array
from unittest.mock import patch

import server
import test_editor


class FilmSpeedTest(unittest.TestCase):
    setUp = test_editor.StudioTest.setUp
    click = test_editor.StudioTest.click
    upload = test_editor.StudioTest.upload
    project = test_editor.StudioTest.project

    def test_settings_preview_and_reload(self):
        p = self.page
        test_editor.StudioTest.demo(self)
        original = self.project()
        duration = p.evaluate("book.total")
        p.select_option("#speed", "0.25")
        elapsed = p.evaluate("""()=>{
            play();cancelAnimationFrame(anim);tickTime(last+800);pause();return now
        }""")
        self.assertAlmostEqual(elapsed, .2)
        self.assertEqual(p.evaluate("book.total"), duration)
        self.click("film-speed")
        p.select_option("dialog [data-key=filmSpeed]", "0.5")
        self.click("apply-settings")
        self.assertEqual(p.evaluate("[now,book.total]"), [.4, duration * 2])
        self.assertEqual(p.inner_text("#filmRate"), "成片 0.5×")
        self.click("undo")
        p.wait_for_function("book.filmSpeed===1")
        self.click("redo")
        p.wait_for_function("book.filmSpeed===.5")
        saved = self.project()
        self.assertEqual(saved["filmSpeed"], .5)
        self.assertEqual(saved["events"], original["events"])
        self.click("project")
        self.upload("load", self.dir / "本地工程.rail.json")
        p.locator("dialog").wait_for(state="hidden")
        self.assertEqual(p.input_value("#speed"), "1")
        self.assertEqual(p.evaluate("book.total"), duration * 2)
        self.assertEqual(self.errors, [])

    def test_all_scene_types_and_legacy_file(self):
        p = self.page
        self.assertTrue(p.evaluate("""()=>{
            const p=example(),l=p.events[0];
            delete p.filmSpeed;
            p.events.push({...Chronicle.make(),target:l.id,link:stations(l)[0].link,name:'新站'});
            const base=compile(validateProject(p));
            if(base.filmSpeed!==1||new Set(base.scenes.map(s=>s.type)).size!==6)return false;
            for(const rate of [0,-1,10,'0.5',null]){
                try{validateProject({...p,filmSpeed:rate});return false}catch{}
            }
            const close=(a,b)=>Math.abs(a-b)<1e-7;
            return [.25,.5,.75,1,1.25,1.5,2].every(rate=>{
                const b=compile(validateProject({...p,filmSpeed:rate}));
                return close(b.total*rate,base.total)&&b.scenes.every((s,i)=>{
                    const normal=base.scenes[i];
                    return close(s.start*rate,normal.start)&&close(s.seconds*rate,normal.seconds)
                        &&timeState(b,s.start).scene===s
                        &&close(timeState(b,s.start+s.seconds/2).sec,normal.seconds/2);
                });
            });
        }"""))
        self.assertEqual(self.errors, [])

    def test_city_direct_export_can_be_slowed_or_cancelled(self):
        p = self.page
        with patch("map_tiles.tile", return_value=test_editor.water_tile()):
            p.fill("#startCity", "徐州")
            p.press("#startCity", "Enter")
            p.locator("#cross").wait_for()
            self.click("city-export")
            p.locator("dialog [data-act=render]:enabled").wait_for()
        self.assertEqual(p.input_value("dialog [data-key=filmSpeed]"), "0.75")
        initial = p.inner_text("#filmDuration")
        p.select_option("dialog [data-key=filmSpeed]", "0.25")
        self.assertNotEqual(p.inner_text("#filmDuration"), initial)
        self.click("close")
        self.assertEqual(p.evaluate("project.filmSpeed"), .75)
        self.assertEqual(self.errors, [])

    def test_encoded_frames_and_unscaled_audio(self):
        p = self.page
        p.evaluate("""()=>loadProject({...emptyProject(),introSec:1,titleSec:1,outroSec:0,
            events:[{...newLine(),seconds:1,points:[
                point('station',400,400,'甲'),point('station',900,400,'乙')]}]})""")
        self.click("settings")
        self.assertEqual(p.inner_text("#filmDuration"), "00:03.0")
        p.fill("dialog [data-key=titleSec]", "0")
        self.assertEqual(p.inner_text("#filmDuration"), "00:02.0")
        self.click("apply-settings")
        p.select_option("#speed", "2")
        self.click("export")
        for key, val in (("size", "1280"), ("fps", "24"), ("filmSpeed", "0.5")):
            p.select_option(f"dialog [data-key={key}]", val)
        self.assertEqual(p.inner_text("#filmDuration"), "00:04.0")
        tone = self.dir / "test.wav"
        subprocess.check_call([server.FFMPEG, "-v", "error", "-f", "lavfi", "-i",
                               "sine=frequency=500:duration=6", tone])
        self.upload("audio", tone)
        p.locator("#audioStatus [data-act=no-audio]").wait_for()
        self.click("render")
        p.get_by_text("视频已导出").wait_for(timeout=45000)
        output, = server.OUTPUT.glob("*.mp4")
        video, audio = json.loads(subprocess.check_output([
            "ffprobe", "-v", "error", "-show_streams", "-of", "json", output]))["streams"]
        self.assertEqual(int(video["nb_frames"]), 96)
        self.assertAlmostEqual(float(audio["duration"]), 4, delta=.03)
        samples = array("h", subprocess.check_output([
            server.FFMPEG, "-v", "error", "-i", output, "-ss", "1", "-t", "1",
            "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"]))
        cycles = sum(a < 0 <= b for a, b in zip(samples, samples[1:]))
        self.assertAlmostEqual(cycles, 500, delta=2)
        self.assertEqual(p.evaluate("project.filmSpeed"), .5)
        self.assertEqual(self.errors, [])
