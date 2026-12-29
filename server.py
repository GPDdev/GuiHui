"""Local preview and deterministic JPEG -> H.264 export. Python 3.10+, FFmpeg."""
import argparse
import hashlib
import base64
import json
import math
import os
import re
import secrets
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
import zlib

import map_tiles
from contextlib import closing
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit


ROOT = Path(sys.executable if getattr(sys, "frozen", False) else __file__).resolve().parent
WEB = (Path(__file__).resolve().parent / "web").resolve()
OUTPUT = ROOT / "成片"
PORT = 18758
VERSION = "1.3.0"
HOST = "127.0.0.1"
APP = "metro-history-encoder"
MB = 1024 * 1024
PDF_LOCK = threading.Lock()
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
SIZES = {(1280, 720), (1920, 1080), (2560, 1440), (3840, 2160)}
TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
         ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
         ".ico": "image/x-icon", ".png": "image/png", ".webp": "image/webp",
         ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".woff2": "font/woff2",
         ".ttf": "font/ttf", ".woff": "font/woff", ".otf": "font/otf"}


def find_ffmpeg():
    for file in (ROOT / "ffmpeg.exe", ROOT / "bin" / "ffmpeg.exe"):
        if file.is_file():
            return str(file)
    exe = shutil.which("ffmpeg")
    if not exe and os.name == "nt":
        packages = Path(os.getenv("LOCALAPPDATA", "")) / "Microsoft/WinGet/Packages"
        exe = next((str(p) for p in packages.glob("Gyan.FFmpeg*/*/bin/ffmpeg.exe")), None)
    if not exe:
        from encoder_setup import cached
        return cached()
    return exe


ENCODER_LOCK = threading.Lock()
FFMPEG = find_ffmpeg()


class RequestError(Exception):
    def __init__(self, message, code=400):
        super().__init__(message)
        self.code = code


def bitmap_png(bitmap):
    """Encode PDFium's 24-bit RGB buffer, skipping optional row padding."""
    def chunk(kind, data):
        return (struct.pack(">I", len(data)) + kind + data +
                struct.pack(">I", zlib.crc32(data, zlib.crc32(kind))))

    width, height = bitmap.width, bitmap.height
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    pixels = memoryview(bitmap.buffer).cast("B")
    rows = bytearray()
    for y in range(height):
        start = y * bitmap.stride
        rows.append(0)  # No PNG scanline filter.
        rows.extend(pixels[start:start + width * 3])
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
            chunk(b"IDAT", zlib.compress(rows, 4)) + chunk(b"IEND", b""))


def render_pdf(data, page_number):
    if b"%PDF-" not in data[:1024]:
        raise RequestError("请选择有效的 PDF 文件")
    if not re.fullmatch(r"[0-9]{1,9}", page_number) or int(page_number) < 1:
        raise RequestError("PDF 页码须为从 1 开始的整数")
    try:
        import pypdfium2 as pdfium
    except (ImportError, OSError) as exc:
        raise RequestError("未找到 PDF 渲染组件，请使用随附启动器或安装 pypdfium2。", 503) from exc
    try:
        # PDFium is not thread-safe. Keep each render and resource close in the same lock.
        with PDF_LOCK, pdfium.PdfDocument(data) as doc:
            pages = len(doc)
            if int(page_number) > pages:
                raise RequestError(f"文档共 {pages} 页，请重新选择页码")
            with closing(doc[int(page_number) - 1]) as page:
                size = page.get_size()
                if not all(math.isfinite(v) and v > 0 for v in size):
                    raise RequestError("PDF 页面尺寸无效")
                scale = math.nextafter(1900 / max(size), 0)  # PDFium rounds pixel sizes up.
                with closing(page.render(scale=scale, rev_byteorder=True,
                                         limit_image_cache=True)) as bitmap:
                    png = bitmap_png(bitmap)
    except (pdfium.PdfiumError, ValueError, OverflowError, IndexError) as exc:
        raise RequestError("无法读取该页，请检查 PDF 是否损坏或受密码保护。") from exc
    return {"pages": pages, "image": "data:image/png;base64," + base64.b64encode(png).decode("ascii")}


def validate_jpegs(data, count, width, height):
    """Validate the batch boundary and dimensions of each browser-generated JPEG."""
    pos = 0
    for _ in range(count):
        if not data.startswith(b"\xff\xd8", pos):
            raise RequestError("帧数据不是完整的 JPEG 图片")
        pos += 2
        dimensions_ok = False
        while pos + 3 < len(data) and data[pos] == 255:
            marker = data[pos + 1]
            size = int.from_bytes(data[pos + 2:pos + 4], "big")
            if size < 2 or pos + 2 + size > len(data):
                raise RequestError("JPEG 帧头不完整")
            if marker in (192, 193, 194):
                h = int.from_bytes(data[pos + 5:pos + 7], "big")
                w = int.from_bytes(data[pos + 7:pos + 9], "big")
                if (w, h) != (width, height):
                    raise RequestError("画布尺寸与导出分辨率不一致")
                dimensions_ok = True
            pos += 2 + size
            if marker == 218:
                break
        end = data.find(b"\xff\xd9", pos)
        if not dimensions_ok or end < 0:
            raise RequestError("无法识别 JPEG 帧")
        pos = end + 2
    if pos != len(data):
        raise RequestError("本批图片数与声明的帧数不一致")


class Job:
    def __init__(self, settings):
        if not FFMPEG:
            raise RequestError("未找到 FFmpeg，请将 ffmpeg.exe 放在启动器同一目录后重启。", 503)
        if not isinstance(settings, dict):
            raise RequestError("导出设置无效")
        opts = [settings.get(k) for k in ("width", "height", "fps", "frames")]
        if not all(type(v) == int for v in opts):
            raise RequestError("分辨率、帧率和总帧数必须为整数")
        self.width, self.height, self.fps, self.frames = opts
        if (self.width, self.height) not in SIZES or not 1 <= self.fps <= 60:
            raise RequestError("请选择受支持的分辨率和帧率")
        if not 1 <= self.frames <= self.fps * 21600:
            raise RequestError("导出时长须在一帧到六小时之间")
        title = re.sub(r'[<>:"/\\|?*\x00-\x1f\ud800-\udfff]', "_", str(settings.get("name") or ""))
        title = title.strip().rstrip(". ")[:48] or "轨道交通发展史"
        self.id = secrets.token_hex(16)
        self.path = OUTPUT / f"{time.strftime('%Y%m%d-%H%M%S')}_{title}_{self.id[:8]}.mp4"
        OUTPUT.mkdir(exist_ok=True)
        self.work = Path(tempfile.mkdtemp(prefix=".render-", dir=OUTPUT))
        self.audio = self.work / "audio"
        self.clip = self.work / "video.mp4"
        self.log = self.work / "ffmpeg.log"
        self.process = None
        self.received = 0
        self.lock = threading.Lock()
        self.cancelled = threading.Event()
        self.touched = time.monotonic()

    def audio_input(self):
        # Disallow network URLs, playlists and concatenation from a user-selected file.
        return ["-protocol_whitelist", "file", "-format_whitelist",
                "mp3,wav,flac,ogg,aac,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,asf,aiff,ac3",
                "-i", str(self.audio)]

    def set_audio(self, body):
        if self.process:
            raise RequestError("请在提交画面前添加音频")
        self.audio.write_bytes(body)
        cmd = [FFMPEG, "-v", "error", "-nostdin", *self.audio_input(),
               "-map", "0:a:0", "-frames:a", "1", "-f", "null", "-"]
        check = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                               creationflags=HIDDEN, timeout=20)
        if check.returncode != 0:
            raise RequestError("音频无法解码，请使用可播放的 MP3、WAV、AAC、M4A、OGG 或 FLAC 文件")

    def start_encoder(self):
        duration = self.frames / self.fps
        cmd = [FFMPEG, "-hide_banner", "-loglevel", "error", "-nostdin", "-xerror",
               "-f", "mjpeg", "-framerate", str(self.fps), "-probesize", "32",
               "-threads", "2", "-i", "pipe:0"]
        if self.audio.exists():
            fade = min(duration / 4, 1.2)
            cmd += [*self.audio_input(), "-map", "0:v:0", "-map", "1:a:0",
                    "-af", f"asetpts=PTS-STARTPTS,apad,atrim=end={duration:.9f},"
                           f"afade=t=out:st={duration-fade:.9f}:d={fade:.9f}",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"]
        else:
            cmd += ["-map", "0:v:0", "-an"]
        cmd += ["-map_metadata", "-1", "-vf",
                "scale=iw:ih:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,"
                "format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709",
                "-color_trc", "bt709", "-color_range", "tv", "-c:v", "libx264",
                "-threads", "8", "-preset", "veryfast", "-crf", "15", "-movflags", "+faststart",
                str(self.clip)]
        with self.log.open("wb") as log:
            self.process = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                            stderr=log, creationflags=HIDDEN)

    def encode_error(self):
        if self.cancelled.is_set():
            raise RequestError("导出已取消", 409)
        if self.log.exists():
            with self.log.open("rb") as f:
                f.seek(max(0, self.log.stat().st_size - 2000))
                print(f.read().decode("utf-8", errors="replace"))
        raise RequestError("FFmpeg 编码失败，请检查磁盘空间、音频格式和 libx264 支持。", 500)

    def write(self, data, start, count):
        if start != self.received or not 1 <= count <= 64 or start + count > self.frames:
            raise RequestError("帧序号或帧数不匹配，请重新导出", 409)
        validate_jpegs(data, count, self.width, self.height)
        if not self.process:
            self.start_encoder()
        if self.cancelled.is_set():
            raise RequestError("导出已取消", 409)
        try:
            self.process.stdin.write(data)
        except OSError:
            self.encode_error()
        self.received += count
        return {"received": self.received}

    def finish(self):
        if self.received != self.frames:
            raise RequestError(f"帧数不足，已收到 {self.received}/{self.frames} 帧")
        try:
            self.process.stdin.close()
        except OSError:
            self.encode_error()
        if self.process.wait(timeout=300) or self.cancelled.is_set() or not self.clip.is_file():
            self.encode_error()
        self.clip.rename(self.path)
        return {"name": self.path.name, "path": str(self.path),
                "url": "/api/download/" + quote(self.path.name)}

    def interrupt(self):
        self.cancelled.set()
        if self.process and self.process.poll() is None:
            self.process.kill()

    def cleanup(self):
        self.interrupt()
        if self.process:
            self.process.wait()
            try:
                self.process.stdin.close()
            except OSError:
                pass
        # Windows may retain the last FFmpeg file handle briefly after process exit.
        for delay in (0, 0.03, 0.1, 0.4):
            if delay:
                time.sleep(delay)
            try:
                shutil.rmtree(self.work)
                return
            except FileNotFoundError:
                return
            except OSError:
                continue
        print(f"临时目录仍被占用，稍后可清理 {self.work}")


class Server(ThreadingHTTPServer):
    def __init__(self, port):
        self.jobs = {}
        self.guard = threading.Lock()
        super().__init__((HOST, port), Handler)

    def server_bind(self):
        if os.name == "nt":
            self.allow_reuse_address = False
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def remove(self, job):
        with self.guard:
            if self.jobs.pop(job.id, None) is None:
                return
        job.cleanup()

    def reap(self, shutdown=False):
        with self.guard:
            current = list(self.jobs.values())
        for job in current:
            if shutdown:
                job.interrupt()
            if job.lock.acquire(blocking=shutdown):
                try:
                    if shutdown or time.monotonic() - job.touched > 600:
                        self.remove(job)
                finally:
                    job.lock.release()

    def service_actions(self):
        self.reap()

    def server_close(self):
        super().server_close()
        self.reap(shutdown=True)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 60

    def log_message(self, *args):
        pass

    def end_headers(self):
        if self.close_connection:
            self.send_header("Connection", "close")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    def check_origin(self):
        host = self.headers.get("Host")
        if host not in {f"{HOST}:{self.server.server_port}", f"localhost:{self.server.server_port}"}:
            raise RequestError("仅支持本机访问", 403)
        if self.command == "POST" and self.headers.get("Origin") != f"http://{host}":
            raise RequestError("拒绝跨站请求", 403)

    def reply(self, code, data):
        payload = json.dumps({"ok": code == 200, **data}, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def serve_file(self, path, content_type, download=False):
        if not path.is_file() or path.is_symlink():
            raise RequestError("文件不存在", 404)
        with path.open("rb") as file:
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(os.fstat(file.fileno()).st_size))
            if download:
                self.send_header("Content-Disposition", "attachment; filename*=UTF-8''" + quote(path.name))
            self.end_headers()
            if self.command != "HEAD":
                shutil.copyfileobj(file, self.wfile, MB)

    def get(self, path):
        if path == "/api/status":
            return {"app": APP, "version": VERSION, "ffmpeg": bool(FFMPEG), "folder": str(OUTPUT)}
        if re.fullmatch(r"/api/download/\d{8}-\d{6}_[^/\\:\x00]+_[a-f0-9]{8}\.mp4", path):
            return self.serve_file(OUTPUT / path.split("/")[-1], "video/mp4", True)
        if not path.startswith("/") or any(c in path for c in ("//", "\\", ":", "\0")):
            raise RequestError("无效路径", 404)
        file = (WEB / (path[1:] or "index.html")).resolve()
        if not file.is_relative_to(WEB) or file.suffix.lower() not in TYPES:
            raise RequestError("文件不存在", 404)
        return self.serve_file(file, TYPES[file.suffix.lower()])

    def body(self, limit):
        length = int(self.headers.get("Content-Length", 0))
        if "Transfer-Encoding" in self.headers or not 0 <= length <= limit:
            raise RequestError("上传文件或帧批次过大", 413)
        data = self.rfile.read(length)
        if len(data) != length:
            raise RequestError("没有收到完整内容")
        return data

    def post(self, path, query):
        global FFMPEG
        if path == "/api/encoder":
            self.body(0)
            from encoder_setup import install
            with ENCODER_LOCK:
                if not FFMPEG:
                    try:
                        FFMPEG = install()
                    except RuntimeError as exc:
                        raise RequestError(str(exc), 502) from exc
            return {"ffmpeg": bool(FFMPEG)}
        if path in ("/api/cities", "/api/tile", "/api/metro"):
            data = json.loads(self.body(2048))
            if not isinstance(data, dict):
                raise RequestError("请求参数无效")
            if path == "/api/metro":
                from metro_data import catalog, network_for
                if data.get("list") is True:
                    return {"cities": [{"name": c["city"], "lines": c["lines"]} for c in catalog()]}
                return {"network": network_for(data.get("name"), data.get("lng"), data.get("lat"))}
            if path == "/api/cities":
                from city_names import search
                term = data.get("query")
                if not isinstance(term, str) or not 1 <= len(term.strip()) <= 100:
                    raise RequestError("请输入城市名")
                return {"cities": search(term.strip())}
            try:
                tile = map_tiles.tile(data.get("z"), data.get("x"), data.get("y"))
            except map_tiles.MapError as exc:
                raise RequestError(str(exc), 502) from exc
            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.mapbox-vector-tile")
            self.send_header("Content-Length", str(len(tile)))
            self.end_headers()
            self.wfile.write(tile)
            return
        if path == "/api/pdf":
            if int(self.headers.get("Content-Length", 0)) > 32 * MB:
                raise RequestError("PDF 文件不能超过 32 MiB", 413)
            number = parse_qs(query, keep_blank_values=True).get("page", ["1"])[0]
            return render_pdf(self.body(32 * MB), number)
        if path == "/api/open":
            self.body(0)
            OUTPUT.mkdir(exist_ok=True)
            if os.name != "nt":
                raise RequestError(f"请打开目录 {OUTPUT}", 501)
            os.startfile(OUTPUT)
            return {}
        if path == "/api/start":
            settings = json.loads(self.body(16384))
            with self.server.guard:
                if len(self.server.jobs) >= 3:
                    raise RequestError("正在导出的任务过多，请先完成或取消已有任务", 429)
                job = Job(settings)
                self.server.jobs[job.id] = job
            return {"id": job.id}
        match = re.fullmatch(r"/api/(audio|frames|finish|cancel)/([0-9a-f]{32})", path)
        if not match:
            raise RequestError("接口不存在", 404)
        action, key = match.groups()
        with self.server.guard:
            job = self.server.jobs.get(key)
        if not job:
            if action == "cancel":
                self.body(0)
                return {}
            raise RequestError("导出任务已结束或已超时", 404)
        if action == "cancel":
            self.body(0)
            job.interrupt()
        with job.lock:
            try:
                if action == "cancel":
                    self.server.remove(job)
                    return {}
                if job.cancelled.is_set():
                    raise RequestError("导出已取消", 409)
                if action == "audio":
                    job.set_audio(self.body(256 * MB))
                    return {}
                if action == "frames":
                    params = parse_qs(query)
                    start = int(params.get("start", ["-1"])[0])
                    count = int(params.get("count", ["-1"])[0])
                    return job.write(self.body(128 * MB), start, count)
                self.body(0)
                output = job.finish()
                self.server.remove(job)
                return output
            except Exception:
                self.server.remove(job)
                raise
            finally:
                job.touched = time.monotonic()

    def dispatch(self):
        try:
            self.check_origin()
            url = urlsplit(self.path)
            path = unquote(url.path)
            result = self.post(path, url.query) if self.command == "POST" else self.get(path)
            if result is not None:
                self.reply(200, result)
            return
        except RequestError as exc:
            code, message = exc.code, str(exc)
        except (ValueError, OverflowError, RecursionError):
            code, message = 400, "请求参数无效"
        except ConnectionError:
            self.close_connection = True
            return
        except subprocess.TimeoutExpired:
            code, message = 504, "媒体处理超时，请检查文件后再试"
        except OSError as exc:
            code, message = 500, f"本地读写失败，请检查磁盘空间及目录权限。{exc}"
        self.close_connection = True
        self.reply(code, {"error": message})

    do_GET = do_HEAD = do_POST = dispatch


def matching_instance(port):
    """Do not reopen a pre-map launcher that used the same app ID."""
    conn = HTTPConnection(HOST, port, timeout=0.7)
    try:
        conn.request("GET", "/api/status")
        status = json.loads(conn.getresponse().read(2048))
        return (isinstance(status, dict) and status.get("app") == APP
                and status.get("folder") == str(OUTPUT) and status.get("version") == VERSION)
    except (OSError, ValueError, HTTPException):
        return False
    finally:
        conn.close()


def open_editor(port, browser, desktop_window=False):
    # Browser drafts are scoped to an origin. Remember a fallback across launches.
    key = hashlib.sha256(os.path.normcase(str(ROOT)).encode()).hexdigest()[:20]
    # The desktop app has its own persistent profile and preferred port, independent
    # of which folder the executable is launched from or any older browser editions.
    state = map_tiles.CACHE.parent / "ports" / ("desktop" if desktop_window else key)
    first = PORT + 10 if desktop_window else PORT
    candidates = [port] if port is not None else list(range(first, first + 5))
    if port is None:
        try:
            last = int(state.read_text("ascii"))
            if last in candidates:
                candidates.remove(last)
                candidates.insert(0, last)
        except (OSError, ValueError):
            pass
    for candidate in candidates:
        try:
            server = Server(candidate)
        except OSError:
            if browser and matching_instance(candidate):
                webbrowser.open(f"http://{HOST}:{candidate}/")
                return None
            continue
        if port is None and (candidate != first or state.exists()):
            try:
                state.parent.mkdir(parents=True, exist_ok=True)
                state.write_text(str(candidate), "ascii")
            except OSError:
                print("未能记住本次端口，退出前请按 Ctrl+S 另存工程。")
        return server
    raise SystemExit("本机端口被占用，请关闭旧窗口或用 --port 指定其他端口。")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--no-browser", action="store_true", help="只启动本机服务")
    mode.add_argument("--browser", action="store_true", help="使用系统浏览器")
    args = parser.parse_args()
    if not (WEB / "index.html").is_file():
        raise SystemExit("找不到 web/index.html，请把启动器和 web 文件夹放在同一目录。")
    if args.port is not None and not 0 <= args.port <= 65535:
        parser.error("端口超出范围")
    desktop_window = os.name == "nt" and not (args.browser or args.no_browser)
    if desktop_window:
        import desktop
        if desktop.focus_existing():
            return
    server = open_editor(args.port, not desktop_window and not args.no_browser, desktop_window)
    if server is None:
        return
    with server:
        url = f"http://{HOST}:{server.server_port}/"
        if desktop_window:
            desktop.run(server, url)
            return
        print(f"地铁线路发展史合成器\n\n  {url}\n  成片保存在 {OUTPUT}\n", flush=True)
        if server.server_port != PORT:
            print("不同端口的草稿各自保存。请按 Ctrl+S 另存重要工程，方便在其他窗口继续编辑。")
        if not FFMPEG:
            print("可在导出视频时下载 FFmpeg，或将 ffmpeg.exe 放在启动器旁并重启。")
        print("使用时请保持此窗口开启。退出时请按 Ctrl+C。", flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, SystemExit) as error:
        if (os.name == "nt" and sys.stderr is None and "--no-browser" not in sys.argv
                and not (isinstance(error, SystemExit) and error.code == 0)):
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, str(error), "轨绘启动失败", 0x10)
            raise SystemExit(1) from error
        raise
