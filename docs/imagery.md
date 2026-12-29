# 编辑器卫星图

真实城市工程中，点地图左下方的 **卫星图** 可以对照河道、道路和街区设站。拖动或缩放时影像按视口更新，点击 **路网图** 可恢复路网显示。卫星图沿用当前城市取景和经纬度。切换到成片预览，或直接合成视频时，始终使用工程保存的路网图。回到地图编辑可继续查看卫星图。

## 影像范围与来源

轨绘使用 [ESA WorldCover 年度合成影像](https://esa-worldcover.org/en/data-access) 中的 2021 年 Sentinel-2 真彩色合成产品，原始像元约 10 米。影像反映该年度的地表情况，新建道路与站点周边环境可能已经改变。放大到街区后继续放大会看见像素，精确站点请以经纬度和公开资料为准。

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

使用编辑界面截图时请保留来源与许可。轨绘仅将显示范围裁切、缩放并叠加线网。年合成产品由 [Terrascope WMS](https://titiler.terrascope.be/wms?request=GetCapabilities&service=WMS) 提供，图层名为 `esa-worldcover-s2rgbnir-10m-2021-v2_tcc`。

## 联网与保存

- 点击卫星图才会在线请求影像。请求包含可见范围对应的投影边界和分辨率，不发送项目文件、站名、路线、文档或配乐。
- 影像服务不可用时，缺图区域保留路网图。可以点提示重试。无需申请密钥，网络状况会影响加载时间。
- 影像仅绘制在编辑画布上，不写入工程或草稿。应用只保留少量已解码图片供缩放时复用，切回路网图后释放。WebView2 可能按服务的缓存策略缓存网络响应。
