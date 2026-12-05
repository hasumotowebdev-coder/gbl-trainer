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
from urllib.parse import quote, unquote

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


def combo_id(fast_id, charged_id):
    return 'combo:' + quote(fast_id, safe="~!*'()") + '|' + quote(charged_id, safe="~!*'()")


def combo_parts(qid):
    require(isinstance(qid, str) and qid.startswith('combo:'), 'invalid combo ID')
    parts = [unquote(part) for part in qid[6:].split('|')]
    require(len(parts) == 2 and parts[0].startswith('fast:') and parts[1].startswith('charged:') and combo_id(*parts) == qid, 'invalid combo components')
    return parts


def combos_for(master):
    if 'rankingEntries' not in master:
        return []
    require(isinstance(master['rankingEntries'], list) and master['rankingEntries'], 'invalid combo selection')
    groups = {mid: g for g in master['questionGroups'] for mid in g['memberMoveIds']}
    result = {}
    for row in master['rankingEntries']:
        moveset = row.get('moveset')
        require(isinstance(moveset, list) and 2 <= len(moveset) <= 4 and len(set(moveset)) == len(moveset), 'invalid combo moveset')
        fast = groups.get(moveset[0])
        require(fast is not None and fast['questionType'] == 'fast' and positive(fast['answer']), 'invalid combo fast')
        for mid in moveset[1:]:
            charged = groups.get(mid)
            require(charged is not None and charged['questionType'] == 'charged' and positive(charged['answer']), 'invalid combo charged')
            qid = combo_id(fast['questionId'], charged['questionId'])
            result[qid] = {'questionId': qid, 'questionType': 'combo', 'fastQuestionId': fast['questionId'],
                           'chargedQuestionId': charged['questionId'], 'fastNameJa': fast['displayNameJa'],
                           'chargedNameJa': charged['displayNameJa'], 'energyGain': fast['answer'], 'energyCost': charged['answer'],
                           'answer': (charged['answer'] + fast['answer'] - 1) // fast['answer']}
    return sorted(result.values(), key=lambda q: q['questionId'])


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
    generated = groups_for(master)
    groups = master.get('questionGroups')
    require(isinstance(groups, list) and len(groups) == len(generated), 'invalid question group count')
    seen, members = set(), set()
    for group in groups:
        qid = group.get('questionId')
        require(nonempty(qid) and qid not in seen and qid.startswith(group['questionType'] + ':'), 'invalid question ID')
        seen.add(qid)
        match = [g for g in generated if all(g[k] == group[k] for k in ('questionType', 'displayNameJa', 'answer', 'memberMoveIds'))]
        require(len(match) == 1 and not members.intersection(group['memberMoveIds']), 'invalid question groups')
        members.update(group['memberMoveIds'])
    migrations = master.get('questionMigrations')
    require(isinstance(migrations, list), 'missing migrations')
    last = None
    for step in migrations:
        start, end = step.get('fromDataVersion'), step.get('toDataVersion')
        require(positive(start, 2**53-1) and end == start + 1 and end <= master['dataVersion'], 'invalid migration version')
        require(last is None or start == last, 'migration chain gap')
        last = end
        require(isinstance(step.get('mappings'), list), 'missing migration mappings')
        old_ids = set()
        for mapping in step['mappings']:
            old, new = mapping.get('fromQuestionId'), mapping.get('toQuestionId')
            require(nonempty(old) and old not in old_ids and (new is None or nonempty(new)), 'invalid migration mapping')
            require(new is None or old.split(':')[0] == new.split(':')[0], 'migration category mismatch')
            old_ids.add(old)
        if 'comboMappings' in step:
            require(isinstance(step['comboMappings'], list), 'invalid combo migrations')
            combo_seen = set()
            component_routes = {r['fromQuestionId']: r['toQuestionId'] for r in step['mappings']}
            for route in step['comboMappings']:
                origin, target = route.get('fromQuestionId'), route.get('toQuestionId')
                parts = combo_parts(origin)
                if target is not None:
                    combo_parts(target)
                    mapped = [component_routes.get(part) for part in parts]
                    require(all(isinstance(part, str) for part in mapped) and target == combo_id(*mapped), 'combo component migration mismatch')
                require(origin not in combo_seen, 'duplicate combo mapping')
                combo_seen.add(origin)
    require(last is None or last == master['dataVersion'], 'incomplete migration chain')
    if migrations:
        require(all(r['toQuestionId'] is None or r['toQuestionId'] in seen for r in migrations[-1]['mappings']), 'migration target missing')
        combo_targets = {q['questionId'] for q in combos_for(master)}
        require(all(r['toQuestionId'] is None or r['toQuestionId'] in combo_targets for r in migrations[-1].get('comboMappings', [])), 'combo migration target missing')
    retired = master.get('retiredQuestionIds', [])
    require(isinstance(retired, list) and all(nonempty(q) for q in retired) and len(set(retired)) == len(retired) and not seen.intersection(retired), 'invalid retired question IDs')
    entries = master.get('rankingEntries')
    if entries is not None:
        require(isinstance(entries, list) and len(entries) == 150 and len({r['speciesId'] for r in entries}) == 150, 'invalid preserved ranking')
        values = move_values(master)
        recommendations = Counter()
        for row in entries:
            require(nonempty(row['speciesId']) and isinstance(row['moveset'], list) and 2 <= len(row['moveset']) <= 4 and len(set(row['moveset'])) == len(row['moveset']), 'invalid preserved moveset')
            for position, mid in enumerate(row['moveset']):
                require(mid in values and values[mid][0] == ('fast' if position == 0 else 'charged'), 'preserved ranking category mismatch')
                recommendations[mid] += 1
        require(set(recommendations) == set(values), 'preserved ranking target mismatch')
        require(all(recommendations[m['moveId']] == m['recommendedPokemonCount'] for key in ('fastMoves', 'chargedMoves') for m in master[key]), 'recommendation count mismatch')
    sources_pvpoke = sources[:2]
    require([s.get('path') for s in sources_pvpoke] == [RANKING, MOVES], 'wrong PvPoke source paths')
    require(all(len(s['revision']) == 40 for s in sources_pvpoke), 'invalid PvPoke SHA')
    if 'updateMode' in master:
        require(master['updateMode'] in ('season-energy', 'correction', 'targets'), 'invalid update mode')
        require(entries is not None and master.get('selectionSource') == sources[0], 'selection provenance mismatch')
        proof = master.get('selectionProof', {})
        require(proof.get('entriesSha256') == digest(encoded(entries)) and
                proof.get('moveIdsSha256') == digest(encoded(sorted(move_values(master)))), 'selection proof mismatch')
    if sources_pvpoke[0]['revision'] != sources_pvpoke[1]['revision']:
        require(master.get('updateMode') in ('season-energy', 'correction') and entries is not None,
                'mixed source SHA requires preserved selection')
    for source in sources_pvpoke:
        require(source['url'] == 'https://raw.githubusercontent.com/pvpoke/pvpoke/{}/{}'.format(source['revision'], source['path']), 'source URL/SHA mismatch')
    for cost in {m['energyCost'] for m in master['chargedMoves']}:
        for gain in {m['energyGain'] for m in master['fastMoves']}:
            require(positive((cost + gain - 1) // gain), 'invalid calculation answer')
    combos_for(master)


def verify_initial(master, policy):
    validate_master(master)
    require(master['questionMigrations'] == [] and master['questionGroups'] == groups_for(master), 'invalid initial groups/migrations')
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


def move_values(master):
    return {m['moveId']: (kind, m[value]) for kind, key, value in
            [('fast', 'fastMoves', 'energyGain'), ('charged', 'chargedMoves', 'energyCost')]
            for m in master[key]}


def changed_between(master, previous):
    old = move_values(previous) if previous is not None else {}
    membership = {mid: g['questionId'] for g in master['questionGroups'] for mid in g['memberMoveIds']}
    changes = []
    if previous is not None:
        for mid, (kind, value) in sorted(move_values(master).items()):
            require(mid not in old or old[mid][0] == kind, 'move category changed')
            if mid not in old or old[mid][1] != value:
                changes.append({'moveId': mid, 'questionType': kind,
                                'reason': 'new_target' if mid not in old else 'value_changed',
                                'oldValue': old[mid][1] if mid in old else None, 'newValue': value,
                                'questionId': membership[mid]})
    return {'schemaVersion': 1, 'seasonId': master['seasonId'], 'dataVersion': master['dataVersion'],
            'previousSeasonId': previous['seasonId'] if previous else None, 'changes': changes}


def validate_evidence(master):
    if master['dataVersion'] == 1 and master['sources'][0]['revision'] == SHA:
        verify_initial(master, read(ROOT / 'data/initial-release.json'))
        return
    evidence = master.get('seasonEvidence', {})
    require(evidence.get('seasonId') == master['seasonId'] and evidence.get('revision') == master['sources'][1]['revision'], 'season evidence mismatch')
    require(evidence.get('decision') == 'accepted' and nonempty(evidence.get('note')), 'season alignment not confirmed')
    require(re.fullmatch(r'\d{4}-\d\d-\d\d', evidence.get('checkedAt', '')), 'invalid evidence date')
    timestamp(evidence['checkedAt'] + 'T00:00:00Z')
    require(all(evidence.get(k, '').startswith('https://') for k in ('officialUrl', 'pvpokeUrl')), 'missing season evidence URLs')


def verify_registered_season(master, registry, now=None):
    now = now or datetime.now(timezone.utc)
    seasons = sorted(registry['seasons'], key=lambda s: timestamp(s['startsAt']))
    require(len({s['seasonId'] for s in seasons}) == len(seasons), 'duplicate season ID')
    require(len({s['startsAt'] for s in seasons}) == len(seasons), 'duplicate season start')
    selected = [s for s in seasons if timestamp(s['startsAt']) <= now]
    require(selected and selected[-1]['seasonId'] == master['seasonId'], 'unknown, past or future season')
    return selected[-1]


def validate_bundle(folder, policy=None):
    release = read(folder / 'release.json')
    require(release.get('schemaVersion') == 1 and set(release.get('files', {})) == {'moves.json', 'moves_previous.json', 'changed_moves.json'}, 'invalid release manifest')
    for name, expected in release['files'].items():
        require(digest((folder / name).read_bytes()) == expected, 'release hash mismatch: ' + name)
    master = read(folder / 'moves.json')
    validate_master(master)
    if policy is not None:
        verify_initial(master, policy)
    else:
        validate_evidence(master)
    require(all(release[key] == master[key] for key in ('seasonId', 'dataVersion', 'historyEpoch')), 'release version mismatch')
    previous = read(folder / 'moves_previous.json')
    if previous is not None:
        validate_master(previous)
        require(previous['seasonId'] != master['seasonId'] and previous['dataVersion'] < master['dataVersion'] and previous['historyEpoch'] < master['historyEpoch'], 'invalid previous season')
    if master['dataVersion'] == 1:
        require(previous is None, 'initial previous must be null')
    require(read(folder / 'changed_moves.json') == changed_between(master, previous), 'invalid changed moves')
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
            verify_registered_season(read(args.folder / 'moves.json'), read(ROOT / 'data/seasons.json'))
        result = generate(args.snapshot, args.names, policy_path, args.output) if args.command == 'generate' else validate_bundle(args.folder)
        print(json.dumps(result))
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.exit(1, 'Validation failed: ' + str(error) + '\n')
