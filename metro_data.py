"""Join the local station graph to documented opening intervals, without guessing dates."""
from collections import defaultdict, deque
from datetime import date
from functools import lru_cache
import gzip
import json
import math
from pathlib import Path
import re
import unicodedata


DATA = Path(__file__).resolve().parent / "data"
UNKNOWN = "待核实"
CITY_NAMES = {"臺北": "台北", "臺中": "台中", "桃園": "桃园", "澳門": "澳门",
              "香港特別行政區": "香港", "香港特别行政区": "香港", "澳門特別行政區": "澳门",
              "澳门特别行政区": "澳门", "Hong Kong": "香港", "Kowloon": "香港", "Macau": "澳门",
              "Macau Peninsula": "澳门", "Taipei": "台北", "Kaohsiung": "高雄", "Taichung": "台中",
              "Taoyuan": "桃园", "New Taipei": "新北", "新北市": "新北"}


def text_key(s):
    txt = unicodedata.normalize("NFKC", str(s)).casefold().replace("臺", "台")
    return re.sub(r"[\s·・，,、\-_（）()－/]", "", txt)


def city_key(s):
    return text_key(CITY_NAMES.get(s, s).removesuffix("市"))


def distance(a, b):
    x = (a["lng"] - b["lng"]) * math.cos(math.radians(a["lat"]))
    return math.hypot(x, a["lat"] - b["lat"]) * 111320


@lru_cache(maxsize=1)
def catalog():
    items = []
    for folder in ("metro", "world"):
        index = DATA / folder / "index.json"
        if index.is_file():
            for entry in json.loads(index.read_text("utf-8-sig")):
                items.append({**entry, "dir": folder})
    return items


@lru_cache(maxsize=1)
def history_index():
    return json.loads((DATA / "history-index.json").read_text("utf-8-sig"))


def network_for(name, lng, lat):
    if (not isinstance(name, str) or not 1 <= len(name) <= 150 or
            not all(type(v) in (int, float) and math.isfinite(v) for v in [lng, lat])
            or abs(lng) > 180 or abs(lat) > 85):
        raise ValueError("无效城市坐标")
    loc = {"lng": lng, "lat": lat}
    candidates = [(distance(loc, item), item) for item in catalog()
                  if city_key(name) in {city_key(a) for a in (item["city"], *item.get("aliases", []))}]
    if not candidates:
        return None
    d, item = min(candidates, key=lambda it: it[0])
    if d > 85000:
        return None
    return load(item["dir"], item["file"])


@lru_cache(maxsize=6)
def load(folder, filename):
    # Only entries in the shipped catalog are resolved. A request cannot supply a path.
    with gzip.open(DATA / folder / filename, "rt", encoding="utf-8-sig") as f:
        network = json.load(f)
    filepath = DATA / "openings" / (network["city"] + ".json")
    openings = json.loads(filepath.read_text("utf-8-sig")) if filepath.is_file() else {}
    import past_data
    history = DATA / "past" / (network["city"] + ".json")
    past = json.loads(history.read_text("utf-8-sig")) if history.is_file() else dict(sources=[], events=[], summary="")
    past_data.prepare(network, openings, past)
    result = compile_network(network, openings)
    path = DATA / "renames.json"
    if path.is_file():
        result["renames"] = json.loads(path.read_text("utf-8-sig")).get(network["city"], [])
    result["past"] = past_data.compile_past(result, past)
    return result


def valid_date(s):
    if not isinstance(s, str) or not re.fullmatch(r'\d{4}(?:-\d\d(?:-\d\d)?)?', s):
        return ""
    try:
        date.fromisoformat(s + {4: "-01-01", 7: "-01", 10: ""}[len(s)])
        return s
    except ValueError:
        return ""


def station_indices(stops, wanted):
    k = text_key(wanted)
    if not k:
        return []
    exact, approx = [], []
    for i, st in enumerate(stops):
        names = [text_key(st["name"]), text_key(st.get("en", ""))]
        if k in names:
            exact.append(i)
        elif any(k.removesuffix("站") == s.removesuffix("站") for s in names if s):
            approx.append(i)
    return exact or approx


def interval(stops, rule):
    """Choose edges within a contiguous phase, including either direction and wrapped rings."""
    n = len(stops)
    if rule.get("all"):
        return list(range(n))
    if not rule.get("from") or not rule.get("to"):
        return []
    start = station_indices(stops, rule["from"])
    end = station_indices(stops, rule["to"])
    loop = stops[0]["key"] == stops[-1]["key"]
    paths = []
    for i in start:
        for j in end:
            a, b = sorted((i, j))
            if a == b:
                continue
            paths.append(list(range(a, b+1)))
            if loop and a > 0 and b < n-1:
                paths.append(list(range(b, n)) + list(range(1, a+1)))
    if rule.get("via"):
        via = station_indices(stops, rule["via"])
        paths = [p for p in paths if set(p).intersection(via)]
    return min(paths, key=len, default=[])


def across_branches(paths, rules):
    """Match historic through services that cross a junction on today's network."""
    if len(paths) < 2:
        return rules
    by_key, adjacent = {}, defaultdict(set)
    for path in paths:
        by_key.update((s["key"], s) for s in path)
        for a, b in zip(path, path[1:]):
            adjacent[a["key"]].add(b["key"])
            adjacent[b["key"]].add(a["key"])
    stops = list(by_key.values())

    def match(rule):
        if not rule.get("from") or not rule.get("to") or rule.get("via") or any(interval(p, rule) for p in paths):
            return rule
        starts = station_indices(stops, rule["from"])
        ends = station_indices(stops, rule["to"])
        if len(starts) != 1 or len(ends) != 1:
            return rule
        source, target = stops[starts[0]]["key"], stops[ends[0]]["key"]
        queue, previous = deque([source]), {source: None}
        # Resolve only unambiguous paths. Loops require an explicit interval or via stop.
        while queue:
            u = queue.popleft()
            for v in adjacent[u]:
                if v not in previous:
                    previous[v] = u
                    queue.append(v)
                elif v != previous[u]:
                    return rule
        if target not in previous:
            return rule
        edges = set()
        while target != source:
            edges.add(frozenset((previous[target], target)))
            target = previous[target]
        return {**rule, "_edges": edges}

    return [match(r) for r in rules]


def schedule(stops, rules):
    """Return (station opening, edge opening). An explicit exclusion leaves track, not a station."""
    n = len(stops)
    nodes, edges = [None] * n, [None] * (n-1)
    blocked = set()
    explicit = {}
    ordered = sorted((r for r in rules if valid_date(r.get("date"))), key=lambda r: r["date"])
    for rule in ordered:
        skip = {i for name in rule.get("exclude", []) for i in station_indices(stops, name)}
        blocked.update(skip)
        if "_edges" in rule:
            for i in range(n-1):
                if frozenset((stops[i]["key"], stops[i+1]["key"])) not in rule["_edges"]:
                    continue
                if edges[i] is None:
                    edges[i] = rule
                for j in (i, i+1):
                    if j not in skip and nodes[j] is None:
                        nodes[j] = rule
            continue
        idx = interval(stops, rule)
        for i in idx:
            if i not in skip and nodes[i] is None:
                nodes[i] = rule
        for a, b in zip(idx, idx[1:]):
            k = a if b == a + 1 else 0
            if edges[k] is None:
                edges[k] = rule
        for name in rule.get("names", []):
            for i in station_indices(stops, name):
                explicit.setdefault(i, rule)
    for i, st in enumerate(stops):
        if i in explicit:
            nodes[i] = explicit[i]
        elif not nodes[i] and valid_date(st.get("date")):
            nodes[i] = {"date": st["date"], "phase": "开通"}
    if stops[0]["key"] == stops[-1]["key"]:
        value = min((it for it in (nodes[0], nodes[-1]) if it), key=lambda r: r["date"], default=None)
        nodes[0] = nodes[-1] = value
    # A later infill in a single documented phase should not split that phase in two.
    for i in range(1, n-1):
        if (nodes[i-1] and nodes[i-1] is nodes[i+1] and nodes[i]
                and nodes[i]["date"] > nodes[i-1]["date"] and not edges[i-1] and not edges[i]):
            edges[i-1] = edges[i] = nodes[i-1]
    for i in range(n-1):
        if not edges[i] and nodes[i] and nodes[i+1]:
            # This also handles sources which enumerate each phase by station name.
            edges[i] = max((nodes[i], nodes[i+1]), key=lambda r: r["date"])
    return nodes, edges, blocked


def compile_network(network, openings):
    places = {}
    routes, names = [], set()
    for line in network["lines"]:
        stops = []
        for s in line["stations"]:
            if not s.get("name") or not (-180 <= s["lng"] <= 180 and -85 <= s["lat"] <= 85):
                continue
            key = text_key(s["name"])
            nearby = places.setdefault(key, [])
            shared = next((p for p in nearby if distance(s, p) <= 470), None)
            if shared is None:
                shared = dict(name=s["name"], en=s.get("en", ""), lng=s["lng"], lat=s["lat"],
                              key=str(len(names)))
                names.add(shared["key"])
                nearby.append(shared)
            if stops and stops[-1]["key"] == shared["key"]:
                continue
            stops.append({**s, **shared})
        if len(stops) >= 2:
            routes.append((line, stops))

    patterns = defaultdict(list)
    for line, stops in routes:
        patterns[str(line["no"])].append(stops)
    phases = {no: across_branches(paths, openings.get("lines", {}).get(no, []))
              for no, paths in patterns.items()}
    segments, used_edges, nodes_to_open, shown = [], set(), {}, {}
    partial = defaultdict(list)
    def emit(line, rule, points, *, single=False):
        info = rule or {}
        segments.append(dict(no=str(line["no"]), name=line["name"], mode=line.get("mode", "地铁"),
                             color=line.get("color", ""), date=info.get("date", UNKNOWN),
                             phase=info.get("phase") or ("增设车站" if single else "开通"),
                             source=info.get("source"), single=single, points=points))
    def point(st, station=True):
        return {k: st[k] for k in (("lng", "lat", "key", "name", "en") if station else ("lng", "lat"))}
    for line, stops in routes:
        no = str(line["no"])
        rules = phases[no]
        nodes, edges, blocked = schedule(stops, rules)
        def record_station(i, rule):
            st, node = stops[i], nodes[i]
            when = (rule or {}).get("date", UNKNOWN)
            visible = (node is not None and node["date"] <= when) or (not node and i not in blocked)
            if visible:
                key = (no, st["key"])
                shown[key] = min(shown.get(key, UNKNOWN), when)
            if visible:
                return point(st)
            return {**point(st, False), "anchorKey": st["key"]}

        for st, node in zip(stops, nodes):
            key = no, st["key"]
            if key not in nodes_to_open or (node and node["date"] < (nodes_to_open[key][1] or {}).get("date", UNKNOWN)):
                nodes_to_open[key] = line, node, st
        # Different service patterns on the same line may share an entire trunk.
        i = 0
        while i < len(edges):
            info = edges[i]
            run = []
            while i < len(edges) and edges[i] == info:
                a, b = stops[i], stops[i+1]
                signature = (no, *sorted((a["key"], b["key"])))
                if signature in used_edges:
                    if run:
                        break
                    i += 1
                    continue
                used_edges.add(signature)
                if not run:
                    run.append(record_station(i, info))
                for lng, lat in b.get("path", []):
                    run.append({"lng": lng, "lat": lat})
                run.append(record_station(i+1, info))
                i += 1
            if run:
                # A route can include a platform opening after its track. Keep its location
                # as a bend in the older event; the later event contributes zero route km.
                if sum("key" in p for p in run) < 2:
                    for idx in [0, -1]:
                        if "key" not in run[idx]:
                            run[idx]["trackEnd"] = True
                if info and "_edges" in info:
                    partial[no, id(info)].append((line, info, run))
                else:
                    emit(line, info, run)
    for parts in partial.values():
        while parts:
            line, rule, run = parts.pop()
            for _ in range(len(parts)):
                for j, (_, _, other) in enumerate(parts):
                    left, right = run[0].get("key"), run[-1].get("key")
                    if right and right in (other[0].get("key"), other[-1].get("key")):
                        if other[0].get("key") != right:
                            other.reverse()
                        run.extend(other[1:])
                    elif left and left in (other[0].get("key"), other[-1].get("key")):
                        if other[-1].get("key") != left:
                            other.reverse()
                        run = other[:-1] + run
                    else:
                        continue
                    parts.pop(j)
                    break
                else:
                    break
            if text_key(run[-1].get("name", "")) == text_key(rule["from"]):
                run.reverse()
            emit(line, rule, run)
    for key, (line, rule, st) in nodes_to_open.items():
        if key not in shown or (rule and rule["date"] < shown[key]):
            emit(line, rule, [point(st)], single=True)
    segments.sort(key=lambda s: (s["date"], s["single"]))
    # Follow extensions outward from the already-open end of the same line.
    opened = {}
    for seg in segments:
        run, no, day = seg["points"], seg["no"], seg["date"]
        if opened.get((no, run[-1].get("key")), UNKNOWN) < day <= opened.get((no, run[0].get("key")), UNKNOWN):
            run.reverse()
        for p in run:
            if "key" in p:
                opened.setdefault((no, p["key"]), day)
    count = len({p["key"] for seg in segments for p in seg["points"] if "key" in p})
    return {"city": network["city"], "asOf": network.get("asOf", ""), "source": network.get("source", ""),
            "sources": openings.get("sources", []), "segments": segments, "stations": count,
            "lines": len(set(s["no"] for s in segments)), "pending": sum(s["date"] == UNKNOWN for s in segments)}
