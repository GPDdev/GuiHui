"""Build a self-contained Windows x64 launcher. FFmpeg is obtained separately."""
import argparse
import shutil
import sys
import sysconfig
from importlib.metadata import distribution
from pathlib import Path
from tempfile import TemporaryDirectory

import PyInstaller.__main__

from desktop import compile_host


ROOT = Path(__file__).resolve().parent
LICENSES = ROOT / "licenses"
PACKAGING = ROOT / "packaging"
NAME = "GuiHui-Windows-x64"


def copy_licenses(package):
    dist = distribution(package)
    matches = [p for p in dist.files if ".dist-info/licenses/" in str(p)]
    if not matches:
        raise RuntimeError(f"找不到 {package} 的许可文本，请检查安装包")
    for item in matches:
        relative = str(item).split(".dist-info/licenses/", 1)[1]
        target = LICENSES / package / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(dist.locate_file(item), target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-dir", type=Path, default=ROOT)
    args = parser.parse_args()
    if sysconfig.get_platform() != "win-amd64":
        raise SystemExit("请使用 Windows x64 版 Python 进行打包。")
    if not (ROOT / "web" / "index.html").is_file() or not (ROOT / "data" / "cities.json.gz").is_file():
        raise SystemExit("缺少前端或地名索引，请从完整源码目录运行。")
    copy_licenses("pypdfium2")
    copy_licenses("pyinstaller")
    shutil.copyfile(Path(sys.base_prefix) / "LICENSE.txt", LICENSES / "Python.txt")
    with TemporaryDirectory(prefix="metro-launcher-") as temp:
        target = Path(temp)
        compile_host(target / "desktop")
        PyInstaller.__main__.run([
            "--onefile", "--windowed", "--noupx", "--name", NAME,
            "--icon", str(PACKAGING / "guihui.ico"),
            "--version-file", str(PACKAGING / "version.txt"),
            "--add-data", f"{target / 'desktop'}:desktop",
            "--add-data", f"{ROOT / 'web'}:web",
            "--add-data", f"{ROOT / 'data'}:data",
            "--add-data", f"{LICENSES}:licenses",
            "--exclude-module", "PIL", "--exclude-module", "numpy",
            "--exclude-module", "tabulate", "--exclude-module", "wcwidth",
            "--workpath", str(target / "build"), "--distpath", str(target / "dist"),
            "--specpath", temp, str(ROOT / "server.py"),
        ])
        exe = f"{NAME}.exe"
        args.output_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(target / "dist" / exe, args.output_dir / exe)
        print(f"已更新 {args.output_dir / exe}")
