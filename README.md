# 轨绘 GuiHui

<div align="center">
  <img alt="版本 1.3.0" src="https://img.shields.io/badge/release-1.3.0-007565">
  <img alt="Windows x64" src="https://img.shields.io/badge/Windows-x64-2769bc">
  <img alt="Python 3.11+" src="https://img.shields.io/badge/Python-3.11%2B-346c9f">
  <img alt="MIT License" src="https://img.shields.io/badge/license-MIT-496761">
</div>

[下载 EXE](https://github.com/GPDdev/GuiHui/releases/latest/download/GuiHui-Windows-x64.exe)  |  [版本发布页](https://github.com/GPDdev/GuiHui/releases/latest)  |  [操作手册](使用说明.md)  |  [作品介绍](https://dev.hachile.org/#guihui)

[简介](#简介) / [安装](#安装) / [导入线网](#导入线网) / [历史事件](#历史事件) / [画一条线](#画一条线) / [地图与隐私](#地图与隐私) / [开发与接口](#开发与接口) / [参与改进](#参与改进) / [许可](#许可)

## 简介

轨绘是一款 Windows 轨道交通发展史视频编辑器。输入城市名，加载真实地图和已有线网，按开通日期回放线路建设过程。你可以按日期记录迁站、改名、改道和停运，让影片逐段呈现当时的站名、线形与运营里程。也可以在现有线网上设计架空支线、插入规划文件，导出 MP4。

![轨绘启动页，可以选择城市、进入新手教程或打开工程](docs/welcome.webp)

## 安装

下载 [GuiHui-Windows-x64.exe](https://github.com/GPDdev/GuiHui/releases/latest/download/GuiHui-Windows-x64.exe)，放到可写目录并双击。轨绘会打开独立的桌面窗口。关闭窗口即可退出，合成途中关闭会先提示确认。

- 单文件程序包含界面、地名索引、线网与开通表和 PDF 组件，无需安装 Python 或 Node.js。系统需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。
- 第一次加载某片城区需要联网。地图会随工程保存，之后可以离线编辑和渲染。
- 导出使用 FFmpeg。程序会查找本机编码器，找不到时可在导出页面点击“下载并启用 FFmpeg”，约 39 MB。也可以将支持 libx264 和 AAC 的 ffmpeg.exe 放在程序旁重启。

### 第一次使用

点击 **新手教程**，跟着高亮提示在虚构的澜江画一张两线五站的线网。23 步练习覆盖双语站名、折点、车辆段、分期开通、换乘、规划、片头跟拍与导出。可以点 **帮我操作** 看示范，也能返回上一步重做。教程可离线练习，结束时可以另存工程或导出 MP4。练习内容不会写入正式草稿。

![在练习地图上选择人民广场作为换乘站](docs/tutorial.webp)

> [!TIP]
> 已有浏览器版草稿时，请在原窗口按 Ctrl+S 保存 `.rail.json`，再在桌面版起始页点 **打开工程**。新版有独立的本机草稿，重开后可点 **继续编辑**。

## 导入线网

起始页点 **线网城市** 可查看全部 54 座城市。也可直接输入 **徐州**，按回车，保持 **导入已有线网** 勾选，点 **导入线网并编辑**。徐州会生成 4 条线、70 座车站和 6 段开通事件。点 **成片预览** 可以直接查看，也可按以下方法修改。

- **查找某一段**　打开左侧 **线网资料**，输入站名、线路、年份或阶段。选中记录后可修改日期和站点，修改后点 **按日期排序**。双向共用的线路只算一次，延后启用的车站单独显示。
- **添加规划**　选中一条线点 **新建延伸段**，或点 **新建线路** 另起一条。需要换乘时点击已有车站。建议在事件描述、署名或插页中注明架空内容。
- **扩大取景**　点地图左下角 **调整取景**，调整中心和范围，按需勾选 **精细路网**。点 **应用到当前工程** 后，已有车站、折点和标注保留经纬度。可撤销，无需重建工程。
- **对照卫星图**　点 **卫星图** 查看影像，点 **路网图** 切回。卫星图仅用于编辑，预览、导出和保存的工程只使用路网底图。

![导入徐州的线路和站点后，左侧按期开通，右侧可编辑属性](docs/import.webp)

数据包采用 2026 年 12 月 29 日的线网快照，包括[国内 53 城](docs/networks.md)和[悉尼地铁 M1](docs/world.md)。按城市分计共 367 个线号，跨城线路可能重复。随附[7 城 19 站的改名记录](docs/renames.md)及上海东方路站的封站和复运记录。未收录历史变更的区间以现有站名和走向为基础，可自行补录。部分区间按相邻站启用日期推算。请在发布前核对运营方资料。详见[日期口径与出处](docs/openings.md)。其他城市仍可搜索真实路网并手动建线。

## 历史事件

在工程菜单点 **历史事件示例**，可载入一套虚构的澜江线网。选择紫色事件，对照 **变更前**、**变更后** 和 **最终线网**。顺序播放和直接拖动时间轴使用同一份历史记录。

![在澜江示例里对照线路改道前后的线形和运营数据](docs/history.webp)

1. 在地图或左栏选择开通段，点 **添加历史事件**。选择事件类型，填写生效日和时长。
2. 车站可以改名或迁站。线路改道时，选择两端保留站，在预览地图上点选新站和折点。拆分时为区段指定新线号，合并时选择保留的线路。
3. 停运段以灰色虚线显示，暂停计入运营里程。选中停运事件可 **安排恢复运营**。拆除会移除相应对象。
4. 点紫色事件可以修改、删除或预览。历史工程按日期播放，同一天可手动调序。若改动导致后续事件找不到目标，软件会标出 **需修正** 并提示原因。

详见[时间轴、站距与比例尺操作](使用说明.md#记录历史变更)。旧工程可以直接使用。请另外保留旧版本备份，1.2 及更早版本无法识别新增的历史事件。

## 画一条线

1. 在起始页输入 **徐州**，按回车。确认同名城市，取消勾选 **导入已有线网**，拖动预览图或调整宽度选定范围，点击 **新建工程并设站**。
2. 点击添加站点。靠近参考站会带入地图已有的名称和坐标，点击自己画过的车站可设换乘。按 B 画折点，V 拖动，D 放置车辆段，T 加标注。
3. 填写线路颜色、制式、编组和日期。分期开通可用“新建延伸段”。规划文件支持输入标题、文号和正文，或加入图片和 PDF 单页。
4. 在“影片设置”指定片头起止站。镜头会先跟拍这段线路，再拉远显示全网与片名。正片按左栏顺序播放，实时显示站数、里程、日期与线网缩略图。
5. 按空格预览，Ctrl+S 另存工程。点击“导出视频”生成 720p 至 4K 的 H.264 MP4，帧率可选 24 至 60 fps。默认无声，配乐可另选本机文件。

地图和影片有随缩放更新的比例尺。点击左下角 **自动平滑**，相邻车站之间会自动连成曲线。设站时，鼠标旁的 **距上站** 显示沿线距离，包含折点和弯道。

![设站时查看平滑走向和站距](docs/measure.webp)

示例车站和线形用于演示编辑方法，距离按地图比例和绘制路径估算。

> [!NOTE]
> 自动保存仅保留一个草稿。新建前请另存重要工程。工程文件含地图快照和规划插页，分享时请检查是否包含私密内容。配乐不写入工程。

## 地图与隐私

| 环节 | 数据来源与处理 |
| --- | --- |
| 城市检索 | 本机 [GeoNames 地名索引](data/README.md)，支持中文、拼音及英文。无需向在线地理编码服务提交搜索词。 |
| 地图绘制 | 本机服务向 [OpenFreeMap](https://openfreemap.org/) 请求所选区域的矢量图块。图块坐标会反映取景范围。编辑器按道路、河湖、绿地、教育和医疗用地分类绘制。 |
| 已有线网 | 从本机数据包读取站名、线路和开通表。工程中保存可编辑事件和资料链接。 |
| 卫星图 | 点击后联网获取 [ESA WorldCover 2021 真彩色合成影像](docs/imagery.md)，请求范围会反映当前视野。 |
| 参考车站 | 来自地图数据，名称、坐标和收录范围可能不完整。仅编辑界面显示参考点，可关闭吸附。当前地图不代表各历史年份的实际城市面貌。 |
| 保存与导出 | 默认只在本机处理。地图缓存位于 %LOCALAPPDATA%\GuiHui\maps，输出位于程序旁的“成片”目录。 |
| 可选编码器 | 用户点击后才从 [PyPI 官方发行包](https://pypi.org/project/imageio-ffmpeg/0.8.2/) 获取，校验包和程序的 SHA-256 后缓存至 %LOCALAPPDATA%\GuiHui\ffmpeg。 |

## 开发与接口

源码运行建议使用 Python 3.11 及以上版本，Windows 打包使用 64 位 Python。打开 PowerShell，在仓库根目录执行以下命令。

```powershell
python -m pip install pywebview==5.4 pypdfium2
python -B server.py
```

Windows 默认以独立窗口运行，本机服务优先使用 18768 端口。桌面窗口数据保存在 `%LOCALAPPDATA%\GuiHui\WebView2`。开发时可用 `python -B server.py --browser` 打开浏览器版，或用 `python -B server.py --no-browser --port 18758` 仅启动服务。每个地址的草稿独立保存。以下是编辑器使用的本机接口，POST 仅接收同源请求。

| 方法与路径 | 功能 |
| --- | --- |
| GET /api/status | 检查编码器和输出位置 |
| POST /api/cities | 查询本机地名，JSON 字段为 `query` |
| POST /api/metro | 传入 `name`、`lng`、`lat` 查询线网和时间线，传入 `{"list":true}` 获取城市清单 |
| POST /api/tile | 输入 `z`、`x`、`y`，读取缓存或请求对应矢量图块 |
| POST /api/pdf?page=1 | 将本地 PDF 的指定页渲染为图片 |
| POST /api/encoder | 获取并验证可选编码器 |
| POST /api/start | 创建合成任务，返回任务 ID |

完整的分批上传、音频、取消、下载和结束流程见 [web/export.js](web/export.js) 与 [server.py](server.py)。

<details>
<summary>运行测试与重新打包</summary>

测试环境需要 Edge、FFmpeg 和 ffprobe。测试使用临时输出目录与模拟地图图块。构建工具会用 .NET Framework 自带的 C# 编译器生成窗口程序，再连同编辑器资源打包。

```powershell
python -m pip install playwright pywebview==5.4 pypdfium2 pyinstaller
python -B -m unittest discover -s tests -v
python -B build_launcher.py
```

如需更新地名索引，请参阅 [数据说明](data/README.md)。矢量解码代码随源码提供，重建方式见 [依赖说明](docs/dependencies.md)。

</details>

## 参与改进

复现问题时请注明版本、城市、取景宽度和操作步骤。地图加载错误可附上报错文字。请使用脱敏后的最小工程，避免上传私人规划文件或音频。

## 许可

轨绘原创代码使用 [MIT 许可](LICENSE)。[第三方组件](licenses/) 和 [地名索引](data/README.md) 按各自的许可分发。

地图由 [OpenFreeMap](https://openfreemap.org/) 提供，采用 [© OpenMapTiles](https://openmaptiles.org/) 和 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) 的数据。地图数据适用 [ODbL](https://opendatacommons.org/licenses/odbl/1-0/)。随附线网数据库按 ODbL 1.0 提供。开通和改名资料由 Wikipedia contributors 的条目及各地公开资料整理，汇编采用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。[数据许可说明](data/README.md)列出归属、处理方式和影像来源。发布视频时请保留署名和出处。
