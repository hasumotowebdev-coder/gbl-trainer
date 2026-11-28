export const DEFAULTS = Object.freeze({ count: 20, limitMs: 3000, correctMs: 500, incorrectMs: 3000 });
const TYPES = ['fast', 'charged', 'calc'];
export function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function generateQuestions(pools, mode, count = DEFAULTS.count, random = Math.random) {
  if (!Number.isInteger(count) || count < 1 || ![...TYPES, 'mixed'].includes(mode)) throw new Error('出題設定が不正です。');
  let types;
  if (mode === 'mixed') {
    const extra = shuffle(TYPES, random).slice(0, count % 3);
    types = shuffle(TYPES.flatMap(type => Array(Math.floor(count / 3) + Number(extra.includes(type))).fill(type)), random);
  } else types = Array(count).fill(mode);
  return types.map(type => {
    if (!pools[type]?.length) throw new Error('問題プールが空です。');
    return pools[type][Math.floor(random() * pools[type].length)];
  });
}

export class QuizSession {
  constructor(questions, config = DEFAULTS) {
    if (!questions.length) throw new Error('問題がありません。');
    this.questions = [...questions]; this.config = { ...DEFAULTS, ...config };
    this.index = 0; this.state = 'QUESTION'; this.deadline = null; this.startedAt = null;
    this.feedbackUntil = null; this.answers = []; this.feedback = null;
  }
  get current() { return this.questions[this.index]; }
  arm(now) {
    if (this.state === 'QUESTION' && this.deadline === null) { this.startedAt = now; this.deadline = now + this.config.limitMs; }
  }
  remaining(now) { return this.deadline === null ? this.config.limitMs : Math.max(0, this.deadline - now); }
  submit(input, now) {
    if (this.state !== 'QUESTION' || this.deadline === null) return false;
    const timeout = now >= this.deadline;
    if (!timeout && !/^\d{1,3}$/.test(input)) return false;
    this.state = 'FEEDBACK'; // Lock before any scoring or rendering.
    const correct = !timeout && Number(input) === this.current.answer;
    this.feedback = Object.freeze({ questionId: this.current.questionId, questionType: this.current.questionType,
      answer: this.current.answer, input: timeout ? null : Number(input), outcome: timeout ? 'timeout' : correct ? 'correct' : 'incorrect',
      responseTimeMs: timeout ? this.config.limitMs : Math.max(0, now - this.startedAt) });
    this.answers.push(this.feedback);
    this.feedbackUntil = now + (correct ? this.config.correctMs : this.config.incorrectMs);
    return true;
  }
  tick(now, allowAdvance = true) {
    if (this.state === 'QUESTION' && this.deadline !== null && now >= this.deadline) this.submit('', now);
    else if (this.state === 'FEEDBACK' && allowAdvance && now >= this.feedbackUntil) {
      this.index++;
      this.state = this.index === this.questions.length ? 'RESULT' : 'QUESTION';
      this.deadline = null; this.startedAt = null;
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
