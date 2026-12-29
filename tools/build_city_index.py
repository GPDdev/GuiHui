"""Build data/cities.json.gz from GeoNames daily exports with Python 3.11+.

Use --source <folder> to rebuild with an existing dump instead of downloading it.
See data/README.md for attribution, selection and changes.
"""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from city_names import INDEX, normalize

BASE = "https://download.geonames.org/export/dump/"
FILES = ("cities1000.zip", "CN.zip", "countryInfo.txt", "admin1CodesASCII.txt")
PROVINCES = dict(zip(
    "01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 18 19 20 21 22 23 24 25 26 28 29 30 31 32 33".split(),
    "安徽 浙江 江西 江苏 吉林 青海 福建 黑龙江 河南 河北 湖南 湖北 新疆 西藏 甘肃 广西 贵州 辽宁 内蒙古 宁夏 北京 上海 山西 山东 陕西 天津 云南 广东 海南 四川 重庆".split(), strict=True))
COUNTRIES = {
    "CN": "中国", "HK": "中国香港", "MO": "中国澳门", "TW": "中国台湾",
    "JP": "日本", "KR": "韩国", "KP": "朝鲜", "SG": "新加坡", "TH": "泰国",
    "MY": "马来西亚", "VN": "越南", "IN": "印度", "ID": "印度尼西亚", "PH": "菲律宾",
    "US": "美国", "CA": "加拿大", "MX": "墨西哥", "AR": "阿根廷", "BR": "巴西",
    "GB": "英国", "FR": "法国", "ES": "西班牙", "IT": "意大利", "DE": "德国",
    "NL": "荷兰", "AU": "澳大利亚", "NZ": "新西兰", "ZA": "南非", "EG": "埃及",
    "RU": "俄罗斯", "IL": "以色列", "AE": "阿联酋", "CH": "瑞士", "AT": "奥地利",
    "PT": "葡萄牙", "SE": "瑞典", "NO": "挪威", "FI": "芬兰", "DK": "丹麦",
    "BE": "比利时", "HU": "匈牙利", "CZ": "捷克", "PL": "波兰", "TR": "土耳其",
}
# Display names and useful alternate spellings missing or ambiguous in the dump.
EXTRA = {
    "5128581": "纽约 NewYork", "5391959": "旧金山", "292223": "迪拜",
    "1787824": "铜山", "1790585": "襄阳", "1790587": "襄阳", "1794903": "十堰",
    "1529102": "乌鲁木齐 Wulumuqi Urumqi", "2036892": "呼和浩特 Huhehaote",
    "1815286": "成都", "1816670": "北京 Peking", "1809858": "广州 Canton",
    "1850147": "东京 Tokyo", "1819729": "香港 Xianggang", "1821274": "澳门 Aomen Macao",
    "1668341": "台北 Taibei", "1880252": "新加坡", "1791121": "常德", "1814087": "大连",
    "1816336": "滨州", "1835848": "首尔", "1848354": "横滨", "1862415": "广岛",
    "6940394": "埼玉", "3173435": "米兰", "4140963": "华盛顿 WashingtonDC",
    "6696918": "桃园", "1642911": "雅加达", "5809844": "西雅图", "2661552": "伯尔尼",
    "2960316": "卢森堡", "2800866": "布鲁塞尔",
    "1791247": "武汉", "1795565": "深圳", "1795270": "石家庄", "1814906": "重庆",
}
HAN = re.compile(r"[\u3400-\u9fff]{2,22}")


def rows(folder, name):
    with ZipFile(folder / (name + ".zip")) as archive, archive.open(name + ".txt") as f:
        for line in f:
            yield line.decode("utf-8").rstrip("\r\n").split("\t")


def table(folder, filename, col):
    with (folder / filename).open(encoding="utf-8") as f:
        return {r[0]: r[col] for line in f if not line.startswith("#") and line.strip()
                for r in [line.rstrip("\n").split("\t")]}


def short(s):
    if s.endswith(("特区", "特區", "新区", "新區", "特别市", "特別市")):
        return s
    return s[:-1] if len(s) > 2 and s[-1] in "市縣县区區" else s


def chinese(r):
    words = [s for s in r[3].split(",") if HAN.fullmatch(s)]
    if r[0] == "1787824":  # Tongshan is a district, not a second city named Xuzhou.
        words = []
    def quality(s):
        plain = short(s)
        return (plain.encode("gb2312", "replace").count(b"?"),
                0 if s.endswith("市") else 1, len(plain), plain)
    names = EXTRA.get(r[0], "").split()[:1]
    return list(dict.fromkeys(names + [short(s) for s in sorted(words, key=quality)]))


def build(folder):
    countries = table(folder, "countryInfo.txt", 4)
    countries.update(COUNTRIES)
    admin = table(folder, "admin1CodesASCII.txt", 1)
    subregions = {}
    fallback = []
    districts = {}
    for r in rows(folder, "CN"):
        if r[7] not in {"ADM2", "ADM3"}:
            continue
        names = chinese(r)
        if names:
            if r[7] == "ADM2":
                subregions[r[11]] = names[0]
            elif r[7] == "ADM3":
                key = normalize(re.sub(r" (Shi|Xian|Qu|District)$", "", r[2]))
                districts[(r[11], key)] = names
            fallback.append(r)
    candidates = []
    for r in rows(folder, "cities1000"):
        if r[8] in {"CN", "HK", "TW", "MO"} or int(r[14]) >= 10000 or r[7] in {"PPLC", "PPLA"}:
            candidates.append(r)

    def score(r):
        # Always prefer an actual populated place over a region's centroid.
        return (r[6] == "P", int(r[14]), r[7] in {"PPLA", "PPLC", "PPLA2"})

    result = {}
    for r in sorted(candidates + fallback, key=score, reverse=True):
        country = r[8]
        names = chinese(r)
        latin = r[2] or r[1]
        if r[6] == "A":
            latin = re.sub(r" (Shi|Xian|Qu|District|Municipality)$", "", latin)
        if not names and country == "CN":
            names = districts.get((r[11], normalize(latin)), [])
        display = names[0] if names else r[1]
        location = [display]
        if country == "CN":
            province = PROVINCES.get(r[10], "")
            if r[7] in {"PPLA3", "PPLA4", "ADM3"}:
                location.append(subregions.get(r[11], ""))
            location.append(province)
        elif country not in {"TW", "HK", "MO", "SG"}:
            location.append(admin.get(f"{country}.{r[10]}", ""))
        if country in {"HK", "MO"} and display in {"香港", "澳门"}:
            location.append("中国")
        else:
            location.append(countries.get(country, country))
        location = list(dict.fromkeys(x for x in location if x))
        label = "，".join(location)
        aliases = {display, latin, r[1], *names, *EXTRA.get(r[0], "").split()[1:]}
        if country == "CN":
            for area in location[1:-1]:
                suffix = "省" if area == province and area not in {"北京", "上海", "天津", "重庆"} else "市"
                aliases.update({area + display, area + suffix + display})
        if latin.endswith(" City"):
            aliases.add(latin.removesuffix(" City"))
        keys = {normalize(a) for a in aliases} - {""}
        if label in result:
            result[label][-1].update(keys)
            continue
        lng, lat = float(r[5]), float(r[4])
        if r[0] == "10630003":  # Center the historic core, not the outlying administrative center.
            lng, lat = 117.1833, 34.2666
        result[label] = [display, label, lng, lat, int(r[14]), country, keys]
    output = list(result.values())
    for item in output:
        item[-1] = sorted(item[-1])
    payload = json.dumps(output, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    INDEX.parent.mkdir(exist_ok=True)
    INDEX.write_bytes(gzip.compress(payload, mtime=0))
    print(len(output), "places", Counter(v[5] for v in output).most_common(4), INDEX.stat().st_size, "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path)
    args = parser.parse_args()
    if args.source:
        build(args.source)
    else:
        with tempfile.TemporaryDirectory() as directory:
            for filename in FILES:
                with urlopen(BASE + filename, timeout=120) as response, (Path(directory) / filename).open("wb") as dest:
                    shutil.copyfileobj(response, dest)
            build(Path(directory))
