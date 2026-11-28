"""Offline Phase 2 conversion. Outputs are research candidates, never app data."""
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
import tempfile
import os
import argparse

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / 'research' / 'phase2'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique(rows, key):
    result = {}
    for row in rows:
        require(row[key] not in result, 'duplicate ' + key + ': ' + str(row[key]))
        result[row[key]] = row
    return result


def verify_snapshot(folder):
    manifest = read(folder / 'manifest.json')
    for key, repo in manifest['repositories'].items():
        require(len(repo['revision']) == 40, 'invalid revision')
        for entry in repo['files']:
            expected_url = 'https://raw.githubusercontent.com/{}/{}/{}'.format(
                repo['repo'], repo['revision'], entry['path'])
            require(entry['url'] == expected_url, 'mixed revision')
            require(hashlib.sha256((folder / key / entry['path']).read_bytes()).hexdigest()
                    == entry['sha256'], 'hash mismatch: ' + entry['path'])
    return manifest


def convert(rankings, moves, external, ja, en, aliases, limit=150):
    require(len(rankings) >= limit, 'too few rankings')
    unique(rankings, 'speciesId')
    require(all(type(r.get('score')) in (int, float) for r in rankings), 'invalid score')
    require(all(rankings[i]['score'] >= rankings[i+1]['score']
                for i in range(len(rankings)-1)), 'unexpected ranking order')
    performance = unique(moves, 'moveId')
    unique(external, 'moveId')
    protos = unique(external, 'proto')
    counts = Counter()
    kinds = {}
    selected = rankings[:limit]
    for row in selected:
        ms = row.get('moveset')
        require(isinstance(ms, list) and 2 <= len(ms) <= 4 and len(set(ms)) == len(ms),
                'empty/invalid moveset: ' + row['speciesId'])
        for index, mid in enumerate(ms):
            require(mid in performance, 'missing performance: ' + mid)
            kind = 'fast' if index == 0 else 'charged'
            require(mid not in kinds or kinds[mid] == kind, 'inconsistent classification: ' + mid)
            kinds[mid] = kind
            counts[mid] += 1
    result = {'fastMoves': [], 'chargedMoves': []}
    joins, comparisons = [], []
    for mid in sorted(counts):
        move = performance[mid]
        fast = kinds[mid] == 'fast'
        value = move['energyGain'] if fast else move['energy']
        require(type(value) is int and 1 <= value <= 999, 'invalid energy: ' + mid)
        require(move['energy' if fast else 'energyGain'] == 0, 'invalid classification: ' + mid)
        # Exact enum match; FAST suffix is part of the upstream proto convention.
        target = aliases.get(mid, {}).get('proto', mid + '_FAST' if fast else mid)
        require(target in protos, 'unresolved proto: ' + mid)
        ext = protos[target]
        require(ext.get('fast') is fast, 'external category mismatch: ' + mid)
        key = 'move_' + str(ext['moveId'])
        name = ja.get(key)
        require(isinstance(name, str) and name.strip() and '\ufffd' not in name
                and any('\u3040' <= c <= '\u30ff' or '\u4e00' <= c <= '\u9fff' for c in name),
                'missing Japanese: ' + mid)
        known_english = {'LOCK_ON': ('Lock On', 'Lock-On'),
                         'MUD_SLAP': ('Mud Slap', 'Mud-Slap'),
                         'WEATHER_BALL_FIRE': ('Weather Ball (Fire)', 'Weather Ball'),
                         'WEATHER_BALL_ICE': ('Weather Ball (Ice)', 'Weather Ball'),
                         'WEATHER_BALL_ROCK': ('Weather Ball (Rock)', 'Weather Ball'),
                         'WEATHER_BALL_WATER': ('Weather Ball (Water)', 'Weather Ball')}
        require(en.get(key) == move['name'] or
                known_english.get(mid) == (move['name'], en.get(key)), 'English identity mismatch: ' + mid)
        result['fastMoves' if fast else 'chargedMoves'].append({
            'moveId': mid, 'nameJa': name, 'nameEn': move['name'],
            'energyGain' if fast else 'energyCost': value,
            'recommendedPokemonCount': counts[mid]})
        joins.append({'moveId': mid, 'proto': target, 'numericMoveId': ext['moveId'],
                      'translationKey': key, 'explicitAlias': mid in aliases,
                      'pvpokeNameEn': move['name'], 'translationNameEn': en.get(key)})
        delta = ext.get('pvpEnergyDelta')
        comparisons.append({'moveId': mid, 'pvpokeValue': value,
                            'externalValue': delta if fast else (-delta if delta is not None else None),
                            'specialVariant': mid in aliases})
    gains = sorted({m['energyGain'] for m in result['fastMoves']})
    costs = sorted({m['energyCost'] for m in result['chargedMoves']})
    pairs = [{'questionId': 'calc:{}:{}'.format(c, g), 'cost': c, 'gain': g,
              'answer': (c+g-1)//g} for c in costs for g in gains]
    require(gains and costs and max(p['answer'] for p in pairs) <= 999, 'invalid quiz pool')
    same_names = defaultdict(list)
    for m in result['fastMoves']:
        same_names[m['nameJa']].append({'moveId': m['moveId'], 'energyGain': m['energyGain']})
    summary = {'rankingTotal': len(rankings), 'selectedCount': len(selected),
               'fastCount': len(result['fastMoves']), 'chargedCount': len(result['chargedMoves']),
               'gainValues': gains, 'costValues': costs, 'calculationCount': len(pairs),
               'maxAnswer': max(p['answer'] for p in pairs),
               'directJoinCount': sum(not j['explicitAlias'] for j in joins),
               'aliasJoinCount': sum(j['explicitAlias'] for j in joins), 'unresolvedIds': [],
               'nameCollisions': {k:v for k,v in same_names.items() if len(v) > 1},
               'energyComparisons': comparisons}
    return result, summary, joins, pairs, selected


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--snapshot', type=Path, default=SNAPSHOT)
    folder = parser.parse_args().snapshot.resolve()
    manifest = verify_snapshot(folder)
    p = folder / 'pvpoke/src/data'
    n = folder / 'names/data/v1'
    result, summary, joins, pairs, selected = convert(
        read(p / 'rankings/all/overall/rankings-1500.json'), read(p / 'gamemaster/moves.json'),
        read(n / 'moves.json'), read(n / 'translations/ja/moves.json'),
        read(n / 'translations/en/moves.json'), read(ROOT / 'tests/fixtures/phase2_aliases.json'))
    # Deliberately no seasonId/dataVersion/historyEpoch: publication is not authorized or verified.
    result.update({'schemaVersion': 1, 'league': 'great', 'rankingLimit': 150,
                   'researchOnly': True, 'publicationReady': False,
                   'sources': manifest})
    artifacts = {'moves.candidate.json': result, 'summary.json': summary,
                 'name-joins.json': joins, 'calculation-pairs.json': pairs,
                 'ranking-top150.json': selected}
    # All conversion validations finish before replacing research artifacts.
    with tempfile.TemporaryDirectory(dir=str(folder)) as temp:
        for name, data in artifacts.items():
            Path(temp, name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        for name in artifacts:
            os.replace(str(Path(temp, name)), str(folder / name))
    print(json.dumps({k:v for k,v in summary.items() if k not in ('energyComparisons', 'nameCollisions')}))


if __name__ == '__main__':
    main()
