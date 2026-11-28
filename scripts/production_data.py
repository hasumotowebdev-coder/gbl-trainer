"""Production conversion and validation, using only the standard library.

No external translation JSON, network access, Git operations or deployment.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import re
import tempfile
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
SHA = '797820327642f49deb8e9706492090ccac680bc7'
RANKING = 'src/data/rankings/all/overall/rankings-1500.json'
MOVES = 'src/data/gamemaster/moves.json'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def digest(content):
    return hashlib.sha256(content).hexdigest()


def positive(value, maximum=999):
    return type(value) is int and 0 < value <= maximum


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def timestamp(value):
    require(isinstance(value, str) and bool(re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)', value)), 'invalid UTC timestamp')
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


def groups_for(master):
    ids, displays, groups = set(), {}, {}
    for kind, key, value_key in [('fast', 'fastMoves', 'energyGain'), ('charged', 'chargedMoves', 'energyCost')]:
        require(isinstance(master.get(key), list) and master[key], 'empty move pool')
        for move in master[key]:
            mid = move.get('moveId')
            require(nonempty(mid) and mid not in ids, 'duplicate/invalid move ID')
            ids.add(mid)
            require(nonempty(move.get('nameJa')) and nonempty(move.get('nameEn')), 'missing move name')
            require(positive(move.get(value_key)), 'invalid energy')
            require(positive(move.get('recommendedPokemonCount'), 150), 'invalid recommendation count')
            require(('energyCost' if kind == 'fast' else 'energyGain') not in move, 'wrong category')
            name = unicodedata.normalize('NFC', move['nameJa'].strip())
            if 'variantLabelJa' in move:
                require(nonempty(move['variantLabelJa']), 'empty variant label')
                name += '\uff08' + unicodedata.normalize('NFC', move['variantLabelJa'].strip()) + '\uff09'
            answer = move[value_key]
            require((kind, name) not in displays or displays[kind, name] == answer, 'ambiguous display name')
            displays[kind, name] = answer
            groups.setdefault((kind, name, answer), []).append(mid)
    return sorted([{'questionId': kind + ':' + min(members), 'questionType': kind,
                    'displayNameJa': name, 'answer': answer, 'memberMoveIds': sorted(members)}
                   for (kind, name, answer), members in groups.items()], key=lambda g: g['questionId'])


def counts(master):
    gains = {m['energyGain'] for m in master['fastMoves']}
    costs = {m['energyCost'] for m in master['chargedMoves']}
    fast = sum(g['questionType'] == 'fast' for g in master['questionGroups'])
    charged = len(master['questionGroups']) - fast
    calc = len(gains) * len(costs)
    return {'fastIds': len(master['fastMoves']), 'chargedIds': len(master['chargedMoves']),
            'moveIds': len(master['fastMoves']) + len(master['chargedMoves']),
            'fastQuestions': fast, 'chargedQuestions': charged, 'calcQuestions': calc,
            'totalQuestions': fast + charged + calc}


def convert(rankings, moves, names):
    """Reusable extraction and initial grouping; no season-update policy here."""
    require(isinstance(rankings, list) and len(rankings) >= 150, 'ranking needs 150 entries')
    for row in rankings:
        require(type(row.get('score')) in (int, float) and math.isfinite(row['score']), 'invalid ranking score')
    selected = sorted(rankings, key=lambda r: -r['score'])[:150]
    selected_ids = [r.get('speciesId') for r in selected]
    require(all(nonempty(mid) for mid in selected_ids) and len(set(selected_ids)) == 150, 'invalid ranking entries')
    index = {}
    for move in moves:
        require(nonempty(move.get('moveId')) and move['moveId'] not in index, 'duplicate source move')
        index[move['moveId']] = move
    translations = {}
    for entry in names['moves']:
        mid = entry['moveId']
        require(mid not in translations, 'duplicate name ID')
        require(nonempty(entry.get('nameJa')) and entry.get('sources'), 'name evidence missing')
        require(entry.get('nameReview', {}).get('status', '').startswith('confirmed'), 'unconfirmed name')
        for source in entry['sources']:
            require(source.get('url', '').startswith('https://') and re.fullmatch(r'\d{4}-\d\d-\d\d', source.get('checkedAt', '')), 'invalid name source')
        translations[mid] = entry
    uses, categories = Counter(), {}
    for row in selected:
        recommended = row.get('moveset')
        require(isinstance(recommended, list) and 2 <= len(recommended) <= 4 and len(set(recommended)) == len(recommended), 'invalid recommended moveset')
        for position, mid in enumerate(recommended):
            require(mid in index and mid in translations, 'unresolved move ID: ' + str(mid))
            category = 'fast' if position == 0 else 'charged'
            require(mid not in categories or categories[mid] == category, 'moveset category conflict')
            categories[mid] = category
            uses[mid] += 1
    master = {'fastMoves': [], 'chargedMoves': []}
    for mid in sorted(uses):
        source, name = index[mid], translations[mid]
        fast = categories[mid] == 'fast'
        value = source.get('energyGain' if fast else 'energy')
        require(positive(value) and source.get('energy' if fast else 'energyGain') == 0, 'invalid source category/energy: ' + mid)
        require(source.get('name') == name.get('nameEn'), 'English identity mismatch: ' + mid)
        move = {'moveId': mid, 'nameJa': name['nameJa'], 'nameEn': source['name'],
                'energyGain' if fast else 'energyCost': value, 'recommendedPokemonCount': uses[mid]}
        if 'variantLabelJa' in name:
            require(name.get('variantEvidence'), 'variant evidence missing')
            move['variantLabelJa'] = name['variantLabelJa']
        master['fastMoves' if fast else 'chargedMoves'].append(move)
    master['questionGroups'] = groups_for(master)
    return master, selected


def validate_master(master):
    require(master.get('schemaVersion') == 1 and master.get('dataKind') == 'production', 'not production data')
    require(nonempty(master.get('seasonId')) and nonempty(master.get('seasonName')), 'missing season')
    require(positive(master.get('dataVersion'), 2**53-1) and positive(master.get('historyEpoch'), 2**53-1), 'invalid version')
    require(master.get('league') == 'great' and master.get('rankingLimit') == 150, 'wrong league/scope')
    timestamp(master.get('updatedAt'))
    timestamp(master.get('generatedAt'))
    sources = master.get('sources')
    require(isinstance(sources, list) and len(sources) >= 2, 'missing provenance')
    for source in sources:
        require(source.get('url', '').startswith('https://') and re.fullmatch('[0-9a-f]{40,64}', source.get('revision', '')), 'invalid provenance')
        require(re.fullmatch('[0-9a-f]{64}', source.get('sha256', '')), 'missing source hash')
        if source.get('kind') == 'independent-name-registry':
            require(bool(re.fullmatch(r'\d{4}-\d\d-\d\d', source.get('checkedAt', ''))), 'missing name confirmation date')
        else:
            timestamp(source.get('retrievedAt'))
    require(master.get('questionMigrations') == [], 'initial release migrations must be empty')
    require(master.get('questionGroups') == groups_for(master), 'invalid initial question groups')
    for cost in {m['energyCost'] for m in master['chargedMoves']}:
        for gain in {m['energyGain'] for m in master['fastMoves']}:
            require(positive((cost + gain - 1) // gain), 'invalid calculation answer')


def verify_initial(master, policy):
    validate_master(master)
    require(master['seasonId'] == policy['seasonId'] and master['seasonName'] == policy['seasonName'], 'season mismatch')
    require(master['dataVersion'] == 1 and master['historyEpoch'] == 1, 'not initial release')
    require(master['sources'][:2] == policy['sources'], 'unapproved source revision or acquisition')
    require(master['sources'][0]['revision'] == policy['revision'] == SHA, 'unapproved SHA')
    require(master['sources'][2]['sha256'] == policy['nameRegistrySha256'], 'unapproved name registry')
    semantic = {key: master[key] for key in ('fastMoves', 'chargedMoves', 'questionGroups')}
    require(digest(encoded(semantic)) == policy['expectedContentSha256'], 'fixed snapshot content mismatch')
    require(counts(master) == policy['expectedCounts'], 'fixed snapshot count mismatch')
    fast = {m['moveId']: m for m in master['fastMoves']}
    require(fast['PSYCHO_CUT']['energyGain'] == 9 and 'variantLabelJa' not in fast['PSYCHO_CUT'], 'normal Psycho Cut mismatch')
    require(fast['AEGISLASH_CHARGE_PSYCHO_CUT']['energyGain'] == 6 and fast['AEGISLASH_CHARGE_PSYCHO_CUT'].get('variantLabelJa') == '\u30ae\u30eb\u30ac\u30eb\u30c9', 'special Psycho Cut mismatch')
    weather = [g for g in master['questionGroups'] if any(mid.startswith('WEATHER_BALL_') for mid in g['memberMoveIds'])]
    require(len(weather) == 1 and len(weather[0]['memberMoveIds']) == 4 and weather[0]['answer'] == 35, 'Weather Ball grouping mismatch')


def verify_current_season(policy, now=None):
    now = now or datetime.now(timezone.utc)
    require(timestamp(policy['startsAt']) <= now < timestamp(policy['endsAt']),
            'initial season is not current; do not deploy it as the current season')
    seasons = read(ROOT / 'data/seasons.json')['seasons']
    current = next(s for s in seasons if s['seasonId'] == policy['seasonId'])
    require(current['startsAt'] == policy['startsAt'] and current['sourceUrl'] == policy['seasonEvidenceUrl'], 'season registry mismatch')


def generate(snapshot, names_path, policy_path, output):
    policy = read(policy_path)
    names = read(names_path)
    require(names.get('usagePolicy', {}).get('status') == 'accepted_personal_noncommercial', 'name usage policy not accepted')
    require(names.get('targetRevision') == policy['revision'], 'name target SHA mismatch')
    contents = []
    for source in policy['sources']:
        content = (snapshot / 'pvpoke' / source['path']).read_bytes()
        require(digest(content) == source['sha256'], 'snapshot hash mismatch: ' + source['path'])
        contents.append(json.loads(content.decode('utf-8')))
    master, selected = convert(contents[0], contents[1], names)
    now = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    master.update({'schemaVersion': 1, 'dataKind': 'production', 'seasonId': policy['seasonId'],
                   'seasonName': policy['seasonName'], 'dataVersion': 1, 'historyEpoch': 1,
                   'league': 'great', 'rankingLimit': 150, 'updatedAt': now, 'generatedAt': now,
                   'sources': policy['sources'] + [{'url': names['usagePolicy']['recordUrl'],
                    'revision': digest(names_path.read_bytes()), 'sha256': digest(names_path.read_bytes()),
                    'checkedAt': names['checkedAt'], 'kind': 'independent-name-registry'}],
                   'questionMigrations': []})
    verify_initial(master, policy)
    artifacts = {'moves.json': master, 'moves_previous.json': None,
                 'changed_moves.json': {'schemaVersion': 1, 'seasonId': master['seasonId'], 'dataVersion': 1,
                                        'previousSeasonId': None, 'changes': []}}
    payloads = {name: encoded(data) for name, data in artifacts.items()}
    release = {'schemaVersion': 1, 'seasonId': master['seasonId'], 'dataVersion': 1, 'historyEpoch': 1,
               'files': {name: digest(content) for name, content in payloads.items()}}
    payloads['release.json'] = encoded(release)
    # Build an entire sibling directory, validate it, then rename. Existing normal data
    # is never overwritten; callers review a new candidate directory before replacement.
    require(not output.exists(), 'output already exists; choose a new candidate directory')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=str(output.parent)) as temporary:
        candidate = Path(temporary) / 'candidate'
        candidate.mkdir()
        for name, content in payloads.items():
            (candidate / name).write_bytes(content)
        validate_bundle(candidate, policy)
        os.rename(str(candidate), str(output))
    return {'counts': counts(master), 'selectedCount': len(selected), 'generatedAt': now,
            'sourceRetrievedAt': policy['sources'][0]['retrievedAt']}


def validate_bundle(folder, policy):
    release = read(folder / 'release.json')
    require(release.get('schemaVersion') == 1 and set(release.get('files', {})) == {'moves.json', 'moves_previous.json', 'changed_moves.json'}, 'invalid release manifest')
    for name, expected in release['files'].items():
        require(digest((folder / name).read_bytes()) == expected, 'release hash mismatch: ' + name)
    master = read(folder / 'moves.json')
    verify_initial(master, policy)
    require(all(release[key] == master[key] for key in ('seasonId', 'dataVersion', 'historyEpoch')), 'release version mismatch')
    require(read(folder / 'moves_previous.json') is None, 'initial previous must be null')
    require(read(folder / 'changed_moves.json') == {'schemaVersion': 1, 'seasonId': master['seasonId'], 'dataVersion': 1, 'previousSeasonId': None, 'changes': []}, 'invalid initial changes')
    return counts(master)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='command')
    gen = sub.add_parser('generate')
    gen.add_argument('--snapshot', type=Path, default=ROOT / 'research/phase2')
    gen.add_argument('--names', type=Path, default=ROOT / 'data/move-names-ja.approved.json')
    gen.add_argument('--output', type=Path, required=True)
    check = sub.add_parser('validate')
    check.add_argument('--folder', type=Path, default=ROOT / 'app/data')
    check.add_argument('--require-current-season', action='store_true')
    args = parser.parse_args()
    policy_path = ROOT / 'data/initial-release.json'
    try:
        require(args.command is not None, 'choose generate or validate')
        if args.command == 'validate' and args.require_current_season:
            verify_current_season(read(policy_path))
        result = generate(args.snapshot, args.names, policy_path, args.output) if args.command == 'generate' else validate_bundle(args.folder, read(policy_path))
        print(json.dumps(result))
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.exit(1, 'Validation failed: ' + str(error) + '\n')
