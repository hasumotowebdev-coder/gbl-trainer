"""Local-only fetch/candidate/review/apply pipeline. Never commits or deploys."""
import argparse
import copy
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import urllib.request

from production_data import (ROOT, RANKING, MOVES, SHA, changed_between, convert, counts,
                             combos_for, combo_id,
                             digest, encoded, groups_for, move_values, read, require,
                             timestamp, validate_bundle, validate_evidence, validate_master,
                             verify_registered_season)

FILES = ('moves.json', 'moves_previous.json', 'changed_moves.json', 'release.json')


def utc_now():
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


def bundle_fingerprint(folder):
    return digest(encoded({name: digest((folder / name).read_bytes()) for name in FILES}))


def review_hash(master):
    return digest(encoded({k: v for k, v in master.items() if k not in ('updatedAt', 'generatedAt')}))


def write_new_directory(output, writer):
    require(not output.exists(), 'output exists; use a new directory')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=str(output.parent)) as temp:
        candidate = Path(temp) / 'complete'
        candidate.mkdir()
        writer(candidate)
        os.rename(str(candidate), str(output))


def fetch_snapshot(revision, output, opener=urllib.request.urlopen, moves_only=False):
    require(bool(re.fullmatch('[0-9a-f]{40}', revision)), 'full commit SHA required')
    def writer(folder):
        sources = []
        for path in ((MOVES,) if moves_only else (RANKING, MOVES)):
            url = 'https://raw.githubusercontent.com/pvpoke/pvpoke/{}/{}'.format(revision, path)
            request = urllib.request.Request(url, headers={'User-Agent': 'GBL-Trainer-local-update'})
            with opener(request, timeout=45) as response:
                require(response.status == 200 and response.geturl() == url, 'unexpected HTTP response/redirect')
                content = response.read(16 * 1024 * 1024 + 1)
            require(len(content) <= 16 * 1024 * 1024, 'source too large')
            require(isinstance(json.loads(content.decode('utf-8')), list), 'invalid source format')
            target = folder / 'pvpoke' / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
            sources.append({'path': path, 'url': url, 'revision': revision, 'sha256': digest(content), 'retrievedAt': utc_now()})
        (folder / 'manifest.json').write_bytes(encoded({'schemaVersion': 1, 'revision': revision, 'sources': sources}))
    write_new_directory(output, writer)


def snapshot_inputs(folder):
    manifest = read(folder / 'manifest.json')
    # Accept the reviewed Phase 2 PvPoke manifest without reading its translation data.
    if 'repositories' in manifest:
        pvpoke = manifest['repositories']['pvpoke']
        sources = [dict(next(f for f in pvpoke['files'] if f['path'] == path),
                        revision=pvpoke['revision'], retrievedAt=manifest['retrievedAt']) for path in (RANKING, MOVES)]
    else:
        sources = manifest['sources']
        require(all(s['revision'] == manifest['revision'] for s in sources), 'snapshot revision mismatch')
    require([s['path'] for s in sources] in ([RANKING, MOVES], [MOVES]), 'snapshot path mismatch')
    require(len({s['revision'] for s in sources}) == 1, 'mixed snapshot SHA')
    documents = []
    for source in sources:
        require(re.fullmatch('[0-9a-f]{40}', source['revision']), 'invalid source SHA')
        require(source['url'] == 'https://raw.githubusercontent.com/pvpoke/pvpoke/{}/{}'.format(source['revision'], source['path']), 'snapshot URL mismatch')
        content = (folder / 'pvpoke' / source['path']).read_bytes()
        require(digest(content) == source['sha256'], 'snapshot hash mismatch')
        timestamp(source['retrievedAt'])
        documents.append(json.loads(content.decode('utf-8')))
    return (documents[0], documents[1], sources) if len(documents) == 2 else (None, documents[0], sources)


def preserve_group_ids(master, old, version):
    groups = groups_for(master)
    used = set(old.get('retiredQuestionIds', [])) | {g['questionId'] for g in old['questionGroups']}
    claimed = [[] for g in groups]
    routes = {}
    for prior in old['questionGroups']:
        candidates = [i for i, g in enumerate(groups) if g['questionType'] == prior['questionType'] and set(g['memberMoveIds']).intersection(prior['memberMoveIds'])]
        if not candidates:
            routes[prior['questionId']] = None
            continue
        representative = prior['questionId'].split(':')[1]
        preferred = [i for i in candidates if representative in groups[i]['memberMoveIds']]
        chosen = preferred[0] if preferred else min(candidates, key=lambda i: min(groups[i]['memberMoveIds']))
        claimed[chosen].append(prior['questionId'])
        routes[prior['questionId']] = chosen
    for i, group in enumerate(groups):
        if claimed[i]:
            group['questionId'] = min(claimed[i])
        else:
            base = group['questionId']
            if base in used:
                base += ':v' + str(version)
            require(base not in used, 'question ID allocation collision')
            group['questionId'] = base
        used.add(group['questionId'])
    current_ids = {g['questionId'] for g in groups}
    mappings = [{'fromQuestionId': qid, 'toQuestionId': groups[i]['questionId'] if i is not None else None} for qid, i in sorted(routes.items())]
    master['questionGroups'] = sorted(groups, key=lambda g: g['questionId'])
    master['retiredQuestionIds'] = sorted(used - current_ids)
    step = {'fromDataVersion': old['dataVersion'], 'toDataVersion': version, 'mappings': mappings}
    if 'rankingEntries' in old or 'rankingEntries' in master:
        current_combos = {q['questionId'] for q in combos_for(master)}
        destinations = {route['fromQuestionId']: route['toQuestionId'] for route in mappings}
        combo_routes = []
        for prior in combos_for(old):
            fast = destinations.get(prior['fastQuestionId'])
            charged = destinations.get(prior['chargedQuestionId'])
            target = combo_id(fast, charged) if fast is not None and charged is not None else None
            combo_routes.append({'fromQuestionId': prior['questionId'], 'toQuestionId': target if target in current_combos else None})
        step['comboMappings'] = combo_routes
    return step


def selection_from_old(old, snapshot, explicit=None):
    entries = old.get('rankingEntries')
    if entries is None:
        require(explicit is not None, 'legacy current season requires its original ranking snapshot')
        rankings, moves, sources = snapshot_inputs(explicit)
        require(sources[0]['revision'] == old['sources'][0]['revision'], 'original ranking SHA mismatch')
        require(sources[0]['sha256'] == old['sources'][0]['sha256'], 'original ranking hash mismatch')
        entries = sorted(rankings, key=lambda r: -r['score'])[:150]
    require(len(entries) == 150, 'original selection missing')
    # Freeze species and recommended move IDs, even if current rankings changed.
    return [dict(speciesId=row['speciesId'], moveset=copy.deepcopy(row['moveset']), score=150-i) for i, row in enumerate(entries)]


def build_update(old, previous, rankings, moves, names, sources, evidence, registry,
                 now=None, original_selection=None, mode=None):
    now = now or datetime.now(timezone.utc)
    validate_master(old)
    season = verify_registered_season({'seasonId': evidence['seasonId']}, registry, now)
    old_season = next((s for s in registry['seasons'] if s['seasonId'] == old['seasonId']), None)
    require(old_season is not None and timestamp(season['startsAt']) >= timestamp(old_season['startsAt']), 'past season update')
    require(evidence['revision'] == sources[-1]['revision'] and all(s['revision'] == sources[-1]['revision'] for s in sources), 'evidence/source SHA mismatch')
    require(evidence.get('officialUrl') == season['sourceUrl'], 'official season evidence mismatch')
    require(isinstance(evidence.get('checkedAt'), str) and evidence['checkedAt'] <= (now + timedelta(hours=9)).date().isoformat(), 'future evidence date')
    require(names.get('usagePolicy', {}).get('status') == 'accepted_personal_noncommercial', 'name usage policy not accepted')
    same = old['seasonId'] == season['seasonId']
    # Legacy Python callers retain their former policy; CLI must choose explicitly.
    mode = mode or ('correction' if same else 'targets')
    require(mode in ('season-energy', 'correction', 'targets'), 'invalid update mode')
    require(mode != 'correction' or same, 'correction requires the same season')
    preserved = mode != 'targets'
    if preserved:
        rankings = original_selection if original_selection is not None else selection_from_old(old, None)
        require([{'speciesId': r['speciesId'], 'moveset': r['moveset']} for r in rankings] ==
                old.get('rankingEntries', [{'speciesId': r['speciesId'], 'moveset': r['moveset']} for r in rankings]), 'preserved ranking drift')
        adopted_sources = [copy.deepcopy(old.get('selectionSource', old['sources'][0])), copy.deepcopy(sources[-1])]
    else:
        require(rankings is not None and len(sources) == 2, 'target selection requires same-SHA ranking and moves')
        adopted_sources = copy.deepcopy(sources)
    known = {m['moveId'] for m in names['moves']}
    source_names = {m['moveId']: m['name'] for m in moves}
    selected = sorted(rankings, key=lambda r: -r['score'])[:150]
    unknown = sorted({mid for row in selected for mid in row['moveset']} - known)
    require(not unknown, 'UNREGISTERED_MOVES ' + json.dumps([{'moveId': mid, 'nameEn': source_names.get(mid)} for mid in unknown]))
    used_ids = {mid for row in selected for mid in row['moveset']}
    require(all(entry.get('usageReview', {}).get('status') == 'accepted_personal_noncommercial' for entry in names['moves'] if entry['moveId'] in used_ids), 'individual name usage review missing')
    master, selected = convert(rankings, moves, names)
    if preserved:
        require(set(move_values(master)) == set(move_values(old)), 'preserved target changed')
    require(all(mid not in move_values(old) or move_values(old)[mid][0] == value[0] for mid,value in move_values(master).items()), 'move category changed')
    version = old['dataVersion'] + 1
    master['rankingEntries'] = [{'speciesId': r['speciesId'], 'moveset': r['moveset']} for r in selected]
    mapping = preserve_group_ids(master, old, version)
    old_values, new_values = move_values(old), move_values(master)
    reset = not same or any(mid in new_values and new_values[mid] != value for mid, value in old_values.items())
    when = now.isoformat().replace('+00:00', 'Z')
    master.update({'schemaVersion': 1, 'dataKind': 'production', 'seasonId': season['seasonId'],
                   'seasonName': (season.get('nameJa') + ' (' + season['nameEn'] + ')') if season.get('nameJa') else season['nameEn'],
                   'dataVersion': version, 'historyEpoch': old['historyEpoch'] + int(reset),
                   'league': 'great', 'rankingLimit': 150, 'updatedAt': when, 'generatedAt': when,
                   'sources': adopted_sources, 'seasonEvidence': copy.deepcopy(evidence),
                   'updateMode': mode, 'selectionSource': copy.deepcopy(adopted_sources[0]),
                   'rankingEntries': [{'speciesId': r['speciesId'], 'moveset': r['moveset']} for r in selected],
                   'questionMigrations': [] if reset else old['questionMigrations'] + [mapping]})
    master['selectionProof'] = {'entriesSha256': digest(encoded(master['rankingEntries'])),
                                'moveIdsSha256': digest(encoded(sorted(move_values(master))))}
    master['sources'].append({'url': names['usagePolicy']['recordUrl'], 'revision': digest(encoded(names)),
                              'sha256': digest(encoded(names)), 'checkedAt': names['checkedAt'], 'kind': 'independent-name-registry'})
    validate_master(master)
    validate_evidence(master)
    compare_keys = ('fastMoves', 'chargedMoves', 'questionGroups', 'rankingEntries')
    if same and all(master[k] == old.get(k) for k in compare_keys):
        return None
    require(mode != 'season-energy' or not same, 'changed same-season performance requires correction mode')
    saved_previous = previous if same else copy.deepcopy(old)
    return master, saved_previous, changed_between(master, saved_previous), reset


def write_bundle(folder, master, previous, changed):
    data = {'moves.json': master, 'moves_previous.json': previous, 'changed_moves.json': changed}
    hashes = {}
    for name, value in data.items():
        payload = encoded(value)
        (folder / name).write_bytes(payload)
        hashes[name] = digest(payload)
    (folder / 'release.json').write_bytes(encoded({'schemaVersion': 1, 'seasonId': master['seasonId'],
        'dataVersion': master['dataVersion'], 'historyEpoch': master['historyEpoch'], 'files': hashes}))


def candidate(snapshot, current, names_path, evidence_path, registry_path, output,
              original=None, approval=None, now=None, mode=None):
    validate_bundle(current)
    baseline = bundle_fingerprint(current)
    rankings, moves, sources = snapshot_inputs(snapshot)
    old, previous = read(current / 'moves.json'), read(current / 'moves_previous.json')
    evidence, registry, names = read(evidence_path), read(registry_path), read(names_path)
    mode = mode or ('correction' if old['seasonId'] == evidence['seasonId'] else 'targets')
    frozen = selection_from_old(old, snapshot, original) if mode != 'targets' else None
    result = build_update(old, previous, rankings, moves, names, sources, evidence, registry, now, frozen, mode)
    if result is None:
        return {'status': 'unchanged', 'baseline': baseline}
    master, previous, changed, reset = result
    master['sources'][-1]['revision'] = master['sources'][-1]['sha256'] = digest(names_path.read_bytes())
    difference = {'seasonId': master['seasonId'], 'revision': sources[-1]['revision'], 'updateMode': mode, 'baseline': baseline,
                  'oldCounts': counts(old), 'newCounts': counts(master), 'resetHistory': reset,
                  'valueChanges': [{'moveId': mid, 'old': list(move_values(old)[mid]), 'new': list(value)}
                                   for mid, value in sorted(move_values(master).items()) if mid in move_values(old) and move_values(old)[mid] != value],
                  'contentSha256': review_hash(master), 'changes': changed['changes']}
    difference['differenceSha256'] = digest(encoded(difference))
    decreased = any(len(master[key]) * 5 <= len(old[key]) * 4 for key in ('fastMoves', 'chargedMoves'))
    if decreased:
        require(approval is not None, 'COUNT_DECREASE_REQUIRES_APPROVAL ' + json.dumps(difference))
        approved = read(approval)
        require(approved.get('approvedByUser') is True and all(approved.get(k) == difference[k] for k in ('seasonId', 'revision', 'baseline', 'differenceSha256')),
                'count decrease approval does not match this difference')
    def writer(folder):
        write_bundle(folder, master, previous, changed)
        validate_bundle(folder)
        (folder / 'review.json').write_bytes(encoded(difference))
        if mode != 'targets' and old.get('rankingEntries') is None:
            shutil.copyfile(str(original / 'pvpoke' / RANKING), str(folder / 'selection-origin.json'))
        if decreased:
            (folder / 'count-approval.json').write_bytes(encoded(read(approval)))
    write_new_directory(output, writer)
    return dict(status='candidate', **difference)


def compare_transition(current, candidate_folder):
    validate_bundle(current)
    validate_bundle(candidate_folder)
    report = read(candidate_folder / 'review.json')
    require(report['baseline'] == bundle_fingerprint(current), 'current data changed after candidate generation')
    master, old = read(candidate_folder / 'moves.json'), read(current / 'moves.json')
    require(report['contentSha256'] == review_hash(master), 'candidate differs from review')
    report_copy = dict(report)
    expected = report_copy.pop('differenceSha256')
    require(digest(encoded(report_copy)) == expected, 'review fingerprint mismatch')
    require(master['dataVersion'] == old['dataVersion'] + 1, 'version must increase by one')
    reset = master['seasonId'] != old['seasonId'] or any(mid in move_values(master) and move_values(master)[mid] != value for mid, value in move_values(old).items())
    require(master['historyEpoch'] == old['historyEpoch'] + int(reset), 'incorrect history epoch')
    expected = {'fastMoves': master['fastMoves'], 'chargedMoves': master['chargedMoves'], 'rankingEntries': master['rankingEntries']}
    mapping = preserve_group_ids(expected, old, master['dataVersion'])
    require(master['questionGroups'] == expected['questionGroups'] and master.get('retiredQuestionIds') == expected['retiredQuestionIds'], 'question ID transition mismatch')
    require(master['questionMigrations'] == ([] if reset else old['questionMigrations'] + [mapping]), 'migration transition mismatch')
    mode = master.get('updateMode')
    require(mode == report.get('updateMode') and mode in ('season-energy', 'correction', 'targets'), 'review mode mismatch')
    same = master['seasonId'] == old['seasonId']
    require(mode != 'season-energy' or not same, 'season-energy requires new season')
    require(mode != 'correction' or same, 'correction requires same season')
    if mode != 'targets':
        require(set(move_values(master)) == set(move_values(old)), 'preserved target drift')
        require(master['sources'][0] == old.get('selectionSource', old['sources'][0]), 'preserved source drift')
        entries = old.get('rankingEntries')
        if entries is None:
            raw = (candidate_folder / 'selection-origin.json').read_bytes()
            require(digest(raw) == old['sources'][0]['sha256'], 'legacy selection hash mismatch')
            entries = [{'speciesId': r['speciesId'], 'moveset': r['moveset']} for r in sorted(json.loads(raw.decode('utf-8')), key=lambda r: -r['score'])[:150]]
        require(master['rankingEntries'] == entries, 'preserved ranking drift')
    if same:
        require(read(candidate_folder / 'moves_previous.json') == read(current / 'moves_previous.json'), 'previous season overwritten')
    else:
        require(read(candidate_folder / 'moves_previous.json') == old, 'previous master not preserved')
    if any(len(master[key]) * 5 <= len(old[key]) * 4 for key in ('fastMoves', 'chargedMoves')):
        approval = read(candidate_folder / 'count-approval.json')
        require(approval.get('approvedByUser') is True and all(approval.get(k) == report[k] for k in ('seasonId', 'revision', 'baseline', 'differenceSha256')), 'missing scoped count approval')
    return report


def apply_candidate(candidate_folder, current, backup, registry_path, reviewed_fingerprint, now=None):
    lock=current.parent / '.gbl-data-update.lock'
    descriptor=os.open(str(lock), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    try:
        return _apply_candidate(candidate_folder,current,backup,registry_path,reviewed_fingerprint,now)
    finally:
        os.close(descriptor)
        lock.unlink()


def _apply_candidate(candidate_folder, current, backup, registry_path, reviewed_fingerprint, now=None):
    # Recheck both candidate and baseline immediately before touching the target.
    report = compare_transition(current, candidate_folder)
    require(report['differenceSha256'] == reviewed_fingerprint, 'reviewed fingerprint mismatch')
    verify_registered_season(read(candidate_folder / 'moves.json'), read(registry_path), now)
    require(not backup.exists(), 'backup already exists')
    require(not current.is_symlink() and current.is_dir(), 'unsafe target')
    require({p.name for p in current.iterdir()} == set(FILES), 'unexpected files in target directory; preserve and review them first')
    for path in (candidate_folder, backup):
        require(current.resolve() not in path.resolve().parents and path.resolve() != current.resolve(), 'candidate/backup must be outside target')
    def save_backup(folder):
        for name in FILES:
            shutil.copyfile(str(current / name), str(folder / name))
        validate_bundle(folder)
    write_new_directory(backup, save_backup)
    with tempfile.TemporaryDirectory(dir=str(current.parent)) as temp:
        staged = Path(temp) / 'data'
        staged.mkdir()
        for name in FILES:
            shutil.copyfile(str(candidate_folder / name), str(staged / name))
        validate_bundle(staged)
        require(bundle_fingerprint(current) == report['baseline'], 'concurrent update detected')
        old = Path(temp) / 'prior'
        os.rename(str(current), str(old))
        try:
            os.rename(str(staged), str(current))
        except BaseException:
            os.rename(str(old), str(current))
            raise
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command')
    fetch = commands.add_parser('fetch')
    fetch.add_argument('--sha', required=True)
    fetch.add_argument('--output', type=Path, required=True)
    fetch.add_argument('--moves-only', action='store_true')
    build = commands.add_parser('candidate')
    build.add_argument('--snapshot', type=Path, required=True)
    build.add_argument('--mode', required=True, choices=['season-energy', 'correction', 'targets'])
    build.add_argument('--current', type=Path, default=ROOT / 'app/data')
    build.add_argument('--names', type=Path, default=ROOT / 'data/move-names-ja.approved.json')
    build.add_argument('--evidence', type=Path, required=True)
    build.add_argument('--seasons', type=Path, default=ROOT / 'data/seasons.json')
    build.add_argument('--original-snapshot', type=Path)
    build.add_argument('--count-approval', type=Path)
    build.add_argument('--output', type=Path, required=True)
    check = commands.add_parser('compare')
    check.add_argument('--current', type=Path, default=ROOT / 'app/data')
    check.add_argument('--candidate', type=Path, required=True)
    apply = commands.add_parser('apply')
    apply.add_argument('--current', type=Path, default=ROOT / 'app/data')
    apply.add_argument('--candidate', type=Path, required=True)
    apply.add_argument('--backup', type=Path, required=True)
    apply.add_argument('--seasons', type=Path, default=ROOT / 'data/seasons.json')
    apply.add_argument('--reviewed-fingerprint', required=True)
    args = parser.parse_args()
    try:
        if args.command == 'fetch':
            fetch_snapshot(args.sha, args.output, moves_only=args.moves_only); result = {'status': 'fetched', 'revision': args.sha}
        elif args.command == 'candidate':
            result = candidate(args.snapshot, args.current, args.names, args.evidence, args.seasons, args.output, args.original_snapshot, args.count_approval, mode=args.mode)
        elif args.command == 'compare':
            result = compare_transition(args.current, args.candidate)
        elif args.command == 'apply':
            args.current.resolve().relative_to(ROOT)
            args.backup.resolve().relative_to(ROOT)
            result = apply_candidate(args.candidate, args.current, args.backup, args.seasons, args.reviewed_fingerprint)
        else:
            parser.error('choose fetch, candidate, compare or apply')
        print(json.dumps(result, ensure_ascii=True, indent=2))
    except (ValueError, KeyError, TypeError, OSError, StopIteration) as error:
        parser.exit(1, 'Update stopped: ' + str(error) + '\n')


if __name__ == '__main__':
    main()
