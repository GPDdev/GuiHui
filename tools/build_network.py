"""Build editable transit geometry from OSM public-transport route relations.

Usage: python tools/build_network.py --cache-dir PATH
The input is cached outside the repository. Only public map objects, no contributor
metadata, enter the derivative database. See docs/networks.md for attribution.
"""
import argparse
from collections import defaultdict
from datetime import date
import gzip
import heapq
import json
import math
from pathlib import Path
import re
import tempfile
import urllib.parse
import urllib.request


ROOT = Path(__file__).resolve().parents[1]
MODE = {"subway": "地铁", "light_rail": "轻轨", "monorail": "单轨", "tram": "有轨电车"}
QUERIES = {
    "CN": '[out:json][timeout:180];area["ISO3166-1"="CN"]["admin_level"="2"]->.cn;rel["route"~"^(subway|light_rail|monorail)$"](area.cn)->.r;.r out geom;node(r.r)->.n;.n out;way(r.r)["public_transport"="platform"];out center;rel(bn.n)["public_transport"="stop_area"];out;',
    "ext": '[out:json][timeout:90];area["ISO3166-1"="TW"]["admin_level"="2"]->.tw;area["ISO3166-1"="CN"]["admin_level"="2"]->.cn;(rel["route"~"^(subway|light_rail|monorail)$"](area.tw);rel["route"="tram"](area.cn);)->.r;.r out geom;node(r.r)->.n;.n out;way(r.r)["public_transport"="platform"];out center;rel(bn.n)["public_transport"="stop_area"];out;',
    "NC": '[out:json][timeout:50];nwr["railway"~"^(station|stop)$"](28.591,115.924,28.683,116.079);out center;',
    "sta": '[out:json][timeout:100];area["ISO3166-1"~"^(CN|TW)$"]["admin_level"="2"]->.cn;rel["route"~"^(subway|light_rail|monorail|tram)$"](area.cn)->.r;node(r.r)->.n;rel(bn.n)["public_transport"="stop_area"]->.a;(node(r.a)["railway"="station"];way(r.a)["railway"="station"];node(r.a)["public_transport"="station"];way(r.a)["public_transport"="station"];);out center;',
}


def fetch(cache, name, query):
    path = cache / (name + ".json")
    if not path.exists():
        url = "https://overpass-api.de/api/interpreter?" + urllib.parse.urlencode({"data": query})
        req = urllib.request.Request(url, headers={
            "User-Agent": "GuiHui-map-compiler/1.0 (https://github.com/GPDdev/GuiHui)"})
        with urllib.request.urlopen(req, timeout=240) as response:
            raw = response.read()
        result = json.loads(raw)
        if "remark" in result or not result.get("elements"):
            raise ValueError(f"{name} not usable: {result.get('remark')}")
        cache.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    return json.loads(path.read_bytes())


def xy(p):
    return round(p["lon"], 7), round(p["lat"], 7)


def distance(a, b):
    return 111195 * math.hypot((a[0] - b[0]) * math.cos(math.radians(a[1])), a[1] - b[1])


def simplify(points, tolerance=42):
    """Keep corners that deviate more than tolerance metres from a station chord."""
    if len(points) < 3:
        return []
    a, b = points[0], points[-1]
    mid = None
    dx, dy = b[0] - a[0], b[1] - a[1]
    cos2 = math.cos(math.radians(a[1])) ** 2
    for i in range(1, len(points) - 1):
        p = points[i]
        t = ((p[0] - a[0]) * dx * cos2 + (p[1] - a[1]) * dy) / (dx * dx * cos2 + dy * dy or 1)
        t = max(0, min(1, t))
        d = distance(p, (a[0] + t * dx, a[1] + t * dy))
        if d > tolerance:
            mid, tolerance = i, d
    if mid is None:
        return []
    return simplify(points[:mid + 1]) + [[round(v, 6) for v in points[mid]]] + simplify(points[mid:])


def track_graph(relation):
    graph = defaultdict(dict)
    for m in relation["members"]:
        if m["type"] != "way" or m["role"] not in ("", "route", "forward", "backward"):
            continue
        pts = [xy(p) for p in m.get("geometry", []) if p]
        for a, b in zip(pts, pts[1:]):
            graph[a][b] = graph[b][a] = distance(a, b)
    return graph


def bends(graph, a, b):
    """Walk only within the route's own track. Missing or ambiguous track is left straight."""
    if a not in graph or b not in graph or a == b:
        return []
    best = {a: 0}
    parent = {}
    queue = [(0, a)]
    limit = distance(a, b) * 3 + 500
    while queue:
        cost, u = heapq.heappop(queue)
        if cost > best[u]:
            continue
        if u == b:
            points = [u]
            while u in parent:
                u = parent[u]
                points.append(u)
            return simplify(points[::-1])
        for v, length in graph[u].items():
            total = cost + length
            if total < best.get(v, limit):
                parent[v], best[v] = u, total
                heapq.heappush(queue, (total, v))
    return []


def clean_date(text):
    if text and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", text):
        try:
            return date.fromisoformat(text).isoformat()
        except ValueError:
            pass
    return None


def station_metadata(payload):
    objects = {(e["type"], e["id"]): e for e in payload["elements"] if e["type"] != "relation"}
    metadata = {}
    for e in payload["elements"]:
        tags = e.get("tags", {})
        if e["type"] != "relation" or tags.get("public_transport") != "stop_area":
            continue
        station = next((obj.get("tags", {}) for m in e["members"]
                        if (obj := objects.get((m["type"], m["ref"])))
                        and obj.get("tags", {}).get("railway") == "station"), {})
        for m in e["members"]:
            if m["type"] == "node" and m["role"] in ("stop", "stop_position"):
                metadata[m["ref"]] = {**tags, **station}
    return objects, metadata


def correct_stop_order(relation):
    # Guangzhou Line 12 has opposing-direction relations with different errors.
    # Match the precise out-of-order sequence so an upstream fix wins automatically.
    corrections = {
        19283544: ((12705072391, 12705072380), (1, 0)),
        19283545: ((12158758595, 12242793431, 12242793429), (2, 0, 1)),
    }
    if relation["id"] not in corrections:
        return
    bad, order = corrections[relation["id"]]
    members = relation["members"]
    indices = [i for i, m in enumerate(members)
               if m["type"] == "node" and m["role"].startswith("stop")]
    for i in range(len(indices) - len(bad) + 1):
        group = indices[i:i + len(bad)]
        original = [members[k] for k in group]
        if tuple(m["ref"] for m in original) == bad:
            for k, j in zip(group, order):
                members[k] = original[j]
            return


def parse_osm(payload, chinese=False):
    """Extract one directed service per relation. Payload must include the tagged stop nodes."""
    objects, metadata = station_metadata(payload)
    routes = []
    for r in payload["elements"]:
        t = r.get("tags", {})
        if r["type"] != "relation" or t.get("route") not in MODE:
            continue
        if any(t.get(k) == "yes" for k in ("disused", "construction", "proposed", "abandoned")):
            continue
        if chinese:
            correct_stop_order(r)
        graph = track_graph(r)
        stops, previous = [], None
        for m in r["members"]:
            if m["type"] != "node":
                continue
            node = objects.get(("node", m["ref"]), m)
            # Some older routes mix explicit stop roles with unlabelled station nodes.
            implicit = not m["role"] and node.get("tags", {}).get("railway") in ("station", "stop")
            if not implicit and m["role"] not in (
                "stop", "stop_entry_only", "stop_exit_only", "station", "stop_position"
            ):
                continue
            extra = metadata.get(m["ref"], {})
            tags = node.get("tags", {})
            if tags.get("railway") in {"construction", "proposed", "disused"}:
                continue
            name = tags.get("name") or extra.get("name") or ""
            if chinese:
                name = tags.get("name:zh") or tags.get("name:zh-Hans") or name
            en = tags.get("name:en") or extra.get("name:en") or ""
            if not name.strip() or "lon" not in node:
                continue
            location = xy(node)
            if stops and stops[-1]["name"] == name.strip() and distance(previous, location) < 300:
                continue
            station = dict(name=name.strip(), en=en.strip(), lng=round(location[0], 6), lat=round(location[1], 6))
            when = clean_date(tags.get("start_date"))
            if when:
                station["date"] = when
            if previous and (path := bends(graph, previous, location)):
                station["path"] = path
            stops.append(station)
            previous = location
        if len(stops) < 2:
            continue
        color = t.get("colour", t.get("color", "")).strip().lstrip("#")
        routes.append({
            "no": t.get("ref", ""), "name": t.get("name", t.get("name:en", "")),
            "mode": MODE[t["route"]], "color": "#" + color.lower() if re.fullmatch("[A-Fa-f0-9]{6}", color) else "",
            "stations": stops, "osmId": r["id"],
        })
    return routes


def slice_route(route, i, j):
    stations = route["stations"][i:j]
    stations[0] = {k: v for k, v in stations[0].items() if k != "path"}
    return {**route, "stations": stations}


def merge_routes(routes):
    """Drop reverse/short/express services and keep only new spur sections."""
    groups = defaultdict(list)
    for line in routes:
        groups[line.get("no") or line["name"]].append(line)
    result = []
    for number, choices in groups.items():
        known = set()
        choices.sort(key=lambda l: (-len({s["name"] for s in l["stations"]}),
                                    -len(l["stations"]), -sum("path" in s for s in l["stations"]),
                                    l.get("osmId", 0)))
        for route in choices:
            names = [s["name"] for s in route["stations"]]
            if set(names) <= known:
                continue
            if not known:
                result.append(route)
            else:
                # Each run of new stops retains its adjoining interchange(s).
                i = 0
                while i < len(names):
                    if names[i] in known:
                        i += 1
                        continue
                    j = i + 1
                    while j < len(names) and names[j] not in known:
                        j += 1
                    result.append(slice_route(route, max(0, i - 1), j + 1))
                    i = j
            known.update(names)
    return result

# Network anchor names are resolved against GuiHui's bundled local gazetteer.
CITIES = """上海 重庆 成都 北京 南京 郑州 兰州 石家庄 徐州 太原 金华 天津 广州 深圳 东莞 福州 青岛 厦门
济南 南通 沈阳 乌鲁木齐 呼和浩特 贵阳 哈尔滨 南宁 南昌 常州 武汉 西安 杭州 苏州 宁波 温州 台州
绍兴 佛山 无锡 昆明 大连 滁州 洛阳 长春 长沙 合肥 芜湖 澳门 香港 台北 新北 台中 桃园 高雄""".split()

NET_ALIAS = {
    "港鐵": "香港", "輕鐵": "香港", "澳門": "澳门", "臺北": "台北", "新北": "新北", "桃園": "桃园",
    "臺中": "台中", "Changchun": "长春", "高雄": "高雄",
}
NO_ALIAS = {
    "北京": {"27": "昌平", "4S": "大兴", "1E": "八通", "L1": "首都机场", "24;L2": "亦庄",
             "25N": "房山", "25S": "燕房", "S1;26": "S1"},
    "青岛": {"西海岸快线": "13", "蓝谷快线": "11"},
    "澳门": {"Taipa": "氹仔", "Hengqin": "横琴", "Seac Pai Van": "石排湾"},
    "广州": {"GF": "广佛"}, "佛山": {"F2": "2", "F3": "3"}, "天津": {"津静线": "津静"},
    "重庆": {"JT": "江跳", "BT": "璧铜"}, "长沙": {"Maglev": "磁浮"}, "郑州": {"Zhengxu": "郑许"},
    "台北": {"捷運紅線 (新北投支線)": "R"},
}
LINE_LABEL = {
    "香港": {"TWL": "荃灣綫", "TKL": "將軍澳綫", "KTL": "觀塘綫", "EAL": "東鐵綫",
             "ISL": "港島綫", "DRL": "迪士尼綫", "AEL": "機場快綫", "TCL": "東涌綫",
             "TML": "屯馬綫", "SIL": "南港島綫"},
    "台北": {"BL": "板南線", "BR": "文湖線", "O": "中和新蘆線", "G": "松山新店線",
             "R": "淡水信義線", "Y": "環狀線"},
    "台中": {"1": "綠線"}, "高雄": {"C": "環狀輕軌", "O": "橘線", "R": "紅線"},
    "新北": {"LB": "三鶯線", "V": "淡海輕軌", "K": "安坑輕軌"}, "桃园": {"A": "機場線"},
    "乌鲁木齐": {"机场捷运": "机场捷运"},
    "福州": {"F1": "滨海快线"}, "郑州": {"9": "城郊线"}, "深圳": {"6B": "6号线支线"},
    "重庆": {"环": "环线"}, "滁州": {"宁滁": "宁滁线"}, "杭州": {"杭海城际": "杭海城际铁路"},
}


def anchors():
    centers = {}
    for name, _label, lon, lat, *_ in json.loads(gzip.decompress((ROOT / "data/cities.json.gz").read_bytes())):
        if name in CITIES:
            centers.setdefault(name, (lon, lat))
    return centers


def route_city(route, tags, centers):
    net = tags.get("network", "")
    for key, city in NET_ALIAS.items():
        if key in net:
            return city
    for city in CITIES:
        if city in net:
            return city
    stops = route["stations"]
    center = tuple(sum(s[k] for s in stops) / len(stops) for k in ("lng", "lat"))
    length, city = min((distance(center, pt), c) for c, pt in centers.items())
    return city if length < 67000 else None


def fill_nanchang(line, objects):
    # OSM names Nanchang East as the terminus, but both directional relations still
    # stop at Xinjia'an. These OSM station nodes continue the route in station order.
    stops = line["stations"]
    if stops[0]["name"] != "辛家庵" and stops[-1]["name"] != "辛家庵":
        return
    east = []
    for osm_id in range(12953496176, 12953496168, -1):
        node = objects.get(osm_id, {})
        tags = node.get("tags", {})
        if not tags.get("name") or tags.get("railway") != "station":
            return
        east.append(dict(name=tags["name"], en=tags.get("name:en", ""),
                         lng=round(node["lon"], 6), lat=round(node["lat"], 6)))
    if stops[0]["name"] == "辛家庵":
        stops[:0] = east[::-1]
    else:
        stops.extend(east)


def operating_sections(city, line, as_of):
    if as_of != "2026-12-29":
        return [line]
    # Some unopened stations already appear in OSM passenger service relations.
    # A station skipped by trains is still a point on the track.
    inactive = {("上海", "14"): "龙居路", ("苏州", "7"): "白荡南",
                ("广州", "4"): "官桥", ("乌鲁木齐", "机场捷运"): "国际机场东"}
    key = city, line["no"]
    if key in inactive:
        stops = line["stations"]
        for i, stop in enumerate(stops):
            if stop["name"] != inactive[key]:
                continue
            if i + 1 < len(stops):
                nxt = stops[i + 1]
                if i == 0:
                    nxt.pop("path", None)
                else:
                    nxt["path"] = stop.get("path", []) + [[stop["lng"], stop["lat"]]] + nxt.get("path", [])
            del stops[i]
            break
    # Routes mapped just before their announced 30 December 2026 public opening.
    clips = {
        ("杭州", "10"): [("黄龙体育中心", "逸盛路")],
        ("广州", "12"): [("浔峰岗", "广州体育馆"), ("二沙岛", "大学城南")],
        ("广州", "13"): [("天河公园", "新沙")],
    }
    spans = clips.get(key)
    if not spans:
        return [line]
    names = [s["name"] for s in line["stations"]]
    sections = []
    for left, right in spans:
        if left in names and right in names:
            a, b = sorted([names.index(left), names.index(right)])
            sections.append(slice_route(line, a, b + 1))
    return sections or [line]


def chinese_routes(parsed, relation_tags, nanchang=None):
    centers = anchors()
    cities = defaultdict(list)
    chengdu_reverse = next((l["stations"] for l in parsed if l["osmId"] == 11807052), [])
    for line in parsed:
        tags = relation_tags[line["osmId"]]
        city = route_city(line, tags, centers)
        no, name = line["no"], line["name"]
        if not city or any(w in name for w in ("机场旅客捷运", "机场APM", "有轨", "地面缆车", "云巴", "观光", "旅游")):
            continue
        if line["mode"] == "有轨电车" or no in {"S1-S7 Exp", "4-7", "4–环–5", "8快速", "Y1", "QY"}:
            continue
        if line["osmId"] in {15978126, 21373474}:  # Incomplete routes outside the selected networks.
            continue
        if city == "香港" and no not in LINE_LABEL["香港"]:
            continue
        if city == "深圳" and "云巴" in tags.get("network", ""):
            continue
        if city == "重庆" and "云巴" in tags.get("network", ""):
            continue
        if not no:
            if city == "福州" and "二号线" in name:
                no = "2"
            elif city == "北京" and "大兴机场线" in name:
                no = "大兴机场"
            elif city == "滁州" and "宁滁线" in name:
                no = "宁滁"
            elif city == "高雄" and "環狀" in name:
                no = "C"
            elif match := re.search(r"([A-Z]?\d+)(?:号线|资阳线)", name):
                no = match[1]
            else:
                continue
        no = NO_ALIAS.get(city, {}).get(no, no)
        if city == "乌鲁木齐" and line["osmId"] in (19007614, 19007615):
            no = "机场捷运"
        if city == "南昌" and no == "2" and nanchang:
            fill_nanchang(line, nanchang)
        stops = line["stations"]
        if line["osmId"] == 7913594 and [s["name"] for s in stops[:2]] == ["武侯祠", "红牌楼"]:
            # Restore a missing stop and its track from the reverse Chengdu 10 service.
            if [s["name"] for s in chengdu_reverse[-3:]] == ["红牌楼", "高升桥", "武侯祠"]:
                missing, start = chengdu_reverse[-2:]
                stops[1]["path"] = missing.get("path", [])[::-1]
                stops.insert(1, dict(missing, path=start.get("path", [])[::-1]))
        for station in stops:
            label = station["name"]
            if city == "武汉":
                label = label.translate(str.maketrans("總崗羅莊濟雲飛龍陽機場紗", "总岗罗庄济云飞龙阳机场纱"))
                if label in {"循礼门站", "宗关站", "宏图大道站"}:
                    label = label[:-1]
            elif city == "大连":
                label = re.sub(r"（\d+号线）$", "", label)
            elif city == "乌鲁木齐":
                label = re.sub(r"\s+[؀-ۿ].*$", "", label)
            elif city == "北京" and no == "17" and label in ("未来科技城", "未来科技城北"):
                label = label.replace("科技城", "科学城")
            elif city == "苏州" and no == "7" and label == "东兴路西":
                label = "群力"
            elif city == "郑州" and no == "9" and label == "后胡" and station["en"] == "Shuanghudadao":
                label = "双湖大道"
            station["name"] = label
        if city == "北京" and no in ("1", "4"):
            # Historical line numbers end at different stations from present through services.
            stops = [s["name"] for s in line["stations"]]
            inner, border, outer = ("苹果园", "四惠东", "环球度假区") if no == "1" else ("安河桥北", "公益西桥", "天宫院")
            if border in stops and outer in stops and inner in stops:
                split = stops.index(border)
                if stops[0] == inner:
                    line = slice_route(line, 0, split + 1)
                else:
                    line = slice_route(line, split, len(stops))
        if city == "苏州" and no == "11" and "3-11" in name:
            no = "3;11"
        if no == "2;8" or no == "3;11":
            # Split through-services at their formal interchange, preserving the common stop.
            first, last = no.split(";")
            stops = [s["name"] for s in line["stations"]]
            mid = "莲塘" if no == "2;8" else "唯亭"
            if mid not in stops or len(stops) < (43 if no == "2;8" else 64):
                continue
            split = stops.index(mid)
            if stops[0] in ("溪涌", "花桥"):
                first, last = last, first
            cities[city].append({**slice_route(line, 0, split + 1), "no": first})
            cities[city].append({**slice_route(line, split, len(stops)), "no": last})
            continue
        if "特快" in name or "直快" in name or "快车" in name or "快速：" in name:
            continue
        if no in ("磁浮", "S1") and city in ("上海", "长沙", "北京"):
            line["mode"] = "磁浮"
        if city == "北京" and no == "西郊":
            line["mode"] = "有轨电车"
        cities[city].append({**line, "no": no})
        if city == "广州" and no == "广佛":
            cities["佛山"].append({**line, "no": no})
    for city, lines in sorted(cities.items()):
        palette = {}
        for line in lines:
            if line["color"]:
                palette.setdefault(line["no"], line["color"])
        result = merge_routes(lines)
        for line in result:
            n = line["no"]
            line["name"] = LINE_LABEL.get(city, {}).get(n, n + ("号线" if n.isdigit() else "线"))
            fallback_colors = {("北京", "八通"): "#a12830", ("台中", "1"): "#65a843",
                               ("重庆", "江跳"): "#4079a5", ("台北", "O"): "#f8a326",
                               ("郑州", "5"): "#44a347"}
            line["color"] = palette.get(n, fallback_colors.get((city, n), "#497d91"))
        result.sort(key=lambda l: (int(l["no"]) if l["no"].isdigit() else 999, l["no"]))
        yield city, centers[city], result


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--cache-dir", type=Path, default=Path(tempfile.gettempdir()) / "guihui-network")
    ap.add_argument("--output-dir", type=Path, default=ROOT / "data/metro")
    args = ap.parse_args()
    data = [fetch(args.cache_dir, n, q) for n, q in QUERIES.items()]
    as_of = min(d["osm3s"]["timestamp_osm_base"] for d in data)[:10]
    payload = {"elements": [e for d in data for e in d["elements"]]}
    tags = {e["id"]: e["tags"] for e in payload["elements"] if e["type"] == "relation"}
    parsed = parse_osm(payload, chinese=True)
    index = []
    args.output_dir.mkdir(parents=True, exist_ok=True)
    nanchang = {e["id"]: e for e in payload["elements"] if e["type"] == "node" and 12953496169 <= e["id"] <= 12953496176}
    for city, (lng, lat), lines in chinese_routes(parsed, tags, nanchang):
        lines = [section for line in lines for section in operating_sections(city, line, as_of)]
        name = city + ".json.gz"
        for line in lines:
            for station in line["stations"]:
                if station.get("date", "") > as_of:
                    del station["date"]
        entry = {"city": city, "lng": lng, "lat": lat}
        document = {**entry, "asOf": as_of, "source": "OpenStreetMap", "lines": lines}
        (args.output_dir / name).write_bytes(gzip.compress(encode(document), mtime=0))
        nums = {line["no"] for line in lines}
        index.append({**entry, "file": name, "lines": len(nums)})
        print(city, len(nums), " ".join(f"{line['no']}({len(line['stations'])})" for line in lines))
    (args.output_dir / "index.json").write_bytes(encode(index) + b"\n")
    print(f"{as_of}: {len(index)} cities")


if __name__ == "__main__":
    main()
