# 轨绘离线城市索引

地名与定位数据来自 [GeoNames](https://www.geonames.org/)，采用 [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/) 许可。轨绘对数据进行了筛选、修订、合并和压缩。地名索引单独沿用 CC BY 4.0，随应用再分发时请保留本说明。

## 数据范围

随附索引采用 2026 年 12 月 29 日的 [GeoNames 公开导出](https://download.geonames.org/export/dump/)，坐标使用 WGS84。50,525 条名称记录中包括同名地点、城市、县区等。地名、人口和行政层级可能存在缺项或滞后，人口仅作重名时的排序参考。坐标用于选取地图初始视野，部分县区采用行政区域的参考点。

| 源文件 | 用途 |
| --- | --- |
| [cities1000.zip](https://download.geonames.org/export/dump/cities1000.zip) | 中国城市和县镇，全球人口达到一万的地点、各国首都和一级行政区首府 |
| [CN.zip](https://download.geonames.org/export/dump/CN.zip) | 补充中国二三级行政区名称、拼音和部分缺失的地点 |
| [admin1CodesASCII.txt](https://download.geonames.org/export/dump/admin1CodesASCII.txt) | 同名地点的区域提示 |
| [countryInfo.txt](https://download.geonames.org/export/dump/countryInfo.txt) | 国家和地区名称 |

## 改动和重建

从多语种别名中选择中文名称，补充部分常用译名和简体字，统一拼音声调、大小写及空格，合并同标签记录。铜山区与徐州市分别检索。徐州采用 GeoNames 中国地点记录中市中心附近常见的 117.1833°E、34.2666°N 作为取景中心，例如 6504896、6518704 和 6520904 三条记录的坐标，以便初始画面覆盖老城区。

运行时搜索只读取本地的 `cities.json.gz`。真实地图的加载另需联网。索引仅在维护数据时重建，使用 Python 标准库。执行以下命令之一即可。

```powershell
python -B tools/build_city_index.py
python -B tools/build_city_index.py --source "D:\geonames"
```

第一条会下载当日的四个源文件，第二条使用指定文件夹里已下载的四个文件。重建后的记录数和排序可能随数据更新变化。字段和许可说明可查阅 [GeoNames 导出文档](https://download.geonames.org/export/dump/readme.txt)。
