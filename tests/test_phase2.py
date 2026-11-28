import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import phase2_probe as probe
import phase2_fetch as fetch

LOCAL_SNAPSHOT_AVAILABLE = all((probe.SNAPSHOT / name).is_file()
                               for name in ('manifest.json', 'moves.candidate.json'))
LOCAL_SNAPSHOT_NOTE = 'Local research snapshot is absent; external data is intentionally excluded from Git.'


class ConversionTests(unittest.TestCase):
    def setUp(self):
        self.f = probe.read(ROOT / 'tests/fixtures/phase2_minimal.json')
        self.rows = [{'speciesId': 'fixture_' + str(i), 'score': 100-i/10,
                      'moveset': ['TEST_FAST', 'TEST_CHARGED']} for i in range(151)]

    def run_conversion(self):
        return probe.convert(self.rows, self.f['moves'], self.f['external'],
                             self.f['ja'], self.f['en'], {})

    def test_top150_unique_moves_and_counts(self):
        data, summary, joins, pairs, selected = self.run_conversion()
        self.assertEqual(len(selected), 150)
        self.assertEqual(summary['calculationCount'], 1)
        self.assertEqual(pairs[0]['answer'], 4)
        self.assertEqual(data['fastMoves'][0]['recommendedPokemonCount'], 150)

    def test_invalid_sources_rejected(self):
        mutations = [
            lambda: self.rows.pop(0),  # applied twice below to fall under 150
            lambda: self.rows[0].update(moveset=[]),
            lambda: self.rows[0].update(moveset=['MISSING', 'TEST_CHARGED']),
            lambda: self.rows[1].update(speciesId=self.rows[0]['speciesId']),
            lambda: self.rows[1].update(score=200),
            lambda: self.f['moves'].append(copy.deepcopy(self.f['moves'][0])),
            lambda: self.f['moves'][0].update(energyGain=0),
            lambda: self.f['moves'][0].update(energyGain=-9),
            lambda: self.f['moves'][0].update(energyGain=1.5),
            lambda: self.f['moves'][0].update(energyGain=True),
            lambda: self.f['moves'][1].update(energy=1000),
            lambda: self.f['ja'].pop('move_1'),
            lambda: self.f['ja'].update(move_1='English fallback'),
            lambda: self.f['external'][0].update(proto='MISSING_FAST'),
            lambda: self.f['external'][0].update(fast=False),
            lambda: self.f['en'].update(move_1='Wrong identity'),
        ]
        for index, mutation in enumerate(mutations):
            with self.subTest(case=index):
                self.setUp()
                mutation()
                if index == 0:
                    self.rows.pop()
                with self.assertRaises(ValueError):
                    self.run_conversion()

    @unittest.skipUnless(LOCAL_SNAPSHOT_AVAILABLE, LOCAL_SNAPSHOT_NOTE)
    def test_real_snapshot(self):
        folder = probe.SNAPSHOT
        probe.verify_snapshot(folder)
        p, n = folder / 'pvpoke/src/data', folder / 'names/data/v1'
        data, summary, joins, pairs, selected = probe.convert(
            probe.read(p / 'rankings/all/overall/rankings-1500.json'),
            probe.read(p / 'gamemaster/moves.json'), probe.read(n / 'moves.json'),
            probe.read(n / 'translations/ja/moves.json'), probe.read(n / 'translations/en/moves.json'),
            probe.read(ROOT / 'tests/fixtures/phase2_aliases.json'))
        self.assertEqual((summary['fastCount'], summary['chargedCount'], len(pairs)), (41, 103, 117))
        self.assertEqual(len(set(p['questionId'] for p in pairs)), 117)
        self.assertEqual(summary['unresolvedIds'], [])
        diffs = [x for x in summary['energyComparisons'] if x['pvpokeValue'] != x['externalValue']]
        self.assertEqual([x['moveId'] for x in diffs], ['AEGISLASH_CHARGE_PSYCHO_CUT'])

    def test_snapshot_tamper_and_mixed_revision(self):
        for mixed in (False, True):
            with self.subTest(mixed=mixed), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                (root / 'pvpoke').mkdir()
                (root / 'pvpoke/data.json').write_text('tampered')
                repo = 'pvpoke/pvpoke'
                rev = 'a'*40
                manifest = {'repositories': {'pvpoke': {'repo': repo, 'revision': rev,
                    'files': [{'path': 'data.json', 'sha256': '0'*64,
                    'url': 'https://raw.githubusercontent.com/'+repo+'/'+('b'*40 if mixed else rev)+'/data.json'}]}}}
                (root / 'manifest.json').write_text(json.dumps(manifest))
                with self.assertRaises(ValueError):
                    probe.verify_snapshot(root)

    @unittest.skipUnless(LOCAL_SNAPSHOT_AVAILABLE, LOCAL_SNAPSHOT_NOTE)
    def test_network_failure_keeps_existing_snapshot(self):
        before = (probe.SNAPSHOT / 'moves.candidate.json').read_bytes()
        with tempfile.TemporaryDirectory() as temp:
            dest = Path(temp) / 'new-snapshot'
            with patch.object(sys, 'argv', ['fetch', '--output', str(dest)]), \
                    patch.object(fetch, 'get', side_effect=OSError('fixture network failure')):
                with self.assertRaises(OSError):
                    fetch.main()
            self.assertFalse(dest.exists())
        self.assertEqual(before, (probe.SNAPSHOT / 'moves.candidate.json').read_bytes())

    @unittest.skipUnless(LOCAL_SNAPSHOT_AVAILABLE, LOCAL_SNAPSHOT_NOTE)
    def test_failed_conversion_preserves_candidate(self):
        candidate = probe.SNAPSHOT / 'moves.candidate.json'
        before = candidate.read_bytes()
        with patch.object(sys, 'argv', ['probe']), \
                patch.object(probe, 'convert', side_effect=ValueError('fixture validation failure')):
            with self.assertRaises(ValueError):
                probe.main()
        self.assertEqual(candidate.read_bytes(), before)

    def test_fetch_promotes_completed_snapshot_and_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as temp:
            dest = Path(temp) / 'snapshot'
            def acquire_stub(folder):
                (folder / 'manifest.json').write_text('{}')
            with patch.object(sys, 'argv', ['fetch', '--output', str(dest)]), \
                    patch.object(fetch, 'acquire', side_effect=acquire_stub):
                fetch.main()
                self.assertTrue((dest / 'manifest.json').exists())
                with self.assertRaises(ValueError):
                    fetch.main()


if __name__ == '__main__':
    unittest.main()
