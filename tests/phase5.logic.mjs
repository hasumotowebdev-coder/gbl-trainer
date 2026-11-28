import {prepareData} from '../app/js/data.js';
import {createHistory,HISTORY_KEY} from '../app/js/storage.js';
import {createSettings,SETTINGS_KEY} from '../app/js/settings.js';
import {generateQuestions,QuizSession} from '../app/js/quiz.js';

export function memoryStorage() {
  const map=new Map(); return {getItem:k=>map.get(k) ?? null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
export function migrationFixture(version=1) {
  const merged=version===2;
  const master={schemaVersion:1,dataKind:'synthetic',seasonId:'TEST_HISTORY',dataVersion:version,historyEpoch:1,
    fastMoves:[{moveId:'F1',nameJa:'例題A',energyGain:9},{moveId:'F2',nameJa:merged?'例題A':'例題B',energyGain:9}],
    chargedMoves:[{moveId:'C',nameJa:'例題ゲージ',energyCost:35}],questionMigrations:[]};
  const data=prepareData(master);
  if(version>=2) master.questionMigrations.push({fromDataVersion:1,toDataVersion:2,mappings:[
    {fromQuestionId:'fast:F1',toQuestionId:'fast:F1'},{fromQuestionId:'fast:F2',toQuestionId:'fast:F1'},{fromQuestionId:'charged:C',toQuestionId:'charged:C'}]});
  if(version===3) {
    master.questionMigrations.push({fromDataVersion:2,toDataVersion:3,mappings:[{fromQuestionId:'fast:F1',toQuestionId:'fast:F1'},{fromQuestionId:'charged:C',toQuestionId:'charged:C'}]});
    master.questionGroups=[...data.pools.fast,...data.pools.charged].map(q=>({...q,memberMoveIds:[...q.memberMoveIds],questionId:q.questionId==='fast:F2'?'fast:F2:v3':q.questionId}));
  }
  return prepareData(master);
}
export async function runLearningTests(onResult=()=>{}) {
  const results=[];
  const assert=(v,msg='assertion failed')=>{if(!v) throw new Error(msg);};
  const equal=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),`${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  const answer=(id='fast:F1',outcome='correct',time=3000)=>({questionId:id,questionType:id.split(':')[0],outcome,responseTimeMs:time});
  async function test(name,fn) {try{await fn();results.push({name,pass:true});}catch(error){results.push({name,pass:false,error:error.message});} onResult(results.at(-1));}
  await test('P5: 履歴6項目・小数ミリ秒・二重記録防止・再初期化後も保持',()=>{
    const disk=memoryStorage(), h=createHistory(migrationFixture(),()=>disk,()=> '2026-11-29T00:00:00Z');
    const a=answer('fast:F1','correct',123.45); assert(h.record(a)); assert(!h.record(a));
    const restored=createHistory(migrationFixture(),()=>disk); equal(restored.summary().attempts,1); equal(restored.summary().averageMs,123.45);
    equal(restored.snapshot().questions['fast:F1'].lastAnsweredAt,'2026-11-29T00:00:00Z');
  });
  await test('P5: 自動正解・誤答・未入力のみtimeout、手動実時間との累積',()=>{
    const disk=memoryStorage(), data=migrationFixture(), h=createHistory(data,()=>disk);
    const s=new QuizSession(Array.from({length:4},()=>data.pools.fast[0]));
    for(let i=0;i<4;i++) {
      const start=i*20000; s.arm(start); const value=i<2?'009':i===2?'8':''; s.setInput(value,start+50);
      if(i===0) s.submit(value,start+1000); else s.tick(start+3000);
      h.record(s.feedback); h.record(s.feedback); s.tick(s.feedbackUntil);
    }
    const total=h.summary(); equal(total.attempts,4); equal(total.correctCount,2); equal(total.incorrectCount,1); equal(total.timeoutCount,1); equal(total.averageMs,2500); equal(total.accuracy,50);
  });
  await test('P5: seasonId/historyEpoch変更で全履歴リセット・設定維持',()=>{
    for(const change of ['season','epoch']) {
      const disk=memoryStorage(), settings=createSettings(()=>disk); settings.save({count:10,limitMs:5000,incorrectMs:2000});
      createHistory(migrationFixture(),()=>disk).record(answer());
      const m=JSON.parse(JSON.stringify(migrationFixture().master)); if(change==='season') m.seasonId='NEW'; else m.historyEpoch++;
      const h=createHistory(prepareData(m),()=>disk); equal(h.summary().attempts,0); assert(h.resetReason);
      equal(createSettings(()=>disk).value,{count:10,limitMs:5000,incorrectMs:2000,order:'random'});
    }
  });
  await test('P5: 名称訂正で同じIDの履歴を維持',()=>{
    const disk=memoryStorage(), m=migrationFixture(); createHistory(m,()=>disk).record(answer());
    m.master.fastMoves[0].nameJa='訂正後';
    equal(createHistory(prepareData(m.master),()=>disk).summary().attempts,1);
  });
  await test('P5: 統合で1回ずつ合算・分割は1子へ・移行再適用防止・版飛び越し',()=>{
    for(const skip of [true,false]) {
      const disk=memoryStorage(), h=createHistory(migrationFixture(),()=>disk);
      h.record(answer('fast:F1','correct',100)); h.record(answer('fast:F2','incorrect',200)); h.record(answer('calc:35:9','timeout',3000));
      if(!skip) {const merged=createHistory(migrationFixture(2),()=>disk); equal(merged.snapshot().questions['fast:F1'].attempts,2);}
      const split=createHistory(migrationFixture(3),()=>disk); equal(split.snapshot().questions['fast:F1'].attempts,2); assert(!split.snapshot().questions['fast:F2:v3']);
      equal(split.summary().attempts,3); equal(createHistory(migrationFixture(3),()=>disk).summary().attempts,3);
    }
  });
  await test('P5: 保存拒否・破損・移行欠損は警告、正常保存物を破壊しない',()=>{
    const blocked=createHistory(migrationFixture(),()=>{throw new Error('denied');}); blocked.record(answer()); equal(blocked.summary().attempts,1); assert(blocked.warning);
    const disk=memoryStorage(); disk.setItem(HISTORY_KEY,'broken'); const bad=createHistory(migrationFixture(),()=>disk); assert(bad.warning); equal(disk.getItem(HISTORY_KEY),'broken');
    disk.removeItem(HISTORY_KEY); createHistory(migrationFixture(),()=>disk).record(answer()); const raw=disk.getItem(HISTORY_KEY);
    const noMigration=migrationFixture().master; noMigration.dataVersion=5;
    assert(createHistory(prepareData(noMigration),()=>disk).warning); equal(disk.getItem(HISTORY_KEY),raw);
  });
  await test('P5: 古いタブから新しい履歴版を巻き戻さない',()=>{
    const disk=memoryStorage(), old=createHistory(migrationFixture(),()=>disk); old.record(answer());
    createHistory(migrationFixture(2),()=>disk).record(answer()); const raw=disk.getItem(HISTORY_KEY);
    old.record(answer()); equal(disk.getItem(HISTORY_KEY),raw); assert(old.warning);
  });
  await test('P5: 設定保存/復元・不正値初期化・保存不能警告',()=>{
    const disk=memoryStorage(); disk.setItem(SETTINGS_KEY,JSON.stringify({count:50,limitMs:10000,incorrectMs:5000}));
    equal(createSettings(()=>disk).value.count,50); disk.setItem(SETTINGS_KEY,'broken'); equal(createSettings(()=>disk).value.count,20);
    assert(createSettings(()=>{throw new Error('denied');}).warning);
  });
  await test('P5: 変更技プールはID一意・通常と同じ履歴・空プール拒否',()=>{
    const data=migrationFixture(), disk=memoryStorage();
    const pools={...data.pools,changed:[data.pools.fast[0],data.pools.charged[0]]};
    const questions=generateQuestions(pools,'changed',20); assert(questions.every(q=>pools.changed.includes(q)));
    const h=createHistory({...data,pools},()=>disk); h.record(answer(questions[0].questionId)); equal(h.summary().attempts,1);
    let rejected=false;try{generateQuestions({...pools,changed:[]},'changed');}catch{rejected=true;}assert(rejected);
  });
  return results;
}
