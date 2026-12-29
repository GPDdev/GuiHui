"""Desktop startup and lifetime. No real windows or network access are needed."""
import json
import os
import tempfile
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import Mock, patch

import desktop
import server


class DesktopTest(unittest.TestCase):
    def test_debug_port_requires_explicit_number(self):
        for raw, expected in [("", 0), ("--flag", 0), ("81", 0), ("65536", 0), ("19618", 19618)]:
            with self.subTest(raw=raw), patch.dict(os.environ, {"GUIHUI_TEST_CDP_PORT": raw}):
                self.assertEqual(desktop.test_port(), expected)

    def test_desktop_and_legacy_ports_are_independent(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(server.map_tiles, "CACHE", Path(temp) / "maps"), \
                patch("server.Server") as bind:
            bind.side_effect = [OSError(), "desktop", "desktop", "legacy"]
            self.assertEqual(server.open_editor(None, False, True), "desktop")
            port = bind.call_args.args[0]
            self.assertEqual(server.open_editor(None, False, True), "desktop")
            bind.assert_called_with(port)
            self.assertEqual(server.open_editor(None, False), "legacy")
            bind.assert_called_with(server.PORT)
            self.assertNotEqual(port, server.PORT)

    def test_native_host_owns_service_lifetime(self):
        with tempfile.TemporaryDirectory() as temp, server.Server(0) as app:
            url = f"http://{server.HOST}:{app.server_port}/"

            def native(args, **kwargs):
                self.assertEqual(args[1:3], [url, desktop.TITLE])
                self.assertEqual(Path(args[3]), Path(temp) / "GuiHui" / "WebView2")
                self.assertEqual(args[4], "0")
                conn = HTTPConnection(server.HOST, app.server_port, timeout=2)
                try:
                    conn.request("GET", "/api/status")
                    self.assertEqual(json.loads(conn.getresponse().read())["version"], server.VERSION)
                finally:
                    conn.close()
                return Mock(returncode=0)

            with patch.dict(os.environ, {"GUIHUI_TEST_CDP_PORT": "", "LOCALAPPDATA": temp}), \
                    patch("desktop.compile_host", return_value=Path(temp) / desktop.HOST), \
                    patch("desktop.subprocess.run", side_effect=native), \
                    patch.object(desktop.subprocess, "CREATE_NO_WINDOW", 0, create=True), \
                    patch.object(app, "shutdown", wraps=app.shutdown) as stop:
                desktop.run(app, url)
                stop.assert_called_once()
        self.assertEqual(app.socket.fileno(), -1)


if __name__ == "__main__":
    unittest.main()
