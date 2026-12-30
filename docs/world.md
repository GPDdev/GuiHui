# 悉尼地铁数据

在选城页输入“悉尼”“雪梨”或“Sydney”，选择澳大利亚新南威尔士州的悉尼。勾选导入已有线网后，可以回放 M1 的 31 个车站和三个地铁开通阶段。另收录[改造前的两段市郊铁路](../data/past/悉尼.json)，包括早期站名和改造停运时间。旧线按现有走向近似，未收录市郊铁路其余线路或有轨电车。

| 开通日 | 区间 | 新增地铁站 | 资料 |
| --- | --- | ---: | --- |
| 2019-05-26 | Tallawong 至 Chatswood | 13 | [Sydney Metro 概况](https://www.sydneymetro.info/about) |
| 2024-08-19 | Chatswood 至 Sydenham | 8 | [新南威尔士州政府通车公告](https://www.nsw.gov.au/media-releases/historic-day-for-sydney-as-metro-comes-alive-under-city) |
| 2026-10-30 | Sydenham 至 Bankstown | 10 | [Transport for NSW 开通公告](https://transportnsw.info/news/2026/southwest-metro-now-open)、[Sydney Metro 首班车公告](https://www.sydneymetro.info/article/wait-almost-over-southwest-metro-gets-official-opening-date) |

日期按各站开始提供地铁服务的当地日期记录。部分车站此前已提供市郊列车服务。相邻两段共用的 Chatswood 和 Sydenham 各计一站。

## 数据与重建

[地图与站位 © OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。保存在 `data/world` 中的衍生线网取自 [Tallawong 至 Bankstown](https://www.openstreetmap.org/relation/9470134) 和 [反方向](https://www.openstreetmap.org/relation/8631621) 两个线路关系。脚本去除站台编号并核对双向站序，保留由西北向西南的线路几何，简化站间曲线。成片显示的里程按简化后的路径估算。

在仓库根目录运行下列命令可更新线网和索引。默认读取系统临时目录下 `guihui-world` 中的 `悉尼.json` 缓存。指定空缓存目录可从 Overpass API 获取新快照，保留相同输入可重建同一批数据。

```powershell
python -B tools/build_world.py
```

开通记录独立保存在 [悉尼.json](../data/openings/悉尼.json)。若线路扩展、站点增减或双向站序不一致，脚本会停止写入。复核站序和开通记录后再更新脚本中的检查条件。
