# 开通日期表

[开通表原稿](../data/openings/periods.txt) 收录截至 2026 年 12 月 29 日的中国大陆线网快照，共 46 城、339 个线号、786 条开通记录。同一线号可有多条记录。广佛线在广州和佛山各计一次。香港、澳门、台湾各城市和悉尼另有独立的 JSON 文件，见[线网说明](networks.md)和[悉尼示例](world.md)。

选城后，程序从本地读取开通表，先按[各城补充表](../data/past/)校正缺站与分期，再按实际线属、旧站与走向还原时间线。导入后仍可编辑日期和线路。核对某次通车的依据时，打开对应城市的 JSON，按该记录的 `source` 取文件中 `sources` 的同序号链接。序号从 0 开始。

## 日期如何使用

- 普通区间采用资料记载的载客开通日，包含初期运营或载客试运营。部分历史线路采用对外观光运行日。厦门 4、6 号线采用[面向公众试乘的日期](https://news.xmnn.cn/xmxw/202609/t20260916_451146.html)，金华义东线义乌高铁站段采用[收费运营日](https://news.zgyww.cn/system/2026/07/04/010304070.shtml)，原始表在阶段名称中标明口径。历史表还在金华义乌高铁站段加入了 2026 年 4 月 26 日起的公开试乘。
- 既有线路的延伸段有单独日期。例如[徐州 3 号线](../data/openings/徐州.json)一期于 2021 年 6 月 28 日开通，南北两端于[2024 年 12 月 3 日分别延伸](https://js.people.com.cn/n2/2024/1203/c360302-41062296.html)。同一天可有多个独立区间。
- 线路通车后才启用的车站可另记日期。例如[北京 17 号线北段](https://www.mtr.bj.cn/service/line/line-17.html)于 2023 年 12 月 30 日开通。望京西站在 2026 年 1 月 31 日加入，不重复计算轨道里程。
- 路段改线号时按当前线号分组。南京安德门至奥体中心区间计入今天的 10 号线，保留[原 1 号线西段](https://zh.wikipedia.org/wiki/南京地铁1号线)的通车时间。在视频中，2014 年拆分前按 1 号线呈现，经过西段停运后才转入 10 号线。参见[具体规则](history-data.md)。
- 逐站名单按线路分别匹配。仅有站点开通日时，程序用相邻站的日期推断区间开通日。已知存在越站运营的区间使用单独记录。开通表能与地图匹配，不保证每座车站的日期都已由运营方逐项确认。正式发布视频前，请核对所选城市的通车公告。

## 来源与许可

开通表主要根据 Wikipedia contributors 编写的 [Urban rail transit in China 分段表](https://en.wikipedia.org/w/index.php?title=Urban_rail_transit_in_China&oldid=1393717015)及各城市车站列表整理。中文维基百科所用车站列表为[上海](https://zh.wikipedia.org/wiki/Special:PermanentLink/96275914)、[北京](https://zh.wikipedia.org/wiki/Special:PermanentLink/96232279)、[广州](https://zh.wikipedia.org/wiki/Special:PermanentLink/96276466)、[深圳](https://zh.wikipedia.org/wiki/Special:PermanentLink/91559275)、[成都](https://zh.wikipedia.org/wiki/Special:PermanentLink/95602596)、[武汉](https://zh.wikipedia.org/wiki/Special:PermanentLink/96114153)、[宁波](https://zh.wikipedia.org/wiki/Special:PermanentLink/96263992)、[天津](https://zh.wikipedia.org/wiki/Special:PermanentLink/95823803)、[郑州](https://zh.wikipedia.org/wiki/Special:PermanentLink/93457878)、[苏州](https://zh.wikipedia.org/wiki/Special:PermanentLink/95979829)和[福州](https://zh.wikipedia.org/wiki/Special:PermanentLink/96131283)。具体作者可在对应条目的修订历史中查看。

轨绘贡献者按城市和现行线号重新分组，统一站名和日期格式，拆分支线、增开车站及延伸段，并结合当地运营方、政府公告及新闻报道补充或修订日期。各城市文件列出相应来源链接。原公告和报道仅用作事实来源。

`periods.txt` 及由此生成的 46 城 JSON 日期汇编署名 Wikipedia contributors 和轨绘贡献者，按[知识共享署名相同方式共享 4.0 国际许可协议](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans)提供。再分发时请保留署名、来源和许可链接，注明修改，改编的汇编继续使用相同许可。站位和轨道几何数据的来源与授权另见[线网说明](networks.md)。编译和测试代码沿用项目 [MIT 许可](../LICENSE)。

## 更新开通表

修改 `data/openings/periods.txt`，每座城市以 `@城市名` 开头，后面依次列出参考资料。链接使用 HTTPS，纯数字代表中文维基百科的固定版本号。每城的 0 号来源均为英文分段表，首个附加来源从 1 编号。若第一项为固定版本号，默认使用 1 号来源，其他情况下默认使用 0 号来源。可在记录末尾用 `#序号` 指定来源。

```text
@北京 96232279 https://jtw.beijing.gov.cn/xxgk/xwfbh/201912/t20191209_1007420.html
15 20141228 清华东路西口-望京西 西段 -大屯路东 #0
15 20151226 +大屯路东 #2
```

每条记录从左至右为线号、八位年月日、范围、可选阶段名、可选的暂不停站名单及可选来源。站名与[线网库](../data/metro)中的名称对应。

| 范围写法 | 用途 |
| --- | --- |
| `甲-乙` | 两站之间的区间，包含端点 |
| `甲-乙/丙` | 选择途经丙的环线路径 |
| `+甲,乙` | 当天开通的指定车站 |
| `*` | 整条线路同时开通，例如一次建成的环线 |
| `-甲,乙` | 附在区间或整线之后，指定仅通过的车站，日后可用单独的 `+` 记录启用 |

在仓库根目录使用 Python 3.10 或更高版本运行以下命令。编译器仅使用标准库，从原稿生成相应城市的 JSON，不下载网页。更新快照日期时请同步核查编译器的 `CUTOFF`、地图快照和来源。

```powershell
python -B tools/build_openings.py
python -B -m unittest discover -s tests -p test_openings.py -v
```

测试会比对原稿、成品和实际线网，检查站名、来源编号、开通日期和分段结果。仅更新日期无需重建线路几何。
