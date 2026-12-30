"""Compile documented historical states without altering the current map used in previews."""
from copy import deepcopy
from math import cos, radians


def prepare(network, openings, past):
    for line in past.get("additionalLines", []):
        stops = [dict(name=s[0], lng=s[1], lat=s[2], en=s[3] if len(s) > 3 else "")
                 for s in line["stations"]]
        network["lines"].append({**line, "stations": stops})
    for rule in past.get("exclude", []):
        for line in network["lines"]:
            if str(line["no"]) != rule["no"]:
                continue
            keep, skipped = [], []
            for station in line["stations"]:
                if station["name"] in rule["names"]:
                    skipped.extend(station.get("path", []))
                    skipped.append([station["lng"], station["lat"]])
                else:
                    if skipped and keep:
                        station["path"] = skipped + station.get("path", [])
                    keep.append(station)
                    skipped = []
            line["stations"] = keep
    # Insert verified missing stations *before* matching phases to track edges.
    for row in past.get("additions", []):
        found = False
        for line in network["lines"]:
            if str(line["no"]) != row["no"]:
                continue
            stops = line["stations"]
            for i, (a, b) in enumerate(zip(stops, stops[1:])):
                if {a["name"], b["name"]} != {row["after"], row["before"]}:
                    continue
                lng, lat = row["at"]
                path = b.get("path", [])
                j = nearest(a, b, path, lng, lat)
                stops.insert(i+1, dict(name=row["name"], en=row.get("en", ""),
                                       lng=lng, lat=lat, path=path[:j]))
                b["path"] = path[j:]
                found = True
                break
        if not found:
            raise ValueError(f"missing interval for {row}")
    sources = openings.setdefault("sources", [])
    for url in past["sources"]:
        if url not in sources:
            sources.append(url)
    for no, rules in past.get("overrides", {}).items():
        openings.setdefault("lines", {})[no] = [
            {**rule, "source": sources.index(past["sources"][rule["source"]])} for rule in rules]


def nearest(a, b, path, x, y):
    """Closest existing track edge in a local metric projection."""
    scale = cos(radians(y))
    points = [[a["lng"], a["lat"]], *path, [b["lng"], b["lat"]]]
    def dist(i):
        u, v = points[i]
        dx, dy = (points[i+1][0]-u)*scale, points[i+1][1]-v
        ax, ay = (x-u)*scale, y-v
        t = min(1, max(0, (dx*ax+dy*ay)/(dx*dx+dy*dy or 1)))
        return (ax-dx*t)**2 + (ay-dy*t)**2
    return min(range(len(points)-1), key=dist)


def compile_past(net, past):
    """Work backwards from current topology. Store only changed opening records.

    Each forward change still targets a normal editable segment and station. Stable keys
    distinguish different stations that used the same name at different times.
    """
    from metro_data import text_key, valid_date
    base = deepcopy(net["segments"])
    rows = [dict(r, kind="rename") for r in net.get("renames", [])] + past["events"]
    changes, footprint = [], []
    sources = net["sources"]

    def source(ref):
        return past["sources"][ref] if isinstance(ref, int) else ref

    def add(kind, i, day=None, src=None, **attrs):
        day = day or row["date"]
        url = source(row["source"] if src is None else src)
        if not valid_date(day) or (day < base[i]["date"] and kind != "trial") or not url.startswith(("https://", "http://")):
            raise ValueError(f"invalid date or reference on {base[i]['date']}: {row}")
        if url not in sources:
            sources.append(url)
        item = dict(kind=kind, target=i, date=day, source=url, note=row.get("note", ""), **attrs)
        if row.get("lineOnly"):
            item["lineOnly"] = True
        footprint.extend(item.get("points", []))
        changes.append(item)

    def indices(no, name, opened=None):
        return [i for i, s in enumerate(base)
                if (not no or s["no"] == no) and (not opened or s["date"] == opened)
                and (not name or any(text_key(p.get("name", "")) == text_key(name)
                                     for p in s["points"]))]

    def identify(name, no=None):
        matches = [(i, p) for i in indices(no, name) for p in base[i]["points"]
                   if text_key(p.get("name", "")) == text_key(name)]
        if len({p["key"] for i, p in matches}) != 1:
            raise ValueError(f"no unique station {no} {name} for {row}")
        return min(matches, key=lambda m: base[m[0]]["date"])

    def old_point(spec, suffix):
        if isinstance(spec, dict) and spec.get("anchor"):
            p = identify(spec["anchor"])[1]
            return dict(lng=p["lng"], lat=p["lat"], anchorKey=p["key"])
        if isinstance(spec, str):
            return dict(identify(spec)[1])
        name, lng, lat, *en = spec
        p = dict(lng=lng, lat=lat)
        if name:
            p.update(name=name, key=f"old-{idx}-{suffix}", en=en[0] if en else "")
        footprint.append(p)
        return p

    def span(a, b):
        matches = []
        for i in indices(row["no"], a, row.get("opened")):
            points = base[i]["points"]
            for j, p in enumerate(points):
                if text_key(p.get("name", "")) == text_key(a):
                    for k, q in enumerate(points):
                        if text_key(q.get("name", "")) == text_key(b):
                            matches.append((abs(j-k), i, points, min(j, k), max(j, k), j > k))
        if not matches:
            raise ValueError(f"no shared segment for {row}")
        return min(matches, key=lambda x: x[0])[1:]

    # Geometry is resolved before rolling back any names, so source tables can refer
    # to the same present-day station names even for a sequence of renamings.
    ordered = sorted(enumerate(rows), key=lambda pair: pair[1]["date"], reverse=True)
    for idx, row in sorted(ordered, key=lambda p: p[1]["kind"] != "regular"):
        kind, no = row["kind"], row.get("no")
        if kind == "withdrawn":
            i = len(base)
            points = [old_point(p, n) for n, p in enumerate(row["stations"])]
            url = source(row.get("openingSource", row["source"]))
            if url not in sources:
                sources.append(url)
            base.append(dict(no=no, name=row["line"], color=row.get("color", ""),
                             mode=row.get("mode", "地铁"), date=row["opened"],
                             phase=row.get("phase", "开通"), source=sources.index(url),
                             single=False, points=points, historic=True))
            if row.get("suspended"):
                add("suspend", i, row["suspended"], row.get("suspensionSource"), scope="segment")
            add("demolish" if row.get("demolished") else "retire", i, scope="segment")
        elif kind == "trial":
            i, = indices(no, row.get("match"), row["opened"])
            if row["date"] >= row["opened"]:
                raise ValueError(f"preview must precede opening: {row}")
            add(kind, i, scope="segment")
        elif kind == "regular":
            members = indices(no, row.get("match"), row.get("opened"))
            if not members:
                raise ValueError(f"no trial service for {row}")
            for i in members:
                seg = base[i]
                if row.get("trial"):
                    seg["date"] = row["trial"]
                    seg["source"] = sources.index(source(row["trialSource"]))
                seg["action"] = "开放试乘"
                seg["phase"] = row.get("phase", seg["phase"])
            add(kind, members[0], scope="line" if not row.get("match") else "segment")
        elif kind == "lost":
            i, points, a, b, _ = span(row["after"], row["before"])
            x, y = row.get("at") or [(points[a][k]+points[b][k])/2 for k in ("lng", "lat")]
            path = [[p["lng"], p["lat"]] for p in points[a+1:b]]
            n = nearest(points[a], points[b], path, x, y)
            p = old_point([row["name"], x, y, row.get("en", "")], 0)
            points.insert(a+n+1, p)
            if row.get("suspended"):
                add("suspend", i, row["suspended"], row.get("suspensionSource"), scope="station", key=p["key"])
            add("demolish" if row.get("demolished") else "retire", i, scope="station", key=p["key"])
        elif kind == "alignment":
            i, points, a, b, reverse = span(row["from"], row["to"])
            prior = [old_point(p, n) for n, p in enumerate(row["old"])]
            add("reroute", i, scope="range", start=a, end=a+1+len(prior), points=points[a+1:b])
            points[a+1:b] = prior[::-1] if reverse else prior
        elif kind not in {"rename", "relocate", "recode", "suspend"}:
            raise ValueError(f"unknown historical action {row}")

    identities = {idx: identify(r["name"], r.get("no"))
                  for idx, r in ordered if r["kind"] in {"rename", "relocate", "suspend"} and r.get("name")}
    targets = {idx: indices(r.get("no"), r.get("match"), r.get("opened"))[0]
               for idx, r in ordered if r["kind"] in {"recode", "suspend"} and not r.get("name")}
    for idx, row in ordered:
        kind, no = row["kind"], row.get("no")
        if idx in identities:
            i, p = identities[idx]
            scope = dict(scope="station", key=p["key"])
        elif idx in targets:
            i = targets[idx]
            scope = dict(scope="segment" if row.get("match") else "line")
        else:
            continue
        if row.get("suspended"):
            add("suspend", i, row["suspended"], row.get("suspensionSource"), **scope)
            changes[-1]["note"] = row.get("suspensionNote", "")
        if kind == "suspend":
            add(kind, i, **scope)
            if row.get("until"):
                add("resume", i, row["until"], row.get("untilSource"), **scope)
                changes[-1]["note"] = row.get("untilNote", "")
        elif kind == "recode":
            seg = base[i]
            add(kind, i, **scope, **{k: seg[k] for k in ("no", "name", "color")})
            old = next((s for s in net["segments"] if s["no"] == row["oldNo"]), {})
            group = [seg] if row.get("match") else [
                s for s in base if s["no"] == no and s["date"] < row["date"]]
            for member in group:
                member.update(originNo=no, no=row["oldNo"],
                              name=row.get("oldName") or old.get("name") or row["oldNo"],
                              color=row.get("oldColor") or old.get("color") or "#007d72")
        else:
            if kind == "rename":
                add(kind, i, **scope, name=row.get("new", p["name"]), en=row.get("newEn", p.get("en", "")))
            else:
                footprint.append(dict(lng=row["old"][0], lat=row["old"][1]))
                add(kind, i, **scope, points=[dict(lng=p["lng"], lat=p["lat"])])
            for seg in base:
                if row.get("lineOnly") and seg.get("originNo", seg["no"]) != no:
                    continue
                for n in seg["points"]:
                    if n.get("key", n.get("anchorKey")) != scope["key"]:
                        continue
                    if kind == "rename" and "key" in n:
                        n.update(name=row["old"], en=row.get("oldEn", ""))
                    if kind == "relocate":
                        n.update(lng=row["old"][0], lat=row["old"][1])
        if row.get("suspended"):
            add("resume", i, **scope)
            changes[-1]["note"] = ""
    patches = {str(i): s for i, s in enumerate(base) if i >= len(net["segments"]) or s != net["segments"][i]}
    # A staged reopening ends the network-wide closure before applying exceptions
    # to individual sections that remain out of service on the very same day.
    def order(c):
        return c["date"], -1 if c["kind"] == "resume" and c["scope"] == "line" else 0
    return dict(summary=past["summary"], patches=patches, count=len(base),
                changes=sorted(changes, key=order), footprint=footprint)
