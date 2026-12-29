"""OpenFreeMap vector tiles. Network paths are fixed here and never supplied by the browser."""
import gzip
import http.client
import io
import json
import os
import re
import tempfile
import threading
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BASE = 'https://tiles.openfreemap.org/planet'
CACHE = Path(os.environ.get('LOCALAPPDATA') or Path.home() / '.cache') / 'GuiHui' / 'maps'
MAX_TILE = 8 * 1024 * 1024
TTL = 14 * 86400
_manifest_lock = threading.Lock()
_slots = threading.BoundedSemaphore(6)
_template = ''
_valid_until = 0
_last_cleanup = 0


class MapError(Exception):
    """A recoverable map service error suitable for display in the editor."""


def _fetch(url):
    request = Request(url, headers={
        'User-Agent': 'GuiHui/1.0 (https://github.com/GPDdev/GuiHui)',
        'Accept-Encoding': 'gzip'
    })
    with urlopen(request, timeout=9) as response:
        if response.status == 204:
            return b''
        data = response.read(MAX_TILE + 1)
    if data.startswith(b'\x1f\x8b'):
        with gzip.GzipFile(fileobj=io.BytesIO(data)) as z:
            data = z.read(MAX_TILE + 1)
    if len(data) > MAX_TILE:
        raise MapError('单块地图过大，请扩大取景范围后重试。')
    return data


def _cleanup():
    global _last_cleanup
    if time.time() - _last_cleanup < 3600:
        return
    _last_cleanup = time.time()
    try:
        files = [(p.stat().st_mtime, p) for p in CACHE.glob('tile-*.pbf') if not p.is_symlink()]
        total = 0
        for modified, path in sorted(files, reverse=True):
            total += path.stat().st_size
            if total > 256 * 1024 * 1024 or modified < time.time() - TTL * 4:
                path.unlink(missing_ok=True)
    except OSError:
        pass


def _manifest():
    global _template, _valid_until
    with _manifest_lock:
        if time.time() < _valid_until and _template:
            return _template
        _cleanup()
        data = json.loads(_fetch(BASE))
        link = data['tiles'][0]
        if not re.fullmatch(re.escape(BASE) + r'/[A-Za-z0-9_-]{1,80}/\{z\}/\{x\}/\{y\}\.pbf', link):
            raise MapError('地图服务的瓦片地址格式发生变化，请检查新版轨绘。')
        _template = link
        _valid_until = time.time() + 6 * 3600
        return link


def _save(path, data):
    temp = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
            temp = Path(f.name)
            f.write(data)
        temp.replace(path)
    except OSError:
        if temp:
            temp.unlink(missing_ok=True)


def tile(z, x, y):
    global _valid_until
    if (not all(type(v) is int for v in (z, x, y)) or not 7 <= z <= 14
            or not 0 <= x < (1 << z) or not 0 <= y < (1 << z)):
        raise ValueError('invalid tile')
    path = CACHE / f'tile-{z}-{x}-{y}.pbf'
    old = None
    try:
        stat = path.stat()
        if stat.st_size <= MAX_TILE:
            old = path.read_bytes()
            if time.time() - stat.st_mtime <= TTL:
                return old
    except OSError:
        pass
    with _slots:
        for attempt in range(2):
            try:
                data = _fetch(_manifest().format(z=z, x=x, y=y))
                if data and data[0] != 0x1a:
                    raise MapError('地图服务返回的数据格式不正确，请稍后重试。')
                _save(path, data)
                return data
            except HTTPError as exc:
                if exc.code in (404, 410):
                    _valid_until = 0
                if exc.code in (403, 429):
                    break
            except (OSError, http.client.HTTPException, KeyError, IndexError, TypeError, ValueError, EOFError):
                pass
            if attempt == 0:
                time.sleep(0.35)
    if old is not None:
        return old
    raise MapError('连接 OpenFreeMap 失败。请检查网络后重试，已下载的图块会保留。')
