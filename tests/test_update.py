"""Artificial data only; no real season change or network access."""
import copy
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from production_data import (RANKING, MOVES, changed_between, convert, digest, encoded,
                             groups_for, read, validate_bundle, validate_master)
from update_data import (apply_candidate, build_update, bundle_fingerprint, candidate,
                         compare_transition, fetch_snapshot, preserve_group_ids,
                         snapshot_inputs, write_bundle)
from pages import inspect

NOW = datetime(2026, 3, 1, tzinfo=timezone.utc)
REGISTRY = {'seasons': [
    {'seasonId': 'fixture-a', 'nameEn': 'Fixture A', 'startsAt': '2026-01-01T00:00:00Z', 'sourceUrl': 'https://example.com/fixture-a'},
    {'seasonId': 'fixture-b', 'nameEn': 'Fixture B', 'startsAt': '2026-02-01T00:00:00Z', 'sourceUrl': 'https://example.com/fixture-b'}]}


def inputs(fast_count=5, charged_count=5, sha='a' * 40):
    moves = [{'moveId': 'F' + str(i), 'name': 'Fixture Fast ' + str(i), 'energyGain': 5+i, 'energy': 0} for i in range(fast_count)]
    moves += [{'moveId': 'C' + str(i), 'name': 'Fixture Charged ' + str(i), 'energyGain': 0, 'energy': 35+i*5} for i in range(charged_count)]
    rankings = [{'speciesId': 'fixture-' + str(i), 'score': 100-i/100,
                 'moveset': ['F' + str(i % fast_count), 'C' + str(i % charged_count), 'C' + str((i+1) % charged_count)]} for i in range(150)]
    names = {'checkedAt': '2026-03-01', 'usagePolicy': {'status': 'accepted_personal_noncommercial', 'recordUrl': 'https://example.com/names'},
             'moves': [{'moveId': m['moveId'], 'nameEn': m['name'], 'nameJa': '\u4f8b\u984c' + m['moveId'],
                        'nameReview': {'status': 'confirmed_fixture'},
                        'usageReview': {'status': 'accepted_personal_noncommercial'},
                        'sources': [{'url': 'https://example.com/' + m['moveId'], 'checkedAt': '2026-03-01'}]} for m in moves]}
    sources = [{'path': path, 'revision': sha, 'url': 'https://raw.githubusercontent.com/pvpoke/pvpoke/{}/{}'.format(sha, path),
                'sha256': digest(encoded(data)), 'retrievedAt': '2026-03-01T00:00:00Z'} for path, data in [(RANKING, rankings), (MOVES, moves)]]
    return rankings, moves, names, sources


def evidence(season='fixture-b', sha='b' * 40):
    return {'seasonId': season, 'revision': sha, 'checkedAt': '2026-03-01', 'decision': 'accepted',
            'officialUrl': 'https://example.com/' + season, 'pvpokeUrl': 'https://example.com/pvpoke-history', 'note': 'Artificial alignment evidence only.'}


def baseline(fast_count=5):
    rankings, moves, names, sources = inputs(fast_count)
    old, selected = convert(rankings, moves, names)
    old.update({'schemaVersion': 1, 'dataKind': 'production', 'seasonId': 'fixture-a', 'seasonName': 'Fixture A',
                'dataVersion': 1, 'historyEpoch': 1, 'league': 'great', 'rankingLimit': 150,
                'updatedAt': '2026-03-01T00:00:00Z', 'generatedAt': '2026-03-01T00:00:00Z', 'sources': sources,
                'questionMigrations': [], 'rankingEntries': [{'speciesId': r['speciesId'], 'moveset': r['moveset']} for r in selected],
                'seasonEvidence': evidence('fixture-a', 'a' * 40)})
    return old


def workspace(folder, fast_count=5, new_fast=5, new_charged=5):
    current = folder / 'current'; current.mkdir()
    old = baseline(fast_count)
    write_bundle(current, old, None, changed_between(old, None))
    rankings, moves, names, sources = inputs(new_fast, new_charged, 'b' * 40)
    snapshot = folder / 'snapshot'; snapshot.mkdir()
    for source, data in zip(sources, [rankings, moves]):
        path = snapshot / 'pvpoke' / source['path']; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(encoded(data))
    (snapshot / 'manifest.json').write_bytes(encoded({'revision': 'b' * 40, 'sources': sources}))
    (folder / 'names.json').write_bytes(encoded(names))
    (folder / 'evidence.json').write_bytes(encoded(evidence()))
    (folder / 'seasons.json').write_bytes(encoded(REGISTRY))
    return current, snapshot


class UpdateTests(unittest.TestCase):
    def test_season_change_preserves_previous_and_epoch(self):
        old = baseline(); ranking, moves, names, sources = inputs(5, 6, 'b' * 40)
        moves[0]['energyGain'] += 1
        master, previous, changed, reset = build_update(old, None, ranking, moves, names, sources, evidence(), REGISTRY, NOW)
        self.assertEqual(previous, old)
        self.assertEqual((master['dataVersion'], master['historyEpoch'], reset), (2, 2, True))
        self.assertTrue(any(c['moveId'] == 'F0' and c['reason'] == 'value_changed' for c in changed['changes']))
        self.assertTrue(any(c['moveId'] == 'C5' and c['reason'] == 'new_target' for c in changed['changes']))

    def test_same_season_frozen_selection_previous_and_noop(self):
        old = baseline(); r,m,n,s = inputs(5,5,'b'*40)
        first = build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW)
        current, previous = first[:2]
        r.reverse(); r[0]['moveset'] = ['DO_NOT_ADOPT']
        self.assertIsNone(build_update(current,previous,r,m,n,s,evidence(),REGISTRY,NOW))
        m[0]['energyGain'] += 1
        updated = build_update(current,previous,r,m,n,s,evidence(),REGISTRY,NOW)
        self.assertEqual(updated[1], previous)
        self.assertEqual(updated[0]['rankingEntries'], current['rankingEntries'])
        self.assertEqual(updated[0]['historyEpoch'], current['historyEpoch']+1)
        n['moves'][0]['nameJa'] += '\u8a02\u6b63'
        renamed = build_update(updated[0],previous,r,m,n,s,evidence(),REGISTRY,NOW)
        self.assertEqual(renamed[0]['historyEpoch'], updated[0]['historyEpoch'])
        self.assertTrue(renamed[0]['questionMigrations'])

    def test_unknown_name_missing_evidence_and_bad_seasons(self):
        old=baseline(); r,m,n,s=inputs(5,5,'b'*40)
        n['moves'].pop()
        with self.assertRaisesRegex(ValueError, 'UNREGISTERED_MOVES.*nameEn'): build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW)
        r,m,n,s=inputs(5,5,'b'*40)
        for season in ['unknown','fixture-a']:
            with self.assertRaises(ValueError): build_update(old,None,r,m,n,s,evidence(season),REGISTRY,NOW)
        with self.assertRaises(ValueError): build_update(old,None,r,m,n,s,evidence(),REGISTRY,datetime(2026,1,15,tzinfo=timezone.utc))
        bad=evidence(); bad['decision']='unconfirmed'
        with self.assertRaises(ValueError): build_update(old,None,r,m,n,s,bad,REGISTRY,NOW)
        bad=evidence(); bad['revision']='c'*40
        with self.assertRaises(ValueError): build_update(old,None,r,m,n,s,bad,REGISTRY,NOW)

    def test_group_merge_split_and_retired_id_not_reused(self):
        old=baseline()
        old['fastMoves'][1]['energyGain']=old['fastMoves'][0]['energyGain']
        old['questionGroups']=groups_for(old)
        new=copy.deepcopy(old)
        new['fastMoves'][1]['nameJa']=new['fastMoves'][0]['nameJa']
        mapping=preserve_group_ids(new,old,2)
        routes={m['fromQuestionId']: m['toQuestionId'] for m in mapping['mappings']}
        self.assertEqual(routes['fast:F0'],routes['fast:F1'])
        split=copy.deepcopy(new); split['fastMoves'][1]['nameJa']='\u5206\u5272\u4f8b\u984c'
        preserve_group_ids(split,new,3)
        self.assertTrue(any(g['questionId']=='fast:F0' and g['memberMoveIds']==['F0'] for g in split['questionGroups']))
        self.assertTrue(any(g['questionId']=='fast:F1:v3' for g in split['questionGroups']))

    def test_new_member_of_existing_group_is_detected_without_extra_question(self):
        old=baseline();r,m,n,s=inputs(6,5,'b'*40)
        m[5]['energyGain']=m[0]['energyGain']
        n['moves'][5]['nameJa']=n['moves'][0]['nameJa']
        master,previous,changed,reset=build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW)
        added=next(c for c in changed['changes'] if c['moveId']=='F5')
        self.assertEqual(added['reason'],'new_target')
        self.assertEqual(added['questionId'],'fast:F0')
        group=next(g for g in master['questionGroups'] if g['questionId']=='fast:F0')
        self.assertEqual(group['memberMoveIds'],['F0','F5'])

    def test_candidate_compare_apply_backup_and_failure_protection(self):
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp); current,snapshot=workspace(folder)
            before=bundle_fingerprint(current)
            target=folder/'candidate'
            result=candidate(snapshot,current,folder/'names.json',folder/'evidence.json',folder/'seasons.json',target,now=NOW)
            self.assertEqual(result['status'],'candidate')
            compare_transition(current,target)
            with self.assertRaises(ValueError): apply_candidate(target,current,folder/'backup-bad',folder/'seasons.json','wrong',NOW)
            self.assertEqual(bundle_fingerprint(current),before)
            apply_candidate(target,current,folder/'backup',folder/'seasons.json',result['differenceSha256'],NOW)
            self.assertEqual(bundle_fingerprint(folder/'backup'),before)
            self.assertEqual(read(current/'moves_previous.json')['seasonId'],'fixture-a')
            validate_bundle(current)
            with self.assertRaises(ValueError): compare_transition(current,target)

    def test_count_decrease_19_percent_allowed_20_percent_stops_and_scoped_approval(self):
        for count,allowed in [(81,True),(80,False)]:
            with self.subTest(count=count), tempfile.TemporaryDirectory() as temp:
                folder=Path(temp); current,snapshot=workspace(folder,100,count)
                args=(snapshot,current,folder/'names.json',folder/'evidence.json',folder/'seasons.json',folder/'candidate')
                if allowed:
                    self.assertEqual(candidate(*args,now=NOW)['status'],'candidate')
                else:
                    before=bundle_fingerprint(current)
                    try: candidate(*args,now=NOW)
                    except ValueError as error:
                        self.assertTrue(str(error).startswith('COUNT_DECREASE_REQUIRES_APPROVAL '))
                        report=json.loads(str(error).split(' ',1)[1])
                    else: self.fail('20 percent decrease was accepted')
                    self.assertFalse((folder/'candidate').exists()); self.assertEqual(bundle_fingerprint(current),before)
                    approval={k:report[k] for k in ('seasonId','revision','baseline','differenceSha256')}; approval['approvedByUser']=True
                    (folder/'approval.json').write_bytes(encoded(approval))
                    later=datetime(2026,3,1,1,tzinfo=timezone.utc)
                    result=candidate(*args,approval=folder/'approval.json',now=later)
                    self.assertEqual(result['differenceSha256'],report['differenceSha256'])
                    compare_transition(current,folder/'candidate')

    def test_charged_count_decrease_independent(self):
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp); current,snapshot=workspace(folder,new_charged=4)
            with self.assertRaisesRegex(ValueError,'COUNT_DECREASE'):
                candidate(snapshot,current,folder/'names.json',folder/'evidence.json',folder/'seasons.json',folder/'candidate',now=NOW)

    def test_fetch_snapshot_atomic_and_hash_mismatch(self):
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp); r,m,n,s=inputs()
            def opener(request,timeout):
                response=io.BytesIO(encoded(r if request.full_url.endswith('rankings-1500.json') else m))
                response.status=200; response.geturl=lambda:request.full_url
                return response
            fetch_snapshot('a'*40,folder/'snapshot',opener)
            snapshot_inputs(folder/'snapshot')
            (folder/'snapshot/pvpoke'/MOVES).write_text('[]',encoding='utf-8')
            with self.assertRaises(ValueError): snapshot_inputs(folder/'snapshot')
            def failing(request,timeout): raise OSError('offline fixture')
            with self.assertRaises(OSError): fetch_snapshot('a'*40,folder/'failed',failing)
            self.assertFalse((folder/'failed').exists())

    def test_apply_rename_failure_rolls_back_and_lock_rejects_concurrency(self):
        import os
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp); current,snapshot=workspace(folder)
            result=candidate(snapshot,current,folder/'names.json',folder/'evidence.json',folder/'seasons.json',folder/'candidate',now=NOW)
            before=bundle_fingerprint(current)
            original_rename=os.rename
            def fail_promotion(source,target):
                if Path(source).name=='data' and Path(target)==current: raise OSError('simulated promotion failure')
                return original_rename(source,target)
            with patch('update_data.os.rename',side_effect=fail_promotion):
                with self.assertRaises(OSError): apply_candidate(folder/'candidate',current,folder/'backup',folder/'seasons.json',result['differenceSha256'],NOW)
            self.assertEqual(bundle_fingerprint(current),before)
            self.assertFalse((folder/'.gbl-data-update.lock').exists())
            (folder/'.gbl-data-update.lock').write_text('other update',encoding='utf-8')
            with self.assertRaises(FileExistsError): apply_candidate(folder/'candidate',current,folder/'backup-other',folder/'seasons.json',result['differenceSha256'],NOW)
            self.assertEqual(bundle_fingerprint(current),before)

    def test_future_valid_bundle_passes_pages_without_initial_counts(self):
        import shutil
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp); current,snapshot=workspace(folder,new_fast=6,new_charged=6)
            candidate(snapshot,current,folder/'names.json',folder/'evidence.json',folder/'seasons.json',folder/'candidate',now=NOW)
            app=folder/'app';shutil.copytree(str(ROOT/'app'),str(app))
            for name in ('moves.json','moves_previous.json','changed_moves.json','release.json'):
                shutil.copyfile(str(folder/'candidate'/name),str(app/'data'/name))
            self.assertEqual(len(inspect(app)),17)


if __name__=='__main__': unittest.main()
