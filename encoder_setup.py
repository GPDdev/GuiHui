"""Opt-in FFmpeg download for the Windows x64 build. Never runs an installer."""

import hashlib
import http.client
import os
import threading
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

# https://pypi.org/project/imageio-ffmpeg/0.8.2/#files
# Windows x64 wheel, published by imageio. Its Gyan FFmpeg build is GPL-3.0-or-later.
URL = ("https://files.pythonhosted.org/packages/d9/07/"
       "73b19acba7237928a8199c5526d9370b842bf51db457c4cbe835d7d2b9cd/"
       "imageio_ffmpeg-0.8.2-py3-none-win_amd64.whl")
WHEEL_BYTES = 38_893_844
WHEEL_SHA256 = "c5d528e1daa9c17c71d7a600c31e1a0983ca739a20dd014159b2b7431b0b1ea7"
MEMBER = "imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe"
EXE_BYTES = 105_423_872
EXE_SHA256 = "3256173f3f8bffd7df12227c68adf68025edb1832273a9530688a7bb1ed8edec"
_LOCK = threading.Lock()


def _path() -> Path:
    base = os.getenv("LOCALAPPDATA") or Path.home() / "AppData" / "Local"
    return Path(base) / "GuiHui" / "ffmpeg" / "9.0.2" / "ffmpeg.exe"


def cached() -> str | None:
    """Only trust the pinned encoder, including on future launches."""
    try:
        exe = _path()
        if exe.is_file() and not exe.is_symlink() and exe.stat().st_size == EXE_BYTES:
            with exe.open("rb") as stream:
                sha = hashlib.sha256()
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    sha.update(chunk)
                if sha.hexdigest() == EXE_SHA256:
                    return str(exe)
    except OSError:
        pass
    return None


def _copy_checked(src, path, size, checksum):
    digest = hashlib.sha256()
    with path.open("xb") as out:
        while chunk := src.read(1024 * 1024):
            if out.tell() + len(chunk) > size:
                raise RuntimeError("FFmpeg 文件超出预期大小，已中止下载。")
            digest.update(chunk)
            out.write(chunk)
        if out.tell() != size or digest.hexdigest() != checksum:
            raise RuntimeError("FFmpeg 文件校验失败，已丢弃临时文件。请重新下载。")


def install() -> str:
    """Fetch one verified file on explicit request, without changing PATH or system files."""
    if os.name != "nt":
        raise RuntimeError("一键获取仅支持 Windows x64，请在当前系统安装 FFmpeg 后重启。")
    with _LOCK:
        existing = cached()
        if existing:
            return existing
        dest = _path()
        try:
            dest.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=dest.parent, prefix="setup-") as work:
                wheel = Path(work) / "encoder.whl"
                binary = Path(work) / "ffmpeg.exe"
                try:
                    with urllib.request.urlopen(URL, timeout=45) as response:
                        if response.geturl() != URL or response.status != 200:
                            raise RuntimeError("下载地址异常，请稍后重试。")
                        _copy_checked(response, wheel, WHEEL_BYTES, WHEEL_SHA256)
                except (urllib.error.URLError, http.client.HTTPException, TimeoutError, ConnectionError) as exc:
                    raise RuntimeError("无法从 PyPI 下载 FFmpeg。请检查网络后重试，或手动将 "
                                       "ffmpeg.exe 放在启动器旁并重启。") from exc

                # Only read the specified member; never extract or execute other wheel contents.
                with zipfile.ZipFile(wheel) as archive, archive.open(MEMBER) as src:
                    _copy_checked(src, binary, EXE_BYTES, EXE_SHA256)
                os.replace(binary, dest)
        except (zipfile.BadZipFile, KeyError) as exc:
            raise RuntimeError("FFmpeg 下载包不完整，请重试。") from exc
        except OSError as exc:
            raise RuntimeError("无法保存 FFmpeg。请检查用户目录的写入权限、网络和剩余磁盘空间。") from exc
        return str(dest)
