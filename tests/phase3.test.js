import { prepareData } from '../app/js/data.js';
import { createAuth, AUTH_KEY } from '../app/js/auth.js';
import { mountApp } from '../app/js/app.js';
import { runLogicTests } from './phase3.logic.mjs';
import { runProductionTests } from './phase4.logic.mjs';
import { loadData } from '../app/js/data.js';
import {runLearningTests,memoryStorage as learningMemory,migrationFixture,changedFixture} from './phase5.logic.mjs';
import {createHistory,HISTORY_KEY} from '../app/js/storage.js';
import {SETTINGS_KEY} from '../app/js/settings.js';
import {runSelectionTests,selectionData,finishSession} from './selection.logic.mjs';
import {runSeasonTests} from './phase6.logic.mjs';
import {runComboTests,comboFixture} from './combo.logic.mjs';
import {runTimeSettingsTests} from './time-settings.logic.mjs';
const fixture = await (await fetch('/__tests__/fixtures/phase3-demo-moves.json')).json();
const data = prepareData(fixture), results = [];
const fixedFastData={...data,pools:{...data.pools,fast:[data.pools.fast.find(q=>q.answer===9)]}};
const assert = (condition, message = 'Assertion failed') => { if (!condition) throw new Error(message); };
const equal = (actual, expected) => assert(JSON.stringify(actual) === JSON.stringify(expected), `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
function memoryStorage() { const map = new Map(); return { getItem: key => map.get(key) || null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) }; }
function report(result) {
  results.push(result); const item = document.createElement('li'); item.className = result.pass ? 'pass' : 'fail';
  item.textContent = `${result.pass ? 'PASS' : 'FAIL'} ${result.name}${result.error ? ': ' + result.error : ''}`;
  document.getElementById('results').append(item);
}
async function test(name, fn) { try { await fn(); report({name,pass:true}); } catch(error) { report({name,pass:false,error:error.message}); } }
await runLogicTests(fixture, report);
await runLearningTests(report);
await runSelectionTests(report);
const bundle = {};
for (const name of ['moves.json','moves_previous.json','changed_moves.json','release.json']) bundle[name] = await (await fetch('/data/' + name)).text();
await runProductionTests(bundle, bytes => crypto.subtle.digest('SHA-256', bytes), report);
await runSeasonTests(bundle,report);
await runComboTests(bundle,report);
await runTimeSettingsTests(report);
const productionData = await loadData();
const html = (await (await fetch('/index.html')).text()).replace(/<script type="module"[^>]*><\/script>/g,'');
async function makeUI(width=360,height=640,nativeStorage=false,testData=data,loader=undefined,base='/',learningOverride=null) {
  const iframe=document.createElement('iframe'); iframe.width=width; iframe.height=height;
  iframe.srcdoc=html.replace('<head>',`<head><base href="${base}">`);
  const loaded=new Promise(resolve => iframe.onload=resolve); document.getElementById('fixtures').append(iframe); await loaded;
  const d=iframe.contentDocument, storage=nativeStorage ? iframe.contentWindow.sessionStorage : memoryStorage(), learningStorage=learningOverride || memoryStorage(); let time=0, queued=null;
  const app=await mountApp(d,{data:testData,loadData:loader,localStorage:()=>learningStorage,auth:createAuth(() => storage),now:()=>time,frame:fn=>fn(),random:()=>0,
    ticker:{schedule:fn=>(queued=fn,1),cancel:()=>{queued=null;}}});
  const byId=id=>d.getElementById(id);
  const key=key=>d.dispatchEvent(new iframe.contentWindow.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  const step=delta=>{time+=delta; const next=queued; queued=null; next?.();};
  const elapse=delta=>{time+=delta;};
  const hidden=value=>{Object.defineProperty(d,'hidden',{configurable:true,value}); d.dispatchEvent(new iframe.contentWindow.Event('visibilitychange'));};
  const login=password=>{byId('password').value=password; byId('login-form').dispatchEvent(new iframe.contentWindow.Event('submit',{bubbles:true,cancelable:true}));};
  return {iframe,d,app,storage,learningStorage,byId,key,step,elapse,hidden,login};
}

await test('UI: ログイン拒否/成功・キーボード/C/削除・クリック連打・終了・ログアウト', async () => {
  const ui=await makeUI(360,640,false,fixedFastData); ui.login('pikachu'); assert(!ui.byId('login-view').hidden);
  ui.login('PIKACHU'); assert(!ui.byId('home-view').hidden); equal(ui.byId('password').value,'');
  ui.d.querySelector('[data-mode="fast"]').click();
  ui.key('1'); ui.key('2'); ui.key('Backspace'); equal(ui.byId('answer').textContent,'1'); ui.key('C'); equal(ui.byId('answer').textContent,'—');
  ui.key('0'); ui.key('0'); ui.key('9'); ui.key('8'); equal(ui.byId('answer').textContent,'009');
  ui.key('Enter'); assert(ui.byId('feedback').textContent.includes('正解'));
  for(let i=0;i<10;i++) ui.byId('submit-answer').click(); equal(ui.byId('progress').textContent,'1 / 20');
  ui.step(500); equal(ui.byId('progress').textContent,'2 / 20');
  ui.byId('quit').click(); assert(!ui.byId('home-view').hidden); ui.step(10000); assert(!ui.byId('home-view').hidden);
  ui.d.querySelector('[data-mode="calc"]').click(); ui.byId('logout').click(); assert(!ui.byId('login-view').hidden); equal(ui.storage.getItem(AUTH_KEY),null);
  ui.app.dispose(); ui.iframe.remove();
});
await test('UI: 20問の時間切れから結果・再挑戦、入力フォーカスではショートカット無効', async () => {
  const ui=await makeUI(); ui.login('PIKACHU'); ui.d.querySelector('[data-mode="mixed"]').click();
  for(let i=0;i<20;i++){ui.step(3000); assert(ui.byId('feedback').textContent.includes('時間切れ')); ui.step(3000);}
  assert(!ui.byId('result-view').hidden); equal(ui.byId('result-correct').textContent,'0 / 20'); equal(ui.byId('result-timeout').textContent,'20問');
  ui.byId('retry').click(); equal(ui.byId('progress').textContent,'1 / 20');
  const field=ui.d.createElement('input'); ui.d.body.append(field);
  field.dispatchEvent(new ui.iframe.contentWindow.KeyboardEvent('keydown',{key:'7',bubbles:true,cancelable:true})); equal(ui.byId('answer').textContent,'—');
  ui.app.dispose(); ui.iframe.remove();
});
await test('UI: 実sessionStorageでログイン状態を再初期化後も保持、ログアウトで削除', async () => {
  const previous=sessionStorage.getItem(AUTH_KEY); let ui, remounted;
  try {
    sessionStorage.removeItem(AUTH_KEY); ui=await makeUI(360,640,true); ui.login('PIKACHU');
    equal(sessionStorage.getItem(AUTH_KEY),'1'); ui.app.dispose();
    remounted=await mountApp(ui.d,{data,localStorage:()=>ui.learningStorage}); assert(!ui.byId('home-view').hidden);
    ui.byId('logout').click(); equal(sessionStorage.getItem(AUTH_KEY),null); assert(!ui.byId('login-view').hidden);
  } finally {
    remounted?.dispose(); ui?.app.dispose(); ui?.iframe.remove();
    if(previous === null) sessionStorage.removeItem(AUTH_KEY); else sessionStorage.setItem(AUTH_KEY,previous);
  }
});
await test('UI: 360×640 / 390×844で横スクロールなし、テンキー44px、正誤で位置不変', async () => {
  for(const [width,height] of [[360,640],[390,844],[1280,800]]) {
    const ui=await makeUI(width,height); ui.login('PIKACHU'); ui.d.querySelector('[data-mode="fast"]').click();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const rect=ui.byId('keypad').getBoundingClientRect(), key=ui.d.querySelector('[data-key="7"]').getBoundingClientRect();
    assert(key.height>=44 && key.width>=44,'tap size');
    assert(ui.d.documentElement.scrollWidth<=width,'horizontal overflow');
    assert(ui.d.documentElement.scrollHeight<=height+1,'vertical overflow');
    ui.key('9'); ui.key('Enter'); const after=ui.byId('keypad').getBoundingClientRect(); equal(rect.y,after.y); equal(rect.height,after.height);
    ui.app.dispose(); ui.iframe.remove();
  }
});

await test('P4/6 UI: 正式データ全利用可能モード・各20問正解・本番表示・360×640', async () => {
  const ui = await makeUI(360,640,false,productionData); ui.login('PIKACHU');
  assert(!ui.byId('data-notice').textContent.includes('人工'));
  assert(ui.byId('data-info').textContent.includes(productionData.master.seasonName));
  for (const mode of ['fast','charged','calc','mixed',...(productionData.pools.combo.length?['combo']:[]),...(productionData.pools.changed.length?['changed']:[])]) {
    ui.d.querySelector(`[data-mode="${mode}"]`).click();
    for (let i=0;i<20;i++) {
      const question = Object.values(productionData.pools).flat().find(q => q.displayNameJa === ui.byId('question-name').textContent);
      for (const digit of String(question.answer)) ui.key(digit);
      ui.key('Enter'); assert(ui.byId('feedback').textContent.startsWith('正解'));
      ui.step(500);
    }
    assert(!ui.byId('result-view').hidden); equal(ui.byId('result-correct').textContent,'20 / 20'); ui.byId('home').click();
  }
  ui.d.querySelector('[data-mode="fast"]').click();
  for (const question of [...productionData.pools.fast,...productionData.pools.charged,...productionData.pools.calc]) {
    ui.byId('question-name').textContent = question.displayNameJa;
    assert(ui.d.documentElement.scrollWidth<=360,'production name horizontal overflow');
    assert(ui.d.documentElement.scrollHeight<=641,'production question vertical overflow');
  }
  ui.app.dispose(); ui.iframe.remove();
});
await test('P4 UI: 読込失敗時にエラー表示・全開始ボタン無効・デモへ戻らない', async () => {
  const ui = await makeUI(360,640,false,null,() => loadData({fetcher:async()=>({ok:false})}));
  ui.login('PIKACHU'); assert(!ui.byId('error-view').hidden);
  assert([...ui.d.querySelectorAll('[data-mode]')].every(b=>b.disabled));
  assert(ui.byId('data-error').textContent.includes('出題を停止'));
  assert(!ui.byId('data-notice').textContent.includes('人工'));
  ui.app.dispose(); ui.iframe.remove();
});
await test('P4 UI: Pages相当/gbl-trainer/から本番読込・CSS・出題', async () => {
  const module = await import('/gbl-trainer/js/data.js');
  const ui = await makeUI(390,844,false,null,module.loadData,'/gbl-trainer/');
  ui.login('PIKACHU'); assert(!ui.byId('home-view').hidden);
  ui.d.querySelector('[data-mode="charged"]').click(); assert(!ui.byId('quiz-view').hidden);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  assert(ui.iframe.contentWindow.getComputedStyle(ui.byId('keypad')).display === 'grid','subpath stylesheet');
  equal(ui.byId('progress').textContent,'1 / 20'); ui.app.dispose(); ui.iframe.remove();
});

await test('自動採点UI: 全4モード・回答ボタンなしで20問正解、正答率100%・平均3秒', async () => {
  const ui=await makeUI(); ui.login('PIKACHU');
  for(const mode of ['fast','charged','calc','mixed']) {
    ui.d.querySelector(`[data-mode="${mode}"]`).click();
    for(let i=0;i<20;i++) {
      const question=Object.values(data.pools).flat().find(q=>q.displayNameJa===ui.byId('question-name').textContent);
      for(const digit of String(question.answer)) ui.key(digit);
      equal(ui.byId('feedback').textContent,''); ui.step(3000);
      assert(ui.byId('feedback').textContent.startsWith('正解')); ui.step(500);
    }
    equal(ui.byId('result-correct').textContent,'20 / 20'); equal(ui.byId('result-accuracy').textContent,'100%');
    equal(ui.byId('result-timeout').textContent,'0問'); equal(ui.byId('result-average').textContent,'3.00秒'); ui.byId('home').click();
  }
  ui.app.dispose(); ui.iframe.remove();
});
await test('自動採点UI: 期限直前入力、期限後の追加/削除/C/Enter/連打を拒否、誤答3秒', async () => {
  for(const late of ['8','Backspace','Delete','C','Enter','click']) {
    const ui=await makeUI(360,640,false,fixedFastData); ui.login('PIKACHU'); ui.d.querySelector('[data-mode="fast"]').click();
    ui.elapse(2999); for(const digit of '009') ui.key(digit); equal(ui.byId('feedback').textContent,'');
    ui.elapse(1); if(late==='click') ui.byId('submit-answer').click(); else ui.key(late);
    equal(ui.byId('answer').textContent,'009'); assert(ui.byId('feedback').textContent.startsWith('正解'));
    for(let i=0;i<5;i++) { ui.byId('submit-answer').click(); ui.key('Enter'); }
    equal(ui.byId('progress').textContent,'1 / 20'); ui.step(499); equal(ui.byId('progress').textContent,'1 / 20');
    ui.step(1); equal(ui.byId('progress').textContent,'2 / 20');
    ui.key('8'); ui.step(3000); assert(ui.byId('feedback').textContent.startsWith('不正解'));
    ui.step(2999); equal(ui.byId('progress').textContent,'2 / 20'); ui.step(1); equal(ui.byId('progress').textContent,'3 / 20');
    ui.app.dispose(); ui.iframe.remove();
  }
});
await test('自動採点UI: バックグラウンド復帰時に採点・次問を非表示中に消化しない', async () => {
  const ui=await makeUI(360,640,false,fixedFastData); ui.login('PIKACHU'); ui.d.querySelector('[data-mode="fast"]').click(); ui.key('9');
  ui.hidden(true); ui.elapse(10000); ui.hidden(false); assert(ui.byId('feedback').textContent.startsWith('正解'));
  equal(ui.byId('progress').textContent,'1 / 20'); ui.hidden(true); ui.step(100000); equal(ui.byId('progress').textContent,'1 / 20');
  ui.hidden(false); equal(ui.byId('progress').textContent,'2 / 20'); equal(ui.byId('answer').textContent,'—');
  ui.step(2999); equal(ui.byId('feedback').textContent,''); ui.step(1); assert(ui.byId('feedback').textContent.startsWith('時間切れ'));
  ui.app.dispose(); ui.iframe.remove();
});

await test('P5 UI: 実localStorageで自動採点を1回保存・再初期化後保持・設定復元',async()=>{
  const disk=window.localStorage, prior=Object.fromEntries([HISTORY_KEY,SETTINGS_KEY].map(k=>[k,disk.getItem(k)])); let ui,remounted;
  try {
    disk.removeItem(HISTORY_KEY); disk.setItem(SETTINGS_KEY,JSON.stringify({count:10,limitMs:5000,incorrectMs:2000}));
    ui=await makeUI(360,640,false,fixedFastData,undefined,'/',disk); ui.login('PIKACHU');
    assert(ui.byId('session-settings').textContent.includes('20問固定')); ui.d.querySelector('[data-mode="fast"]').click();
    equal(ui.byId('progress').textContent,'1 / 20'); ui.key('9'); ui.step(4999); equal(ui.byId('feedback').textContent,''); ui.step(1);
    ui.key('Enter'); ui.byId('submit-answer').click();
    const saved=JSON.parse(disk.getItem(HISTORY_KEY)); equal(Object.values(saved.questions)[0].attempts,1); equal(Object.values(saved.questions)[0].totalResponseTimeMs,5000);
    ui.app.dispose(); remounted=await mountApp(ui.d,{data,localStorage:()=>disk,auth:createAuth(()=>ui.storage)});
    assert(ui.byId('history-summary').textContent.includes('1回答')); assert(ui.byId('session-settings').textContent.includes('5秒'));
  } finally {remounted?.dispose();ui?.app.dispose();ui?.iframe.remove();for(const k of Object.keys(prior)) if(prior[k]===null) disk.removeItem(k);else disk.setItem(k,prior[k]);}
});
await test('P5 UI: シーズン/世代変更で履歴リセット表示・ユーザー設定維持',async()=>{
  const disk=learningMemory(); disk.setItem(SETTINGS_KEY,JSON.stringify({count:10,limitMs:5000,incorrectMs:2000}));
  createHistory(data,()=>disk).record({questionId:data.pools.fast[0].questionId,questionType:'fast',outcome:'correct',responseTimeMs:100});
  const master=JSON.parse(JSON.stringify(data.master)); master.seasonId='P5_NEW_SEASON';master.historyEpoch=2;
  const ui=await makeUI(360,640,false,prepareData(master),undefined,'/',disk);ui.login('PIKACHU');
  assert(ui.byId('history-summary').textContent.includes('0回答')); assert(ui.byId('history-reset').textContent.includes('初期化'));
  assert(ui.byId('session-settings').textContent.includes('20問固定')); ui.app.dispose();ui.iframe.remove();
});
await test('P5 UI: 変更技は通常と同じIDの履歴、空なら開始不可と理由',async()=>{
  let ui=await makeUI();ui.login('PIKACHU');assert(ui.d.querySelector('[data-mode="changed"]').disabled);assert(ui.byId('changed-reason').textContent.includes('変更技はありません'));ui.app.dispose();ui.iframe.remove();
  const updated=await changedFixture();
  ui=await makeUI(360,640,false,updated);ui.login('PIKACHU');assert(!ui.d.querySelector('[data-mode="changed"]').disabled);
  ui.d.querySelector('[data-mode="changed"]').click();ui.key('1');ui.key('0');ui.step(3000);assert(ui.byId('feedback').textContent.startsWith('正解'));
  const saved=JSON.parse(ui.learningStorage.getItem(HISTORY_KEY));equal(saved.questions['fast:P5_F'].attempts,1);
  ui.byId('quit').click();assert(ui.byId('history-summary').textContent.includes('1回答'));ui.app.dispose();ui.iframe.remove();
});

await test('新出題UI: 完了後に誤答5件を保存して再挑戦へ使用、中断では復習履歴を追加しない',async()=>{
  const large=selectionData(),ui=await makeUI(360,640,false,large);let remounted;
  try {
    ui.login('PIKACHU');assert(ui.byId('session-settings').textContent.includes('20問固定'));
    assert(!ui.byId('session-settings').textContent.includes('完全ランダム'));
    ui.d.querySelector('[data-mode="fast"]').click();
    for(let i=0;i<20;i++){
      for(const digit of i<5?'999':'9')ui.key(digit);ui.key('Enter');ui.step(i<5?3000:500);
    }
    let saved=JSON.parse(ui.learningStorage.getItem(HISTORY_KEY));equal(saved.reviewSessions.fast.length,1);
    const wrong=saved.reviewSessions.fast[0].wrongQuestionIds;equal(wrong.length,5);
    ui.byId('retry').click();const seen=[];
    for(let i=0;i<20;i++){
      seen.push(large.pools.fast.find(q=>q.displayNameJa===ui.byId('question-name').textContent).questionId);
      ui.key('9');ui.key('Enter');ui.step(500);
    }
    assert(wrong.every(id=>seen.includes(id)));saved=JSON.parse(ui.learningStorage.getItem(HISTORY_KEY));equal(saved.reviewSessions.fast.length,2);
    equal(Object.values(saved.questions).reduce((sum,row)=>sum+row.attempts,0),40);
    ui.byId('retry').click();ui.step(3000);ui.byId('quit').click();
    saved=JSON.parse(ui.learningStorage.getItem(HISTORY_KEY));equal(saved.reviewSessions.fast.length,2);
    equal(Object.values(saved.questions).reduce((sum,row)=>sum+row.attempts,0),41);
    ui.app.dispose();remounted=await mountApp(ui.d,{data:large,localStorage:()=>ui.learningStorage,auth:createAuth(()=>ui.storage)});
    assert(ui.byId('history-summary').textContent.includes('41回答'));
    equal(createHistory(large,()=>ui.learningStorage).reviewCandidates('fast').length,5);
  } finally {remounted?.dispose();ui.app.dispose();ui.iframe.remove();}
});
await test('新出題UI: 総合の復習が通常技だけでも4種類各5問・モード別履歴を維持',async()=>{
  const large=selectionData(),disk=learningMemory(),h=createHistory(large,()=>disk);
  const old={...large,pools:{...large.pools,fast:large.pools.fast.slice(0,6),charged:large.pools.charged.slice(0,7),calc:large.pools.calc.slice(0,7)}};
  const wrong=old.pools.fast.map(q=>q.questionId);
  h.completeSession('mixed',finishSession(old,'mixed',wrong));
  h.completeSession('changed',finishSession(large,'changed',[large.pools.fast[8].questionId]));
  const ui=await makeUI(360,640,false,large,undefined,'/',disk);
  try {
    ui.login('PIKACHU');ui.d.querySelector('[data-mode="mixed"]').click();const counts={fast:0,charged:0,calc:0,combo:0},seen=[];
    for(let i=0;i<20;i++) {
      const q=['fast','charged','calc','combo'].flatMap(type=>large.pools[type]).find(q=>q.displayNameJa===ui.byId('question-name').textContent);
      counts[q.questionType]++;seen.push(q.questionId);for(const digit of String(q.answer))ui.key(digit);ui.key('Enter');ui.step(500);
    }
    equal(Object.values(counts).sort(),[5,5,5,5]);assert(new Set(seen.filter(id=>wrong.includes(id))).size>=5);
    const saved=JSON.parse(disk.getItem(HISTORY_KEY));equal(saved.reviewSessions.mixed.length,2);equal(saved.reviewSessions.changed.length,1);equal(saved.reviewSessions.fast.length,0);
  } finally {ui.app.dispose();ui.iframe.remove();}
});

await test('技カウントUI: 2段表示・数値非表示・誤答/時間切れの式・正解で式なし・表示残留なし',async()=>{
  const local=comboFixture(),ui=await makeUI(360,640,false,local);
  try {
    ui.login('PIKACHU');ui.d.querySelector('[data-mode="combo"]').click();
    const q=local.pools.combo.find(q=>q.displayNameJa===ui.byId('question-name').textContent);
    assert(!ui.byId('combo-question').hidden && ui.byId('question-name').hidden);
    equal(ui.byId('combo-charged-name').textContent,q.chargedNameJa);equal(ui.byId('combo-fast-name').textContent,q.fastNameJa);
    assert(!ui.d.querySelector('.question').textContent.includes('÷'));equal(ui.byId('feedback').textContent,'');
    const rect=ui.byId('keypad').getBoundingClientRect();ui.key('9');ui.step(3000);
    assert(ui.byId('feedback').textContent.includes('不正解'));assert(ui.byId('feedback').textContent.includes(`${q.energyCost} ÷ ${q.energyGain}`));equal(ui.byId('keypad').getBoundingClientRect().y,rect.y);
    ui.step(3000);ui.step(3000);assert(ui.byId('feedback').textContent.includes('時間切れ'));assert(ui.byId('feedback').querySelector('small'));
    ui.step(3000);const next=local.pools.combo.find(q=>q.displayNameJa===ui.byId('question-name').textContent);
    for(const digit of String(next.answer))ui.key(digit);ui.key('Enter');assert(ui.byId('feedback').textContent.startsWith('正解'));assert(!ui.byId('feedback').querySelector('small'));
    ui.byId('quit').click();ui.d.querySelector('[data-mode="fast"]').click();assert(ui.byId('combo-question').hidden);equal(ui.byId('combo-fast-name').textContent,'');
  } finally {ui.app.dispose();ui.iframe.remove();}
});
await test('技カウントUI: 長い技名・特殊版・全213問が360×640で収まりテンキー位置固定、旧版は開始不可',async()=>{
  const ui=await makeUI(360,640,false,productionData);
  try {
    ui.login('PIKACHU');ui.d.querySelector('[data-mode="combo"]').click();const rect=ui.byId('keypad').getBoundingClientRect();
    for(const q of productionData.pools.combo) {
      ui.byId('combo-charged-name').textContent=q.chargedNameJa;ui.byId('combo-fast-name').textContent=q.fastNameJa;
      assert(ui.d.documentElement.scrollWidth<=360,`横あふれ ${q.displayNameJa}`);assert(ui.d.documentElement.scrollHeight<=641,`縦あふれ ${q.displayNameJa}`);
      equal(ui.byId('keypad').getBoundingClientRect().y,rect.y);
    }
    for(const button of ui.d.querySelectorAll('#keypad button'))assert(button.getBoundingClientRect().height>=44);
  } finally {ui.app.dispose();ui.iframe.remove();}
  const old=JSON.parse(JSON.stringify(fixture));delete old.rankingEntries;
  const legacy=await makeUI(360,640,false,prepareData(old));
  try {legacy.login('PIKACHU');assert(legacy.d.querySelector('[data-mode="combo"]').disabled);assert(legacy.byId('combo-reason').textContent);legacy.d.querySelector('[data-mode="mixed"]').click();equal(legacy.byId('progress').textContent,'1 / 20');}
  finally {legacy.app.dispose();legacy.iframe.remove();}
});

await test('制限時間UI: 保存値の初期選択・即時保存/表示・復元・他設定と既存履歴を保持',async()=>{
  for(const savedLimit of [1000,1500,2000,3000,5000,10000,15000]) {
    const disk=learningMemory();disk.setItem(SETTINGS_KEY,JSON.stringify({count:20,limitMs:savedLimit,incorrectMs:2000,order:'review'}));
    const h=createHistory(data,()=>disk);h.completeSession('fast',finishSession(data,'fast',[data.pools.fast[0].questionId],h));const prior=disk.getItem(HISTORY_KEY);
    let ui=await makeUI(360,640,false,data,undefined,'/',disk);
    try {
      ui.login('PIKACHU');equal(Number(ui.d.querySelector('[name="limitMs"]:checked').value),savedLimit===1000?1500:savedLimit<=5000?savedLimit:3000);
      for(const limitMs of [1500,2000,3000,5000]) {
        ui.d.querySelector(`[name="limitMs"][value="${limitMs}"]`).click();
        equal(Number(ui.d.querySelector('[name="limitMs"]:checked').value),limitMs);
        equal(JSON.parse(disk.getItem(SETTINGS_KEY)),{count:20,limitMs,incorrectMs:2000,order:'review'});
        assert(ui.byId('session-settings').textContent.includes(`1問${limitMs/1000}秒`));equal(disk.getItem(HISTORY_KEY),prior);
      }
      ui.app.dispose();ui.iframe.remove();ui=await makeUI(360,640,false,data,undefined,'/',disk);ui.login('PIKACHU');
      equal(ui.d.querySelector('[name="limitMs"]:checked').value,'5000');equal(disk.getItem(HISTORY_KEY),prior);
    } finally {ui.app.dispose();ui.iframe.remove();}
  }
});
await test('制限時間UI: 全6モード×1.5/2/3/5秒で20問自動正解・バー/平均・再挑戦・クイズ中変更拒否',async()=>{
  const disk=learningMemory(),ui=await makeUI(360,640,false,productionData,undefined,'/',disk);
  try {
    ui.login('PIKACHU');
    for(const limitMs of [1500,2000,3000,5000]) {
      ui.d.querySelector(`[name="limitMs"][value="${limitMs}"]`).click();
      for(const mode of ['fast','charged','calc','combo','mixed','changed']) {
        ui.d.querySelector(`[data-mode="${mode}"]`).click();assert(ui.byId('home-view').hidden);equal(ui.byId('remaining').textContent,`残り${(limitMs/1000).toFixed(1)}秒`);
        assert([...ui.d.querySelectorAll('[name="limitMs"]')].every(el=>el.disabled));
        const forbidden=ui.d.querySelector(`[name="limitMs"][value="${limitMs===1500?5000:1500}"]`);forbidden.checked=true;forbidden.dispatchEvent(new ui.iframe.contentWindow.Event('change',{bubbles:true}));
        equal(JSON.parse(disk.getItem(SETTINGS_KEY)).limitMs,limitMs);
        for(let i=0;i<20;i++) {
          const q=Object.values(productionData.pools).flat().find(q=>q.displayNameJa===ui.byId('question-name').textContent);
          for(const digit of String(q.answer))ui.key(digit);
          ui.step(limitMs/2);equal(ui.byId('time-bar').style.transform,'scaleX(0.5)');
          ui.step(limitMs/2);assert(ui.byId('feedback').textContent.startsWith('正解'));ui.step(500);
        }
        equal(ui.byId('result-correct').textContent,'20 / 20');equal(ui.byId('result-average').textContent,`${(limitMs/1000).toFixed(2)}秒`);
        ui.byId('retry').click();equal(ui.byId('remaining').textContent,`残り${(limitMs/1000).toFixed(1)}秒`);ui.byId('quit').click();
      }
    }
    const saved=JSON.parse(disk.getItem(HISTORY_KEY));equal(Object.values(saved.questions).reduce((n,row)=>n+row.attempts,0),480);
  } finally {ui.app.dispose();ui.iframe.remove();}
});
await test('制限時間UI: 320/390/1280幅で横一列・44px・選択識別・保存拒否でも選択値で出題',async()=>{
  for(const width of [320,390,1280]) {
    const ui=await makeUI(width,900);try{ui.login('PIKACHU');const labels=[...ui.d.querySelectorAll('.time-options span')],rects=labels.map(el=>el.getBoundingClientRect());
      equal(labels.length,4);assert(rects.every(r=>r.height>=44&&r.width>=44&&r.y===rects[0].y));assert(ui.d.documentElement.scrollWidth<=width);
      const selected=ui.d.querySelector('[name="limitMs"]:checked');equal(selected.value,'3000');
      const style=ui.iframe.contentWindow.getComputedStyle(selected.nextElementSibling);const other=ui.iframe.contentWindow.getComputedStyle(labels[0]);assert(style.backgroundColor!==other.backgroundColor);
      assert(ui.iframe.contentWindow.getComputedStyle(selected.nextElementSibling,'::before').visibility==='visible');
    }finally{ui.app.dispose();ui.iframe.remove();}
  }
  const blocked={getItem:()=>null,setItem:()=>{throw new Error('blocked');}},ui=await makeUI(360,640,false,data,undefined,'/',blocked);
  try{ui.login('PIKACHU');ui.d.querySelector('[name="limitMs"][value="1500"]').click();assert(ui.byId('storage-warning').textContent.includes('設定を保存できません'));
    assert(ui.byId('session-settings').textContent.includes('1問1.5秒'));ui.d.querySelector('[data-mode="fast"]').click();ui.step(1500);assert(ui.byId('feedback').textContent.includes('時間切れ'));
  }finally{ui.app.dispose();ui.iframe.remove();}
});

const failures=results.filter(r=>!r.pass);
document.getElementById('summary').textContent=`${results.length-failures.length} / ${results.length} 成功 · ${failures.length} 失敗`;
document.title=`Phase 3・4 テスト ${failures.length ? 'FAIL' : 'PASS'} (${results.length})`;
