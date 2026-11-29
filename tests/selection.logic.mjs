import {selectQuestionGroups,generateQuestions,QuizSession} from '../app/js/quiz.js';
import {createHistory,HISTORY_KEY,REVIEW_MODES} from '../app/js/storage.js';
import {createSettings} from '../app/js/settings.js';
import {memoryStorage,migrationFixture} from './phase5.logic.mjs';

export function selectionData(size=40) {
  const pools=Object.fromEntries(['fast','charged','calc'].map((type,i)=>[type,Array.from({length:size},(_,n)=>({questionId:`${type}:S${n}`,questionType:type,displayNameJa:`人工問題${type}${n}`,answer:[9,35,4][i],memberMoveIds:[]}))]));
  pools.changed=pools.fast.slice(0,12);
  return {master:{schemaVersion:1,seasonId:'SELECTION_TEST',dataVersion:1,historyEpoch:1,questionMigrations:[]},pools};
}
export function finishSession(data,mode,wrongIds=[],history=null) {
  const pool=mode==='mixed' ? ['fast','charged','calc'].flatMap(type=>data.pools[type]) : data.pools[mode];
  const session=new QuizSession(Array.from({length:20},(_,i)=>pool[i%pool.length]));
  for(let i=0;i<20;i++) {
    const start=i*10000;session.arm(start);
    if(wrongIds.includes(session.current.questionId)) session.tick(start+3000);
    else session.submit(String(session.current.answer),start+100);
    history?.record(session.feedback);session.tick(session.feedbackUntil);
  }
  return session;
}
export async function runSelectionTests(report=()=>{}) {
  const results=[],data=selectionData();
  const assert=(v,m='assertion failed')=>{if(!v)throw new Error(m);};
  const equal=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),`${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  const ids=questions=>questions.map(q=>q.questionId);
  const unique=questions=>new Set(ids(questions)).size;
  const seedRandom=seed=>()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
  async function test(name,fn){try{await fn();results.push({name,pass:true});}catch(error){results.push({name,pass:false,error:error.message});}report(results.at(-1));}
  await test('出題: 復習0件は通常20問・重複なし、全5モード20問固定',()=>{
    for(const mode of REVIEW_MODES) {
      const groups=selectQuestionGroups(data.pools,mode);equal(groups.review.length,0);equal(groups.normal.length,20);
      const poolSize=mode==='changed'?12:40;
      equal(unique(groups.normal),Math.min(20,poolSize)); equal(generateQuestions(data.pools,mode).length,20);
    }
  });
  await test('出題: 復習候補1～4件は全候補を使用し通常で不足補充',()=>{
    for(let n=1;n<=4;n++) {
      const selected=selectQuestionGroups(data.pools,'fast',{reviewIds:ids(data.pools.fast.slice(0,n))});
      equal(selected.review.length,n);equal(selected.normal.length,20-n);equal(unique(selected.normal),20-n);equal(unique(selected.review),n);
    }
  });
  await test('出題: 復習5件・6件以上は15＋5、重複誤答候補はIDで統合',()=>{
    for(const n of [5,6,20]) {
      const candidates=ids(data.pools.fast.slice(0,n));
      const selected=selectQuestionGroups(data.pools,'fast',{reviewIds:[...candidates,...candidates]});
      equal(selected.review.length,5);equal(selected.normal.length,15);equal(unique(selected.normal),15);equal(unique(selected.review),5);
    }
  });
  await test('出題: 通常と復習の抽出は独立、両グループの重複を残す',()=>{
    const pool=data.pools.fast.slice(0,15),reviewIds=ids(pool.slice(0,5));
    const groups=selectQuestionGroups({...data.pools,fast:pool},'fast',{reviewIds});
    equal(unique(groups.normal),15);equal(unique(groups.review),5);
    assert(groups.review.every(q=>groups.normal.includes(q)));
    const questions=generateQuestions({...data.pools,fast:pool},'fast',{reviewIds});
    equal(questions.length,20);equal(unique(questions),15);
    for(const id of reviewIds)equal(questions.filter(q=>q.questionId===id).length,2);
  });
  await test('出題: プール不足時だけ一巡後に再利用、連続重複は可能な限り回避',()=>{
    for(const n of [1,2,3,7,19,20]) {
      const pool=data.pools.fast.slice(0,n);
      const qs=generateQuestions({...data.pools,fast:pool},'fast');equal(qs.length,20);equal(unique(qs),n);
      const counts=pool.map(q=>qs.filter(x=>x.questionId===q.questionId).length);
      assert(Math.max(...counts)-Math.min(...counts)<=1);
      if(n>1)assert(qs.every((q,i)=>!i || q.questionId!==qs[i-1].questionId));
    }
  });
  await test('出題: 総合7/7/6と復習最大5を維持、偏った復習候補にも対応',()=>{
    const sixTypes=new Set();
    for(let seed=1;seed<=100;seed++) {
      const random=seedRandom(seed);for(let i=0;i<16;i++)random();
      const reviewIds=ids(data.pools.fast.slice(0,20));
      const groups=selectQuestionGroups(data.pools,'mixed',{random,reviewIds});
      equal(groups.review.length,5);equal(groups.normal.length,15);equal(unique(groups.normal),15);
      const counts=['fast','charged','calc'].map(type=>[...groups.normal,...groups.review].filter(q=>q.questionType===type).length);
      equal([...counts].sort(),[6,7,7]);sixTypes.add(counts.indexOf(6));
      const qs=generateQuestions(data.pools,'mixed',{reviewIds});
      equal(['fast','charged','calc'].map(type=>qs.filter(q=>q.questionType===type).length).sort(),[6,7,7]);
    }
    equal(sixTypes.size,3);
  });
  await test('履歴: 完了した各モードの誤答履歴を分離し、同一誤答は1候補',()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk);
    for(const [i,mode] of REVIEW_MODES.entries()) {
      const pool=mode==='mixed' ? data.pools.fast : data.pools[mode];const wrong=pool[i].questionId;
      const s=finishSession(data,mode,[wrong],h);assert(h.completeSession(mode,s));assert(!h.completeSession(mode,s));equal(h.reviewCandidates(mode),[wrong]);
    }
    equal(h.snapshot().reviewSessions.fast.length,1);
    const restored=createHistory(data,()=>disk);equal(restored.reviewCandidates('fast'),h.reviewCandidates('fast'));
  });
  await test('履歴: 直近3完了だけを保持し、4回目で最古を除外、正解のみも1完了',()=>{
    const h=createHistory(data,()=>memoryStorage());
    for(let i=0;i<4;i++) h.completeSession('fast',finishSession(data,'fast',[data.pools.fast[i].questionId]));
    equal(h.reviewCandidates('fast').sort(),ids(data.pools.fast.slice(1,4)).sort());equal(h.snapshot().reviewSessions.fast.length,3);
    for(let i=0;i<3;i++)h.completeSession('fast',finishSession(data,'fast'));
    equal(h.reviewCandidates('fast'),[]);
  });
  await test('履歴: 再初期化後と3セッション経過後にも同じ完了を二重登録しない',()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk),first=finishSession(data,'fast',[data.pools.fast[0].questionId]);
    assert(h.completeSession('fast',first));assert(!createHistory(data,()=>disk).completeSession('fast',first));
    for(let i=0;i<3;i++)h.completeSession('fast',finishSession(data,'fast'));
    const restored=createHistory(data,()=>disk);assert(!restored.completeSession('fast',first));equal(restored.reviewCandidates('fast'),[]);
  });
  await test('履歴: 中断は復習へ登録せず、確定済み回答は累積へ保持',()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk),s=new QuizSession(generateQuestions(data.pools,'fast'));
    s.arm(0);s.tick(3000);h.record(s.feedback);s.stop();assert(!h.completeSession('fast',s));
    equal(h.reviewCandidates('fast'),[]);equal(createHistory(data,()=>disk).summary().attempts,1);
  });
  await test('履歴: 通常/復習で同じ問題が2回出てもそれぞれを累積へ記録',()=>{
    const h=createHistory(data,()=>memoryStorage()),pool=data.pools.fast.slice(0,15),reviewIds=ids(pool.slice(0,5));
    const s=new QuizSession(generateQuestions({...data.pools,fast:pool},'fast',{reviewIds}));
    for(let i=0;i<20;i++){s.arm(i*10000);s.tick(i*10000+3000);h.record(s.feedback);s.tick(s.feedbackUntil);}
    h.completeSession('fast',s);equal(h.summary().attempts,20);
    for(const id of reviewIds)equal(h.snapshot().questions[id].attempts,2);
    equal(h.reviewCandidates('fast').length,15);
  });
  await test('履歴: 既存の累積履歴にセッションがなくても消さずに空から開始',()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk);h.record({questionId:data.pools.fast[0].questionId,questionType:'fast',outcome:'correct',responseTimeMs:123});
    const old=h.snapshot();delete old.reviewSessions;disk.setItem(HISTORY_KEY,JSON.stringify(old));
    const restored=createHistory(data,()=>disk);equal(restored.summary().attempts,1);equal(restored.summary().averageMs,123);equal(restored.reviewCandidates('fast'),[]);
  });
  await test('履歴: セッション部分の破損だけなら累積を維持して復習を初期化',()=>{
    const disk=memoryStorage(),h=createHistory(data,()=>disk);h.record({questionId:data.pools.fast[0].questionId,questionType:'fast',outcome:'incorrect',responseTimeMs:3000});
    const saved=h.snapshot();saved.reviewSessions={fast:'broken'};disk.setItem(HISTORY_KEY,JSON.stringify(saved));
    const restored=createHistory(data,()=>disk);equal(restored.summary().attempts,1);equal(restored.reviewCandidates('fast'),[]);assert(restored.warning.includes('復習履歴'));
  });
  await test('履歴: シーズン/履歴世代変更で累積と復習を一緒にリセット',()=>{
    for(const key of ['seasonId','historyEpoch']) {
      const disk=memoryStorage(),h=createHistory(data,()=>disk);h.completeSession('fast',finishSession(data,'fast',ids(data.pools.fast.slice(0,3)),h));
      const master={...data.master,[key]:key==='seasonId'?'NEW':2};const next=createHistory({...data,master},()=>disk);
      equal(next.summary().attempts,0);equal(next.reviewCandidates('fast'),[]);
    }
  });
  await test('履歴: 問題統合/分割/削除を復習IDへも適用、無効IDは出題しない',()=>{
    const disk=memoryStorage(),first=migrationFixture(),h=createHistory(first,()=>disk);
    h.completeSession('fast',finishSession(first,'fast',['fast:F2'],h));
    const merged=createHistory(migrationFixture(2),()=>disk);equal(merged.reviewCandidates('fast'),['fast:F1']);
    const split=createHistory(migrationFixture(3),()=>disk);equal(split.reviewCandidates('fast'),['fast:F1']);
    const sameAgain=createHistory(migrationFixture(3),()=>disk);equal(sameAgain.summary().attempts,20);
    const previous=migrationFixture(3);
    const reduced={...previous,master:{...previous.master,dataVersion:4,questionMigrations:[...previous.master.questionMigrations,
      {fromDataVersion:3,toDataVersion:4,mappings:[{fromQuestionId:'fast:F1',toQuestionId:null},{fromQuestionId:'fast:F2:v3',toQuestionId:'fast:F2:v3'},{fromQuestionId:'charged:C',toQuestionId:'charged:C'}]}]},
      pools:{...previous.pools,fast:previous.pools.fast.filter(q=>q.questionId!=='fast:F1')}};
    const deleted=createHistory(reduced,()=>disk);equal(deleted.reviewCandidates('fast'),[]);equal(deleted.resetReason,'');
    const qs=generateQuestions(data.pools,'fast',{reviewIds:['deleted:ID']});equal(unique(qs),20);
  });
  await test('設定: 旧10/50問と出題順は20問/新方式へ正規化し時間設定を維持',()=>{
    for(const count of [10,20,50,999]) {
      const settings=createSettings(()=>memoryStorage());settings.save({count,order:'random',limitMs:5000,incorrectMs:2000});
      equal(settings.value,{count:20,limitMs:5000,incorrectMs:2000,order:'review'});
    }
  });
  return results;
}
