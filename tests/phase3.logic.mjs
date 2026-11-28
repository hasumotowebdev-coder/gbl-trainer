import { prepareData } from '../app/js/data.js';
import { generateQuestions, QuizSession } from '../app/js/quiz.js';
import { createTicker } from '../app/js/timer.js';
import { createAuth, AUTH_KEY } from '../app/js/auth.js';

export async function runLogicTests(fixture, onResult = () => {}) {
const data = prepareData(fixture), results = [];
const clone = value => JSON.parse(JSON.stringify(value));
const assert = (condition, message = 'Assertion failed') => { if (!condition) throw new Error(message); };
const equal = (actual, expected) => assert(JSON.stringify(actual) === JSON.stringify(expected), `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
const throws = fn => { let caught = false; try { fn(); } catch { caught = true; } assert(caught, 'Expected rejection'); };
async function test(name, fn) {
  try { await fn(); results.push({ name, pass: true }); }
  catch (error) { results.push({ name, pass: false, error: error.message }); }
  onResult(results[results.length-1]);
}
function memoryStorage() { const map = new Map(); return { getItem: key => map.get(key) || null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) }; }

await test('T-20: 全11技IDを保持、Weather Ball 4種は1問、特殊版だけ識別', () => {
  equal(data.pools.fast.length, 4); equal(data.pools.charged.length, 4); equal(data.pools.calc.length, 16);
  equal([...data.pools.fast, ...data.pools.charged].flatMap(g => g.memberMoveIds).length, 11);
  const weather = data.pools.charged.find(g => g.displayNameJa === 'ウェザーボール'); equal(weather.memberMoveIds.length, 4);
  assert(data.pools.fast.some(g => g.displayNameJa === 'サイコカッター' && g.answer === 9));
  assert(data.pools.fast.some(g => g.displayNameJa === 'サイコカッター（ギルガルド）' && g.answer === 6));
});
await test('T-20: 未識別の同名異値、ID重複、欠損名、0、不正グループを拒否', () => {
  const a = clone(fixture); delete a.fastMoves[1].variantLabelJa; throws(() => prepareData(a));
  const b = clone(fixture); b.fastMoves.push(b.fastMoves[0]); throws(() => prepareData(b));
  const c = clone(fixture); c.fastMoves[0].nameJa = ''; throws(() => prepareData(c));
  const d = clone(fixture); d.fastMoves[0].energyGain = 0; throws(() => prepareData(d));
  const e = clone(fixture); e.questionGroups[0].answer++; throws(() => prepareData(e));
  const f = clone(fixture); f.questionGroups[0].memberMoveIds = ['BAD']; throws(() => prepareData(f));
});
await test('T-03: 切り上げ35/9=4・40/8=5・45/13=4、数値ペア一意', () => {
  for (const [cost, gain, answer] of [[35,9,4],[40,8,5],[45,13,4]]) equal(data.pools.calc.find(q => q.questionId === `calc:${cost}:${gain}`).answer, answer);
  equal(new Set(data.pools.calc.map(q => q.questionId)).size, 16);
});
await test('T-04: 10/20/50問で種別差最大1、20問の余り配分が固定されない', () => {
  const signatures = new Set();
  for (const n of [10,20,50]) for (let seed = 1; seed <= 100; seed++) {
    let x = seed; const random = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
    // Warm up small consecutive seeds before using them for the first shuffle.
    for (let i=0; i<16; i++) random();
    const qs = generateQuestions(data.pools, 'mixed', n, random); equal(qs.length,n);
    const counts = ['fast','charged','calc'].map(type => qs.filter(q => q.questionType === type).length);
    assert(Math.max(...counts)-Math.min(...counts) <= 1);
    if (n === 20) signatures.add(JSON.stringify(counts));
  }
  equal(signatures.size,3);
});
await test('T-02/07: 整数一致、先頭0、空入力拒否、連打でも1回だけ採点', () => {
  const q = { questionId:'fast:test',questionType:'fast', answer:9 };
  const session = new QuizSession([q]); session.arm(100);
  assert(!session.submit('',110)); assert(!session.submit('9.0',110)); assert(!session.submit('9999',110));
  assert(session.submit('009',120)); assert(!session.submit('9',121)); equal(session.answers.length,1); equal(session.feedback.outcome,'correct');
});
await test('T-08: 期限直前は正解、期限一致と超過は時間切れ、空入力も時間切れ', () => {
  for (const [time,outcome] of [[2999,'correct'],[3000,'timeout'],[4000,'timeout']]) {
    const s=new QuizSession([{answer:9}]); s.arm(0); s.submit('9',time); equal(s.feedback.outcome,outcome);
  }
  const s=new QuizSession([{answer:9}]); s.arm(0); s.tick(3000); equal(s.feedback.outcome,'timeout'); equal(s.feedback.responseTimeMs,3000);
});
await test('T-08: 正解500ms・不正解/時間切れ3000ms、最終問から結果', () => {
  for (const [input, time, delay] of [['9',100,500],['8',100,3000],['',3000,3000]]) {
    const s=new QuizSession([{answer:9}]); s.arm(0); s.submit(input,time);
    s.tick(time+delay-1); equal(s.state,'FEEDBACK'); s.tick(time+delay); equal(s.state,'RESULT');
  }
});
await test('T-09: 隠れた状態で未表示問題を連続消化しない・復帰後に次問計時', () => {
  const s=new QuizSession([{answer:9},{answer:9}]); s.arm(0);
  s.tick(10000,false); equal(s.answers.length,1); equal(s.index,0);
  s.tick(100000,false); equal(s.index,0); s.tick(100000,true); equal(s.index,1); equal(s.deadline,null);
  s.arm(100001); equal(s.deadline,103001);
});
await test('T-09: 終了後の古いタイマーコールバックを無効化', () => {
  let callback, fired=0; const t=createTicker(() => fired++, {schedule:fn => (callback=fn,1),cancel:()=>{}});
  t.start(); const stale=callback; t.stop(); stale(); equal(fired,0);
  t.start(); callback(); equal(fired,1); t.stop();
  const s=new QuizSession([{answer:9}]); s.arm(0); s.stop(); s.tick(99999); equal(s.answers.length,0);
});
await test('T-01: 大小文字違いを拒否・セッション保持・ログアウト削除・保存不能', () => {
  const storage=memoryStorage(), auth=createAuth(() => storage);
  assert(!auth.login('pikachu')); assert(!auth.login(' PIKACHU')); assert(auth.login('PIKACHU'));
  assert(createAuth(() => storage).loggedIn); auth.logout(); assert(!auth.loggedIn); equal(storage.getItem(AUTH_KEY),null);
  const blocked=createAuth(() => {throw new Error('denied');}); assert(blocked.login('PIKACHU')); assert(blocked.warning); blocked.logout(); assert(!blocked.loggedIn);
});
await test('T-02: 結果集計・時間切れは不正解分母と平均3秒に含む', () => {
  const s=new QuizSession([{answer:9},{answer:9},{answer:9}]);
  for (const [input, elapsed] of [['9',100],['8',200],['',3000]]) {
    const start=s.index*10000; s.arm(start); s.submit(input,start+elapsed); s.tick(s.feedbackUntil);
  }
  const r=s.results(); equal(r.count,3); equal(r.correct,1); equal(r.incorrect,2); equal(r.timeout,1); equal(r.averageMs,1100);
});


return results;
}
