import {prepareData,prepareProduction,comboId,comboCalculation} from '../app/js/data.js';
import {generateQuestions,selectQuestionGroups,QuizSession} from '../app/js/quiz.js';
import {createHistory,HISTORY_KEY} from '../app/js/storage.js';
import {createSettings} from '../app/js/settings.js';
import {memoryStorage,changedFixture} from './phase5.logic.mjs';
import {finishSession} from './selection.logic.mjs';

export function comboFixture() {
  const master={schemaVersion:1,dataKind:'synthetic',seasonId:'COMBO_TEST',dataVersion:2,historyEpoch:2,questionMigrations:[],
    fastMoves:[{moveId:'F',nameJa:'人工通常技',energyGain:8},{moveId:'G',nameJa:'人工特殊技',energyGain:9}],
    chargedMoves:[{moveId:'C',nameJa:'人工ゲージ技',energyCost:45},{moveId:'D',nameJa:'人工別技',energyCost:40}],
    rankingEntries:[{speciesId:'fixture-a',moveset:['F','C','D']},{speciesId:'fixture-b',moveset:['G','C']}]};
  return prepareData(master);
}
export async function runComboTests(bundle, report=()=>{}) {
  const results=[],clone=m=>JSON.parse(JSON.stringify(m)),data=comboFixture();
  const assert=(v,m='assertion failed')=>{if(!v)throw new Error(m);};
  const eq=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),`${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  const rejects=fn=>{let rejected=false;try{fn();}catch{rejected=true;}assert(rejected);};
  async function test(name,fn){try{await fn();results.push({name,pass:true});}catch(e){results.push({name,pass:false,error:e.message});}report(results.at(-1));}
  await test('P7: 現行150掲載件・300組・213問と正解分布を独立集計',()=>{
    const master=JSON.parse(bundle['moves.json']),prepared=prepareData(master);
    if(master.dataVersion===2 && master.sources[1].revision==='a977965d47354ab67c060e4c5941a56e5d13c4f6') {
      eq(master.rankingEntries.length,150);eq(master.rankingEntries.reduce((n,r)=>n+r.moveset.length-1,0),300);eq(prepared.pools.combo.length,213);
      eq(prepared.pools.combo.reduce((a,q)=>(a[q.answer]=(a[q.answer]||0)+1,a),{}),{'2':2,'3':16,'4':27,'5':56,'6':20,'7':22,'8':9,'9':13,'10':19,'12':7,'13':11,'14':6,'15':2,'17':2,'19':1});
      for(const [charged,fast,answer] of [['なみのり','つつく',6],['そらをとぶ','つつく',6],['ドリルくちばし','つつく',5],['かえんほうしゃ','りゅうのいぶき',14],['シャドーボール','やきつくす',3],['タネばくだん','やきつくす',2],['ウェザーボール','ひのこ',4],['ムーンフォース','ようせいのかぜ',6],['ばかぢから','サイコウェーブ',10],['アクアテール','りゅうのいぶき',9]])eq(prepared.pools.combo.find(q=>q.chargedNameJa===charged&&q.fastNameJa===fast)?.answer,answer);
    }
    assert(prepared.pools.combo.every(q=>q.answer===Math.ceil(q.energyCost/q.energyGain)));
  });
  await test('P7: moveset限定・同一組統合・並び替えでも安定ID・分類異常拒否',()=>{
    eq(data.pools.combo.length,3);assert(!data.pools.combo.some(q=>q.questionId===comboId('fast:G','charged:D')));
    const m=clone(data.master);m.rankingEntries.reverse();m.rankingEntries.push(clone(m.rankingEntries[0]));
    eq(prepareData(m).pools.combo.map(q=>q.questionId),data.pools.combo.map(q=>q.questionId));
    for(const ids of [['C','F'],['MISSING','C'],['F','MISSING'],['F','C','C']]){const bad=clone(m);bad.rankingEntries[0].moveset=ids;rejects(()=>prepareData(bad));}
    const bad=clone(m);bad.fastMoves[0].energyGain=0;rejects(()=>prepareData(bad));
  });
  await test('P7: Weather Ball統合と特殊版識別を組み合わせでも維持',()=>{
    const m=clone(data.master);m.chargedMoves.push({...m.chargedMoves[0],moveId:'C2'});m.rankingEntries.push({speciesId:'fixture-c',moveset:['F','C2']});
    eq(prepareData(m).pools.combo.length,3);
    m.fastMoves[1].nameJa=m.fastMoves[0].nameJa;m.fastMoves[1].variantLabelJa='ギルガルド';
    assert(prepareData(m).pools.combo.some(q=>q.fastNameJa==='人工通常技（ギルガルド）'));
  });
  await test('P7: 切り上げ・有限小数・循環小数の式と元整数による採点',()=>{
    eq(comboCalculation({energyCost:45,energyGain:8,answer:6}),'45 ÷ 8 = 5.625 → 6回');
    eq(comboCalculation({energyCost:40,energyGain:8,answer:5}),'40 ÷ 8 = 5 → 5回');
    assert(comboCalculation({energyCost:35,energyGain:9,answer:4}).includes('約3.889'));
    const s=new QuizSession(generateQuestions(data.pools,'combo'));s.arm(0);s.setInput(String(s.current.answer),2999);s.tick(3000);eq(s.feedback.outcome,'correct');eq(s.feedback.responseTimeMs,3000);
  });
  await test('P7: comboの復習0～6件・独立抽出・20問・小プール一巡',()=>{
    const real=prepareData(JSON.parse(bundle['moves.json']));
    for(const n of [0,1,2,3,4,5,6]){const ids=real.pools.combo.slice(0,n).map(q=>q.questionId);const g=selectQuestionGroups(real.pools,'combo',{reviewIds:[...ids,...ids]});eq(g.review.length,Math.min(5,n));eq(g.normal.length,20-Math.min(5,n));eq(new Set(g.normal.map(q=>q.questionId)).size,g.normal.length);eq(new Set(g.review.map(q=>q.questionId)).size,g.review.length);}
    const qs=generateQuestions(data.pools,'combo');eq(qs.length,20);eq(new Set(qs.map(q=>q.questionId)).size,3);assert(qs.every((q,i)=>!i||q.questionId!==qs[i-1].questionId));
    const overlap=selectQuestionGroups({...real.pools,combo:real.pools.combo.slice(0,15)},'combo',{reviewIds:real.pools.combo.slice(0,5).map(q=>q.questionId)});assert(overlap.review.every(q=>overlap.normal.includes(q)));
  });
  await test('P7: 旧5モード履歴を保持してcomboだけ追加・総合と累積共有',()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk);h.completeSession('fast',finishSession(data,'fast',[],h));
    const legacy=h.snapshot();legacy.schemaVersion=1;delete legacy.reviewSessions.combo;disk.setItem(HISTORY_KEY,JSON.stringify(legacy));
    const next=createHistory(data,()=>disk);eq(next.summary().attempts,20);eq(next.snapshot().reviewSessions.fast.length,1);eq(next.reviewCandidates('combo'),[]);eq(next.resetReason,'');
    const q=data.pools.combo[0],answer={questionId:q.questionId,questionType:'combo',outcome:'incorrect',responseTimeMs:3000};
    next.record(answer);next.record({...answer,outcome:'correct'});eq(createHistory(data,()=>disk).snapshot().questions[q.questionId].attempts,2);
    next.completeSession('combo',finishSession(data,'combo',[q.questionId]));eq(next.reviewCandidates('mixed'),[]);eq(next.reviewCandidates('combo'),[q.questionId]);
  });
  await test('P7: combo完了3回・4回目除外・誤答0・中断・復元',()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk),id=data.pools.combo[0].questionId;
    h.completeSession('combo',finishSession(data,'combo',[id],h));for(let i=0;i<3;i++)h.completeSession('combo',finishSession(data,'combo',[],h));eq(h.reviewCandidates('combo'),[]);eq(h.snapshot().reviewSessions.combo.length,3);
    const s=new QuizSession(generateQuestions(data.pools,'combo'));s.arm(0);s.tick(3000);h.record(s.feedback);s.stop();assert(!h.completeSession('combo',s));eq(createHistory(data,()=>disk).summary().attempts,81);
  });
  await test('P7: comboの統合・分割1子・削除・旧移行チェーン互換',async()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk),a=comboId('fast:F','charged:C'),b=comboId('fast:G','charged:C');
    for(const id of [a,b])h.record({questionId:id,questionType:'combo',outcome:'incorrect',responseTimeMs:3000});
    h.completeSession('combo',finishSession(data,'combo',[a,b]));
    const m=clone(data.master);m.dataVersion=3;m.fastMoves=m.fastMoves.slice(0,1);m.rankingEntries=[{speciesId:'fixture-a',moveset:['F','C']}];
    m.questionMigrations=[{fromDataVersion:2,toDataVersion:3,mappings:[{fromQuestionId:'fast:F',toQuestionId:'fast:F'},{fromQuestionId:'fast:G',toQuestionId:'fast:F'},{fromQuestionId:'charged:C',toQuestionId:'charged:C'},{fromQuestionId:'charged:D',toQuestionId:null}],comboMappings:[{fromQuestionId:a,toQuestionId:a},{fromQuestionId:b,toQuestionId:a},{fromQuestionId:comboId('fast:F','charged:D'),toQuestionId:null}]}];
    const next=createHistory(prepareData(m),()=>disk);eq(next.warning,'');eq(next.snapshot().questions[a].attempts,2);eq(next.reviewCandidates('combo'),[a]);
    const legacy=clone(m);delete legacy.questionMigrations[0].comboMappings;const disk2=memoryStorage();disk2.setItem(HISTORY_KEY,JSON.stringify(h.snapshot()));eq(createHistory(prepareData(legacy),()=>disk2).snapshot().questions[a].attempts,2);
    const split=clone(m);split.dataVersion=4;split.fastMoves.push({moveId:'G',nameJa:'人工分割',energyGain:8});split.rankingEntries.push({speciesId:'fixture-b',moveset:['G','C']});split.questionMigrations.push({fromDataVersion:3,toDataVersion:4,mappings:[{fromQuestionId:'fast:F',toQuestionId:'fast:F'},{fromQuestionId:'charged:C',toQuestionId:'charged:C'}],comboMappings:[{fromQuestionId:a,toQuestionId:a}]});
    const divided=createHistory(prepareData(split),()=>disk);eq(divided.snapshot().questions[a].attempts,2);assert(!divided.snapshot().questions[b]);
    const fixture=await changedFixture(),prod=clone(fixture.master),qid=fixture.pools.combo[0].questionId;
    prod.dataVersion=3;prod.questionMigrations=[{fromDataVersion:2,toDataVersion:3,mappings:[{fromQuestionId:'fast:P5_F',toQuestionId:'fast:P5_F'},{fromQuestionId:'charged:P5_C',toQuestionId:'charged:P5_C'}],comboMappings:[{fromQuestionId:qid,toQuestionId:qid}]}];
    const release={schemaVersion:1,seasonId:prod.seasonId,dataVersion:3,historyEpoch:2},changed={...fixture.changed,dataVersion:3};
    eq(prepareProduction(prod,release,fixture.previous,changed).pools.combo.length,1);
    prod.questionMigrations[0].comboMappings[0].toQuestionId=comboId('fast:OTHER','charged:P5_C');
    rejects(()=>prepareProduction(prod,release,fixture.previous,changed));
  });
  await test('P7: シーズン/世代でcomboもリセット・設定保持・将来形式の上書き拒否',()=>{
    for(const key of ['seasonId','historyEpoch']){const disk=memoryStorage(),h=createHistory(data,()=>disk);createSettings(()=>disk).save({limitMs:5000,incorrectMs:2000});h.completeSession('combo',finishSession(data,'combo',[data.pools.combo[0].questionId],h));
      const m={...data.master,[key]:key==='seasonId'?'NEW':3};const next=createHistory(prepareData(m),()=>disk);eq(next.summary().attempts,0);eq(next.reviewCandidates('combo'),[]);eq(createSettings(()=>disk).value.limitMs,5000);}
    const disk=memoryStorage(),h=createHistory(data,()=>disk);eq(h.snapshot().schemaVersion,2);const saved=h.snapshot();saved.schemaVersion=3;const raw=JSON.stringify(saved);disk.setItem(HISTORY_KEY,raw);h.record({questionId:data.pools.combo[0].questionId,questionType:'combo',outcome:'correct',responseTimeMs:100});eq(disk.getItem(HISTORY_KEY),raw);assert(h.warning);assert(createHistory(data,()=>disk).warning);
  });
  await test('P7: rankingEntries欠損の旧版は空combo・既存3種類は利用可能',()=>{
    const m=clone(data.master);delete m.rankingEntries;const old=prepareData(m);eq(old.pools.combo.length,0);eq(generateQuestions(old.pools,'mixed').length,20);rejects(()=>generateQuestions(old.pools,'combo'));
  });
  return results;
}
