import {prepareProduction} from '../app/js/data.js';
import {generateQuestions,QuizSession} from '../app/js/quiz.js';
import {createHistory} from '../app/js/storage.js';
import {createSettings} from '../app/js/settings.js';
import {memoryStorage} from './phase5.logic.mjs';
import {finishSession} from './selection.logic.mjs';

export async function runSeasonTests(bundle, report=()=>{}) {
  const results=[],parse=name=>JSON.parse(bundle[name]);
  const master=parse('moves.json'),previous=parse('moves_previous.json'),changed=parse('changed_moves.json');
  const data=prepareProduction(master,parse('release.json'),previous,changed);
  const assert=(v,m='assertion failed')=>{if(!v)throw new Error(m);};
  async function test(name,fn){try{await fn();results.push({name,pass:true});}catch(e){results.push({name,pass:false,error:e.message});}report(results.at(-1));}
  await test('P6: 選定元と性能SHAを分離・不正な組み合わせと対象漂流を拒否',()=>{
    if(!master.updateMode)return;
    assert(master.selectionSource.revision===master.sources[0].revision);
    assert(master.seasonEvidence.revision===master.sources[1].revision);
    for(const mutate of [m=>{delete m.updateMode;},m=>m.updateMode='targets',m=>m.rankingEntries[0].moveset[0]='ABSENT']) {
      const bad=structuredClone(master);mutate(bad);let rejected=false;
      try{prepareProduction(bad,parse('release.json'),previous,changed);}catch{rejected=true;}
      // Equal-SHA target reselection is legitimate; this negative case concerns mixed SHA only.
      if(master.sources[0].revision!==master.sources[1].revision || bad.rankingEntries[0].moveset[0]==='ABSENT')assert(rejected);
    }
  });
  await test('P6: 初回切替の4変更・144対象維持・特殊版とWeather Ball統合',()=>{
    if(master.seasonId!=='daydream-destinations-2026' || master.dataVersion!==2)return;
    assert(master.historyEpoch===2 && previous.seasonId==='twilight-trails-2026');
    const ids=m=>[...m.fastMoves,...m.chargedMoves].map(x=>x.moveId).sort().join();
    assert(ids(master)===ids(previous) && master.fastMoves.length===41 && master.chargedMoves.length===103);
    assert(changed.changes.map(c=>`${c.moveId}:${c.oldValue}:${c.newValue}`).join()==='DIG:50:45,MUD_BOMB:45:50,ROCK_SLIDE:45:40,ROCK_THROW:5:4');
    assert(data.pools.changed.length===4 && data.pools.fast.find(q=>q.questionId==='fast:PSYCHO_CUT').answer===9);
    assert(data.pools.fast.find(q=>q.memberMoveIds.includes('AEGISLASH_CHARGE_PSYCHO_CUT')).answer===6);
    assert(data.pools.charged.filter(q=>q.memberMoveIds.some(id=>id.startsWith('WEATHER_BALL_'))).length===1);
  });
  await test('P6: 正式変更技プールを一巡・再使用して20問を自動採点',()=>{
    if(!data.pools.changed.length)return;
    const questions=generateQuestions(data.pools,'changed');assert(questions.length===20);
    const s=new QuizSession(questions);
    for(let i=0;i<20;i++){s.arm(i*10000);s.setInput(String(s.current.answer),i*10000+1);s.tick(i*10000+3000);s.tick(s.feedbackUntil);}
    assert(s.state==='RESULT' && s.results().correct===20 && s.results().averageMs===3000);
    if(data.pools.changed.length>1)assert(questions.every((q,i)=>!i || q.questionId!==questions[i-1].questionId));
  });
  await test('P6: 前季の人工累積・復習をリセットし時間設定と無関係キーを維持',()=>{
    if(!previous)return;
    const old=prepareProduction(previous,{schemaVersion:1,seasonId:previous.seasonId,dataVersion:previous.dataVersion,historyEpoch:previous.historyEpoch},null,
      {schemaVersion:1,seasonId:previous.seasonId,dataVersion:previous.dataVersion,previousSeasonId:null,changes:[]});
    const disk=memoryStorage();disk.setItem('unrelated','keep');
    createSettings(()=>disk).save({limitMs:5000,incorrectMs:2000});
    const h=createHistory(old,()=>disk);h.completeSession('fast',finishSession(old,'fast',[old.pools.fast[0].questionId],h));
    assert(h.summary().attempts===20 && h.reviewCandidates('fast').length===1);
    const next=createHistory(data,()=>disk);assert(next.summary().attempts===0 && next.reviewCandidates('fast').length===0 && next.resetReason);
    assert(createSettings(()=>disk).value.limitMs===5000 && createSettings(()=>disk).value.incorrectMs===2000 && disk.getItem('unrelated')==='keep');
  });
  return results;
}
