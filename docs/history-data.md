# 历史记录的来源与编译

[逐城清单](history-coverage.md)列出了当前数据覆盖的时间与限制。资料随程序打包，选城无需额外查询站史。地图是现时路网，重建的旧线不保证达到测绘精度。

## 资料如何进入影片

1. `metro_data.load` 读取现网与基本开通表。`past_data.prepare` 先应用补站、移除重复支线和分期修订。后开站的轨道先出现，车站等到启用日才显示。
2. `past_data.compile_past` 保留现网用于选城预览。以现名和线号匹配稳定站点编号，按时间倒序还原开通时的站名、站址与线号，补入历史独有车站和区间。仅变化过的开通段另存一份。分批复运时，先解除同日全线停运，再应用仍然关闭的区段。
3. `web/network.js` 将这些片段和变更转换成普通工程事件。`web/history.js` 从头按日期计算每一幕的线路、站名和里程。预览、跳转和 MP4 导出使用同一份快照。退出运营的区间不计入当日运营里程。
4. 历史记录进入工程后就能单独修改。重新打开旧稿不会自动重算历史。点击 **线网资料** 可以查找并打开对应记录，旧址、来源和推定方法见各城市文件和变更备注。

## 如何补充记录

`data/past/城市.json` 中的 `sources` 为网址数组，`source`、`openingSource`、`suspensionSource`、`trialSource` 和 `untilSource` 为对应数组内从零开始的编号。`summary` 说明史料限制。维基百科及运营方口径可能不同，应保留采用口径。年月或年份不全时使用 `YYYY-MM` 或 `YYYY`，以原精度显示。缺月日的事件在同年或同月的精确日期之前排列。

| 字段 | 写法 |
| --- | --- |
| `additions` | 指定现有相邻站 `after`、`before` 和新增站 `name`、经纬度 `at`。插入后再分期开通 |
| `additionalLines` | 补充当前底库缺失的整线。`stations` 按站序给出站名、经度、纬度及可选英文名 |
| `exclude` | 移除重复区间或尚未对外载客的站。中间站位置可以继续作为轨道折点 |
| `overrides` | 用线号索引的完整排期，按线替换基础开通表。分段前后必须有相同的边界站 |
| `events` | 按下表定义历史变更。`no`、`name` 使用现网编号与站名，`date` 是生效日，`note` 可以说明约位与资料分歧 |

| 类型 | 回放方式 |
| --- | --- |
| `rename`、`relocate` | `old` 为原名或原站址。多次改名使用同一现名作为索引，`new` 指定中间名称。`lineOnly` 限制为一条线路 |
| `suspend` | 有 `name` 时关站，有 `match` 时按段停运，均省略则全线停运。`until` 生成复运记录。`opened` 可限定区段开通日期 |
| `withdrawn` | 用 `opened`、`date` 及 `stations` 复原已撤销区间。字符串引用同名换乘站，数组提供历史站位，空名代表弯道。`suspended` 可提前停运，确有拆除日期才标记 `demolished` |
| `lost` | 在 `after` 与 `before` 之间恢复旧站，停止载客后仅保留轨道。`at` 使用经度、纬度顺序 |
| `alignment` | 在现有开通段 `from` 与 `to` 之间使用 `old` 指定旧站和折点，改道时恢复新线位 |
| `recode` | 指定 `oldNo`，可补 `oldName`、`oldColor`。`match` 指向一个开通段，缺省时整线改属。必要时用 `suspended` 添加改接前停运 |
| `trial`、`regular` | 短期试乘仅在本幕预览未来区间，运营统计不变。较长期公开载客试乘可用 `trial` 日期提前加入线路，在 `regular` 当日转为正式运营 |

## 检查

在项目根目录运行以下命令，提交时带上更新的 `data/history-index.json` 和 `docs/history-coverage.md`。

```powershell
python -B tools/history_coverage.py
python -B -m unittest discover -s tests -v
```

检查覆盖来源编号、日期、站名匹配和 54 城工程的保存重载。浏览器测试绘制每城片头、历史变更与片尾，逐线比对最终站名和坐标。校验能发现断链和不一致，无法替代逐项史实考证。资料许可见[数据说明](../data/README.md)。
