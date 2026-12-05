import { createAuth } from './auth.js';
import { generateQuestions, QuizSession } from './quiz.js';
import { createTicker } from './timer.js';
import { loadData,comboCalculation } from './data.js';
import { createHistory } from './storage.js';
import { createSettings } from './settings.js';

const LABELS = { fast: '通常技', charged: 'ゲージ技', calc: '割り算', combo:'技カウント',mixed: '総合', changed:'変更技' };
export async function mountApp(doc = document, options = {}) {
  const win = doc.defaultView;
  const now = options.now || (() => win.performance.now());
  const frame = options.frame || (callback => win.requestAnimationFrame(callback));
  const auth = options.auth || createAuth(() => win.sessionStorage);
  const getLocalStorage=options.localStorage || (()=>win.localStorage);
  const settings=createSettings(getLocalStorage);
  let history=null;
  const byId = id => doc.getElementById(id);
  const views = ['login','home','quiz','result','error'];
  const listeners = [];
  const on = (target, name, handler) => { target.addEventListener(name, handler); listeners.push(() => target.removeEventListener(name, handler)); };
  let data = null, session = null, mode = 'fast', input = '', view = '', disposed = false, renderToken = 0;
  const ticker = createTicker(tick, options.ticker);
  const buttons = [...byId('keypad').querySelectorAll('button')];
  const modeButtons = [...doc.querySelectorAll('[data-mode]')];
  const timeOptions=[...byId('time-settings').querySelectorAll('input[name="limitMs"]')];
  for (const button of modeButtons) button.disabled = true;
  byId('pool-counts').textContent = 'データを読み込み中…';

  function show(name) {
    view = name;
    for (const id of views) byId(`${id}-view`).hidden = id !== name;
    byId('logout').hidden = !auth.loggedIn;
    refreshSettings();
    refreshStorage();
  }
  function refreshSettings() {
    for(const option of timeOptions) {
      option.checked=Number(option.value)===settings.value.limitMs;
      option.disabled=view!=='home' || !auth.loggedIn || !data;
    }
    byId('session-settings').textContent=`20問固定・ランダム15問＋復習最大5問 · 1問${settings.value.limitMs/1000}秒`;
  }
  function refreshStorage() {
    const message=[auth.warning,settings.warning,history?.warning].filter(Boolean).join(' ');
    byId('storage-warning').hidden=!message; byId('storage-warning').textContent=message;
    if(history && byId('history-summary')) {
      const total=history.summary();
      byId('history-summary').textContent=`累計 ${total.attempts}回答 · 正答率 ${total.accuracy.toFixed(0)}% · 平均 ${(total.averageMs/1000).toFixed(2)}秒`;
      byId('history-reset').textContent=history.resetReason;
    }
  }
  function updateInput() {
    byId('answer').textContent = input || '—';
    const active = session?.state === 'QUESTION' && session.deadline !== null && !doc.hidden;
    for (const button of buttons) button.disabled = !active;
    byId('submit-answer').disabled = !active || input.length === 0;
  }
  function renderQuestion() {
    const token = ++renderToken;
    input = ''; show('quiz');
    byId('mode-label').textContent = `${LABELS[mode]}クイズ`;
    byId('progress').textContent = `${session.index + 1} / ${session.questions.length}`;
    byId('question-name').textContent = session.current.displayNameJa;
    const combo=session.current.questionType==='combo';
    byId('question-name').hidden=combo;byId('combo-question').hidden=!combo;
    byId('combo-charged-name').textContent=combo ? session.current.chargedNameJa : '';
    byId('combo-fast-name').textContent=combo ? session.current.fastNameJa : '';
    byId('question-prompt').textContent = { fast: '1回のチャージ量は？', charged: '消費エネルギーは？', calc: '何回で使える？（初期エネルギー0）',combo:'何回で使える？（初期エネルギー0）' }[session.current.questionType];
    byId('feedback').textContent = ''; byId('feedback').className = 'feedback';
    byId('remaining').textContent = `残り${(session.config.limitMs/1000).toFixed(1)}秒`; byId('time-bar').style.transform = 'scaleX(1)';
    updateInput();
    frame(() => {
      if (!disposed && token === renderToken && session?.state === 'QUESTION' && !doc.hidden) { session.arm(now()); updateInput(); }
    });
  }
  function renderFeedback() {
    const feedback = session.feedback;
    history.record(feedback); refreshStorage();
    byId('feedback').className = `feedback ${feedback.outcome}`;
    const label = { correct: '正解', incorrect: '不正解', timeout: '時間切れ' }[feedback.outcome];
    byId('feedback').textContent = `${label} · 正解は ${feedback.answer}`;
    if(session.current.questionType==='combo') {
      byId('feedback').textContent+= '回';
      if(feedback.outcome!=='correct') {
        const formula=doc.createElement('small');formula.textContent=comboCalculation(session.current);
        byId('feedback').append(formula);
      }
    }
    updateInput();
  }
  function renderResult() {
    ticker.stop(); history.completeSession(mode,session); const result = session.results(); show('result');
    byId('result-accuracy').textContent = `${result.accuracy.toFixed(0)}%`;
    byId('result-correct').textContent = `${result.correct} / ${result.count}`;
    byId('result-incorrect').textContent = `${result.incorrect}問`;
    byId('result-timeout').textContent = `${result.timeout}問`;
    byId('result-average').textContent = `${(result.averageMs / 1000).toFixed(2)}秒`;
    byId('result-view').querySelector('h1').focus();
  }
  function tick(time = now()) {
    if (!session || disposed) return;
    const state = session.state, index = session.index;
    session.tick(time, !doc.hidden);
    if (session.state === 'FEEDBACK' && state !== 'FEEDBACK') renderFeedback();
    if (session.state === 'QUESTION' && index !== session.index) renderQuestion();
    if (session.state === 'RESULT' && state !== 'RESULT') renderResult();
    if (session.state === 'QUESTION' || session.state === 'FEEDBACK') {
      const remaining = session.remaining(time);
      byId('remaining').textContent = `残り${(remaining / 1000).toFixed(1)}秒`;
      byId('time-bar').style.transform = `scaleX(${remaining / session.config.limitMs})`;
    }
  }
  function stop() { renderToken++; ticker.stop(); session?.stop(); session = null; input = ''; }
  function start(nextMode) {
    stop(); mode = nextMode;
    byId('quiz-view').classList.toggle('combo-session',mode==='combo' || mode==='mixed' && !!data.pools.combo?.length);
    const config=settings.value;
    session = new QuizSession(generateQuestions(data.pools, mode, {random:options.random,reviewIds:history.reviewCandidates(mode)}),config);
    renderQuestion(); ticker.start();
  }
  function enter(key) {
    if (view !== 'quiz' || !session || doc.hidden) return;
    // Use one timestamp and settle the accepted input before any late edit.
    const time = now();
    tick(time);
    if (session.state !== 'QUESTION' || session.deadline === null) return;
    if (key === 'Enter') { if (session.submit(input, time)) renderFeedback(); }
    else {
      let next = input;
      if (key === 'C' || key === 'c') next = '';
      else if (key === 'Backspace' || key === 'Delete') next = input.slice(0, -1);
      else if (/^\d$/.test(key) && input.length < 3) next += key;
      if (session.setInput(next, time)) input = next;
    }
    updateInput();
  }
  on(byId('login-form'), 'submit', event => {
    event.preventDefault(); const password = byId('password').value; byId('password').value = '';
    if (auth.login(password)) { byId('login-error').textContent = ''; show(byId('data-error').textContent ? 'error' : 'home'); }
    else byId('login-error').textContent = 'パスワードが違います。';
  });
  on(byId('logout'), 'click', () => { stop(); auth.logout(); show('login'); byId('password').focus(); });
  on(byId('quit'), 'click', () => { stop(); show('home'); });
  on(byId('home'), 'click', () => { stop(); show('home'); });
  on(byId('retry'), 'click', () => start(mode));
  on(byId('reload'), 'click', () => win.location.reload());
  for(const option of timeOptions) on(option,'change',()=>{
    if(view!=='home' || !auth.loggedIn || !data || !option.checked) {refreshSettings();return;}
    settings.save({...settings.value,limitMs:Number(option.value)});
    refreshSettings();refreshStorage();
  });
  for (const button of modeButtons) on(button, 'click', () => { if (!button.disabled && auth.loggedIn && data) start(button.dataset.mode); });
  for (const button of buttons) on(button, 'click', () => enter(button.dataset.key));
  on(byId('submit-answer'), 'click', () => enter('Enter'));
  on(doc, 'keydown', event => {
    if (view !== 'quiz' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.repeat) return;
    if (event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
    if (/^\d$/.test(event.key) || ['Enter','Backspace','Delete','c','C'].includes(event.key)) { event.preventDefault(); enter(event.key); }
  });
  on(doc, 'visibilitychange', () => {
    tick();
    if (!doc.hidden && session?.state === 'QUESTION' && session.deadline === null) session.arm(now());
    if (view === 'quiz') updateInput();
  });
  on(win, 'pagehide', () => { stop(); if (auth.loggedIn && data) show('home'); });
  show(auth.loggedIn ? 'home' : 'login');
  for (const heading of doc.querySelectorAll('section h1')) heading.tabIndex = -1;
  try {
    data = options.data || await (options.loadData || loadData)();
    if (disposed) return;
    history=createHistory(data,getLocalStorage,options.dateNow);
    const production = data.master.dataKind === 'production';
    byId('data-notice').textContent = production ? '非公式・個人学習用' : '人工データで練習中 · 実戦用ではありません';
    byId('data-info').textContent = production
      ? `${data.master.seasonName} · データ版 ${data.master.dataVersion}\nデータ更新：${new Date(data.master.updatedAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}（日本時間）\n出典：PvPoke · 取得日 ${data.master.sources[0].retrievedAt.slice(0,10)}`
      : '出典：自作の人工フィクスチャ · シーズン：練習用';
    for (const button of modeButtons) button.disabled = ['changed','combo'].includes(button.dataset.mode) && !data.pools[button.dataset.mode]?.length;
    byId('combo-reason').textContent=data.pools.combo?.length ? '' : '技カウントは選定掲載件があるデータで利用できます。';
    byId('changed-reason').textContent=data.pools.changed?.length ? `前シーズンから変更された${data.pools.changed.length}問` : '変更技はありません（初回データ、または前シーズンとの差分なし）。';
    refreshSettings();
    byId('pool-counts').textContent = `通常技 ${data.pools.fast.length}問 · ゲージ技 ${data.pools.charged.length}問 · 割り算 ${data.pools.calc.length}問 · 技カウント ${data.pools.combo?.length || 0}問`;
    if (auth.loggedIn) show('home');
    refreshStorage();
  } catch (error) {
    byId('data-notice').textContent = 'データ読込エラー';
    byId('data-error').textContent = `${error.message} 出題を停止しました。HTTP(S)経由で再読み込みしてください。`;
    if (auth.loggedIn) show('error');
  }
  return { dispose() { disposed = true; stop(); for (const remove of listeners) remove(); } };
}
