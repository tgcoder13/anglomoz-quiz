/* Occupant Portal */
(function () {
const TK = 'anglomoz_occ_token';
const app = $('#app');
const nav = $('#nav');
let me = null;
let quizState = null; // active quiz session
let timerHandle = null;

const call = (m, u, b) => api(m, u, b, TK).catch(e => {
  if (e.status === 401) { logout(e.data && e.data.code === 'ACCOUNT_REMOVED' ? 'removed' : true); }
  throw e;
});

function logout(expired) { window.__occTourShown = false;
  const wasIn = !!Store.get(TK);
  Store.del(TK);
  me = null;
  stopQuiz();
  if (expired === 'removed' && wasIn) modal(`<div style="text-align:center"><h3>Account removed</h3><p class="muted">Your account has been removed by the hall admin, so you have been logged out. If you think this is a mistake, please contact your hall admin.</p><button class="btn primary" data-close>OK</button></div>`);
  else if (expired && wasIn) toast('Your session expired. Please log in again.', 'error');
  navigate('#/occupant');
}
// If an admin deletes this account, log out promptly (checked every 30s and whenever the tab regains focus)
const checkAccount = () => { if (me && Store.get(TK) && !document.hidden) call('GET', '/api/occupant/me').catch(() => {}); };
setInterval(checkAccount, 30000);
window.addEventListener('focus', checkAccount);

const audienceLabel = a => a === 'both' ? 'Both halls' : `${a} only`;
const audienceTag = a => a === 'both'
  ? `<span class="hall-tag both">Both halls</span>`
  : `<span class="hall-tag ${esc(a)}">${esc(a)} only</span>`;

function renderNav() {
  if (!me) { nav.innerHTML = `<a class="btn ghost sm" href="#/">Home</a><a class="btn sm" href="#/admin">Admin</a>`; return; }
  nav.innerHTML = `
    <a class="btn ghost sm" href="#/occupant/dashboard">My Home</a>
    <a class="btn ghost sm keep-sm" href="#/occupant/profile" title="My profile, badges & certificates">Profile</a>
    <span class="hide-sm">${hallTag(me.hall)}</span>
    <button class="btn sm" id="logoutBtn">Log out</button>`;
  $('#logoutBtn').onclick = async () => {
    if (quizState) {
      const strict = quizState.quiz.strictMode;
      const ok = await confirmBox('Leave quiz?', strict ? 'Logging out now will <b>submit your quiz immediately</b> with the answers you have so far.' : 'Your timer keeps running even after you log out.', { okText: 'Log out', danger: true });
      if (!ok) return;
      if (strict) await leaveQuiz('logged_out', true);
    }
    logout();
  };
}

/* ---------------------------- AUTH ---------------------------- */
function renderAuth(mode = 'login') {
  stopQuiz();
  renderNav();
  app.innerHTML = `
  <div class="auth-wrap">
    <aside class="auth-side">
      <div class="logos">
        <img src="/img/angola-emblem.png" alt="Angola Hall">
        <img class="flag" src="/img/mozambique.jpg" alt="Mozambique Hall">
      </div>
      <div>
        <h2 style="font-size:1.8rem">Welcome to <span class="gold">AngloMoz</span></h2>
        <p class="muted hide-sm" style="max-width:380px;margin:0 auto">Sign up with your matric number to compete in the AngloMoz Quiz Competition and win points for your hall.</p>
      </div>
    </aside>
    <section class="auth-main">
      <div class="auth-box">
        <div class="tabs">
          <button data-mode="login" class="${mode === 'login' ? 'active' : ''}">Log in</button>
          <button data-mode="signup" class="${mode === 'signup' ? 'active' : ''}">Sign up</button>
        </div>
        <div id="authErr"></div>
        ${mode === 'login' ? `
        <form id="loginForm" autocomplete="on">
          <h2>Log in</h2>
          <p class="muted">Use your matric number and password.</p>
          <div class="field"><label>Matric / Reg. number</label><input name="matricNo" required placeholder="e.g. CSC/2021/001" autocomplete="username"></div>
          <div class="field"><label>Password</label><input name="password" type="password" required autocomplete="current-password"></div>
          <button class="btn primary block lg" type="submit">Log in</button>
          <p class="muted small center" style="margin-top:14px">New here? <a href="#" data-switch="signup">Create an account</a> · Forgot your password? Ask your hall admin to reset it.</p>
        </form>` : `
        <form id="signupForm" autocomplete="on">
          <h2>Create your account</h2>
          <p class="muted">Takes less than a minute. Your hall decides which quizzes you can see.</p>
          <div class="field"><label>Full name *</label><input name="fullName" required placeholder="Surname, First name" autocomplete="name"></div>
          <div class="field"><label>Matric / Reg. number *</label><input name="matricNo" required placeholder="e.g. CSC/2021/001" autocomplete="username"></div>
          <div class="field">
            <label>Hall of residence *</label>
            <div class="hall-picker">
              <label class="hall-option"><input type="radio" name="hall" value="Angola" required><img src="/img/angola.jpg" alt=""><b>Angola</b></label>
              <label class="hall-option"><input type="radio" name="hall" value="Mozambique"><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"><b>Mozambique</b></label>
            </div>
          </div>
          <div class="grid g2" style="gap:12px">
            <div class="field" style="margin:0"><label>Room / Block *</label><input name="room" required placeholder="e.g. Block C, Rm 112"></div>
            <div class="field" style="margin:0"><label>Phone</label><input name="phone" type="tel" placeholder="080..." autocomplete="tel"></div>
          </div>
          <div class="grid g2" style="gap:12px;margin-top:14px">
            <div class="field" style="margin:0"><label>Department</label><input name="department" placeholder="e.g. Law"></div>
            <div class="field" style="margin:0"><label>Email</label><input name="email" type="email" placeholder="optional" autocomplete="email"></div>
          </div>
          <div class="grid g2" style="gap:12px;margin-top:14px">
            <div class="field" style="margin:0"><label>Password *</label><input name="password" type="password" minlength="6" required autocomplete="new-password"></div>
            <div class="field" style="margin:0"><label>Confirm password *</label><input name="password2" type="password" minlength="6" required autocomplete="new-password"></div>
          </div>
          <button class="btn primary block lg" type="submit" style="margin-top:18px">Create account</button>
          <p class="muted small center" style="margin-top:14px">Already registered? <a href="#" data-switch="login">Log in</a></p>
        </form>`}
      </div>
    </section>
  </div>`;

  $$('.tabs button').forEach(b => b.onclick = () => renderAuth(b.dataset.mode));
  $$('[data-switch]').forEach(a => a.onclick = e => { e.preventDefault(); renderAuth(a.dataset.switch); });
  $$('.hall-option input').forEach(r => r.onchange = () => {
    $$('.hall-option').forEach(l => l.className = 'hall-option');
    r.closest('.hall-option').classList.add('sel-' + r.value);
  });
  const showErr = m => { $('#authErr').innerHTML = m ? `<div class="error-box">${esc(m)}</div>` : ''; };

  const lf = $('#loginForm');
  if (lf) lf.onsubmit = async e => {
    e.preventDefault(); showErr('');
    const btn = lf.querySelector('button[type=submit]'); setBusy(btn, true, 'Logging in…');
    try {
      const d = await api('POST', '/api/occupant/login', Object.fromEntries(new FormData(lf)));
      Store.set(TK, d.token); me = d.occupant;
      toast(`Welcome back, ${me.fullName.split(' ')[0]}!`, 'success');
      navigate('#/occupant/dashboard');
    } catch (err) { showErr(err.message); setBusy(btn, false); }
  };
  const sf = $('#signupForm');
  if (sf) sf.onsubmit = async e => {
    e.preventDefault(); showErr('');
    const data = Object.fromEntries(new FormData(sf));
    if (!data.hall) return showErr('Please select your hall.');
    if (data.password !== data.password2) return showErr('Passwords do not match.');
    const btn = sf.querySelector('button[type=submit]'); setBusy(btn, true, 'Creating account…');
    try {
      const d = await api('POST', '/api/occupant/signup', data);
      Store.set(TK, d.token); me = d.occupant;
      toast('Account created. Welcome to AngloMoz!', 'success');
      navigate('#/occupant/dashboard');
    } catch (err) { showErr(err.message); setBusy(btn, false); }
  };
}

/* -------------------------- DASHBOARD (home screen) -------------------------- */
async function renderDashboard() {
  stopQuiz();
  renderNav();
  app.innerHTML = `<div class="container" style="padding-bottom:50px">
    <div class="welcome ${esc(me.hall)}">
      <img src="${HALL_LOGO[me.hall]}" alt="" style="${me.hall === 'Mozambique' ? 'object-fit:cover' : ''}">
      <div style="flex:1;min-width:0">
        <div class="muted small">Welcome back,</div>
        <h2 style="font-size:1.6rem;margin:2px 0 6px">${esc(me.fullName)}</h2>
        <div class="row small muted">${hallTag(me.hall)} <span>${esc(me.matricNo)}</span> <span>· ${esc(me.room)}</span></div>
        <div class="row small" style="margin-top:8px;gap:8px" id="myBadges"></div>
      </div>
      <div class="my-stats" id="myStats"></div>
    </div>
    <div id="certReady"></div>
    <div class="dash-grid">
      <section>
        <div class="spread" style="margin-bottom:14px"><h2 style="margin:0">My Quizzes</h2>
          <div class="row"><span class="muted small" id="qcount"></span><button class="btn sm" id="refreshBtn">↻ Refresh</button></div></div>
        <div id="quizList"><div class="loading"><span class="spinner"></span></div></div>
      </section>
      <aside>
        <div class="card" id="standingsCard"><div class="loading"><span class="spinner"></span></div></div>
        <div class="card" style="margin-top:16px" id="lbCard"><div class="loading"><span class="spinner"></span></div></div>
      </aside>
    </div>
  </div>`;
  $('#refreshBtn').onclick = renderDashboard;
  loadQuizList();
  loadHomeBoards();
  call('GET', '/api/occupant/certificates').then(c => {
    const box = $('#certReady'); if (!box) return;
    const ready = [c.award.certificate, c.participation.certificate].filter(Boolean);
    if (!ready.length) return;
    const w = c.award.certificate;
    box.innerHTML = `<a class="cert-ready" href="#/occupant/profile"><span style="font-size:2rem">${w ? ['1st', '2nd', '3rd', '4th', '5th'][w.rank - 1] : ''}</span><div style="flex:1"><b>${w ? `Congratulations! You finished ${PLACE_TXT[w.rank - 1]} overall.` : 'Your Certificate of Participation is ready!'}</b><div class="small">${ready.length === 2 ? 'Your winner\u2019s certificate and your Certificate of Participation are approved.' : 'It has been approved.'} Tap to view, download or print.</div></div><span class="btn sm">Open →</span></a>`;
  }).catch(() => {});
  if (false) { // the "What's new" tutorial is for admins only
    window.__occTourShown = true;
    setTimeout(() => { if (!quizState && $('#quizList')) Tour.show('occupant', { onDone: () => { me.tourSeen = Tour.OCC_VERSION; call('POST', '/api/occupant/tour-seen', { version: Tour.OCC_VERSION }).catch(() => {}); } }); }, 500);
  }
}

async function loadQuizList() {
  try {
    const [{ quizzes, serverNow }, fin] = await Promise.all([call('GET', '/api/occupant/quizzes'), call('GET', '/api/occupant/final').catch(() => null)]);
    if (!$('#quizList')) return;
    const finalHtml = fin ? `<div id="finalCardBox">${finalCard(fin)}</div>` : '<div id="finalCardBox"></div>';
    watchFinalCard(fin);
    $('#qcount').textContent = `${quizzes.length} quiz${quizzes.length === 1 ? '' : 'zes'}`;
    if (!quizzes.length) {
      $('#quizList').innerHTML = finalHtml + `<div class="card empty"><h3>No quizzes yet</h3><p>Quizzes for <b>${esc(me.hall)} Hall</b> will appear here when the organisers publish them.</p></div>`;
      $$('[data-final]').forEach(b => b.onclick = () => Router.go('#/occupant/final'));
      return;
    }
    $('#quizList').innerHTML = finalHtml + `<div class="grid g2">${quizzes.map(q => quizCard(q, serverNow)).join('')}</div>`;
    $$('[data-start]').forEach(b => b.onclick = () => startQuizPrompt(quizzes.find(q => q.id === b.dataset.start)));
    $$('[data-final]').forEach(b => b.onclick = () => Router.go('#/occupant/final'));
    $$('[data-result]').forEach(b => b.onclick = () => Router.go(`#/occupant/result/${b.dataset.result}`));
    $$('[data-lb]').forEach(b => b.onclick = () => Router.go(`#/occupant/leaderboard/${b.dataset.lb}`));
  } catch (e) {
    if ($('#quizList')) $('#quizList').innerHTML = `<div class="card error-box">${esc(e.message)}</div>`;
  }
}

// The Final card on the dashboard updates by itself (e.g. it switches to LIVE the moment the judges start)
let finalCardUnsub = null, finalCardKey = '';
function watchFinalCard(fin) {
  if (finalCardUnsub) finalCardUnsub();
  const keyOf = f => (f ? JSON.stringify([f.status, f.qualified, f.test, f.round && f.round.index, f.champion, f.myHallAnnounced, f.finalists, f.official]) : '');
  finalCardKey = keyOf(fin);
  finalCardUnsub = FinalStage.subscribe(async () => {
    const box = $('#finalCardBox');
    if (!box) { finalCardUnsub && finalCardUnsub(); finalCardUnsub = null; return; }
    try {
      const f = await call('GET', '/api/occupant/final'), k = keyOf(f);
      if (k === finalCardKey || !$('#finalCardBox')) return;
      finalCardKey = k; $('#finalCardBox').innerHTML = finalCard(f);
      $$('[data-final]').forEach(b => b.onclick = () => Router.go('#/occupant/final'));
    } catch {}
  });
}

async function loadHomeBoards() {
  let d;
  try { d = await call('GET', '/api/occupant/home'); } catch (e) { if ($('#lbCard')) $('#lbCard').innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  if (!$('#lbCard')) return;
  // My stats in welcome card
  $('#myStats').innerHTML = d.myRank ? `
      <div><b>#${d.myRank.rank}</b><span>in ${esc(me.hall)}</span></div>
      <div><b>${d.myRank.score}</b><span>points</span></div>
      <div><b>${d.myRank.quizzes}</b><span>quiz${d.myRank.quizzes === 1 ? '' : 'zes'}</span></div>`
    : `<div><b>—</b><span>No score yet</span></div>`;
  if (d.badges && $('#myBadges')) $('#myBadges').innerHTML = `<a href="#/occupant/profile" class="row" style="gap:8px;color:inherit" title="See all badges">${d.badges.earned.length ? `<span class="mini-badges">${d.badges.earned.map(b => `<span class="badge-ico" title="${esc(b.name)}" style="width:26px;height:26px;font-size:.62rem">${esc(b.icon)}</span>`).join('')}</span>` : '<span class="dim">No badges yet. Take a quiz to earn your first!</span>'}<span class="gold">${d.badges.earned.length}/${d.badges.total} badges →</span></a>`;
  // Hall standings
  const [A, M] = d.standings; const sum = (A.points + M.points) || 1;
  $('#standingsCard').innerHTML = `
    <h3 style="margin-bottom:12px">Hall Standings</h3>
    <div class="spread small" style="margin-bottom:6px"><span>${hallTag('Angola')}</span><b style="color:#ff4d6d;font-size:1.2rem">${A.points}</b></div>
    <div class="spread small" style="margin-bottom:10px"><span>${hallTag('Mozambique')}</span><b style="color:#2fd3a5;font-size:1.2rem">${M.points}</b></div>
    <div class="bar"><div class="a" style="width:${A.points / sum * 100}%"></div><div class="m" style="width:${M.points / sum * 100}%"></div></div>
    <div class="spread dim small" style="margin-top:8px"><span>avg ${A.average}%</span><span>avg ${M.average}%</span></div>`;
  // Leaderboard card with tabs
  const tabs = [{ id: 'hall', title: `${me.hall} ranking` }, { id: 'overall', title: `Overall Top ${d.overall ? d.overall.topAwards : 5} (whole competition)` }].concat(d.boards.map(b => ({ id: b.id, title: b.title })));
  $('#lbCard').innerHTML = `
    <div class="spread" style="margin-bottom:10px"><h3 style="margin:0">Leaderboard</h3></div>
    <select id="lbSelect" style="margin-bottom:12px">${tabs.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</select>
    <div id="lbBody"></div>`;
  const showHall = () => {
    const rows = d.hallRanking;
    $('#lbBody').innerHTML = rows.length ? `<p class="dim small" style="margin-bottom:8px">Total points of ${esc(me.hall)} occupants across all quizzes.</p>${miniBoard(rows.map(r => ({ ...r, extra: `${r.quizzes} quiz${r.quizzes === 1 ? '' : 'zes'}` })))}`
      : `<div class="empty small" style="padding:20px">No scores yet. Be the first on the board!</div>`;
  };
  const showQuiz = async id => {
    $('#lbBody').innerHTML = `<div class="loading" style="padding:20px"><span class="spinner"></span></div>`;
    try {
      const lb = await call('GET', `/api/occupant/leaderboard/${id}`);
      if (!$('#lbBody')) return;
      $('#lbBody').innerHTML = (lb.rows.length ? miniBoard(lb.rows.map(r => ({ ...r, extra: fmtDuration(r.timeTakenSec) }))) : `<div class="empty small" style="padding:20px">No submissions yet.</div>`)
        + `<div style="margin-top:10px"><a class="btn ghost sm block" href="#/occupant/leaderboard/${id}">View full leaderboard →</a></div>`;
    } catch (e) { $('#lbBody').innerHTML = `<div class="error-box">${esc(e.message)}</div>`; }
  };
  const showOverall = () => {
    const o = d.overall;
    if (!o || !o.rows.length) { $('#lbBody').innerHTML = `<div class="empty small" style="padding:20px">The overall ranking starts when the first counted quiz closes.</div>`; return; }
    const rows = o.rows.slice(); if (o.me && !rows.some(r => r.me)) rows.push(o.me);
    $('#lbBody').innerHTML = `<p class="dim small" style="margin-bottom:8px">Both halls together, all counted quizzes combined (${o.closedQuizzes} closed). The <b>Top ${o.topAwards}</b> get winners' certificates${o.approved ? ' <span class="chip ok">✓ Official</span>' : o.stillOpen ? ' · can still change' : ''}.</p>${miniBoard(rows.map(r => ({ ...r, extra: `${r.quizzes} quiz${r.quizzes === 1 ? '' : 'zes'}` })), o.topAwards)}`;
  };
  $('#lbSelect').onchange = e => e.target.value === 'hall' ? showHall() : e.target.value === 'overall' ? showOverall() : showQuiz(e.target.value);
  showHall();
}

function miniBoard(rows, topLine) {
  const top = rows.slice(0, 10);
  const mine = rows.find(r => r.me);
  if (mine && !top.includes(mine)) top.push(mine);
  return `<div class="mini-board">${top.map(r => `
    <div class="mb-row ${r.me ? 'me' : ''} ${topLine && r.rank <= topLine ? 'top-award' : ''}">
      <span class="mb-rank">${r.rank <= 3 ? ['1st', '2nd', '3rd'][r.rank - 1] : r.rank}</span>
      <span class="mb-name">${esc(r.name)}${r.me ? ' <span class="badge done" style="font-size:.65rem">You</span>' : ''}<small>${r.hall && r.hall !== me.hall ? hallTag(r.hall) + ' ' : ''}${esc(r.extra || '')}</small></span>
      <b class="mb-score">${r.score}<span class="dim">/${r.total}</span></b>
    </div>`).join('')}</div>`;
}

function quizCard(q, now) {
  const a = q.attempt;
  let status = q.status, action = '', info = '';
  if (a && a.submitted) {
    status = 'done';
    info = `<div><span class="score">${a.score}</span><span class="muted"> / ${a.total} points</span></div>
      ${a.submitReason === 'left_page' ? `<div class="small" style="color:#ff9aab">Auto-submitted: you left the quiz page</div>` : ''}
      <div class="small ${q.correctionsAvailable ? '' : 'dim'}">${q.correctionsAvailable ? 'Corrections available' : q.answerMode === 'hidden' ? 'Corrections not released' : 'Corrections after the quiz closes'}</div>`;
    action = `<button class="btn primary sm" data-result="${a.id}">Score &amp; corrections</button>`;
  } else if (a && !a.submitted) {
    info = `<div class="gold small">In progress, ${Math.max(0, Math.ceil((a.endsAt - now) / 60000))} min left</div>`;
    action = `<button class="btn primary sm" data-start="${q.id}">Resume quiz</button>`;
  } else if (q.status === 'open') {
    action = `<button class="btn primary sm" data-start="${q.id}">Start quiz</button>`;
    if (q.endAt) info = `<div class="small muted">Closes ${relTime(q.endAt, now)}</div>`;
  } else if (q.status === 'upcoming') {
    info = `<div class="small" style="color:#7bb8f0">Opens ${relTime(q.startAt, now)} · ${fmtDate(q.startAt)}</div>`;
    action = `<button class="btn sm" disabled>Not open yet</button>`;
  } else {
    info = `<div class="small muted">You didn't take this quiz.</div>`;
  }
  if (q.showLeaderboard && (q.status === 'closed' || (a && a.submitted))) action += `<button class="btn ghost sm" data-lb="${q.id}">Leaderboard</button>`;
  const badge = status === 'done' ? `<span class="badge done">✓ Taken</span>` : statusBadge(status);
  return `<div class="card quiz-card">
    <div class="spread">${badge}<span class="row" style="gap:6px">${audienceTag(q.audience)}</span></div>
    <h3 style="margin:4px 0 0">${esc(q.title)}</h3>
    ${q.description ? `<p class="muted small" style="margin:0">${esc(q.description)}</p>` : ''}
    <div class="meta"><span>${q.timeLimit} min</span><span>${q.questionCount} questions${q.poolSize > q.questionCount ? ` <span class="dim" title="Everyone gets a different random set">(random from ${q.poolSize})</span>` : ''}</span><span>${q.poolSize > q.questionCount ? '~' : ''}${q.totalPoints} pts</span>${q.strictMode ? '<span title="Leaving the page submits the quiz">Strict</span>' : ''}</div>
    ${info}
    <div class="actions">${action}</div>
  </div>`;
}

async function startQuizPrompt(q) {
  if (!q.attempt) {
    const ok = await confirmBox(`Start "${q.title}"?`,
      `You'll have <b>${q.timeLimit} minutes</b> for <b>${q.questionCount} questions</b>.<br><br>
       • You can take this quiz <b>only once</b>.<br>
       ${q.strictMode ? `• <b style="color:#ff9aab">Do not leave this page.</b> Switching tabs or apps, minimising, refreshing or closing the page <b>submits your quiz immediately</b>.<br>
       • Copying, highlighting and right-click are disabled.<br>` : '• The timer keeps running if you leave the page.<br>'}
       • Answers save automatically and are submitted when time runs out.<br><br>
       Close other apps and turn off notifications before you start.`, { okText: 'I understand, start' });
    if (!ok) return;
  }
  Router.go(`#/occupant/quiz/${q.id}`);
}

/* ---------------------------- THE GRAND FINAL (live, run by the judges) ---------------------------- */
let finalMount = null;
const stopFinalPoll = () => { if (finalMount) finalMount.stop(); finalMount = null; document.body.classList.remove('final-live'); };
const FINAL_STATE = { setup: ['upcoming', 'Coming soon'], live: ['open', 'LIVE NOW'], ended: ['closed', 'Finished'] };
const initials = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
// The Final card at the top of "My Quizzes"
function finalCard(f) {
  // While the admins run a rehearsal, ordinary occupants only see a short note (the real Final has not started)
  if (f.test && !me.test) return `<div class="card final-card setup"><div class="spread"><span class="badge upcoming">Rehearsal</span><span class="hall-tag both">Both halls</span></div>
    <h3 style="margin:8px 0 4px">The admins are testing the Final</h3><div class="final-q wait">This is a practice run with test accounts. Nothing in it counts, and the real Final has not started yet.</div></div>`;
  const [cls, label] = FINAL_STATE[f.status] || FINAL_STATE.setup;
  const mine = f.status === 'setup' ? f.finalists && f.finalists[me.hall] : f.myHallAnnounced;
  let line;
  if (f.qualified) line = `<div class="final-q yes"><b>You qualified for the Final!</b> You represent ${esc(me.hall)} Hall.${f.status === 'live' ? ' <b>Open the Final page now.</b>' : ''}</div>`;
  else if (mine) line = `<div class="final-q no">Not selected this time. ${esc(me.hall)} Hall has named its finalists. Come and cheer them on!</div>`;
  else line = `<div class="final-q wait">${esc(me.hall)} Hall hasn't announced its finalists yet. Each hall admin picks 4 or 5 of the highest scorers. Check back here to see if you qualify.</div>`;
  const R = f.round, when = f.status === 'live' && R ? `Round ${R.index + 1} of ${f.rounds.length}: ${esc(R.name)}` : f.status === 'ended' ? (f.champion === 'tie' ? 'It ended in a tie!' : `${esc(f.champion || '')} Hall won the Final`) : `${f.plan.length} rounds: ${f.plan.map(r => esc(r.name)).join(', ')}`;
  return `<div class="card final-card ${f.status}">
    <div class="spread"><span class="badge ${cls}">${label}</span><span class="hall-tag both">Both halls</span></div>
    <div style="min-width:0;margin-top:6px"><h3 style="margin:0">${esc(f.title)}</h3><div class="muted small">Angola vs Mozambique finalists &middot; ${when}</div></div>
    ${line}
    <div class="actions"><button class="btn ${f.status === 'live' ? 'primary' : ''}" data-final="go">${f.status === 'live' ? (f.qualified ? 'Go to the Final now' : 'Watch live') : f.status === 'ended' ? 'See the results' : 'Open the Final page'}</button></div>
  </div>`;
}
async function renderFinal() {
  stopQuiz();
  renderNav();
  app.innerHTML = `<div class="container fs-page" style="padding:22px 0 60px">
    <div class="spread" style="margin-bottom:10px"><div><h1 style="margin:0" id="fTitle">The Final</h1><div class="muted small" id="fSub">Angola Hall vs Mozambique Hall</div></div><a href="#/occupant/dashboard" class="muted small">&larr; My home</a></div>
    <div id="fMine"></div>
    <div id="fStage"><div class="loading"><span class="spinner"></span></div></div></div>`;
  let celebrated = false, sending = false;
  const post = async (url, body, okMsg) => {
    if (sending) return; sending = true;
    $$('.fs-opt, [data-pick], [data-skip]').forEach(b => { b.disabled = true; });
    try { await call('POST', url, body); if (okMsg) toast(okMsg, 'success', 1500); }
    catch (e) { if (!/moved on/i.test(e.message)) toast(e.message, 'error', 4000); }
    sending = false; finalMount && finalMount.refresh();
  };
  // "Are you sure?" (the clock keeps running). Without a confirm box (speed round) the tap answers straight away.
  const askSure = (b, sel, send, o) => {
    const sure = b.closest('.fs-q') && b.closest('.fs-q').querySelector('.fs-sure');
    if (!sure) { b.classList.add('mine'); return send(); }
    $$(sel).forEach(x => x.classList.toggle('sel', x === b));
    sure.hidden = false; sure.querySelector('[data-sure-l]').textContent = letter(o);
    sure.querySelector('[data-sure-no]').onclick = () => { sure.hidden = true; $$(sel).forEach(x => x.classList.remove('sel')); };
    sure.querySelector('[data-sure-yes]').onclick = () => { sure.hidden = true; b.classList.add('mine', 'locking'); send(); };
    sure.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  finalMount = FinalStage.mount({
    el: $('#fStage'), interval: 1200,
    fetch: () => call('GET', '/api/occupant/final'),
    key: st => FinalStage.focusKey(st),
    render: st => FinalStage.html(st, { onAnswer: true }),
    after: (st, changed) => {
      // Strict mode while this finalist is answering (board question open for them, or a self-paced round running)
      const m = st.me || {};
      const answering = st.status === 'live' && (m.canAnswer || (m.self && !m.self.done && st.run && st.run.phase === 'running' && (!m.self.speed || m.self.turn === 'playing')));
      document.body.classList.toggle('final-live', st.status === 'live' && !!m.playing);
      document.body.dataset.finalAnswering = answering ? '1' : '';
      if (!changed) return;
      $('#fTitle').textContent = st.title;
      const [cls, label] = FINAL_STATE[st.status] || FINAL_STATE.setup;
      $('#fSub').innerHTML = `<span class="badge ${cls}">${label}</span> Angola Hall vs Mozambique Hall`;
      $('#fMine').innerHTML = st.status === 'setup' ? `<div class="final-q ${st.qualified ? 'yes' : 'wait'}" style="margin-bottom:14px">${st.qualified ? '<b>You are a finalist!</b> Keep this page open on the day. In the Normal round you pick a number from the board when it is your turn; in the Team round your hall takes turns and each turn goes to the next member, so you get your own question; in the Speed round you play alone when your turn comes (Angola and Mozambique alternate). Scores stay secret until the final reveal. The top 2 of each hall then play the final stage. <b>Do not leave this page</b> while answering: that question is forfeited.' : 'Only the finalists answer. Everyone can follow the Final live here.'}</div>`
        : st.status === 'live' && st.qualified && m.player && !m.out ? '<div class="final-q yes" style="margin-bottom:14px">Stay on this page. Leaving it while you are answering forfeits that question. Copying is disabled.</div>' : '';
      $$('[data-pick]').forEach(b => b.onclick = () => post('/api/occupant/final/pick', { n: +b.dataset.pick }, `You picked number ${b.dataset.pick}.`));
      // Normal and Team rounds: tap to choose, then confirm "Yes, lock it in"
      $$('[data-opt]').forEach(b => b.onclick = () => askSure(b, '[data-opt]', () => post('/api/occupant/final/answer', { questionId: b.dataset.q, option: +b.dataset.opt }, `Answer ${letter(+b.dataset.opt)} locked in.`), +b.dataset.opt));
      // Speed round: one tap answers and moves on. Final stage: tap, then confirm.
      $$('[data-sopt]').forEach(b => b.onclick = () => askSure(b, '[data-sopt]', () => post('/api/occupant/final/answer', { questionId: b.dataset.q, option: +b.dataset.sopt }), +b.dataset.sopt));
      $$('[data-skip]').forEach(b => b.onclick = () => post('/api/occupant/final/skip', { questionId: b.dataset.skip }));
      if (!celebrated && st.status === 'ended' && st.champion === me.hall && window.Certificates) { celebrated = true; setTimeout(() => Certificates.celebrate(), 500); }
    },
    onError: e => { if (!$('#fStage .fs-strip, #fStage .fs-plan')) $('#fStage').innerHTML = `<div class="card error-box">${esc(e.message)}</div>`; },
  });
}
// Leaving the page while answering forfeits that question (finalists only)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && document.body.dataset.finalAnswering === '1' && Router.current === '#/occupant/final') {
    const t = Store.get(TK);
    try { fetch('/api/occupant/final/leave', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Auth-Token': t }, body: '{}', keepalive: true }); } catch {}
  }
});
['copy', 'cut', 'contextmenu', 'selectstart'].forEach(ev => document.addEventListener(ev, e => {
  if (document.body.classList.contains('final-live') && Router.current === '#/occupant/final') e.preventDefault();
}));

/* ---------------------------- EXAM MODE (anti-cheat) ---------------------------- */
let lastCopyWarn = 0;
function blockEvent(e) {
  if (!quizState) return;
  e.preventDefault();
  if (Date.now() - lastCopyWarn > 2500) { lastCopyWarn = Date.now(); toast('Copying, highlighting and right-click are disabled during the quiz.', 'error'); }
}
function blockKeys(e) {
  if (!quizState) return;
  const k = (e.key || '').toLowerCase();
  if ((e.ctrlKey || e.metaKey) && ['a', 'c', 'x', 'v', 'p', 's', 'u', 'f'].includes(k)) return blockEvent(e);
  if (k === 'f12' || k === 'printscreen' || ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k))) return blockEvent(e);
}
let blurTimer = null;
function onVisibility() {
  if (!quizState || quizState.submitting) return;
  if (document.visibilityState === 'hidden') leaveQuiz('tab_hidden');
}
function onBlur() {
  if (!quizState || quizState.submitting || !quizState.quiz.strictMode) return;
  clearTimeout(blurTimer);
  blurTimer = setTimeout(() => { if (quizState && !document.hasFocus()) leaveQuiz('window_blur'); }, 1200);
}
function onFocus() { clearTimeout(blurTimer); }
function onPageHide() { if (quizState && !quizState.submitting) leaveQuiz('page_closed', true); }

function enableExamMode() {
  document.body.classList.add('exam-mode');
  ['copy', 'cut', 'paste', 'contextmenu', 'selectstart', 'dragstart'].forEach(ev => document.addEventListener(ev, blockEvent, true));
  document.addEventListener('keydown', blockKeys, true);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  window.addEventListener('pagehide', onPageHide);
  if (!quizState.quiz.strictMode) window.onbeforeunload = e => { e.preventDefault(); e.returnValue = ''; };
}
function disableExamMode() {
  document.body.classList.remove('exam-mode');
  ['copy', 'cut', 'paste', 'contextmenu', 'selectstart', 'dragstart'].forEach(ev => document.removeEventListener(ev, blockEvent, true));
  document.removeEventListener('keydown', blockKeys, true);
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('pagehide', onPageHide);
  window.onbeforeunload = null;
  clearTimeout(blurTimer);
  try { window.getSelection().removeAllRanges(); } catch {}
}

// The occupant left the quiz page. Strict mode: submit immediately. Otherwise just record it.
async function leaveQuiz(reason, silent) {
  const st = quizState;
  if (!st || st.submitting) return;
  const token = Store.get(TK);
  const send = () => fetch(`${st.base}/leave`, {
    method: 'POST', keepalive: true, cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Auth-Token': token || '' },
    body: JSON.stringify({ reason, _token: token }),
  });
  if (!st.quiz.strictMode) {
    st.switches = (st.switches || 0) + 1;
    send().catch(() => {});
    setTimeout(() => toast(`You left the quiz page (${st.switches}×). This has been recorded.`, 'error', 4500), 300);
    return;
  }
  st.submitting = true;
  const id = st.attemptId;
  try { await send(); } catch {
    // network hiccup: try again in the background via sendBeacon
    try { navigator.sendBeacon(`${st.base}/leave`, new Blob([JSON.stringify({ reason, _token: token })], { type: 'text/plain' })); } catch {}
  }
  stopQuiz();
  if (silent) return;
  $('.modal-bg')?.remove();
  const m = modal(`<div class="center">
      <h3>Your ${st.quiz.isFinal ? 'Final' : 'quiz'} has been submitted</h3>
      <p class="muted">You left the ${st.quiz.isFinal ? 'Final' : 'quiz'} page, so it was submitted automatically with the answers you had chosen.</p>
      <button class="btn primary" id="seeRes">See my score</button></div>`);
  $('#seeRes').onclick = () => { m.close(); Router.go(st.quiz.isFinal ? '#/occupant/final/result' : `#/occupant/result/${id}`); };
}

/* ---------------------------- QUIZ ---------------------------- */
function stopQuiz() {
  if (quizState && quizState.sidePoll) clearInterval(quizState.sidePoll);
  document.body.classList.remove('final-mode');
  stopFinalPoll();
  if (timerHandle) clearInterval(timerHandle);
  timerHandle = null;
  quizState = null;
  disableExamMode();
}

async function renderQuiz(quizId) {
  stopQuiz();
  renderNav();
  app.innerHTML = `<div class="loading"><span class="spinner"></span> Preparing your quiz…</div>`;
  let d;
  if (quizId === 'final') { Router.go('#/occupant/final'); return; } // v2.3: the Final is played live on the Final page
  const isFinal = false;
  try { d = await call('POST', isFinal ? '/api/occupant/final/start' : `/api/occupant/quizzes/${quizId}/start`); }
  catch (e) {
    if (e.data && e.data.attemptId) { toast(e.message, 'error'); Router.go(isFinal ? '#/occupant/final/result' : `#/occupant/result/${e.data.attemptId}`); return; }
    if (isFinal) { toast(e.message, 'error', 5000); Router.go('#/occupant/final'); return; }
    app.innerHTML = `<div class="container" style="padding:40px 0"><div class="card empty"><h3>${esc(e.message)}</h3><a class="btn" href="#/occupant/dashboard">Back to my home</a></div></div>`;
    return;
  }
  quizState = {
    attemptId: d.attemptId, quiz: d.quiz, questions: d.questions, answers: { ...d.answers },
    base: isFinal ? '/api/occupant/final/attempt' : `/api/occupant/attempts/${d.attemptId}`,
    endsAt: d.endsAt, offset: d.serverNow - Date.now(), idx: 0, saving: Promise.resolve(), pending: 0, submitting: false,
  };
  const firstUnanswered = d.questions.findIndex(q => quizState.answers[q.id] === undefined);
  quizState.idx = firstUnanswered >= 0 ? firstUnanswered : 0;

  app.innerHTML = `
    <div class="quiz-top"><div class="container">
      <div class="spread">
        <div style="min-width:0"><div class="dim small">${isFinal ? 'THE FINAL' : 'Now taking'} ${d.quiz.strictMode ? '· <span style="color:#ff9aab">Strict: don\'t leave this page</span>' : ''}</div><b style="font-size:1.05rem">${esc(d.quiz.title)}</b></div>
        <div class="row"><span class="save-state" id="saveState">All answers saved</span><span class="timer" id="timer">--:--</span></div>
      </div>
      <div class="progress"><div id="prog" style="width:0"></div></div>
    </div></div>
    <div class="container quiz-layout">
      <div id="qArea"></div>
      <aside>
        <div class="card tight">
          <div class="spread" style="margin-bottom:10px"><b>Questions</b><span class="muted small" id="ansCount"></span></div>
          <div class="qnav" id="qnav"></div>
          <button class="btn primary block" id="submitBtn" style="margin-top:16px">Submit quiz</button>
          <p class="hint center">Answers save automatically</p>
        </div>
        ${isFinal ? '<div class="card tight" id="finalSide" style="margin-top:14px"><div class="dim small">Loading live progress…</div></div>' : ''}
      </aside>
    </div>`;
  $('#submitBtn').onclick = () => submitQuiz(false);
  enableExamMode();
  renderQuestion();
  tick();
  timerHandle = setInterval(tick, 250);
}

function tick() {
  if (!quizState) return;
  const left = quizState.endsAt - (Date.now() + quizState.offset);
  const el = $('#timer');
  if (!el) return;
  const s = Math.max(0, Math.ceil(left / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  el.textContent = (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(sec).padStart(2, '0');
  el.className = 'timer' + (s <= 30 ? ' danger' : s <= 120 ? ' warn' : '');
  if (left <= 0 && !quizState.submitting) submitQuiz(true);
}

function renderQuestion() {
  const st = quizState;
  const q = st.questions[st.idx];
  const total = st.questions.length;
  const chosen = st.answers[q.id];
  $('#qArea').innerHTML = `
    <div class="card question-card">
      <div class="spread"><span class="qnum">Question ${st.idx + 1} of ${total}</span><span class="dim small">${q.points} pt${q.points > 1 ? 's' : ''}</span></div>
      <div class="qtext">${esc(q.text)}</div>
      <div id="opts">${q.options.map((o, i) => `
        <div class="option ${chosen === i ? 'selected' : ''}" data-i="${i}" role="button" tabindex="0">
          <span class="letter">${letter(i)}</span><span>${esc(o)}</span>
        </div>`).join('')}
      </div>
      <div class="spread" style="margin-top:18px">
        <button class="btn" id="prevBtn" ${st.idx === 0 ? 'disabled' : ''}>← Previous</button>
        ${chosen !== undefined ? `<button class="btn ghost sm" id="clearBtn">Clear answer</button>` : '<span></span>'}
        ${st.idx < total - 1 ? `<button class="btn primary" id="nextBtn">Next →</button>` : `<button class="btn green" id="finishBtn">Finish &amp; submit</button>`}
      </div>
      <p class="hint" style="margin-top:12px">Tip: press keys A–${letter(q.options.length - 1)} to choose, ← / → to move.</p>
    </div>`;
  $$('#opts .option').forEach(el => {
    el.onclick = () => choose(+el.dataset.i);
    el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(+el.dataset.i); } };
  });
  $('#prevBtn').onclick = () => go(st.idx - 1);
  if ($('#nextBtn')) $('#nextBtn').onclick = () => go(st.idx + 1);
  if ($('#finishBtn')) $('#finishBtn').onclick = () => submitQuiz(false);
  if ($('#clearBtn')) $('#clearBtn').onclick = () => choose(null);
  renderNavGrid();
}

function renderNavGrid() {
  const st = quizState;
  const answered = st.questions.filter(q => st.answers[q.id] !== undefined).length;
  $('#ansCount').textContent = `${answered}/${st.questions.length} answered`;
  $('#prog').style.width = (answered / st.questions.length * 100) + '%';
  $('#qnav').innerHTML = st.questions.map((q, i) =>
    `<button class="${st.answers[q.id] !== undefined ? 'answered' : ''} ${i === st.idx ? 'current' : ''}" data-i="${i}">${i + 1}</button>`).join('');
  $$('#qnav button').forEach(b => b.onclick = () => go(+b.dataset.i));
}

function go(i) {
  if (!quizState || i < 0 || i >= quizState.questions.length) return;
  quizState.idx = i;
  renderQuestion();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function choose(i) {
  const st = quizState;
  if (!st || st.submitting) return;
  const q = st.questions[st.idx];
  if (i === null) delete st.answers[q.id]; else st.answers[q.id] = i;
  renderQuestion();
  st.pending++;
  updateSaveState();
  st.saving = st.saving.then(() => saveAnswer(q.id, i, 0)).finally(() => { st.pending--; updateSaveState(); });
}

async function saveAnswer(questionId, optionIndex, tries) {
  if (!quizState) return;
  try {
    await call('PUT', `${quizState.base}/answer`, { questionId, optionIndex });
  } catch (e) {
    if (e.status === 403 || e.status === 409) { if (quizState && !quizState.submitting) submitQuiz(true); return; }
    if (tries < 4) { await new Promise(r => setTimeout(r, 800 * (tries + 1))); return saveAnswer(questionId, optionIndex, tries + 1); }
    toast('Could not save your last answer. Check your connection.', 'error');
    quizState && (quizState.unsaved = true);
  }
}
function updateSaveState() {
  const el = $('#saveState');
  if (!el || !quizState) return;
  el.textContent = quizState.pending ? 'Saving…' : quizState.unsaved ? 'Some answers not saved' : '✓ All answers saved';
}

async function submitQuiz(auto) {
  const st = quizState;
  if (!st || st.submitting) return;
  if (!auto) {
    const unanswered = st.questions.filter(q => st.answers[q.id] === undefined).length;
    const ok = await confirmBox(st.quiz.isFinal ? 'Submit your Final?' : 'Submit quiz?', unanswered
      ? `You still have <b>${unanswered} unanswered question${unanswered > 1 ? 's' : ''}</b>. You can't change your answers after you submit.`
      : `You've answered every question. You can't change your answers after you submit.`, { okText: 'Submit now' });
    if (!ok || !quizState || st.submitting) return;
  }
  st.submitting = true;
  if (timerHandle) clearInterval(timerHandle);
  app.insertAdjacentHTML('beforeend', `<div class="modal-bg" id="submitting"><div class="modal center"><div class="spinner" style="width:40px;height:40px;border-width:4px;margin:10px auto 16px"></div><h3>${auto ? "Time's up! Submitting…" : 'Submitting your answers…'}</h3></div></div>`);
  try {
    await st.saving;
    let tries = 0;
    while (true) {
      try { await call('POST', `${st.base}/submit`, { auto: !!auto }); break; }
      catch (e) { if (e.network && tries++ < 5) { await new Promise(r => setTimeout(r, 1500)); continue; } throw e; }
    }
    const id = st.attemptId;
    stopQuiz();
    $('#submitting')?.remove();
    Router.go(st.quiz.isFinal ? '#/occupant/final/result' : `#/occupant/result/${id}`);
  } catch (e) {
    $('#submitting')?.remove();
    st.submitting = false;
    toast(e.message + ' Your answers are saved and will be submitted automatically when time runs out.', 'error', 6000);
  }
}

/* --------------------------- RESULT: score & corrections --------------------------- */
const REASONS = {
  left_page: 'Submitted automatically because you left the quiz page.',
  time_up: 'Submitted automatically when time ran out.',
  quiz_closed: 'Submitted automatically when the admin closed the quiz.',
};
async function renderResult(attemptId) {
  stopQuiz();
  renderNav();
  app.innerHTML = `<div class="loading"><span class="spinner"></span></div>`;
  let r;
  try { r = await call('GET', attemptId === 'final' ? '/api/occupant/final/result' : `/api/occupant/attempts/${attemptId}/result`); }
  catch (e) { app.innerHTML = `<div class="container" style="padding:40px 0"><div class="card empty"><h3>${esc(e.message)}</h3><a class="btn" href="#/occupant/dashboard">Back to my home</a></div></div>`; return; }
  const pct = r.total ? Math.round(r.score / r.total * 100) : 0;
  const msg = pct >= 80 ? 'Outstanding! ' : pct >= 60 ? 'Great job! ' : pct >= 40 ? 'Good effort! ' : 'Keep pushing! ';
  const wrong = r.answered - r.correct;
  const skipped = r.questionCount - r.answered;
  let corrections;
  if (r.review) {
    corrections = `<div class="spread" style="margin:30px 0 14px"><h2 style="margin:0">Corrections</h2>
        <div class="row small"><span class="badge open">✓ ${r.correct} correct</span><span class="badge draft">✗ ${Math.max(0, wrong)} wrong</span><span class="badge closed">${skipped} skipped</span></div></div>
      ${r.review.map((q, n) => `<div class="card question-card review-card ${q.chosen === q.answer ? 'ok' : q.chosen === null ? 'skip' : 'bad'}" style="margin-bottom:14px">
        <div class="spread"><span class="qnum">Question ${n + 1}</span>
          <span class="badge ${q.chosen === q.answer ? 'open' : q.chosen === null ? 'closed' : 'draft'}">${q.chosen === q.answer ? `✓ +${q.points} pt${q.points > 1 ? 's' : ''}` : q.chosen === null ? 'Not answered' : '✗ Wrong'}</span></div>
        <div class="qtext" style="font-size:1.05rem">${esc(q.text)}</div>
        ${q.options.map((o, i) => `<div class="option ${i === q.answer ? 'correct' : i === q.chosen ? 'wrong' : ''}" style="cursor:default">
          <span class="letter">${letter(i)}</span><span>${esc(o)}</span>
          <span class="dim small" style="margin-left:auto">${i === q.answer ? 'Correct answer' : ''}${i === q.chosen && i !== q.answer ? 'Your answer' : ''}${i === q.chosen && i === q.answer ? ' · Your answer' : ''}</span></div>`).join('')}
        ${q.explanation ? `<div class="explain">${esc(q.explanation)}</div>` : ''}
      </div>`).join('')}`;
  } else {
    const when = r.quiz.isFinal ? 'Corrections and the final ranking are released the moment the Final ends. Watch the live scoreboard on the Final page.' : r.quiz.answerMode === 'after_close'
      ? (r.quiz.endAt ? `Corrections will be released when the quiz closes (<b>${fmtDate(r.quiz.endAt)}</b>). Come back then to see the right answers.` : 'Corrections will be released when the admin closes this quiz. Come back later to see the right answers.')
      : 'The admin has chosen not to release corrections for this quiz.';
    corrections = `<div class="card center" style="margin-top:20px;padding:28px"><h3>Corrections not available yet</h3><p class="muted" style="margin:0">${when}</p></div>`;
  }
  app.innerHTML = `<div class="container" style="max-width:860px;padding:26px 0 60px">
    <a href="#/occupant/dashboard" class="muted small">← Back to my home</a>
    <div class="card result-hero" style="margin-top:10px">
      <div class="muted small">${esc(r.quiz.title)}</div>
      <h2 style="margin:6px 0 20px">${msg}</h2>
      <div class="ring" style="--p:${pct}"><div><b>${r.score}</b><span class="muted small">of ${r.total} pts</span></div></div>
      <div class="grid g4" style="max-width:640px;margin:0 auto">
        <div><div class="rs">${pct}%</div><div class="muted small">Score</div></div>
        <div><div class="rs">${r.correct}/${r.questionCount}</div><div class="muted small">Correct</div></div>
        <div><div class="rs">${fmtDuration(r.timeTakenSec)}</div><div class="muted small">Time taken</div></div>
        <div><div class="rs">${r.rank ? '#' + r.rank : '—'}</div><div class="muted small">${r.rank ? `Rank of ${r.participants}` : r.quiz.isFinal ? 'Rank after the Final' : 'Rank hidden'}</div></div>
      </div>
      ${REASONS[r.submitReason] ? `<p class="small" style="margin-top:16px;color:${r.submitReason === 'left_page' ? '#ff9aab' : 'var(--muted)'}">${REASONS[r.submitReason]}</p>` : ''}
      <div class="row" style="justify-content:center;margin-top:22px">
        <a class="btn" href="#/occupant/dashboard">← My home</a>
        ${r.quiz.showLeaderboard ? `<a class="btn primary" href="#/occupant/leaderboard/${r.quiz.id}">Leaderboard</a>` : ''}
        ${r.quiz.isFinal ? '<a class="btn primary" href="#/occupant/final">Final scoreboard</a>' : '<a class="btn" href="#/occupant/profile">My certificates</a>'}
      </div>
      ${r.certNote ? `<p class="small muted" style="margin-top:14px">${esc(r.certNote)}</p>` : ''}
      ${r.newBadges && r.newBadges.length ? `<div style="max-width:520px;margin:20px auto 0;text-align:left"><div class="gold small" style="font-weight:700">New badge${r.newBadges.length > 1 ? 's' : ''} unlocked!</div>${r.newBadges.map(b => `<div class="new-badge"><span class="badge-ico" style="width:44px;height:44px;font-size:.85rem;flex:none">${esc(b.icon)}</span><div><b>${esc(b.name)}</b><div class="muted small">${esc(b.desc)}</div></div></div>`).join('')}</div>` : ''}
    </div>
    ${corrections}
  </div>`;
}

/* ---------------------------- PROFILE (v1.5) ---------------------------- */
/* v2.0 certificates: one Participation certificate (own hall) + overall Top 5 winner's certificate (both halls) */
const PLACE_TXT = ['1st', '2nd', '3rd', '4th', '5th'];
const seenKey = c => 'amz_cert_seen_' + c.code;
function certCards(d) {
  const P = d.participation, A = d.award;
  const card = (cls, icon, title, sub, st, btn) => `<div class="cert-card ${cls} ${st}">
    <div class="cc-ico">${icon}</div>
    <div style="flex:1;min-width:0"><b>${title}</b><div class="muted small">${sub}</div>
      <div style="margin-top:8px">${st === 'approved' ? '<span class="chip ok">✓ Approved, ready to print</span>' : st === 'pending' ? '<span class="chip wait">Awaiting approval</span>' : st === 'withheld' ? '<span class="chip">Not issued</span>' : '<span class="chip">Not earned yet</span>'}</div></div>
    ${btn || ''}</div>`;
  return `<div class="cert-cards">
    ${card('part', 'P', 'Certificate of Participation', esc(P.message), P.status, P.status === 'approved' ? '<button class="btn primary sm" data-mycert="participation">View &amp; print</button>' : '')}
    ${card('award', A.certificate ? ['1st', '2nd', '3rd', '4th', '5th'][A.certificate.rank - 1] : 'TOP5', A.certificate || A.status === 'pending' ? "Winner's Certificate of Recognition" : `Overall Top ${d.topAwards}: winner's certificate`, esc(A.message), A.status, A.status === 'approved' ? '<button class="btn primary sm" data-mycert="award">View &amp; print</button>' : '')}
  </div>
  <p class="dim small" style="margin:10px 0 0">Participation: from your own hall, for taking at least one quiz, approved by your <b>${esc(me.hall)} Hall admin</b>. Winners: the overall <b>Top ${d.topAwards}</b> of the whole competition (all counted quizzes combined), approved by <b>both</b> the Angola and Mozambique admins. Every certificate has a QR code anyone can scan to check it is genuine.</p>`;
}
async function loadMyCerts() {
  const box = $('#myCerts'); if (!box) return;
  let d;
  try { d = await call('GET', '/api/occupant/certificates'); } catch (e) { box.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  if (!$('#myCerts')) return;
  box.innerHTML = certCards(d);
  $$('[data-mycert]').forEach(b => b.onclick = () => {
    const c = b.dataset.mycert === 'award' ? d.award.certificate : d.participation.certificate;
    const fresh = !Store.get(seenKey(c)); Store.set(seenKey(c), '1');
    Certificates.open(c, { celebrate: fresh });
  });
  // First time a certificate is released: celebrate!
  const newOnes = [d.award.certificate, d.participation.certificate].filter(c => c && !Store.get(seenKey(c) + '_party'));
  if (newOnes.length) {
    newOnes.forEach(c => Store.set(seenKey(c) + '_party', '1'));
    Certificates.celebrate();
    const w = newOnes.find(c => c.type === 'award');
    toast(w ? `Congratulations! You finished ${PLACE_TXT[w.rank - 1]} overall. Your winner's certificate is ready!` : 'Your Certificate of Participation is ready!', 'success', 6000);
  }
}
async function renderProfile() {
  stopQuiz();
  renderNav();
  app.innerHTML = `<div class="loading"><span class="spinner"></span></div>`;
  let d;
  try { d = await call('GET', '/api/occupant/profile'); }
  catch (e) { app.innerHTML = `<div class="container" style="padding:40px 0"><div class="card empty"><h3>${esc(e.message)}</h3><a class="btn" href="#/occupant/dashboard">Back</a></div></div>`; return; }
  me = d.occupant;
  const st = d.stats, earned = d.badges.filter(b => b.earned);
  const initials = me.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  app.innerHTML = `<div class="container" style="max-width:1000px;padding:26px 0 60px">
    <div class="spread"><a href="#/occupant/dashboard" class="muted small">← Back to my home</a></div>
    <div class="card welcome ${esc(me.hall)}" style="margin-top:10px">
      <div class="profile-head" style="flex:1">
        <div class="avatar ${esc(me.hall)}">${esc(initials)}</div>
        <div style="flex:1;min-width:220px">
          <h1 style="margin:0 0 6px;font-size:1.7rem">${esc(me.fullName)}</h1>
          <div class="row small muted">${hallTag(me.hall)} <span class="mono">${esc(me.matricNo)}</span> <span>· Room ${esc(me.room)}</span>${me.department ? `<span>· ${esc(me.department)}</span>` : ''}</div>
          <div class="small" style="margin-top:8px">${st.hallRank ? `<b class="gold">#${st.hallRank}</b> <span class="muted">of ${st.hallSize} in ${esc(me.hall)} Hall</span>` : '<span class="muted">Not ranked yet</span>'} · <b>${earned.length}</b><span class="muted">/${d.badges.length} badges</span></div>
        </div>
        <img src="${HALL_LOGO[me.hall]}" alt="" style="width:86px;height:86px;border-radius:12px;${me.hall === 'Mozambique' ? 'object-fit:cover' : 'object-fit:contain'}">
      </div>
    </div>
    <div class="grid g4" style="margin:16px 0">
      <div class="card stat"><div class="v">${st.quizzes}</div><div class="l">Quizzes taken</div></div>
      <div class="card stat"><div class="v gold">${st.points}</div><div class="l">Total points</div></div>
      <div class="card stat"><div class="v">${st.avgPct}%</div><div class="l">Average score</div></div>
      <div class="card stat"><div class="v">${st.accuracy}%</div><div class="l">Accuracy (${st.correct}/${st.questions})</div></div>
    </div>
    <div class="grid g3" style="margin-bottom:16px">
      <div class="card stat"><div class="v">${st.bestRank ? '#' + st.bestRank : '—'}</div><div class="l">Best finish</div></div>
      <div class="card stat"><div class="v">${st.wins}</div><div class="l">Wins</div></div>
      <div class="card stat"><div class="v">${st.podiums}</div><div class="l">Top-3 finishes</div></div>
    </div>
    <div class="card" style="margin-bottom:16px">
      <h2 style="margin:0 0 12px">My certificates</h2>
      <div id="myCerts"><div class="loading" style="padding:20px"><span class="spinner"></span></div></div>
    </div>
    <div class="card" style="margin-bottom:16px">
      <div class="spread" style="margin-bottom:12px"><h2 style="margin:0">Badges</h2><span class="muted small">${earned.length} of ${d.badges.length} unlocked</span></div>
      <div class="badge-grid">${d.badges.map(b => `<div class="badge-card ${b.earned ? 'earned' : 'locked'}" title="${esc(b.desc)}">
        <div class="ico"><span class="badge-ico" style="width:48px;height:48px;font-size:.9rem">${esc(b.icon)}</span></div><div class="nm">${esc(b.name)}</div><div class="ds">${esc(b.desc)}</div>
        <div class="small" style="margin-top:6px">${b.earned ? `<span class="gold">✓ ${b.id === 'hero' ? 'Current' : 'Earned ' + fmtDate(b.earnedAt).split(',')[0]}</span>` : b.progress ? `<span class="dim">${b.progress}</span>` : '<span class="dim">Locked</span>'}</div>
      </div>`).join('')}</div>
    </div>
    <div class="card" style="margin-bottom:16px">
      <h2 style="margin:0 0 12px">My quizzes</h2>
      ${d.history.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Quiz</th><th>Score</th><th class="hide-sm">Correct</th><th>Position</th><th class="hide-sm">Date</th></tr></thead>
        <tbody>${d.history.map(h => `<tr>
          <td><b>${esc(h.title)}</b><div>${audienceTag(h.audience)}</div></td>
          <td><b class="gold">${h.score}</b><span class="dim">/${h.total}</span> <span class="dim small">(${h.pct}%)</span></td>
          <td class="hide-sm">${h.correct}/${h.questionCount}</td>
          <td>${h.rank ? `${h.rank <= 3 ? ['1st', '2nd', '3rd'][h.rank - 1] : '#' + h.rank} <span class="dim small">of ${h.participants}${h.final ? '' : ' (so far)'}</span>` : '<span class="dim">—</span>'}</td>
          <td class="small hide-sm">${fmtDate(h.submittedAt)}</td></tr>`).join('')}
        </tbody></table></div>
`
        : `<div class="empty small" style="padding:20px">You haven't taken any quiz yet.</div>`}
    </div>
    <div class="grid g2">
      <div class="card"><h3>Edit my details</h3>
        <form id="pf" style="margin-top:12px">
          <div class="field"><label>Room number / block *</label><input id="pRoom" value="${esc(me.room || '')}" maxlength="30"></div>
          <div class="field"><label>Department</label><input id="pDept" value="${esc(me.department || '')}" maxlength="100"></div>
          <div class="field"><label>Phone</label><input id="pPhone" value="${esc(me.phone || '')}" maxlength="20"></div>
          <div class="field"><label>Email</label><input id="pEmail" type="email" value="${esc(me.email || '')}" maxlength="120"></div>
          <div class="hint" style="margin:-4px 0 12px">Your name, matric number and hall can only be changed by an admin.</div>
          <button class="btn primary" type="submit">Save details</button>
        </form></div>
      <div class="card"><h3>Change password</h3>
        <form id="pw" style="margin-top:12px">
          <div class="field"><label>Current password</label><input id="pwOld" type="password" autocomplete="current-password"></div>
          <div class="field"><label>New password</label><input id="pwNew" type="password" autocomplete="new-password" minlength="6"></div>
          <div class="field"><label>Repeat new password</label><input id="pwNew2" type="password" autocomplete="new-password"></div>
          <button class="btn" type="submit">Change password</button>
        </form></div>
    </div>
  </div>`;
  loadMyCerts();
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    const btn = e.submitter || $('#pf button'); setBusy(btn, true, 'Saving…');
    try { const r = await call('PATCH', '/api/occupant/profile', { room: $('#pRoom').value, department: $('#pDept').value, phone: $('#pPhone').value, email: $('#pEmail').value }); me = r.occupant; toast('Details saved.', 'success'); }
    catch (err) { toast(err.message, 'error'); }
    setBusy(btn, false);
  };
  $('#pw').onsubmit = async e => {
    e.preventDefault();
    if ($('#pwNew').value !== $('#pwNew2').value) return toast('The new passwords do not match.', 'error');
    const btn = e.submitter || $('#pw button'); setBusy(btn, true, 'Saving…');
    try { await call('POST', '/api/occupant/password', { currentPassword: $('#pwOld').value, newPassword: $('#pwNew').value }); toast('Password changed.', 'success'); $('#pw').reset(); }
    catch (err) { toast(err.message, 'error'); }
    setBusy(btn, false);
  };
}

/* ------------------------- LEADERBOARD (full page) ------------------------- */
async function renderLeaderboard(quizId) {
  stopQuiz();
  renderNav();
  app.innerHTML = `<div class="loading"><span class="spinner"></span></div>`;
  let d;
  try { d = await call('GET', `/api/occupant/leaderboard/${quizId}`); }
  catch (e) { app.innerHTML = `<div class="container" style="padding:40px 0"><div class="card empty"><h3>${esc(e.message)}</h3><a class="btn" href="#/occupant/dashboard">Back</a></div></div>`; return; }
  const [A, M] = d.halls;
  const sum = A.points + M.points || 1;
  const both = d.quiz.audience === 'both';
  app.innerHTML = `<div class="container" style="max-width:960px;padding:26px 0 60px">
    <a href="#/occupant/dashboard" class="muted small">← Back to my home</a>
    <h1 style="margin:8px 0 4px">Leaderboard</h1>
    <div class="row muted">${esc(d.quiz.title)} ${audienceTag(d.quiz.audience)}</div>
    ${both ? `<div class="score-board" style="margin:20px 0">
      <div class="hall-score Angola"><img src="/img/angola.jpg" alt=""><div><div class="muted small">ANGOLA</div><div class="pts">${A.points}</div><div class="dim small">${A.participants} took part · avg ${A.average}%</div></div></div>
      <div class="mid">VS</div>
      <div class="hall-score Mozambique"><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"><div><div class="muted small">MOZAMBIQUE</div><div class="pts">${M.points}</div><div class="dim small">${M.participants} took part · avg ${M.average}%</div></div></div>
    </div>
    <div class="bar" style="margin-bottom:24px"><div class="a" style="width:${A.points / sum * 100}%"></div><div class="m" style="width:${M.points / sum * 100}%"></div></div>` : '<div style="height:18px"></div>'}
    ${d.rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Name</th><th>Hall</th><th>Score</th><th>Time</th></tr></thead>
      <tbody>${d.rows.map(r => `<tr class="${r.me ? 'me' : ''}">
        <td><b>${r.rank <= 3 ? ['1st', '2nd', '3rd'][r.rank - 1] : r.rank}</b></td>
        <td>${esc(r.name)} ${r.me ? '<span class="badge done">You</span>' : ''}</td>
        <td>${hallTag(r.hall)}</td><td><b>${r.score}</b><span class="dim">/${r.total}</span></td><td>${fmtDuration(r.timeTakenSec)}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card empty">No submissions yet.</div>`}
  </div>`;
}

/* ---------------------------- ROUTER ---------------------------- */
function navigate(h) { if (Router.current === h) route(); else Router.go(h); }
async function route() {
  const parts = Router.current.replace(/^#\/?/, '').split('/'); // ['occupant', page, id]
  const page = parts[1], id = parts[2];
  if (!me) {
    if (!Store.get(TK)) return renderAuth(page === 'signup' ? 'signup' : 'login');
    try { me = (await call('GET', '/api/occupant/me')).occupant; } catch { return; }
  }
  if (page === 'final') return renderFinal();
  if (page === 'quiz' && id) return renderQuiz(id);
  if (page === 'result' && id) return renderResult(id);
  if (page === 'leaderboard' && id) return renderLeaderboard(id);
  if (page === 'profile') return renderProfile();
  return renderDashboard();
}
// Asked by the main router before leaving the current view
function leaveGuard(target) {
  if (quizState && !quizState.submitting && !String(target).startsWith('#/occupant/quiz/')) {
    if (quizState.quiz.strictMode) {
      return { title: 'Leave and submit?', message: 'Leaving the quiz page will <b>submit your quiz now</b> with the answers you have chosen so far.', okText: 'Submit & leave', danger: true, onConfirm: () => { leaveQuiz('navigated', true); } };
    }
    return { title: 'Leave this quiz?', message: 'Your timer keeps running. You can come back and resume while time remains.', okText: 'Leave' };
  }
  return null;
}
document.addEventListener('keydown', e => {
  if (!quizState || quizState.submitting || document.querySelector('.modal-bg')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  const q = quizState.questions[quizState.idx];
  const k = e.key.toUpperCase();
  if (k.length === 1 && k >= 'A' && k <= 'Z') { const i = k.charCodeAt(0) - 65; if (i < q.options.length) choose(i); }
  else if (e.key === 'ArrowRight') go(quizState.idx + 1);
  else if (e.key === 'ArrowLeft') go(quizState.idx - 1);
});

window.OccupantPortal = { route, leaveGuard, unmount: stopQuiz, title: 'Occupant Portal' };
})();
