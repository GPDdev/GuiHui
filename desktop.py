"""Build and launch the Windows-only WebView2 host. No Python bridge in the page."""
import ctypes
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HOST = "GuiHui.Desktop.exe"
TITLE = "轨绘  |  地铁线路发展史合成器"
# Identical to the x64 / net462 binaries from Microsoft.Web.WebView2 1.0.2957.106.
SDK = {
    "Microsoft.Web.WebView2.Core.dll":
        "cb8c852fcc4ef55d630b64d171dc11538bb25258041ed22cf31735982a2e09e3",
    "Microsoft.Web.WebView2.WinForms.dll":
        "e62056bee28ab094071144b47371009a6fbc162f9aea184719f2e86ed515f7f8",
    "runtimes/win-x64/native/WebView2Loader.dll":
        "271b57e3ec03c436a15d80cafeb9fd1618a43793233d8b05c9446f8de0a51be4",
}


def compile_host(folder):
    """Build the tiny native UI in a clean directory, before creating the one-file package."""
    from importlib.metadata import PackageNotFoundError, distribution

    try:
        sdk = distribution("pywebview").locate_file("webview/lib")
    except PackageNotFoundError as exc:
        raise RuntimeError("请先安装 pywebview==5.4，以提供 WebView2 SDK。") from exc
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    if not compiler.is_file():
        raise RuntimeError("编译窗口需要 64 位 .NET Framework 4.8。")
    folder.mkdir(parents=True, exist_ok=True)
    for name, expected in SDK.items():
        src = sdk / name
        if not src.is_file() or hashlib.sha256(src.read_bytes()).hexdigest() != expected:
            raise RuntimeError("WebView2 SDK 不匹配，请安装 pywebview==5.4。")
        shutil.copyfile(src, folder / src.name)
    args = [str(compiler), "/nologo", "/target:winexe", "/platform:x64", "/codepage:65001",
            "/optimize+", "/utf8output", "/out:" + HOST, "/win32icon:" + str(ROOT / "packaging/guihui.ico"),
            "/reference:System.Windows.Forms.dll", "/reference:System.Drawing.dll",
            "/reference:Microsoft.Web.WebView2.Core.dll", "/reference:Microsoft.Web.WebView2.WinForms.dll",
            str(ROOT / "packaging/Desktop.cs")]
    result = subprocess.run(args, cwd=folder, capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        raise RuntimeError((result.stdout + result.stderr).decode("utf-8", errors="replace"))
    return folder / HOST


def test_port():
    raw = os.getenv("GUIHUI_TEST_CDP_PORT", "")
    return int(raw) if raw.isdecimal() and len(raw) < 6 and 1024 <= int(raw) <= 65535 else 0


def focus_existing():
    """A second double-click should not switch the origin of the user's saved draft."""
    if test_port():
        return False
    user = ctypes.windll.user32
    user.FindWindowW.restype = ctypes.c_void_p
    handle = user.FindWindowW(None, TITLE)
    if not handle:
        return False
    hwnd = ctypes.c_void_p(handle)
    if user.IsIconic(hwnd):
        user.ShowWindow(hwnd, 9)  # SW_RESTORE
    user.SetForegroundWindow(hwnd)
    return True


def run(server, url):
    with tempfile.TemporaryDirectory(prefix="guihui-window-", ignore_cleanup_errors=True) as temp:
        if getattr(sys, "frozen", False):
            exe = ROOT / "desktop" / HOST
        else:
            exe = compile_host(Path(temp))
        debug = test_port()
        profile = (Path(tempfile.gettempdir()) / "GuiHui-CDP" / str(debug) if debug else
                   Path(os.getenv("LOCALAPPDATA") or Path.home() / "AppData/Local") / "GuiHui/WebView2")
        thread = threading.Thread(target=server.serve_forever, args=(0.1,), daemon=True)
        thread.start()
        try:
            result = subprocess.run([str(exe), url, TITLE, str(profile), str(debug), str(os.getpid())],
                                    cwd=exe.parent, creationflags=subprocess.CREATE_NO_WINDOW)
            if result.returncode not in (0, 1):  # Startup errors are already shown by the host.
                raise RuntimeError("独立窗口意外退出，请检查 WebView2 运行时。")
        finally:
            server.shutdown()
            thread.join()
