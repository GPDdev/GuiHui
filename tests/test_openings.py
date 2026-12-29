"""Regression tests for the curated mainland opening chronology."""
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from metro_data import compile_network, station_indices
from tools.build_openings import CUTOFF, FOLDER, read_table


class OpeningTableTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cities = read_table()
        cls.networks = {}
        for city in cls.cities:
            with gzip.open(FOLDER.parent / 'metro' / (city + '.json.gz'), 'rt', encoding='utf-8') as f:
                cls.networks[city] = json.load(f)

    def test_table_matches_distributed_json(self):
        self.assertGreaterEqual(len(self.cities), 46)
        for name, city in self.cities.items():
            with self.subTest(city=name):
                published = json.loads((FOLDER / (name + '.json')).read_text('utf-8'))
                self.assertEqual(published, city)
                for entries in city['lines'].values():
                    for rule in entries:
                        self.assertLessEqual(rule['date'], CUTOFF.isoformat())
                        self.assertTrue(city['sources'][rule['source']].startswith('https://'))

    def test_each_row_matches_an_actual_line_and_stations(self):
        for name, city in self.cities.items():
            with self.subTest(city=name):
                network = self.networks[name]
                routes = network['lines']
                self.assertEqual(set(city['lines']), {r['no'] for r in routes})
                for no, entries in city['lines'].items():
                    stops = [s for r in routes if r['no'] == no for s in r['stations']]
                    for rule in entries:
                        labels = [rule[key] for key in ('from', 'to', 'via') if key in rule]
                        labels.extend(rule.get('exclude', []))
                        labels.extend(rule.get('names', []))
                        for label in labels:
                            self.assertTrue(station_indices(stops, label), (name, no, label))
                result = compile_network(network, city)
                self.assertEqual(result['pending'], 0)
                expected = {(no, ev['date']) for no, rows in city['lines'].items() for ev in rows}
                observed = {(ev['no'], ev['date']) for ev in result['segments']}
                self.assertEqual(expected, observed)

    def test_xuzhou_two_extensions_opened_together(self):
        segments = compile_network(self.networks['徐州'], self.cities['徐州'])['segments']
        dates = {'1': ['2019-09-28'], '2': ['2020-11-28'],
                 '3': ['2021-06-28', '2024-12-03', '2024-12-03'], '6': ['2025-09-28']}
        for no, expected in dates.items():
            self.assertEqual([s['date'] for s in segments if s['no'] == no], expected)
        endpoints = {frozenset((s['points'][0]['name'], s['points'][-1]['name']))
                     for s in segments if s['date'] == '2024-12-03'}
        self.assertEqual(endpoints, {frozenset(('下淀', '振兴大道')), frozenset(('高新区南', '银山'))})

    def test_delayed_station_does_not_delay_its_track(self):
        for city, no, stop, earlier, later in (
                ('上海', '11', '陈翔公路', '2009-12-31', '2020-08-25'),
                ('北京', '17', '望京西', '2023-12-30', '2026-01-31'),
                ('佛山', '3', '佛山站', '2026-06-18', '2026-07-01')):
            with self.subTest(city=city):
                segments = compile_network(self.networks[city], self.cities[city])['segments']
                stations = [s for s in segments if s['no'] == no
                            and any(p.get('name') == stop for p in s['points'])]
                self.assertEqual([(s['date'], s['single']) for s in stations], [(later, True)])
                self.assertTrue(any(s['no'] == no and s['date'] == earlier and not s['single']
                                    for s in segments))

    def test_bad_source_or_dates_fail_before_generation(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'periods.txt'
            for line in ('1 20250229 甲-乙', '1 20261230 甲-乙', '1 20191231 甲-乙 #5',
                         '1 20200101 +甲,甲', '1 20200101 乙-乙', '1 20200101 甲-乙 -'):
                with self.subTest(row=line):
                    path.write_text('@测试\n' + line, encoding='utf-8')
                    with self.assertRaisesRegex(ValueError, 'periods.txt:2'):
                        read_table(path)
