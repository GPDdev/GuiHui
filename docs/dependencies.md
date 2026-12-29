# 依赖和地图署名

轨绘在本地用 Canvas 绘图。`web/vendor/tiles.js` 只负责解码矢量数据，运行时无需 npm 或内容分发网络。该文件由下列包构建，许可随仓库提供。

| 包 | 版本 | 许可文本 |
| --- | --- | --- |
| @mapbox/vector-tile | 2.0.4 | [vector-tile.txt](../licenses/vector-tiles/vector-tile.txt) |
| @mapbox/point-geometry | 1.1.0 | [point-geometry.txt](../licenses/vector-tiles/point-geometry.txt) |
| pbf | 4.0.1 | [pbf.txt](../licenses/vector-tiles/pbf.txt) |

若需重新构建，请在独立的临时目录使用以下 PowerShell 命令。更新版本后核对包的授权文本，将生成文件放回 web/vendor/。

```powershell
npm install --no-audit --no-fund @mapbox/vector-tile@2.0.4 @mapbox/point-geometry@1.1.0 pbf@4.0.1 esbuild@0.25.12
@"
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
window.decodeRailTile = bytes => new VectorTile(new Pbf(bytes));
"@ | Set-Content -Encoding utf8 decode.js
npx esbuild decode.js --bundle --format=iife --target=es2020 --outfile=tiles.js
```

[OpenFreeMap](https://openfreemap.org/) 提供矢量地图服务。使用的 [OpenMapTiles 图层结构](https://openmaptiles.org/docs/schema/) 按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名，轨绘另行绘制道路、水域、绿地、地块和编辑参考点。截图、编辑器和真实地图成片均使用 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) 数据，来源数据库采用 ODbL。发布真实地图视频时，请保留画面中的来源信息，并在视频简介中加入 https://www.openstreetmap.org/copyright 。

城市索引的生成与独立许可见 [GeoNames 数据说明](../data/README.md)。单文件程序内的 Python、PyInstaller、PDFium 与 pypdfium2 许可见 [licenses](../licenses/)。FFmpeg 是独立的外部程序，不嵌入轨绘的 EXE。可选下载取自 [imageio-ffmpeg 0.8.2](https://pypi.org/project/imageio-ffmpeg/0.8.2/)，其中的 Gyan Windows x64 FFmpeg 9.0.2 使用 GPL-3.0-or-later。

## Windows 独立窗口

轨绘 1.1.0 使用 Windows Forms 和 Microsoft Edge WebView2 运行本地编辑器。用户电脑需要 .NET Framework 4.8 和 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。运行时由系统单独安装和更新，不随轨绘打包。

从源码运行桌面窗口或打包时，先执行 `python -m pip install pywebview==5.4 pypdfium2 pyinstaller`。`desktop.py` 使用系统 .NET Framework 的 `csc.exe` 编译 `packaging/Desktop.cs`。打包时仅从 pywebview 的安装目录读取和校验三个 Microsoft WebView2 SDK 文件，版本对应 [Microsoft.Web.WebView2 1.0.2957.106](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2957.106)。它们与原始 NuGet 包中的 .NET Framework 和 x64 文件逐字节一致。

- `Microsoft.Web.WebView2.Core.dll`
- `Microsoft.Web.WebView2.WinForms.dll`
- `WebView2Loader.dll`

[Microsoft SDK 许可](../licenses/webview2/LICENSE.txt) 和 [第三方声明](../licenses/webview2/NOTICE.txt) 一并打包。程序不加载 pywebview 的 Python 界面框架。开发者如只需本地 HTTP 服务，可运行 `python -B server.py --no-browser --port 18758`。
