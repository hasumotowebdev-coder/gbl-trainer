import {normalizeSettings,createSettings,SETTINGS_KEY,DEFAULT_SETTINGS} from '../app/js/settings.js';
import {generateQuestions,QuizSession} from '../app/js/quiz.js';
import {createHistory,HISTORY_KEY} from '../app/js/storage.js';
import {comboFixture} from './combo.logic.mjs';
import {memoryStorage} from './phase5.logic.mjs';
import {finishSession} from './selection.logic.mjs';

export async function runTimeSettingsTests(report=()=>{}) {
  const results=[],limits=[1500,2000,3000,5000],fixture=comboFixture();
  const data={...fixture,pools:{...fixture.pools,changed:fixture.pools.fast.slice(0,1)}};
  const assert=(v,m='assertion failed')=>{if(!v)throw new Error(m);};
  const equal=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),`${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  async function test(name,fn){try{await fn();results.push({name,pass:true});}catch(e){results.push({name,pass:false,error:e.message});}report(results.at(-1));}
  await test('P7-2: 初期3秒・1.5/2/3/5秒維持・旧10/15秒と不正値を3秒へ正規化',()=>{
    equal(DEFAULT_SETTINGS.limitMs,3000);equal(normalizeSettings().limitMs,3000);
    for(const limitMs of limits)equal(normalizeSettings({limitMs}).limitMs,limitMs);
    for(const limitMs of [10000,15000,0,-1000,999,4000,'1000',null,NaN,Infinity,{},true])equal(normalizeSettings({limitMs}).limitMs,3000);
    equal(normalizeSettings(null).limitMs,3000);equal(normalizeSettings({limitMs:1000}).limitMs,1500);
  });
  await test('P7-2: 即時保存・再初期化復元・他設定保持・保存失敗でもメモリで使用',()=>{
    const disk=memoryStorage();disk.setItem(SETTINGS_KEY,JSON.stringify({count:20,limitMs:15000,incorrectMs:2000,order:'review'}));
    const settings=createSettings(()=>disk);equal(settings.value.limitMs,3000);
    for(const limitMs of limits){settings.save({...settings.value,limitMs});equal(JSON.parse(disk.getItem(SETTINGS_KEY)),{count:20,limitMs,incorrectMs:2000,order:'review'});equal(createSettings(()=>disk).value,settings.value);}
    const blocked=createSettings(()=>({getItem:()=>null,setItem:()=>{throw new Error('blocked');}}));
    blocked.save({...blocked.value,limitMs:1500});equal(blocked.value.limitMs,1500);assert(blocked.warning);
  });
  await test('P7-2: 全6モード×4制限時間で20問・期限自動正解・平均時間・セッション設定固定',()=>{
    for(const limitMs of limits)for(const mode of ['fast','charged','calc','combo','mixed','changed']) {
      const config={...DEFAULT_SETTINGS,limitMs},session=new QuizSession(generateQuestions(data.pools,mode),config);config.limitMs=50000;
      equal(session.questions.length,20);equal(session.config.limitMs,limitMs);
      if(mode==='mixed')equal(['fast','charged','calc','combo'].map(type=>session.questions.filter(q=>q.questionType===type).length),[5,5,5,5]);
      for(let i=0;i<20;i++){const start=i*20000;session.arm(start);equal(session.remaining(start+limitMs/2),limitMs/2);
        assert(session.setInput(String(session.current.answer),start+limitMs-1));session.tick(start+limitMs);equal(session.feedback.outcome,'correct');equal(session.feedback.responseTimeMs,limitMs);
        assert(!session.setInput('999',start+limitMs+1));assert(!session.submit('999',start+limitMs+1));equal(session.answers.length,i+1);equal(session.feedbackUntil,start+limitMs+500);session.tick(session.feedbackUntil);}
      equal(session.state,'RESULT');equal(session.results().correct,20);equal(session.results().averageMs,limitMs);
    }
  });
  await test('P7-2: 各期限の手動/自動正誤・未入力・期限後拒否・表示時間独立・履歴保持',()=>{
    for(const limitMs of limits)for(const outcome of ['manual','correct','incorrect','timeout']) {
      const q=data.pools.fast[0],s=new QuizSession([q],{limitMs,incorrectMs:2000});s.arm(0);
      if(outcome==='manual'){assert(s.submit(String(q.answer),limitMs-1));equal(s.feedback.responseTimeMs,limitMs-1);}
      else {if(outcome!=='timeout')s.setInput(outcome==='correct'?String(q.answer):'999',limitMs-1);s.tick(limitMs);equal(s.feedback.outcome,outcome);equal(s.feedback.responseTimeMs,limitMs);}
      assert(!s.setInput('999',limitMs+1));assert(!s.submit('1',limitMs+1));equal(s.answers.length,1);
      equal(s.feedbackUntil,(outcome==='manual'?limitMs-1:limitMs)+(['correct','manual'].includes(outcome)?500:2000));
    }
    const disk=memoryStorage(),h=createHistory(data,()=>disk),session=finishSession(data,'fast',[data.pools.fast[0].questionId],h);h.completeSession('fast',session);
    const prior=disk.getItem(HISTORY_KEY),settings=createSettings(()=>disk);
    for(const limitMs of limits)settings.save({...settings.value,limitMs});equal(disk.getItem(HISTORY_KEY),prior);
    const next=createHistory(data,()=>disk);equal(next.summary().attempts,20);equal(next.reviewCandidates('fast'),h.reviewCandidates('fast'));
    next.record({questionId:data.pools.fast[0].questionId,questionType:'fast',outcome:'correct',responseTimeMs:1000});equal(next.summary().attempts,21);equal(next.resetReason,'');
  });
  return results;
}
