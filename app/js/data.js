const fail = message => { throw new Error(message); };
const text = value => typeof value === 'string' && value.trim().length > 0;
const integer = value => Number.isInteger(value) && value > 0 && value <= 999;
export const normalizeName = value => value.trim().normalize('NFC');
export function displayName(move) {
  return normalizeName(move.nameJa) + (move.variantLabelJa ? `（${normalizeName(move.variantLabelJa)}）` : '');
}

// Initial grouping only. Cross-version migration belongs to Phase 5.
export function buildQuestionGroups(master) {
  const ids = new Set(), groups = new Map(), displays = new Map();
  for (const [type, key, valueKey] of [['fast', 'fastMoves', 'energyGain'], ['charged', 'chargedMoves', 'energyCost']]) {
    if (!Array.isArray(master[key]) || !master[key].length) fail('技データが空です。');
    for (const move of master[key]) {
      if (!text(move.moveId) || ids.has(move.moveId)) fail('技IDが不正または重複しています。');
      ids.add(move.moveId);
      if (!text(move.nameJa) || !integer(move[valueKey])) fail('技名またはエネルギーが不正です。');
      if (move.variantLabelJa !== undefined && !text(move.variantLabelJa)) fail('識別表示が空です。');
      const name = displayName(move), answer = move[valueKey], keyName = JSON.stringify([type, name]);
      if (displays.has(keyName) && displays.get(keyName) !== answer) fail('同じ表示名に異なる正解があります。');
      displays.set(keyName, answer);
      const keyGroup = JSON.stringify([type, name, answer]);
      if (!groups.has(keyGroup)) groups.set(keyGroup, { questionType: type, displayNameJa: name, answer, memberMoveIds: [] });
      groups.get(keyGroup).memberMoveIds.push(move.moveId);
    }
  }
  return [...groups.values()].map(group => {
    group.memberMoveIds.sort();
    return { questionId: `${group.questionType}:${group.memberMoveIds[0]}`, ...group };
  }).sort((a, b) => a.questionId < b.questionId ? -1 : a.questionId > b.questionId ? 1 : 0);
}

export function prepareData(master) {
  if (!master || master.schemaVersion !== 1 || !text(master.seasonId)) fail('データ形式が不正です。');
  const generated = buildQuestionGroups(master);
  let groups = generated;
  if (master.questionGroups !== undefined) {
    if (!Array.isArray(master.questionGroups) || master.questionGroups.length !== generated.length) fail('問題グループ数が一致しません。');
    const usedIds = new Set(), usedMembers = new Set();
    for (const group of master.questionGroups) {
      if (!text(group.questionId) || usedIds.has(group.questionId) || !Array.isArray(group.memberMoveIds)) fail('問題IDが不正です。');
      usedIds.add(group.questionId);
      const match = generated.find(g => g.questionType === group.questionType && g.displayNameJa === group.displayNameJa && g.answer === group.answer);
      if (!match || JSON.stringify([...group.memberMoveIds].sort()) !== JSON.stringify(match.memberMoveIds)) fail('問題グループと技マスターが一致しません。');
      for (const id of group.memberMoveIds) {
        if (usedMembers.has(id)) fail('技IDが複数グループに所属しています。');
        usedMembers.add(id);
      }
    }
    groups = master.questionGroups;
  }
  const frozen = groups.map(g => Object.freeze({ ...g, memberMoveIds: Object.freeze([...g.memberMoveIds]) }));
  const fast = frozen.filter(g => g.questionType === 'fast');
  const charged = frozen.filter(g => g.questionType === 'charged');
  const gains = [...new Set(master.fastMoves.map(m => m.energyGain))].sort((a,b) => a-b);
  const costs = [...new Set(master.chargedMoves.map(m => m.energyCost))].sort((a,b) => a-b);
  const calc = costs.flatMap(cost => gains.map(gain => Object.freeze({ questionId: `calc:${cost}:${gain}`, questionType: 'calc',
    displayNameJa: `消費量 ${cost} ÷ チャージ量 ${gain}`, answer: Math.ceil(cost / gain), memberMoveIds: Object.freeze([]) })));
  return Object.freeze({ master, pools: Object.freeze({ fast: Object.freeze(fast), charged: Object.freeze(charged), calc: Object.freeze(calc) }) });
}

export function prepareProduction(master, release, previous, changed) {
  if (master?.dataKind !== 'production' || master.league !== 'great' || master.rankingLimit !== 150 ||
      !text(master.seasonName) || !Number.isSafeInteger(master.dataVersion) || master.dataVersion < 1 ||
      !Number.isSafeInteger(master.historyEpoch) || master.historyEpoch < 1 || !Number.isFinite(Date.parse(master.updatedAt)) ||
      !Number.isFinite(Date.parse(master.generatedAt)) || !Array.isArray(master.sources) || master.sources.length < 2 ||
      !Array.isArray(master.questionGroups) || !Array.isArray(master.questionMigrations)) fail('本番データの管理情報が不正です。');
  if (release?.schemaVersion !== 1 || ['seasonId','dataVersion','historyEpoch'].some(key => master[key] !== release[key]) ||
      changed?.schemaVersion !== 1 || changed.seasonId !== master.seasonId || changed.dataVersion !== master.dataVersion ||
      !Array.isArray(changed.changes)) fail('データの版が一致しません。再読み込みしてください。');
  // Phase 4 initial release only; the season-update lifecycle is Phase 5.
  if (master.dataVersion !== 1 || master.historyEpoch !== 1 || previous !== null || changed.previousSeasonId !== null ||
      changed.changes.length || master.questionMigrations.length) fail('初回データの構成が不正です。');
  for (const source of master.sources.slice(0,2)) {
    if (!/^https:\/\/raw\.githubusercontent\.com\/pvpoke\/pvpoke\/[a-f0-9]{40}\//.test(source.url) ||
        !source.url.includes(`/${source.revision}/`) || !/^[a-f0-9]{40}$/.test(source.revision) ||
        !/^[a-f0-9]{64}$/.test(source.sha256) || !Number.isFinite(Date.parse(source.retrievedAt))) fail('出典情報が不正です。');
  }
  if (master.sources[0].revision !== master.sources[1].revision) fail('取得元のSHAが一致しません。');
  for (const move of [...master.fastMoves || [], ...master.chargedMoves || []]) {
    if (!text(move.nameEn) || !Number.isInteger(move.recommendedPokemonCount) || move.recommendedPokemonCount < 1 || move.recommendedPokemonCount > 150) fail('技の管理情報が不正です。');
  }
  return prepareData(master);
}

export async function loadData({ fetcher = fetch, digest = bytes => globalThis.crypto.subtle.digest('SHA-256', bytes) } = {}) {
  async function request(name) {
    const response = await fetcher(new URL(`../data/${name}`, import.meta.url), { cache: 'no-store' });
    if (!response.ok) fail('本番データを読み込めませんでした。');
    return response;
  }
  const release = await (await request('release.json')).json();
  const names = ['moves.json','moves_previous.json','changed_moves.json'];
  if (!release || Object.keys(release.files || {}).sort().join() !== [...names].sort().join()) fail('配信データ一覧が不正です。');
  const documents = await Promise.all(names.map(async name => {
    if (!/^[a-f0-9]{64}$/.test(release.files[name])) fail('データ検証情報が不正です。');
    const bytes = await (await request(name)).arrayBuffer();
    const hash = [...new Uint8Array(await digest(bytes))].map(b => b.toString(16).padStart(2,'0')).join('');
    if (hash !== release.files[name]) fail('データが破損しているか、更新中です。再読み込みしてください。');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }));
  return prepareProduction(documents[0], release, documents[1], documents[2]);
}
