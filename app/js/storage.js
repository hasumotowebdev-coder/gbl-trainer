import {comboId,comboParts} from './data.js';
export const HISTORY_KEY = 'gbl-trainer:history:v1';
export const HISTORY_SCHEMA=2;
export const REVIEW_MODES=Object.freeze(['fast','charged','calc','combo','mixed','changed']);
const emptyReviews=()=>Object.fromEntries(REVIEW_MODES.map(mode=>[mode,[]]));
const completedSessions=new WeakSet();
const fields=['attempts','correctCount','incorrectCount','timeoutCount','totalResponseTimeMs'];
const clone=value=>JSON.parse(JSON.stringify(value));
const emptyRow=type=>({questionType:type,attempts:0,correctCount:0,incorrectCount:0,timeoutCount:0,totalResponseTimeMs:0,lastAnsweredAt:null});
function validRow(row) {
  return row && ['fast','charged','calc','combo'].includes(row.questionType) && fields.filter(k=>k!=='totalResponseTimeMs').every(k=>Number.isSafeInteger(row[k]) && row[k]>=0) &&
    Number.isFinite(row.totalResponseTimeMs) && row.totalResponseTimeMs>=0 && row.totalResponseTimeMs<=Number.MAX_SAFE_INTEGER &&
    row.attempts===row.correctCount+row.incorrectCount+row.timeoutCount &&
    (row.lastAnsweredAt===null || typeof row.lastAnsweredAt==='string' && Number.isFinite(Date.parse(row.lastAnsweredAt)));
}
export function createHistory(data, getStorage = () => globalThis.localStorage, clock = () => new Date().toISOString()) {
  const {master,pools}=data, version=master.dataVersion || 1, epoch=master.historyEpoch || 1;
  const questions=new Map(Object.values(pools).flat().map(q=>[q.questionId,q]));
  const modeIds=Object.fromEntries(REVIEW_MODES.map(mode=>[mode,new Set((mode==='mixed' ? ['fast','charged','calc','combo'].flatMap(type=>pools[type] || []) : pools[mode] || []).map(q=>q.questionId))]));
  const fresh=()=>({schemaVersion:HISTORY_SCHEMA,seasonId:master.seasonId,historyEpoch:epoch,dataVersion:version,questions:{},reviewSessions:emptyReviews()});
  let state=fresh(), warning='', resetReason='', persistent=true;
  const recorded=new WeakSet();
  const completed=completedSessions;
  function readReviews(value) {
    if(value===undefined) return emptyReviews(); // Backward compatible cumulative history.
    if(!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).some(k=>!REVIEW_MODES.includes(k))) throw new Error('invalid review history');
    const ids=new Set();
    return Object.fromEntries(REVIEW_MODES.map(mode=>{
      const sessions=value[mode] ?? [];
      if(!Array.isArray(sessions)) throw new Error('invalid review sessions');
      const normalized=sessions.map(entry=>{
        if(!entry || typeof entry.sessionId!=='string' || !entry.sessionId || ids.has(entry.sessionId) ||
            typeof entry.completedAt!=='string' || !Number.isFinite(Date.parse(entry.completedAt)) ||
            !Array.isArray(entry.wrongQuestionIds) || entry.wrongQuestionIds.some(id=>typeof id!=='string' || !id)) throw new Error('invalid review session');
        ids.add(entry.sessionId);
        return {...entry,wrongQuestionIds:[...new Set(entry.wrongQuestionIds)]};
      });
      return [mode,normalized.slice(-3)];
    }));
  }
  function pruneReviews() {
    for(const mode of REVIEW_MODES) state.reviewSessions[mode]=state.reviewSessions[mode].map(entry=>({...entry,wrongQuestionIds:entry.wrongQuestionIds.filter(id=>modeIds[mode].has(id))}));
  }
  function persist() {
    if(!persistent) return;
    try {
      const raw=getStorage().getItem(HISTORY_KEY), disk=raw ? JSON.parse(raw) : null;
      if(disk && (disk.schemaVersion>HISTORY_SCHEMA || disk.historyEpoch>epoch || disk.historyEpoch===epoch && disk.dataVersion>version)) {
        persistent=false; warning='新しいデータの履歴を保護するため、再読み込みしてください。'; return;
      }
      getStorage().setItem(HISTORY_KEY,JSON.stringify(state));
    } catch { warning='学習履歴を保存できません。この画面内でのみ記録します。'; }
  }
  try {
    const raw=getStorage().getItem(HISTORY_KEY);
    if(raw) {
      const saved=JSON.parse(raw);
      if(saved.schemaVersion>HISTORY_SCHEMA) {persistent=false;throw new Error('newer history schema');}
      if(![1,HISTORY_SCHEMA].includes(saved.schemaVersion) || typeof saved.seasonId!=='string' || !saved.seasonId || !saved.questions || typeof saved.questions!=='object' || Array.isArray(saved.questions) || !Number.isSafeInteger(saved.dataVersion) || saved.dataVersion<1 ||
          !Number.isSafeInteger(saved.historyEpoch) || saved.historyEpoch<1 ||
          Object.entries(saved.questions).some(([id,row])=>!id || !validRow(row))) throw new Error('corrupt history');
      if(saved.historyEpoch>epoch || saved.historyEpoch===epoch && saved.dataVersion>version) {
        persistent=false; warning='新しい版の学習履歴があります。再読み込みしてください。';
      } else if(saved.seasonId!==master.seasonId || saved.historyEpoch!==epoch) {
        resetReason='シーズンまたは正解数値の更新により学習履歴を初期化しました。設定は維持しています。';
      } else {
        state=clone(saved);state.schemaVersion=HISTORY_SCHEMA;
        try {state.reviewSessions=readReviews(saved.reviewSessions);}
        catch {state.reviewSessions=emptyReviews();warning='復習履歴が破損しているため初期化しました。累積学習履歴は維持しています。';}
        while(state.dataVersion<version) {
          const step=(master.questionMigrations || []).find(s=>s.fromDataVersion===state.dataVersion);
          if(!step || step.toDataVersion!==state.dataVersion+1) throw new Error('missing migration chain');
          const routes=new Map(step.mappings.map(m=>[m.fromQuestionId,m.toQuestionId])), next={};
          const comboRoutes=step.comboMappings===undefined ? null : new Map(step.comboMappings.map(m=>[m.fromQuestionId,m.toQuestionId]));
          function migrate(id) {
            if(id.startsWith('calc:'))return id;
            if(!id.startsWith('combo:'))return routes.get(id);
            const parts=comboParts(id);
            if(comboRoutes) {
              if(!comboRoutes.has(id)) throw new Error('missing combo mapping');
              return comboRoutes.get(id);
            }
            // Older chains only contain component mappings. No cloning on splits.
            const mapped=parts.map(part=>routes.get(part));
            return mapped.every(part=>typeof part==='string') ? comboId(...mapped) : null;
          }
          for(const [id,row] of Object.entries(state.questions)) {
            const target=migrate(id);
            if(target===null) continue;
            if(target===undefined) throw new Error('missing question mapping');
            const merged=next[target] || emptyRow(row.questionType);
            if(merged.questionType!==row.questionType) throw new Error('migration category mismatch');
            for(const key of fields) merged[key]+=row[key];
            if(!validRow({...merged,lastAnsweredAt:null})) throw new Error('history overflow');
            merged.lastAnsweredAt=[merged.lastAnsweredAt,row.lastAnsweredAt].filter(Boolean).sort().pop() || null;
            next[target]=merged;
          }
          state.questions=next; state.dataVersion=step.toDataVersion;
          try {
            for(const mode of REVIEW_MODES) state.reviewSessions[mode]=state.reviewSessions[mode].map(entry=>({...entry,wrongQuestionIds:[...new Set(entry.wrongQuestionIds.map(id=>{
              const target=migrate(id);
              if(target===undefined) throw new Error('missing review migration');
              return target;
            }).filter(id=>id!==null))]}));
          } catch {state.reviewSessions=emptyReviews();warning='復習履歴の移行情報が不正なため復習履歴だけを初期化しました。';}
        }
        state.questions=Object.fromEntries(Object.entries(state.questions).filter(([id,row])=>questions.has(id) && questions.get(id).questionType===row.questionType));
        pruneReviews();
      }
    }
  } catch {
    state=fresh(); persistent=false; warning='履歴が破損しているか移行情報が不足しています。保存済みデータを保持し、この画面内だけで記録します。';
  }
  persist();
  return {
    get warning(){return warning;}, get resetReason(){return resetReason;},
    snapshot:()=>clone(state),
    reviewCandidates(mode) {
      if(!REVIEW_MODES.includes(mode)) throw new Error('invalid review mode');
      return [...new Set(state.reviewSessions[mode].flatMap(entry=>entry.wrongQuestionIds))].filter(id=>modeIds[mode].has(id));
    },
    completeSession(mode,session) {
      if(!REVIEW_MODES.includes(mode)) throw new Error('invalid review mode');
      if(session.state!=='RESULT' || !Array.isArray(session.answers) || session.answers.length!==20 || session.questions.length!==20) return false;
      if(completed.has(session) || REVIEW_MODES.some(key=>state.reviewSessions[key].some(entry=>entry.sessionId===session.sessionId))) return false;
      if(typeof session.sessionId!=='string' || !session.sessionId || session.answers.some((answer,i)=>!modeIds[mode].has(answer.questionId) ||
          answer.questionId!==session.questions[i].questionId || !['correct','incorrect','timeout'].includes(answer.outcome))) throw new Error('invalid completed session');
      const entry={sessionId:session.sessionId,completedAt:clock(),wrongQuestionIds:[...new Set(session.answers.filter(answer=>answer.outcome!=='correct').map(answer=>answer.questionId))]};
      if(!Number.isFinite(Date.parse(entry.completedAt))) throw new Error('invalid completion date');
      completed.add(session);
      state.reviewSessions[mode]=[...state.reviewSessions[mode],entry].slice(-3);
      persist(); return true;
    },
    summary() {
      const total=Object.values(state.questions).reduce((acc,row)=>{for(const k of fields) acc[k]+=row[k]; return acc;},emptyRow('fast'));
      return {...total,accuracy:total.attempts ? total.correctCount/total.attempts*100 : 0,averageMs:total.attempts ? total.totalResponseTimeMs/total.attempts : 0};
    },
    record(answer) {
      if(recorded.has(answer)) return false;
      const question=questions.get(answer.questionId);
      if(!question || question.questionType!==answer.questionType || !['correct','incorrect','timeout'].includes(answer.outcome) ||
          !Number.isFinite(answer.responseTimeMs) || answer.responseTimeMs<0) throw new Error('invalid learning result');
      // performance.now is fractional; preserve elapsed milliseconds without rounding.
      const row=state.questions[answer.questionId] || emptyRow(answer.questionType);
      const next={...row,attempts:row.attempts+1,
        [answer.outcome==='correct' ? 'correctCount' : answer.outcome==='incorrect' ? 'incorrectCount' : 'timeoutCount']:
          row[answer.outcome==='correct' ? 'correctCount' : answer.outcome==='incorrect' ? 'incorrectCount' : 'timeoutCount']+1,
        totalResponseTimeMs:row.totalResponseTimeMs+answer.responseTimeMs,lastAnsweredAt:clock()};
      if(!validRow(next)) throw new Error('invalid/overflow learning result');
      recorded.add(answer); state.questions[answer.questionId]=next; persist(); return true;
    }
  };
}
