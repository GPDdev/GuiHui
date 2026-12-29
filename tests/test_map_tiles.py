"""Local map transport tests. External services are replaced with small fixed responses."""
import gzip
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import map_tiles as tiles


class MapTest(unittest.TestCase):
    def setUp(self):
        cache = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.multiple(tiles, CACHE=cache, _valid_until=0, _template='', _last_cleanup=0))

    def test_template_and_cache(self):
        template = b'{"tiles":["https://tiles.openfreemap.org/planet/test_01/{z}/{x}/{y}.pbf"]}'
        data = b'\x1a\x00'
        with patch.object(tiles, '_fetch', side_effect=[template, data]) as fetch:
            self.assertEqual(tiles.tile(12, 3381, 1632), data)
            self.assertEqual(tiles.tile(12, 3381, 1632), data)
            self.assertEqual(fetch.call_count, 2)
            self.assertTrue(fetch.call_args.args[0].endswith('/12/3381/1632.pbf'))
        file, = tiles.CACHE.glob('*.pbf')
        os.utime(file, (1, 1))
        with patch.object(tiles, '_fetch', side_effect=OSError), patch.object(tiles.time, 'sleep'):
            self.assertEqual(tiles.tile(12, 3381, 1632), data)

    def test_validation(self):
        with patch.object(tiles, '_fetch', return_value=b'{"tiles":["file:///unused"]}'):
            with self.assertRaises(tiles.MapError):
                tiles.tile(12, 3381, 1632)
        for args in ((17, 0, 0), (10, 0, -1), (11, 2048, 0), (12, 'x', 5)):
            with self.assertRaises(ValueError):
                tiles.tile(*args)

    def test_gzip_and_unavailable(self):
        res = io.BytesIO(gzip.compress(b'\x1a\x00'))
        res.status = 200
        with patch.object(tiles, 'urlopen', return_value=res):
            self.assertEqual(tiles._fetch(tiles.BASE), b'\x1a\x00')
        with patch.object(tiles, '_fetch', side_effect=OSError), patch.object(tiles.time, 'sleep'):
            with self.assertRaises(tiles.MapError):
                tiles.tile(12, 3381, 1632)
