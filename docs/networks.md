# 轨绘自带的城市线网

选城时勾选导入已有线网，轨绘会读取本地的线路、站名、站位和开通记录。可以修改导入的车站与线路，继续加建自己的规划。开通时间标记为“待核实”的区间需要在编辑器中核对。普通地名搜索的覆盖范围大于线网库，仍可在没有预置线网的城市从空白项目起步。

## 收录范围

[基础城市索引](../data/metro/index.json) 对应 2026 年 12 月 29 日的地图快照。按城市分别统计，共 53 座城市、366 个线号，包含支线及分段共 392 条路径。广佛线在广州和佛山各收录一次，跨城线路和换乘站会在不同项目中重复出现。其他地区的示例见[悉尼地铁](world.md)。

上海、东莞、乌鲁木齐、佛山、兰州、北京、南京、南宁、南昌、南通、厦门、台中、台北、台州、合肥、呼和浩特、哈尔滨、大连、天津、太原、宁波、常州、广州、徐州、成都、新北、无锡、昆明、杭州、桃园、武汉、沈阳、洛阳、济南、深圳、温州、滁州、澳门、石家庄、福州、绍兴、芜湖、苏州、西安、贵阳、郑州、重庆、金华、长春、长沙、青岛、香港、高雄。

数据以地铁为主，也包含部分轻轨、单轨、磁浮和有轨电车线路。香港收录港铁十条重铁线路，未包含轻铁。各城市的市域铁路、机场接驳、旅游线路、临时停运站和近期通车区间可能缺失。站名采用快照中的常用名，英文名仅保留资料中能找到的内容。少数线路没有可用的配色标记，采用近似色。

## 时间和走向

开通记录和地图几何分开维护。[开通表](../data/openings) 中每条记录的 `source` 对应同文件 `sources` 数组中从零起算的来源序号。区间按现有线路的站序匹配，增设站可以另设日期。缺少开通表记录时，才采用线路停车点直接标注的完整日期。新线接入已运营的换乘站时，站房建成日期和各线通车日期可能不同。

[历史补充表](history-coverage.md)额外收录南京、大连和长春的六个电车线号，连同悉尼，按城统计共 373 个现网线号。视频按时间切换站名、站址、线属和已知的旧走向。未核实的旧线形仍按现状近似。发布前请核对当地运营方公告。以下是当前快照中的几个处理例子。

- [香港](../data/openings/香港.json) 按现有线号归集历史区间，从 [1910 年九广铁路英段](https://www.kcrc.com/tc/about-kcrc/history.html) 开始。上水小站只记录到年份。屯马线分别标出原西铁、马鞍山铁路、尖沙咀支线和后来各次延伸。不同资料的日期如有出入，以表内列出的来源为准。
- [澳门](../data/openings/澳门.json) 采用澳门特区政府的通车公告。氹仔线[协和医院站于 2024 年 9 月 1 日先行启用](https://www.gov.mo/zh-hant/news/1086901/)，[石排湾线于 11 月 1 日通车](https://www.gov.mo/zh-hant/news/1101926/)。
- [广州 4 号线官桥站](https://news.southcn.com/node_54a44f01a2/10926bab04.shtml)、[广州 12 号线中段、13 号线二期西段](https://www.gz.gov.cn/zwfw/zxfw/jtfw/content/post_11159360.html) 和[杭州 10 号线北延及杭德段](https://ori.hangzhou.com.cn/ornews/content/2026-12/29/content_9444795.htm) 的公告开通日都晚于本次快照，故暂未收录。南昌 2 号线的[东延段](https://jx.sina.cn/news/2025-07-01/detail-infcxsmq6831084.d.html) 已通车，线路关系缺失的八站由同一地图数据库中的车站节点补齐。

## 数据来源与再分发

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。`data/metro` 中的线网是 OpenStreetMap 的衍生数据库，按 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。再分发时请保留署名和许可，并按 ODbL 的要求提供相应数据库或修改内容。公开发布使用这些数据的视频时，请保留地图署名，在视频简介中附上 [OpenStreetMap 版权页](https://www.openstreetmap.org/copyright)。城市匹配使用的地名和中心点取自 [GeoNames 城市索引](../data/README.md)，沿用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。

[构建脚本](../tools/build_network.py) 通过 [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) 获取线路关系及车站节点，保留原始关系编号 `osmId`。站位使用 WGS84 经纬度。脚本归并往返方向、区间车及快慢车，保留支线，拆分部分跨线直通服务，并校正少数错序、重名和缺站。能沿关系中的轨道连通时，脚本提取相邻站之间的折点，按约 42 米的容差简化，存放在终点站的 `path` 字段中。轨道断开或缺失时使用站间直线。图上里程为估算值。

## 重新生成线网

在仓库根目录运行以下命令。需要 Python 3.10 或更高版本，脚本仅使用标准库。首次运行需要联网，后续默认复用系统临时目录下 `guihui-network` 的四份响应。指定新的空缓存目录可更新快照。普通用户导入项目时无需运行脚本。

```powershell
python -B tools/build_network.py
python -B tools/build_network.py --cache-dir "$env:TEMP\guihui-network-new" --output-dir "$env:TEMP\guihui-network-check"
```

第二条命令将新结果写到独立目录，便于先比较站序、支线、线号和日期。更新前请检查近期开通或停运的区间、跨线服务和既有人工校正是否仍然适用，再对照 `data/openings` 逐城验证。脚本不会修改开通表。
