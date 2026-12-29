"""Compile curated metro opening records. No requests are made at edit time.

Source facts and references: docs/openings.md. This compiler is MIT, the
separate chronological compilation under data/openings is CC BY-SA 4.0.
"""
from datetime import date
from pathlib import Path
import json
import re

FOLDER = Path(__file__).resolve().parents[1] / 'data' / 'openings'
SOURCE = FOLDER / 'periods.txt'
CHINA = 'https://en.wikipedia.org/w/index.php?title=Urban_rail_transit_in_China&oldid=1393717015'
CUTOFF = date(2026, 12, 29)


def read_table(source=SOURCE):
    """@city ref...; line YYYYMMDD [from-to[/via] | +stations | *] [phase] [-skip,...] [#source]."""
    cities = {}
    city, default = None, 0
    for num, raw in enumerate(source.read_text('utf-8-sig').splitlines(), 1):
        text = raw.strip()
        if not text or text.startswith(';'):
            continue
        try:
            if text.startswith('@'):
                city, *refs = text[1:].split()
                if not city or city in cities or not re.fullmatch(r'[\u4e00-\u9fff]+', city):
                    raise ValueError('invalid or duplicate city')
                urls = [CHINA]
                for ref in refs:
                    if ref.isdecimal():
                        ref = 'https://zh.wikipedia.org/wiki/Special:PermanentLink/' + ref
                    if not ref.startswith('https://') or ref in urls:
                        raise ValueError('invalid or duplicate source')
                    urls.append(ref)
                cities[city] = {'city': city, 'sources': urls, 'lines': {}}
                default = 1 if refs and refs[0].isdecimal() else 0
                continue
            no, day, coverage, *extra = text.split()
            if city is None or not re.fullmatch(r"[0-9]{8}", day):
                raise ValueError('expected a city header, then YYYYMMDD dates')
            dt = date(int(day[:4]), int(day[4:6]), int(day[6:]))
            if dt > CUTOFF or dt.year < 1969:
                raise ValueError('date outside the supported time span')
            row = {'date': dt.isoformat(), 'phase': '首通段', 'source': default}
            if coverage == '*':
                row['all'] = True
                row['phase'] = '开通'
            elif coverage.startswith('+'):
                names = coverage[1:].split(',')
                if not all(names) or len(names) != len(set(names)):
                    raise ValueError('invalid station list')
                row['names'] = names
                row['phase'] = '增开车站'
            else:
                pair, _, via = coverage.partition('/')
                start, end = pair.split('-')
                if not start or not end or start == end:
                    raise ValueError('invalid segment')
                row.update({'from': start, 'to': end})
                if via:
                    row['via'] = via
            has_phase = False
            for item in extra:
                if item.startswith('#'):
                    row['source'] = int(item[1:])
                elif item.startswith('-'):
                    skip = item[1:].split(',')
                    if not all(skip) or len(set(skip)) != len(skip) or 'names' in row:
                        raise ValueError('invalid list of skipped stations')
                    row['exclude'] = skip
                elif not has_phase:
                    row['phase'] = item
                    has_phase = True
                else:
                    raise ValueError('too many phase names')
            if not 0 <= row['source'] < len(urls):
                raise ValueError('unknown source')
            entries = cities[city]['lines'].setdefault(no, [])
            if row in entries:
                raise ValueError('duplicate row')
            entries.append(row)
        except (KeyError, ValueError) as err:
            raise ValueError(f'{source}:{num} {text}: {err}') from err
    for item in cities.values():
        if not item['lines']:
            raise ValueError(f"no records for {item['city']}")
        for events in item['lines'].values():
            events.sort(key=lambda ev: ev['date'])
    return cities


def build():
    cities = read_table()
    for name, data in cities.items():
        (FOLDER / (name + '.json')).write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    lines = [v for city in cities.values() for v in city['lines'].values()]
    print(f'{len(cities)} cities, {len(lines)} lines, {sum(map(len, lines))} opening records')


if __name__ == '__main__':
    build()
