import { prepareData } from '../app/js/data.js';
import { createAuth, AUTH_KEY } from '../app/js/auth.js';
import { mountApp } from '../app/js/app.js';
import { runLogicTests } from './phase3.logic.mjs';
const fixture = await (await fetch('/data/demo-moves.json')).json();
const data = prepareData(fixture), results = [];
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
const html = (await (await fetch('/index.html')).text()).replace(/<script type="module"[^>]*><\/script>/g,'');
async function makeUI(width=360,height=640,nativeStorage=false) {
  const iframe=document.createElement('iframe'); iframe.width=width; iframe.height=height;
  iframe.srcdoc=html.replace('<head>','<head><base href="/">');
  const loaded=new Promise(resolve => iframe.onload=resolve); document.getElementById('fixtures').append(iframe); await loaded;
  const d=iframe.contentDocument, storage=nativeStorage ? iframe.contentWindow.sessionStorage : memoryStorage(); let time=0, queued=null;
  const app=await mountApp(d,{data,auth:createAuth(() => storage),now:()=>time,frame:fn=>fn(),random:()=>0,
    ticker:{schedule:fn=>(queued=fn,1),cancel:()=>{queued=null;}}});
  const byId=id=>d.getElementById(id);
  const key=key=>d.dispatchEvent(new iframe.contentWindow.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  const step=delta=>{time+=delta; const next=queued; queued=null; next?.();};
  const login=password=>{byId('password').value=password; byId('login-form').dispatchEvent(new iframe.contentWindow.Event('submit',{bubbles:true,cancelable:true}));};
  return {iframe,d,app,storage,byId,key,step,login};
}

await test('UI: ログイン拒否/成功・キーボード/C/削除・クリック連打・終了・ログアウト', async () => {
  const ui=await makeUI(); ui.login('pikachu'); assert(!ui.byId('login-view').hidden);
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
    remounted=await mountApp(ui.d,{data}); assert(!ui.byId('home-view').hidden);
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

const failures=results.filter(r=>!r.pass);
document.getElementById('summary').textContent=`${results.length-failures.length} / ${results.length} 成功 · ${failures.length} 失敗`;
document.title=`Phase 3 テスト ${failures.length ? 'FAIL' : 'PASS'} (${results.length})`;
