export const DEFAULTS = Object.freeze({ count: 20, limitMs: 3000, correctMs: 500, incorrectMs: 3000 });
const TYPES = ['fast', 'charged', 'calc','combo'];
export function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
const uniqueQuestions = values => [...new Map(values.map(q => [q.questionId,q])).values()];
function drawCycles(pool, count, random) {
  if(count && !pool.length) throw new Error('問題プールが空です。');
  const result=[];
  while(result.length<count) result.push(...shuffle(pool,random).slice(0,count-result.length));
  return result;
}
export function selectQuestionGroups(pools, mode, {random=Math.random,reviewIds=[]}={}) {
  if(![...TYPES,'mixed','changed'].includes(mode)) throw new Error('出題設定が不正です。');
  // Legacy masters without rankingEntries can still run their original modes.
  const mixedTypes=pools.combo?.length ? TYPES : TYPES.slice(0,3);
  const types=mode==='mixed' ? mixedTypes : [mode];
  const available=Object.fromEntries(types.map(type=>[type,uniqueQuestions(pools[type] || [])]));
  if(types.some(type=>!available[type].length)) throw new Error('問題プールが空です。');
  const quotas=mode==='mixed' ? Object.fromEntries(shuffle(types,random).map((type,i)=>[type,Math.floor(20/types.length)+(i<20%types.length?1:0)])) : {[mode]:20};
  const index=new Map(Object.values(available).flat().map(q=>[q.questionId,q]));
  const candidates=shuffle([...new Set(reviewIds)].map(id=>index.get(id)).filter(Boolean),random);
  const review=[], used={...quotas};
  for(const question of candidates) {
    const type=mode==='mixed' ? question.questionType : mode;
    if(review.length<5 && used[type]>0) {review.push(question);used[type]--;}
  }
  // Both draws use the full pool independently. Never exclude review IDs here.
  const normal=types.flatMap(type=>drawCycles(available[type],used[type],random));
  return {normal,review,quotas};
}
function avoidConsecutive(questions,random) {
  if(!questions.some((q,i)=>i && questions[i-1].questionId===q.questionId)) return questions;
  const buckets=new Map();
  for(const q of questions) {if(!buckets.has(q.questionId)) buckets.set(q.questionId,[]); buckets.get(q.questionId).push(q);}
  const result=[];
  while(result.length<questions.length) {
    const active=[...buckets.values()].filter(bucket=>bucket.length);
    const alternatives=active.filter(bucket=>bucket[0].questionId!==result.at(-1)?.questionId);
    const choices=shuffle(alternatives.length ? alternatives : active,random).sort((a,b)=>b.length-a.length);
    result.push(choices[0].pop());
  }
  return result;
}
export function generateQuestions(pools, mode, options={}) {
  const {normal,review}=selectQuestionGroups(pools,mode,options);
  return avoidConsecutive(shuffle([...normal,...review],options.random || Math.random),options.random || Math.random);
}

export class QuizSession {
  constructor(questions, config = DEFAULTS) {
    if (!questions.length) throw new Error('問題がありません。');
    this.questions = [...questions]; this.config = { ...DEFAULTS, ...config };
    this.index = 0; this.state = 'QUESTION'; this.deadline = null; this.startedAt = null;
    this.feedbackUntil = null; this.answers = []; this.feedback = null;
    this.input = '';
    this.sessionId=globalThis.crypto?.randomUUID?.() || `${Date.now()}-${++sessionSequence}-${Math.random().toString(36).slice(2)}`;
  }
  get current() { return this.questions[this.index]; }
  arm(now) {
    if (this.state === 'QUESTION' && this.deadline === null) { this.startedAt = now; this.deadline = now + this.config.limitMs; }
  }
  remaining(now) { return this.deadline === null ? this.config.limitMs : Math.max(0, this.deadline - now); }
  setInput(input, now) {
    if (this.state !== 'QUESTION' || this.deadline === null) return false;
    if (now >= this.deadline) { this.settle(this.input, now, true); return false; }
    if (typeof input !== 'string' || !/^\d{0,3}$/.test(input)) return false;
    this.input = input;
    return true;
  }
  submit(input, now) {
    if (this.state !== 'QUESTION' || this.deadline === null) return false;
    // A late submit cannot replace the input accepted before the deadline.
    if (now >= this.deadline) return this.settle(this.input, now, true);
    if (typeof input !== 'string' || !/^\d{1,3}$/.test(input)) return false;
    this.input = input;
    return this.settle(input, now, false);
  }
  settle(input, now, automatic) {
    if (this.state !== 'QUESTION' || this.deadline === null) return false;
    this.state = 'FEEDBACK'; // Lock before any scoring or rendering.
    const timeout = input === '';
    const correct = !timeout && Number(input) === this.current.answer;
    this.feedback = Object.freeze({ questionId: this.current.questionId, questionType: this.current.questionType,
      answer: this.current.answer, input: timeout ? null : Number(input), outcome: timeout ? 'timeout' : correct ? 'correct' : 'incorrect',
      responseTimeMs: automatic ? this.config.limitMs : Math.max(0, now - this.startedAt) });
    this.answers.push(this.feedback);
    this.feedbackUntil = now + (correct ? this.config.correctMs : this.config.incorrectMs);
    return true;
  }
  tick(now, allowAdvance = true) {
    if (this.state === 'QUESTION' && this.deadline !== null && now >= this.deadline) this.settle(this.input, now, true);
    else if (this.state === 'FEEDBACK' && allowAdvance && now >= this.feedbackUntil) {
      this.index++;
      this.state = this.index === this.questions.length ? 'RESULT' : 'QUESTION';
      this.deadline = null; this.startedAt = null;
      this.input = '';
    }
  }
  stop() { this.state = 'IDLE'; this.deadline = null; }
  results() {
    const count = this.answers.length, correct = this.answers.filter(a => a.outcome === 'correct').length;
    return { count, correct, incorrect: count - correct, timeout: this.answers.filter(a => a.outcome === 'timeout').length,
      accuracy: count ? correct / count * 100 : 0,
      averageMs: count ? this.answers.reduce((total,a) => total + a.responseTimeMs, 0) / count : 0 };
  }
}
let sessionSequence=0;
