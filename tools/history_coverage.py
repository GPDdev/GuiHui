"""Check the local references and regenerate the per-city coverage report."""
from collections import Counter
from pathlib import Path
import json
import sys
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import metro_data as metro  # noqa: E402

TITLES = dict(trial="公众试乘", rename="改名", relocate="迁站", recode="线路改属", reroute="改道",
              suspend="停运", resume="复运", retire="退出运营", demolish="拆除", regular="转入正式运营")


def check_table(city, row):
    assert row["city"] == city and row["summary"].strip()
    urls = row["sources"]
    for url in urls:
        assert url.startswith("https://") and urlsplit(url).hostname, (city, url)
    overrides = row.get("overrides", {})
    for record in [*row["events"], *row.get("additions", []), *sum(overrides.values(), [])]:
        for k, v in record.items():
            if k.endswith("Source") or k == "source":
                assert type(v) is int and 0 <= v < len(urls), (city, k, record)
            if k in ("date", "opened", "until", "suspended", "trial"):
                assert metro.valid_date(v) and v <= "2026-12-29", (city, k, v)
        if record.get("until"):
            assert record["date"] < record["until"]
        if record.get("suspended"):
            assert record["suspended"] < record["date"]


def build():
    aggregate, counts, index, details = Counter(), Counter(), [], []
    for entry in metro.catalog():
        city = entry["city"]
        row = json.loads((metro.DATA / "past" / f"{city}.json").read_text("utf-8-sig"))
        check_table(city, row)
        data = metro.load(entry["dir"], entry["file"])
        past = data["past"]
        assert not data["pending"], city
        segments = [past["patches"].get(str(i)) or data["segments"][i] for i in range(past["count"])]
        assert all(metro.valid_date(s["date"]) for s in segments)
        for c in past["changes"]:
            assert c["source"] in data["sources"] and c["kind"] in TITLES
            assert 0 <= c["target"] < len(segments)
        n = Counter(c["kind"] for c in past["changes"])
        old = [s for s in segments if s.get("historic")]
        index.append(dict(name=city, lines=data["lines"], changes=sum(n.values()), openings=len(segments)))
        counts.update(n)
        aggregate.update(cities=1, lines=data["lines"], changes=sum(n.values()), openings=len(segments),
                         historical=len(old), events=bool(n), stations=data["stations"])
        label = f"[{city}](../data/past/{city}.json)"
        categories = "、".join(TITLES[k]+str(n[k]) for k in TITLES if n[k]) or "仅开通记录"
        first = min(s["date"] for s in segments)
        details.append(f"| {label} | {first} | {len(segments)} | {sum(n.values())} | {categories} | {past['summary']} |")
    a = aggregate
    cats = "、".join(f"{TITLES[k]} {counts[k]} 项" for k in TITLES)
    intro = f"""# 54 城历史回放覆盖表

本版以 2026 年 12 月 29 日的线网快照为基础，含 {a['openings']} 项线路与车站开通记录、{a['changes']} 项历史事件。各城市工程分开计数，共 {a['lines']} 个现网线号。开通记录包含 {a['historical']} 段已退出运营的旧线或旧区间。

{a['events']} 城有开通以外的可编辑事件。收录深度各异，有的城市复原了多条旧线，有的仅补充了公众试乘或有明确记录的停复运。没有列出的变化并不表示从未发生。部分开通表已修正过站、后开和漏站。

{cats}。一次调整涉及多个区间时，按可分别编辑的时间轴条目计数。退役区间按停止载客日退出运营图，只有查到拆轨时间才单列拆除。已确认拆轨、停运时间不详的区间按资料所示拆轨日期移除。年月或年份精度直接保留，不补造月日。

## 使用和核对

1. 在起始页打开 **线网城市**，选城并保留 **导入已有线网**。地图准备好后点 **直接生成视频**，确认分辨率和帧率即可开始合成。
2. 如需查看原始出处，点 **导入线网并编辑**，在 **线网资料** 搜索旧名、现名、线路或日期。点击变更可查看前后状态及资料链接。
3. 下表的城市名链接到各城补充表，每条记录的 `source` 对应本文件 `sources` 中从 0 开始的序号。基础资料另见 [原始分期开通表](../data/openings/)、[早期改名表](../data/renames.json)。同名站、旧线和改道的编译方式见 [历史数据说明](history-data.md)。

底图是当前道路与水系。历史期线路按旧站址、站序或已知路径近似，未核实的区间沿用现状。没有全面收集临时封站、施工期名称、非载客设施和早期电车。所列时间为各工程最早一项记录，不等于当地第一次出现轨道交通的日期。

| 城市及资料 | 最早记录 | 开通 | 变更 | 变更组成 | 本次核对与限制 |
| --- | --- | ---: | ---: | --- | --- |"""
    return index, intro + "\n" + "\n".join(details) + "\n"


if __name__ == "__main__":
    rows, report = build()
    (metro.DATA / "history-index.json").write_text(
        json.dumps(rows, ensure_ascii=False, indent=2)+"\n", encoding="utf-8", newline="\n")
    (ROOT / "docs/history-coverage.md").write_text(report, encoding="utf-8", newline="\n")
    print(report.split("##", 1)[0])
