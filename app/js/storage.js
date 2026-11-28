export const HISTORY_KEY = 'gbl-trainer:history:v1';
const fields=['attempts','correctCount','incorrectCount','timeoutCount','totalResponseTimeMs'];
const clone=value=>JSON.parse(JSON.stringify(value));
const emptyRow=type=>({questionType:type,attempts:0,correctCount:0,incorrectCount:0,timeoutCount:0,totalResponseTimeMs:0,lastAnsweredAt:null});
function validRow(row) {
  return row && ['fast','charged','calc'].includes(row.questionType) && fields.filter(k=>k!=='totalResponseTimeMs').every(k=>Number.isSafeInteger(row[k]) && row[k]>=0) &&
    Number.isFinite(row.totalResponseTimeMs) && row.totalResponseTimeMs>=0 && row.totalResponseTimeMs<=Number.MAX_SAFE_INTEGER &&
    row.attempts===row.correctCount+row.incorrectCount+row.timeoutCount &&
    (row.lastAnsweredAt===null || typeof row.lastAnsweredAt==='string' && Number.isFinite(Date.parse(row.lastAnsweredAt)));
}
export function createHistory(data, getStorage = () => globalThis.localStorage, clock = () => new Date().toISOString()) {
  const {master,pools}=data, version=master.dataVersion || 1, epoch=master.historyEpoch || 1;
  const questions=new Map(Object.values(pools).flat().map(q=>[q.questionId,q]));
  const fresh=()=>({schemaVersion:1,seasonId:master.seasonId,historyEpoch:epoch,dataVersion:version,questions:{}});
  let state=fresh(), warning='', resetReason='', persistent=true;
  const recorded=new WeakSet();
  function persist() {
    if(!persistent) return;
    try {
      const raw=getStorage().getItem(HISTORY_KEY), disk=raw ? JSON.parse(raw) : null;
      if(disk && (disk.historyEpoch>epoch || disk.historyEpoch===epoch && disk.dataVersion>version)) {
        persistent=false; warning='新しいデータの履歴を保護するため、再読み込みしてください。'; return;
      }
      getStorage().setItem(HISTORY_KEY,JSON.stringify(state));
    } catch { warning='学習履歴を保存できません。この画面内でのみ記録します。'; }
  }
  try {
    const raw=getStorage().getItem(HISTORY_KEY);
    if(raw) {
      const saved=JSON.parse(raw);
      if(saved.schemaVersion!==1 || typeof saved.seasonId!=='string' || !saved.seasonId || !saved.questions || typeof saved.questions!=='object' || Array.isArray(saved.questions) || !Number.isSafeInteger(saved.dataVersion) || saved.dataVersion<1 ||
          !Number.isSafeInteger(saved.historyEpoch) || saved.historyEpoch<1 ||
          Object.entries(saved.questions).some(([id,row])=>!id || !validRow(row))) throw new Error('corrupt history');
      if(saved.historyEpoch>epoch || saved.historyEpoch===epoch && saved.dataVersion>version) {
        persistent=false; warning='新しい版の学習履歴があります。再読み込みしてください。';
      } else if(saved.seasonId!==master.seasonId || saved.historyEpoch!==epoch) {
        resetReason='シーズンまたは正解数値の更新により学習履歴を初期化しました。設定は維持しています。';
      } else {
        state=clone(saved);
        while(state.dataVersion<version) {
          const step=(master.questionMigrations || []).find(s=>s.fromDataVersion===state.dataVersion);
          if(!step || step.toDataVersion!==state.dataVersion+1) throw new Error('missing migration chain');
          const routes=new Map(step.mappings.map(m=>[m.fromQuestionId,m.toQuestionId])), next={};
          for(const [id,row] of Object.entries(state.questions)) {
            const target=id.startsWith('calc:') ? id : routes.get(id);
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
        }
        state.questions=Object.fromEntries(Object.entries(state.questions).filter(([id,row])=>questions.has(id) && questions.get(id).questionType===row.questionType));
      }
    }
  } catch {
    state=fresh(); persistent=false; warning='履歴が破損しているか移行情報が不足しています。保存済みデータを保持し、この画面内だけで記録します。';
  }
  persist();
  return {
    get warning(){return warning;}, get resetReason(){return resetReason;},
    snapshot:()=>clone(state),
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
