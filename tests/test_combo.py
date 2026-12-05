"""Independent combo extraction and isolated future migration checks."""
import copy
from collections import Counter
import unittest
from test_update import baseline, inputs, evidence, NOW, REGISTRY
from production_data import ROOT, read, combos_for, combo_id, groups_for, validate_master
from update_data import build_update, preserve_group_ids


class ComboTests(unittest.TestCase):
    def test_current_production_independent_names_and_distribution(self):
        master=read(ROOT/'app/data/moves.json')
        if master['dataVersion']!=2 or master['sources'][1]['revision']!='a977965d47354ab67c060e4c5941a56e5d13c4f6':
            self.skipTest('initial Daydream acceptance snapshot only')
        # Join original move arrays directly, independent of combos_for/questionGroups.
        fast={m['moveId']:m for m in master['fastMoves']};charged={m['moveId']:m for m in master['chargedMoves']}
        unique={};raw_count=0
        for row in master['rankingEntries']:
            f=fast[row['moveset'][0]]
            for mid in row['moveset'][1:]:
                c=charged[mid];raw_count+=1
                key=(f['nameJa'],f.get('variantLabelJa'),f['energyGain'],c['nameJa'],c.get('variantLabelJa'),c['energyCost'])
                unique[key]=(c['energyCost']+f['energyGain']-1)//f['energyGain']
        self.assertEqual((len(master['rankingEntries']),raw_count,len(unique)),(150,300,213))
        self.assertEqual(dict(Counter(unique.values())),{2:2,3:16,4:27,5:56,6:20,7:22,8:9,9:13,10:19,12:7,13:11,14:6,15:2,17:2,19:1})
        self.assertEqual(Counter(q['answer'] for q in combos_for(master)),Counter(unique.values()))

    def test_unrecommended_excluded_duplicates_and_order_stable(self):
        master=baseline();original=combos_for(master)
        master['rankingEntries'].reverse();self.assertEqual(combos_for(master),original)
        master['rankingEntries'].append(copy.deepcopy(master['rankingEntries'][0]));self.assertEqual(combos_for(master),original)
        self.assertTrue(all(q['answer']==(q['energyCost']+q['energyGain']-1)//q['energyGain'] for q in original))

    def test_invalid_ids_category_numbers_and_legacy_absence(self):
        master=baseline();master.pop('rankingEntries');self.assertEqual(combos_for(master),[])
        for bad in [['ABSENT','C0'],['C0','F0'],['F0','C0','C0']]:
            master=baseline();master['rankingEntries'][0]['moveset']=bad
            with self.assertRaises(ValueError):combos_for(master)
        master=baseline();master['fastMoves'][0]['energyGain']=0
        with self.assertRaises(ValueError):validate_master(master)

    def test_reselection_generates_explicit_combo_routes_and_keeps_epoch(self):
        old=baseline();r,m,n,s=inputs(6,6,'b'*40)
        first=build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW,mode='season-energy')
        current,previous=first[:2]
        updated,held,_,reset=build_update(current,previous,r,m,n,s,evidence(),REGISTRY,NOW,mode='targets')
        self.assertFalse(reset);self.assertEqual(updated['historyEpoch'],current['historyEpoch']);self.assertEqual(held,previous)
        routes=updated['questionMigrations'][-1]['comboMappings']
        self.assertEqual({r['fromQuestionId'] for r in routes},{q['questionId'] for q in combos_for(current)})
        new_ids={q['questionId'] for q in combos_for(updated)}
        self.assertTrue(all(r['toQuestionId']==(r['fromQuestionId'] if r['fromQuestionId'] in new_ids else None) for r in routes))
        self.assertGreater(len(combos_for(updated)),len(combos_for(current)))
        validate_master(updated)

    def test_merge_split_and_pair_removal_route_without_duplication(self):
        old=baseline();old['fastMoves'][1]['energyGain']=old['fastMoves'][0]['energyGain'];old['questionGroups']=groups_for(old)
        merged=copy.deepcopy(old);merged['fastMoves'][1]['nameJa']=merged['fastMoves'][0]['nameJa']
        step=preserve_group_ids(merged,old,2)
        by_source={r['fromQuestionId']:r['toQuestionId'] for r in step['comboMappings']}
        common='charged:C1'
        self.assertEqual(by_source[combo_id('fast:F0',common)],by_source[combo_id('fast:F1',common)])
        split=copy.deepcopy(merged);split['fastMoves'][1]['nameJa']='split-fixture'
        step2=preserve_group_ids(split,merged,3)
        self.assertEqual(len({r['fromQuestionId'] for r in step2['comboMappings']}),len(step2['comboMappings']))
        # Remove a recommendation pair while retaining both component groups elsewhere.
        removed=copy.deepcopy(old);removed['rankingEntries']=[row for row in removed['rankingEntries'] if row['moveset'][0]!='F0']
        step3=preserve_group_ids(removed,old,2)
        self.assertTrue(all(r['toQuestionId'] is None for r in step3['comboMappings'] if r['fromQuestionId'].startswith('combo:fast%3AF0|')))

    def test_performance_recalculates_and_invalid_combo_migration_rejected(self):
        old=baseline();r,m,n,s=inputs(5,5,'b'*40);m[0]['energyGain']=3
        master=build_update(old,None,r,m,n,s,evidence(),REGISTRY,NOW,mode='season-energy')[0]
        self.assertEqual(master['historyEpoch'],2)
        self.assertNotEqual([q['answer'] for q in combos_for(master)],[q['answer'] for q in combos_for(old)])
        master['questionMigrations']=[{'fromDataVersion':1,'toDataVersion':2,'mappings':[],
            'comboMappings':[{'fromQuestionId':combo_id('fast:F0','charged:C0'),'toQuestionId':'combo:invalid'}]}]
        with self.assertRaises(ValueError):validate_master(master)


if __name__=='__main__':unittest.main()
