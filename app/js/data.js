const fail = message => { throw new Error(message); };
const text = value => typeof value === 'string' && value.trim().length > 0;
const integer = value => Number.isInteger(value) && value > 0 && value <= 999;
export const normalizeName = value => value.trim().normalize('NFC');
export function displayName(move) {
  return normalizeName(move.nameJa) + (move.variantLabelJa ? `（${normalizeName(move.variantLabelJa)}）` : '');
}
export const comboId=(fastId,chargedId)=>`combo:${encodeURIComponent(fastId)}|${encodeURIComponent(chargedId)}`;
export function comboParts(id) {
  if(typeof id!=='string' || !id.startsWith('combo:')) throw new Error('技カウントIDが不正です。');
  const parts=id.slice(6).split('|').map(decodeURIComponent);
  if(parts.length!==2 || !parts[0].startsWith('fast:') || !parts[1].startsWith('charged:') || comboId(...parts)!==id) throw new Error('技カウントIDが不正です。');
  return parts;
}
export function buildComboQuestions(master,groups) {
  if(master.rankingEntries===undefined) return [];
  if(!Array.isArray(master.rankingEntries) || !master.rankingEntries.length) fail('技カウントの選定範囲が不正です。');
  const index=new Map(groups.flatMap(g=>g.memberMoveIds.map(mid=>[mid,g]))), questions=new Map();
  for(const row of master.rankingEntries) {
    if(!Array.isArray(row.moveset) || row.moveset.length<2 || row.moveset.length>4 || new Set(row.moveset).size!==row.moveset.length) fail('技カウントの推奨技が不正です。');
    const fast=index.get(row.moveset[0]);
    if(fast?.questionType!=='fast') fail('技カウントの通常技が解決できません。');
    for(const mid of row.moveset.slice(1)) {
      const charged=index.get(mid);
      if(charged?.questionType!=='charged') fail('技カウントのゲージ技が解決できません。');
      const questionId=comboId(fast.questionId,charged.questionId);
      comboParts(questionId);
      questions.set(questionId,Object.freeze({questionId,questionType:'combo',displayNameJa:`${charged.displayNameJa}／${fast.displayNameJa}`,
        fastQuestionId:fast.questionId,chargedQuestionId:charged.questionId,fastNameJa:fast.displayNameJa,chargedNameJa:charged.displayNameJa,
        energyGain:fast.answer,energyCost:charged.answer,answer:Math.ceil(charged.answer/fast.answer),memberMoveIds:Object.freeze([])}));
    }
  }
  return [...questions.values()].sort((a,b)=>a.questionId<b.questionId?-1:a.questionId>b.questionId?1:0);
}
export function comboCalculation(question) {
  const {energyCost:cost,energyGain:gain,answer}=question;
  const scaled=cost*1000;
  const exact=scaled%gain===0;
  const value=exact ? String(scaled/gain/1000) : `約${(cost/gain).toFixed(3)}`;
  return `${cost} ÷ ${gain} = ${value} → ${answer}回`;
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
  const combo=buildComboQuestions(master,frozen);
  return Object.freeze({ master, pools: Object.freeze({ fast: Object.freeze(fast), charged: Object.freeze(charged), calc: Object.freeze(calc),combo:Object.freeze(combo) }) });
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
  if (previous === null) {
    if(changed.previousSeasonId!==null || changed.changes.length) fail('前シーズンデータがない変更技は使用できません。');
  } else {
    prepareData(previous);
    if(previous.dataKind!=='production' || previous.seasonId===master.seasonId || previous.dataVersion>=master.dataVersion ||
        previous.historyEpoch>=master.historyEpoch || changed.previousSeasonId!==previous.seasonId) fail('前シーズンの管理情報が不正です。');
  }
  let last=null;
  for(const step of master.questionMigrations) {
    if(!Number.isSafeInteger(step.fromDataVersion) || step.fromDataVersion<1 || step.toDataVersion!==step.fromDataVersion+1 ||
        step.toDataVersion>master.dataVersion || last!==null && step.fromDataVersion!==last || !Array.isArray(step.mappings)) fail('問題移行の版が不正です。');
    const ids=new Set();
    for(const route of step.mappings) {
      if(!text(route.fromQuestionId) || ids.has(route.fromQuestionId) || route.toQuestionId!==null &&
          (!text(route.toQuestionId) || route.fromQuestionId.split(':')[0]!==route.toQuestionId.split(':')[0])) fail('問題移行の対応が不正です。');
      ids.add(route.fromQuestionId);
    }
    last=step.toDataVersion;
  }
  if(last!==null && last!==master.dataVersion) fail('問題移行が途中で終了しています。');
  for (const source of master.sources.slice(0,2)) {
    if (!/^https:\/\/raw\.githubusercontent\.com\/pvpoke\/pvpoke\/[a-f0-9]{40}\//.test(source.url) ||
        !source.url.includes(`/${source.revision}/`) || !/^[a-f0-9]{40}$/.test(source.revision) ||
        !/^[a-f0-9]{64}$/.test(source.sha256) || !Number.isFinite(Date.parse(source.retrievedAt))) fail('出典情報が不正です。');
  }
  if (master.updateMode !== undefined) {
    if (!['season-energy','correction','targets'].includes(master.updateMode) || !Array.isArray(master.rankingEntries) ||
        master.rankingEntries.length !== 150 || JSON.stringify(master.selectionSource) !== JSON.stringify(master.sources[0]) ||
        !/^[a-f0-9]{64}$/.test(master.selectionProof?.entriesSha256) ||
        !/^[a-f0-9]{64}$/.test(master.selectionProof?.moveIdsSha256)) fail('選定範囲の管理情報が不正です。');
  }
  if (master.sources[0].revision !== master.sources[1].revision &&
      !['season-energy','correction'].includes(master.updateMode)) fail('取得元のSHAが一致しません。');
  if (master.seasonEvidence && master.seasonEvidence.revision !== master.sources[1].revision) fail('性能のシーズン根拠が一致しません。');
  for (const move of [...master.fastMoves || [], ...master.chargedMoves || []]) {
    if (!text(move.nameEn) || !Number.isInteger(move.recommendedPokemonCount) || move.recommendedPokemonCount < 1 || move.recommendedPokemonCount > 150) fail('技の管理情報が不正です。');
  }
  const data=prepareData(master), expected=[];
  for(const step of master.questionMigrations) {
    if(step.comboMappings===undefined)continue;
    if(!Array.isArray(step.comboMappings))fail('技カウントの移行形式が不正です。');
    const ids=new Set();
    const components=new Map(step.mappings.map(route=>[route.fromQuestionId,route.toQuestionId]));
    for(const route of step.comboMappings) {
      const parts=comboParts(route.fromQuestionId);
      if(route.toQuestionId!==null) {
        comboParts(route.toQuestionId);
        const mapped=parts.map(part=>components.get(part));
        if(!mapped.every(part=>typeof part==='string') || comboId(...mapped)!==route.toQuestionId)fail('技カウントの成分移行が一致しません。');
      }
      if(ids.has(route.fromQuestionId))fail('技カウントの移行元が重複しています。');
      ids.add(route.fromQuestionId);
      if(step.toDataVersion===master.dataVersion && route.toQuestionId!==null && !data.pools.combo.some(q=>q.questionId===route.toQuestionId))fail('技カウントの移行先がありません。');
    }
  }
  if (master.updateMode !== undefined) {
    const entries=master.rankingEntries, counts=new Map(), categories=new Map();
    if (new Set(entries.map(row=>row.speciesId)).size!==150) fail('選定掲載件が重複しています。');
    for(const row of entries) {
      if(!text(row.speciesId) || !Array.isArray(row.moveset) || row.moveset.length<2 || row.moveset.length>4 ||
          new Set(row.moveset).size!==row.moveset.length) fail('推奨技の記録が不正です。');
      row.moveset.forEach((mid,i)=>{
        const kind=i===0?'fast':'charged';
        if(categories.has(mid) && categories.get(mid)!==kind) fail('選定技の分類が不正です。');
        categories.set(mid,kind);counts.set(mid,(counts.get(mid)||0)+1);
      });
    }
    const all=[...master.fastMoves.map(m=>[m,'fast']),...master.chargedMoves.map(m=>[m,'charged'])];
    if(counts.size!==all.length || all.some(([m,kind])=>categories.get(m.moveId)!==kind || counts.get(m.moveId)!==m.recommendedPokemonCount)) fail('選定範囲と技が一致しません。');
  }
  if(previous!==null) {
    const before=new Map([...previous.fastMoves.map(m=>[m.moveId,['fast',m.energyGain]]),...previous.chargedMoves.map(m=>[m.moveId,['charged',m.energyCost]])]);
    for(const group of [...data.pools.fast,...data.pools.charged]) for(const mid of group.memberMoveIds) {
      const old=before.get(mid);
      if(old && old[0]!==group.questionType) fail('技分類が変わっています。');
      if(!old || old[1]!==group.answer) expected.push({moveId:mid,questionType:group.questionType,reason:old?'value_changed':'new_target',oldValue:old?old[1]:null,newValue:group.answer,questionId:group.questionId});
    }
  }
  if(expected.length!==changed.changes.length || changed.changes.some(change=>!expected.some(e=>Object.keys(e).every(k=>e[k]===change[k])) ) ||
      new Set(changed.changes.map(c=>c.moveId)).size!==changed.changes.length) fail('変更技が前シーズン差分と一致しません。');
  const changedIds=new Set(changed.changes.map(c=>c.questionId));
  const pool=[...data.pools.fast,...data.pools.charged].filter(g=>changedIds.has(g.questionId));
  return Object.freeze({...data,previous,changed,pools:Object.freeze({...data.pools,changed:Object.freeze(pool)})});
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
  const master=documents[0];
  if(master.updateMode!==undefined) {
    const hashes=[master.rankingEntries,[...master.fastMoves,...master.chargedMoves].map(m=>m.moveId).sort()];
    for(const [i,key] of ['entriesSha256','moveIdsSha256'].entries()) {
      const bytes=new TextEncoder().encode(JSON.stringify(hashes[i],null,2)+'\n');
      const hash=[...new Uint8Array(await digest(bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
      if(hash!==master.selectionProof?.[key]) fail('選定範囲の検証に失敗しました。');
    }
  }
  return prepareProduction(master, release, documents[1], documents[2]);
}
