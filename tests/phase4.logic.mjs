import { loadData, prepareProduction, prepareData } from '../app/js/data.js';
import { generateQuestions, QuizSession } from '../app/js/quiz.js';

const assert = (value, message = 'assertion failed') => { if (!value) throw new Error(message); };
const clone = value => JSON.parse(JSON.stringify(value));
export async function runProductionTests(bundle, digest, onResult = () => {}) {
  const results = [];
  async function test(name, run) {
    try { await run(); results.push({ name, pass: true }); }
    catch (error) { results.push({ name, pass: false, error: error.message }); }
    onResult(results[results.length - 1]);
  }
  const master = JSON.parse(bundle['moves.json']);
  const release = JSON.parse(bundle['release.json']);
  const changed = JSON.parse(bundle['changed_moves.json']);
  const data = prepareProduction(master, release, null, changed);
  const fetcherFor = (files, calls = []) => async (url, options) => {
    calls.push({ url: url.href, cache: options.cache });
    const name = url.pathname.split('/').pop(), content = files[name];
    return { ok: content !== undefined, json: async () => JSON.parse(content),
      arrayBuffer: async () => new TextEncoder().encode(content).buffer };
  };
  await test('P4: 144技ID・41/100/117問・全258問・問題ID一意', () => {
    assert(master.fastMoves.length === 41 && master.chargedMoves.length === 103);
    assert(data.pools.fast.length === 41 && data.pools.charged.length === 100 && data.pools.calc.length === 117);
    const questions = Object.values(data.pools).flat();
    assert(questions.length === 258 && new Set(questions.map(q => q.questionId)).size === 258);
    assert(data.pools.calc.every(q => { const [, cost, gain] = q.questionId.split(':').map(Number); return q.answer === Math.ceil(cost / gain); }));
  });
  await test('P4: サイコカッター9・特殊版6・Weather Ball 4 IDを1問', () => {
    assert(data.pools.fast.find(q => q.memberMoveIds.includes('PSYCHO_CUT')).displayNameJa === 'サイコカッター');
    const special = data.pools.fast.find(q => q.memberMoveIds.includes('AEGISLASH_CHARGE_PSYCHO_CUT'));
    assert(special.answer === 6 && special.displayNameJa === 'サイコカッター（ギルガルド）');
    const weather = data.pools.charged.filter(q => q.memberMoveIds.some(id => id.startsWith('WEATHER_BALL_')));
    assert(weather.length === 1 && weather[0].memberMoveIds.length === 4 && weather[0].displayNameJa === 'ウェザーボール');
  });
  await test('P4: 正式データ4モードで20問生成・全問正解で結果', () => {
    for (const mode of ['fast','charged','calc','mixed']) {
      const session = new QuizSession(generateQuestions(data.pools, mode, 20));
      for (let i = 0; i < 20; i++) { session.arm(i * 1000); session.submit(String(session.current.answer), i * 1000 + 1); session.tick(i * 1000 + 501, true); }
      assert(session.state === 'RESULT' && session.results().correct === 20);
    }
  });
  await test('P4: 本番読込・no-store・ファイルハッシュ照合・相対URL', async () => {
    const calls = [];
    const actual = await loadData({ fetcher: fetcherFor(bundle, calls), digest });
    assert(actual.pools.fast.length === 41 && calls.length === 4 && calls.every(c => c.cache === 'no-store'));
    assert(calls.every(c => c.url.includes('/app/data/')));
  });
  await test('P4: 欠損・破損・版不一致・人工データを拒否しフォールバックなし', async () => {
    for (const name of ['release.json','moves.json','moves_previous.json','changed_moves.json']) {
      for (const kind of ['missing','corrupt']) {
        const files = { ...bundle }, calls = [];
        if (kind === 'missing') delete files[name]; else files[name] += 'broken';
        let rejected = false;
        try { await loadData({ fetcher: fetcherFor(files, calls), digest }); } catch { rejected = true; }
        assert(rejected && calls.every(c => !c.url.includes('demo')));
      }
    }
    for (const mutate of [m => m.dataKind = 'synthetic', m => m.seasonId = 'wrong', m => m.dataVersion = 2,
      m => m.fastMoves[0].energyGain = 0, m => m.fastMoves[0].nameJa = '', m => m.sources[1].revision = 'a'.repeat(40)]) {
      const m = clone(master); mutate(m); let rejected = false;
      try { prepareProduction(m, release, null, changed); } catch { rejected = true; }
      assert(rejected);
    }
  });
  await test('P4: 全問題グループは合成テストと同じ検証規則', () => {
    const broken = clone(master); broken.questionGroups[0].answer++;
    let rejected = false; try { prepareData(broken); } catch { rejected = true; } assert(rejected);
  });
  return results;
}
