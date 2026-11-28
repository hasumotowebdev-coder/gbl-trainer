import copy
from datetime import datetime, timezone
import hashlib
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from production_data import convert, counts, encoded, generate, read, validate_bundle, verify_initial, verify_current_season
from pages import inspect, prepare
from update_data import write_bundle


class ProductionTests(unittest.TestCase):
    def setUp(self):
        self.policy = read(ROOT / 'data/initial-release.json')
        self.master = read(ROOT / 'tests/fixtures/phase4-initial-moves.json')
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.initial = Path(self.temp.name)
        write_bundle(self.initial, self.master, None, {'schemaVersion':1,'seasonId':self.master['seasonId'],'dataVersion':1,'previousSeasonId':None,'changes':[]})

    def test_initial_bundle_and_expected_counts(self):
        self.assertEqual(validate_bundle(self.initial, self.policy), self.policy['expectedCounts'])

    def test_stable_ranking_selection_moveset_only(self):
        ranking = [{'speciesId': 'pokemon-' + str(i), 'score': 100 if i < 151 else 99,
                    'moveset': ['F', 'C', 'D'], 'moves': ['UNRECOMMENDED']} for i in range(152)]
        moves = [{'moveId': 'F', 'name': 'Fast', 'energyGain': 9, 'energy': 0},
                 {'moveId': 'C', 'name': 'Charged', 'energyGain': 0, 'energy': 35},
                 {'moveId': 'D', 'name': 'Different', 'energyGain': 0, 'energy': 45}]
        names = {'moves': [{'moveId': m['moveId'], 'nameJa': 'TEST-' + m['moveId'], 'nameEn': m['name'],
                           'nameReview': {'status': 'confirmed_fixture'},
                           'sources': [{'url': 'https://example.com/fixture', 'checkedAt': '2026-11-28'}]} for m in moves]}
        master, selected = convert(ranking, moves, names)
        self.assertEqual([r['speciesId'] for r in selected], ['pokemon-' + str(i) for i in range(150)])
        self.assertEqual(len(master['fastMoves']), 1)
        self.assertEqual(master['fastMoves'][0]['recommendedPokemonCount'], 150)
        ranking[-1]['score'] = 101
        self.assertEqual(convert(ranking, moves, names)[1][0]['speciesId'], 'pokemon-151')
        for mutate in [lambda: names['moves'].pop(), lambda: moves[0].update(energyGain=0),
                       lambda: ranking[0].update(moveset=[]), lambda: moves.append(moves[0])]:
            before = copy.deepcopy((ranking, moves, names)); mutate()
            with self.assertRaises(ValueError): convert(ranking, moves, names)
            ranking, moves, names = before

    def test_invalid_master_and_next_season_rejected(self):
        mutations = [lambda m: m.update(seasonId='daydream-destinations-2026'),
                     lambda m: m['fastMoves'][0].update(energyGain=0),
                     lambda m: m['fastMoves'][0].update(energyGain=True),
                     lambda m: m['chargedMoves'][0].update(nameJa=''),
                     lambda m: m['questionGroups'][0].update(answer=999),
                     lambda m: m['sources'][0].update(revision='a' * 40),
                     lambda m: m['fastMoves'][0].update(energyGain=99)]
        for mutate in mutations:
            master = copy.deepcopy(self.master); mutate(master)
            with self.assertRaises(ValueError): verify_initial(master, self.policy)

    def test_special_and_weather_groups(self):
        normal = next(m for m in self.master['fastMoves'] if m['moveId'] == 'PSYCHO_CUT')
        special = next(m for m in self.master['fastMoves'] if m['moveId'] == 'AEGISLASH_CHARGE_PSYCHO_CUT')
        self.assertEqual((normal['energyGain'], special['energyGain']), (9, 6))
        weather = [g for g in self.master['questionGroups'] if any(mid.startswith('WEATHER_BALL_') for mid in g['memberMoveIds'])]
        self.assertEqual(len(weather), 1)
        self.assertEqual(len(weather[0]['memberMoveIds']), 4)

    def test_bundle_corruption_and_version_mismatch_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / 'data'; shutil.copytree(str(self.initial), str(folder))
            path = folder / 'moves.json'; original = path.read_bytes()
            path.write_bytes(original + b'broken')
            with self.assertRaises(ValueError): validate_bundle(folder, self.policy)
            path.write_bytes(original)
            release = read(folder / 'release.json'); release['dataVersion'] = 2
            (folder / 'release.json').write_bytes(encoded(release))
            with self.assertRaises(ValueError): validate_bundle(folder, self.policy)

    def test_existing_output_is_never_replaced(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / 'existing'; folder.mkdir()
            (folder / 'keep.txt').write_text('normal', encoding='utf-8')
            with self.assertRaises((ValueError, OSError)):
                generate(Path(temp) / 'absent', ROOT / 'data/move-names-ja.approved.json', ROOT / 'data/initial-release.json', folder)
            self.assertEqual((folder / 'keep.txt').read_text(encoding='utf-8'), 'normal')

    def test_artifact_whitelist_cache_version_and_isolation(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / 'app'; shutil.copytree(str(ROOT / 'app'), str(folder))
            files = inspect(folder); version = prepare(folder)
            self.assertEqual(prepare(folder), version)
            self.assertIn('?v=' + version, (folder / 'index.html').read_text(encoding='utf-8'))
            self.assertIn('./data.js?v=' + version, (folder / 'js/app.js').read_text(encoding='utf-8'))
            self.assertEqual(files, inspect(folder))
            (folder / 'secret.env').write_text('unexpected', encoding='utf-8')
            with self.assertRaises(ValueError): inspect(folder)

    def test_name_registry_hash_and_evidence(self):
        path = ROOT / 'data/move-names-ja.approved.json'
        self.assertEqual(self.master['sources'][2]['sha256'], self.policy['nameRegistrySha256'])
        names = read(path)
        self.assertGreaterEqual(len(names['moves']), 144)
        self.assertTrue(all(m['sources'] and m['nameJa'] for m in names['moves']))

    def test_deployment_season_window(self):
        verify_current_season(self.policy, datetime(2026, 11, 28, tzinfo=timezone.utc))
        for now in [datetime(2026, 9, 8, 19, 59, tzinfo=timezone.utc), datetime(2026, 12, 1, 21, tzinfo=timezone.utc)]:
            with self.assertRaises(ValueError): verify_current_season(self.policy, now)

    @unittest.skipUnless((ROOT / 'research/phase2/pvpoke').is_dir(), 'local PvPoke snapshot not present')
    def test_real_generation_and_failed_regeneration_preserves_output(self):
        if hashlib.sha256((ROOT / 'data/move-names-ja.approved.json').read_bytes()).hexdigest() != self.policy['nameRegistrySha256']:
            self.skipTest('original initial name-registry revision not present; generic update tests still run')
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / 'candidate'
            result = generate(ROOT / 'research/phase2', ROOT / 'data/move-names-ja.approved.json', ROOT / 'data/initial-release.json', output)
            self.assertEqual(result['selectedCount'], 150)
            self.assertEqual(result['counts'], self.policy['expectedCounts'])
            original = (output / 'moves.json').read_bytes()
            with self.assertRaises(ValueError):
                generate(ROOT / 'research/phase2', ROOT / 'data/move-names-ja.approved.json', ROOT / 'data/initial-release.json', output)
            self.assertEqual((output / 'moves.json').read_bytes(), original)


if __name__ == '__main__':
    unittest.main()
