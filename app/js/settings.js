export const SETTINGS_KEY = 'gbl-trainer:settings:v1';
export const DEFAULT_SETTINGS = Object.freeze({count:20, limitMs:3000, incorrectMs:3000, order:'random'});
export function normalizeSettings(value = {}) {
  return {count:[10,20,50].includes(value?.count) ? value.count : 20,
    limitMs:[3000,5000,10000,15000].includes(value?.limitMs) ? value.limitMs : 3000,
    incorrectMs:[2000,3000,5000].includes(value?.incorrectMs) ? value.incorrectMs : 3000,
    order:'random'};
}
export function createSettings(getStorage = () => globalThis.localStorage) {
  let value={...DEFAULT_SETTINGS}, warning='';
  try { const raw=getStorage().getItem(SETTINGS_KEY); if(raw) value=normalizeSettings(JSON.parse(raw)); }
  catch { warning='設定を読み込めません。初期設定で続けます。'; }
  function save(next) {
    value=normalizeSettings(next);
    try { getStorage().setItem(SETTINGS_KEY,JSON.stringify(value)); }
    catch { warning='設定を保存できません。この画面内でのみ使用します。'; }
    return {...value};
  }
  save(value);
  return {get value(){return {...value};}, get warning(){return warning;}, save};
}
