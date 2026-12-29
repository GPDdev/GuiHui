"""End-to-end local tests. Run python -B -m unittest discover -s tests -p test_server.py."""
import base64
import io
import json
import struct
import subprocess
import tempfile
import threading
import unittest
import wave
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

import server


def media(source, *args):
    return subprocess.check_output([
        server.FFMPEG, "-v", "error", "-f", "lavfi", "-i", source, *args, "pipe:1"
    ])


def frame(w=1280, h=720):
    return media(f"color=0x3399dd:s={w}x{h}", "-frames:v", "1", "-c:v", "mjpeg", "-f", "image2pipe")


class EncodeTest(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.output = Path(folder) / "成片"
        self.enterContext(patch.object(server, "OUTPUT", self.output))
        self.server = self.enterContext(server.Server(0))
        t = threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True)
        t.start()
        self.addCleanup(self.server.shutdown)
        self.port = self.server.server_port
        self.conn = HTTPConnection(server.HOST, self.port, timeout=30)
        self.addCleanup(self.conn.close)

    def post(self, api, data=b"", expect=200, origin=None):
        if isinstance(data, dict):
            data = json.dumps(data).encode()
        self.conn.request("POST", "/api/" + api, data,
                          {"Origin": origin or f"http://{server.HOST}:{self.port}"})
        resp = self.conn.getresponse()
        result = json.loads(resp.read())
        self.assertEqual(resp.status, expect, result)
        self.assertEqual(result["ok"], expect == 200, result)
        return result

    def start(self, width=1280, height=720, count=24):
        return self.post("start", {"name": "测试线路/../../新线? #1", "width": width,
                                   "height": height, "fps": 24, "frames": count})["id"]

    def movie(self, w, h, audio=None, count=24):
        job = self.start(w, h, count)
        if audio:
            self.post(f"audio/{job}", audio)
        jpeg = frame(w, h)
        for start in range(0, count, 8):
            n = min(8, count - start)
            result = self.post(f"frames/{job}?start={start}&count={n}", jpeg * n)
            self.assertEqual(result["received"], start + n)
        result = self.post(f"finish/{job}")
        file = Path(result["path"])
        self.assertEqual(file.parent, self.output)
        self.assertEqual(list(self.output.iterdir()), [file])
        self.conn.request("GET", result["url"])
        response = self.conn.getresponse()
        self.assertEqual(response.status, 200)
        self.assertEqual(response.read(), file.read_bytes())
        streams = json.loads(subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", file]))["streams"]
        self.assertEqual(len(streams), 2 if audio else 1)
        video = streams[0]
        self.assertEqual((video["width"], video["height"]), (w, h))
        self.assertEqual(video["codec_name"], "h264")
        self.assertEqual(video["pix_fmt"], "yuv420p")
        self.assertEqual(int(video["nb_frames"]), count)
        self.assertAlmostEqual(float(video["duration"]), count / 24, places=4)
        if audio:
            self.assertEqual(streams[1]["codec_name"], "aac")
            self.assertAlmostEqual(float(streams[1]["duration"]), count / 24, delta=0.03)

    def test_silent(self):
        self.movie(1280, 720)

    def test_short_audio(self):
        data = io.BytesIO()
        with wave.open(data, "wb") as clip:
            clip.setparams((1, 2, 48000, 0, "NONE", ""))
            clip.writeframes(bytes(48000 // 4 * 2))
        self.movie(1920, 1080, data.getvalue())

    def test_long_audio(self):
        self.movie(1280, 720, media("anullsrc=d=3", "-f", "mp3"))

    def test_4k(self):
        self.movie(3840, 2160, count=3)

    def test_pdf(self):
        import pypdfium2 as pdfium
        data = io.BytesIO()
        with pdfium.PdfDocument.new() as doc:
            doc.new_page(300, 400).close()
            doc.new_page(800, 400).close()
            doc.save(data)
        for n, size in enumerate(((1425, 1900), (1900, 950)), 1):
            result = self.post(f"pdf?page={n}", data.getvalue())
            self.assertEqual(result["pages"], 2)
            img = base64.b64decode(result["image"].removeprefix("data:image/png;base64,"))
            self.assertTrue(img.startswith(b"\x89PNG\r\n\x1a\n"))
            self.assertEqual(struct.unpack(">II", img[16:24]), size)
        for page in ("3", "0", "1.1", ""):
            self.post("pdf?page=" + page, data.getvalue(), 400)
        self.post("pdf", b"hello", 400)
        self.post("pdf", b"%PDF-1.4 bad file", 400)
        self.conn.request("POST", "/api/pdf?page=1", headers={
            "Origin": f"http://{server.HOST}:{self.port}",
            "Content-Length": str(32 * server.MB + 1),
        })
        response = self.conn.getresponse()
        self.assertEqual(response.status, 413)
        self.assertIn("32 MiB", json.loads(response.read())["error"])
        self.assertFalse(self.output.exists())

    def test_access(self):
        self.post("start", {}, 403, "https://example.net")
        self.post("start", {}, 400)
        for path in ("/../server.py", "/%2e%2e/server.py", "/api/download/../../server.py"):
            self.conn.request("GET", path)
            response = self.conn.getresponse()
            self.assertEqual(response.status, 404)
            response.read()

    def test_cleanup(self):
        jpeg = frame()
        job = self.start()
        self.post(f"frames/{job}?start=0&count=2", jpeg * 2)
        self.post(f"cancel/{job}")
        self.post(f"cancel/{job}")
        self.post(f"finish/{job}", expect=404)
        self.post(f"audio/{self.start()}", b"bad-audio", 400)
        self.post(f"frames/{self.start()}?start=0&count=2", jpeg, 400)
        self.post(f"frames/{self.start()}?start=1&count=1", jpeg, 409)
        self.post(f"frames/{self.start(1920, 1080)}?start=0&count=1", jpeg, 400)
        self.assertEqual(list(self.output.iterdir()), [])


class LauncherTest(unittest.TestCase):
    def test_legacy_and_compatible_instances(self):
        with patch("server.HTTPConnection") as connection:
            response = connection.return_value.getresponse.return_value
            state = {"app": server.APP, "folder": str(server.OUTPUT)}
            response.read.return_value = json.dumps(state).encode()
            self.assertFalse(server.matching_instance(18758))
            state["version"] = server.VERSION
            response.read.return_value = json.dumps(state).encode()
            self.assertTrue(server.matching_instance(18758))

    def test_fallback_remembers_browser_origin(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(server.map_tiles, "CACHE", Path(tmp)/"maps"), \
                patch("server.Server") as bind, patch("server.matching_instance", return_value=False):
            bind.side_effect = [OSError(), "ok", "ok", OSError()]
            self.assertEqual(server.open_editor(None, True), "ok")
            bind.assert_called_with(server.PORT + 1)
            self.assertEqual(server.open_editor(None, True), "ok")
            bind.assert_called_with(server.PORT + 1)
            with self.assertRaises(SystemExit):
                server.open_editor(server.PORT, False)
            bind.assert_called_with(server.PORT)


if __name__ == "__main__":
    unittest.main()
