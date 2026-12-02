"""Two-stage updates in isolated artificial workspaces; no network or real writes."""
import copy
from pathlib import Path
import tempfile
import unittest

from test_update import NOW, REGISTRY, baseline, evidence, inputs, workspace
from production_data import (RANKING, MOVES, changed_between, counts, digest, encoded,
                             move_values, read, validate_master)
from update_data import (apply_candidate, build_update, bundle_fingerprint, candidate,
                         compare_transition, snapshot_inputs, write_bundle)


class TwoStageTests(unittest.TestCase):
    def energy(self, old=None):
        old = old or baseline()
        r,m,n,s = inputs(6,6,'b'*40)
        m[0]['energyGain'] = 4
        return build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW,mode='season-energy')

    def test_new_season_energy_freezes_entries_and_all_ids(self):
        old=baseline(); master,previous,changed,reset=self.energy(old)
        self.assertEqual(master['rankingEntries'],old['rankingEntries'])
        self.assertEqual(set(move_values(master)),set(move_values(old)))
        self.assertEqual(master['sources'][0],old['sources'][0])
        self.assertEqual(master['sources'][1]['revision'],'b'*40)
        self.assertEqual(master['selectionSource'],master['sources'][0])
        self.assertEqual(master['updateMode'],'season-energy')
        self.assertEqual(previous,old)
        self.assertEqual([c['moveId'] for c in changed['changes']],['F0'])
        self.assertEqual((master['dataVersion'],master['historyEpoch'],reset),(2,2,True))
        self.assertNotEqual({m['energyGain'] for m in master['fastMoves']},
                            {m['energyGain'] for m in old['fastMoves']})
        self.assertEqual(counts(master)['calcQuestions'],
                         len({m['energyGain'] for m in master['fastMoves']}) * len({m['energyCost'] for m in master['chargedMoves']}))

    def test_reselection_keeps_previous_epoch_ids_and_migrations(self):
        master,previous,_,_=self.energy()
        r,m,n,s=inputs(6,6,'b'*40);m[0]['energyGain']=4
        updated,held,changed,reset=build_update(master,previous,r,m,n,s,evidence(),REGISTRY,NOW,mode='targets')
        self.assertEqual(held,previous)
        self.assertEqual(updated['historyEpoch'],2);self.assertFalse(reset)
        self.assertEqual(updated['dataVersion'],3)
        self.assertIn('F5',move_values(updated))
        self.assertEqual(updated['sources'][0]['revision'],updated['sources'][1]['revision'])
        self.assertTrue(updated['questionMigrations'])
        self.assertEqual({c['moveId'] for c in changed['changes']},{'F0','F5','C5'})
        self.assertIsNone(build_update(updated,held,r,m,n,s,evidence(),REGISTRY,NOW,mode='targets'))

    def test_same_season_correction_and_idempotency(self):
        master,previous,_,_=self.energy()
        r,m,n,s=inputs(6,6,'b'*40);m[0]['energyGain']=4
        self.assertIsNone(build_update(master,previous,r,m,n,s,evidence(),REGISTRY,NOW,mode='correction'))
        self.assertIsNone(build_update(master,previous,r,m,n,s,evidence(),REGISTRY,NOW,mode='season-energy'))
        m[0]['energyGain']=3
        with self.assertRaisesRegex(ValueError,'correction mode'):
            build_update(master,previous,r,m,n,s,evidence(),REGISTRY,NOW,mode='season-energy')
        updated,held,_,reset=build_update(master,previous,r,m,n,s,evidence(),REGISTRY,NOW,mode='correction')
        self.assertEqual(updated['historyEpoch'],3);self.assertTrue(reset)
        self.assertEqual(held,previous);self.assertEqual(updated['rankingEntries'],master['rankingEntries'])

    def test_missing_id_category_value_and_scope_are_rejected(self):
        old=baseline();r,m,n,s=inputs(6,6,'b'*40)
        mutations=[lambda rows: rows.pop(0),lambda rows: rows[0].update(energyGain=0),
                   lambda rows: rows[0].update(energyGain=0,energy=40)]
        for mutate in mutations:
            bad=copy.deepcopy(m);mutate(bad)
            with self.assertRaises(ValueError): build_update(old,None,r,bad,n,s,evidence(),REGISTRY,NOW,mode='season-energy')
        altered=copy.deepcopy(r[:150]);altered[0]['moveset']=['F5','C0','C1']
        with self.assertRaisesRegex(ValueError,'ranking drift'):
            build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW,altered,'season-energy')
        with self.assertRaisesRegex(ValueError,'same season'):
            build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW,mode='correction')

    def test_unjustified_mixed_sha_and_proof_tampering_rejected(self):
        master,_,_,_=self.energy()
        for mutate in [lambda x:x.pop('updateMode'),lambda x:x.update(updateMode='targets'),
                       lambda x:x['selectionProof'].update(entriesSha256='0'*64),
                       lambda x:x['selectionSource'].update(revision='c'*40)]:
            bad=copy.deepcopy(master);mutate(bad)
            with self.assertRaises(ValueError):validate_master(bad)

    def test_moves_only_snapshot_and_legacy_reconstruction_apply(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp);current,snapshot=workspace(folder)
            old=read(current/'moves.json');old.pop('rankingEntries')
            write_bundle(current,old,None,changed_between(old,None))
            # Original raw ranking must match the original recorded source hash.
            original=folder/'original';original.mkdir()
            r,m,n,s=inputs();
            for source,doc in zip(s,[r,m]):
                path=original/'pvpoke'/source['path'];path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(encoded(doc))
            (original/'manifest.json').write_bytes(encoded({'revision':'a'*40,'sources':s}))
            manifest=read(snapshot/'manifest.json');manifest['sources']=manifest['sources'][1:]
            (snapshot/'manifest.json').write_bytes(encoded(manifest))
            self.assertIsNone(snapshot_inputs(snapshot)[0])
            before=bundle_fingerprint(current)
            kwargs=dict(original=original,now=NOW,mode='season-energy')
            report=candidate(snapshot,current,folder/'names.json',folder/'evidence.json',folder/'seasons.json',folder/'candidate',**kwargs)
            compare_transition(current,folder/'candidate')
            proof=folder/'candidate/selection-origin.json';raw=proof.read_bytes();proof.write_bytes(raw+b' ')
            with self.assertRaisesRegex(ValueError,'hash mismatch'):compare_transition(current,folder/'candidate')
            self.assertEqual(bundle_fingerprint(current),before);proof.write_bytes(raw)
            apply_candidate(folder/'candidate',current,folder/'backup',folder/'seasons.json',report['differenceSha256'],NOW)
            self.assertEqual(bundle_fingerprint(folder/'backup'),before)
            self.assertEqual(read(current/'moves.json')['rankingEntries'],[{'speciesId':row['speciesId'],'moveset':row['moveset']} for row in r])


if __name__=='__main__':unittest.main()
