"""Exercise the opt-in download path without a network or real encoder."""

import hashlib
import io
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import urllib.error
import zipfile

import encoder_setup as setup


@unittest.skipIf(os.name != "nt", "Windows x64 optional encoder")
class EncoderSetupTest(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(TemporaryDirectory())
        self.root = Path(temp) / "中文目录"
        self.enterContext(patch.dict(os.environ, LOCALAPPDATA=str(self.root)))
        self.binary = b"FFmpeg test fixture"
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr(setup.MEMBER, self.binary)
            z.writestr("../../unexpected.exe", b"extra")
        self.wheel = archive.getvalue()
        self.enterContext(patch.multiple(
            setup, WHEEL_BYTES=len(self.wheel), EXE_BYTES=len(self.binary),
            WHEEL_SHA256=hashlib.sha256(self.wheel).hexdigest(),
            EXE_SHA256=hashlib.sha256(self.binary).hexdigest(),
        ))
        self.fetch = self.enterContext(patch("encoder_setup.urllib.request.urlopen"))
        self.respond(self.wheel)

    def respond(self, data):
        response = io.BytesIO(data)
        response.status = 200
        response.geturl = lambda: setup.URL
        self.fetch.return_value = response

    def test_single_file_and_cached_reuse(self):
        self.assertIsNone(setup.cached())
        self.fetch.assert_not_called()
        exe = Path(setup.install())
        self.assertTrue(exe.is_relative_to(self.root))
        self.assertEqual(exe.read_bytes(), self.binary)
        self.assertEqual([p for p in self.root.rglob("*") if p.is_file()], [exe])
        self.assertEqual(setup.cached(), str(exe))
        self.assertEqual(setup.install(), str(exe))
        self.fetch.assert_called_once()
        exe.write_bytes(b"X" * len(self.binary))
        self.assertIsNone(setup.cached())

    def test_reject_tamper_or_oversized(self):
        for payload in [self.wheel[:-1], self.wheel + b"x", b"x" * len(self.wheel)]:
            with self.subTest(size=len(payload)):
                self.respond(payload)
                with self.assertRaises(RuntimeError):
                    setup.install()
                self.assertIsNone(setup.cached())
                self.assertFalse(any(p.is_file() for p in self.root.rglob("*")))

    def test_encoder_check_before_replace(self):
        dest = setup._path()
        dest.parent.mkdir(parents=True)
        dest.write_bytes(b"existing")
        with patch.object(setup, "EXE_SHA256", "0"*64):
            with self.assertRaisesRegex(RuntimeError, "校验失败"):
                setup.install()
        self.assertEqual(dest.read_bytes(), b"existing")

    def test_unavailable(self):
        self.fetch.side_effect = urllib.error.URLError("offline")
        with self.assertRaisesRegex(RuntimeError, "网络"):
            setup.install()
        self.assertIsNone(setup.cached())
