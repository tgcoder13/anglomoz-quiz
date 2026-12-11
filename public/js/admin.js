/* Admin Portal */
(function () {
const TK = 'anglomoz_admin_token';
const app = $('#app');
const nav = $('#nav');
let admin = null;
let editor = null; // quiz being edited
let dirty = false;
const isSuper = () => admin && admin.hall === 'all';
const scopeLabel = h => h === 'all' ? 'Super admin (both halls)' : `${h} Hall admin`;
const audienceTag = a => a === 'both' ? `<span class="hall-tag both">Both halls</span>` : `<span class="hall-tag ${esc(a)}">${esc(a)} only</span>`;
const ANSWER_MODE_LABEL = { immediate: 'Right after submitting', after_close: 'After the quiz closes', hidden: 'Never (hidden)' };
const otherHallName = () => isSuper() ? 'the other hall' : (admin.hall === 'Angola' ? 'Mozambique' : 'Angola');
let pendingQuestions = null; // questions picked on the Suggestions page for a new quiz
let pendingQuizSettings = null; // settings from the random quiz builder
const REASON_LABEL = { submitted: 'Submitted', time_up: 'Time up (auto)', left_page: 'Left page (auto)', quiz_closed: 'Quiz closed (auto)' };

const call = (m, u, b) => api(m, u, b, TK).catch(e => { if (e.status === 401) logout(true); throw e; });

function logout(expired) { window.__adminTourShown = false;
  Store.del(TK);
  admin = null;
  if (expired) toast('Session expired. Please log in again.', 'error');
  navigate('#/admin');
}

/* ---------------------------- LOGIN ---------------------------- */
function renderLogin() {
  nav.innerHTML = `<a class="btn ghost sm" href="#/">Home</a><a class="btn sm" href="#/occupant">Occupant Portal</a>`;
  app.innerHTML = `
  <div class="auth-wrap">
    <aside class="auth-side">
      <div class="logos"><img src="/img/angola-emblem.png" alt=""><img class="flag" src="/img/mozambique.jpg" alt=""></div>
      <div><h2 style="font-size:1.8rem">Admin <span class="gold">Portal</span></h2>
      <p class="muted hide-sm" style="max-width:380px;margin:0 auto">Upload and schedule quizzes, track live submissions, and announce the winning hall.</p></div>
    </aside>
    <section class="auth-main"><div class="auth-box">
      <div id="err"></div>
      <form id="lf">
        <h2>Admin login</h2><p class="muted">Only quiz organisers can log in here.</p>
        <div class="field"><label>Username</label><input name="username" required autocomplete="username"></div>
        <div class="field"><label>Password</label><input name="password" type="password" required autocomplete="current-password"></div>
        <button class="btn primary block lg" type="submit">Log in</button>
      </form>
      <div class="judge-link"><span class="muted small">Are you a judge for the Final?</span> <a class="btn sm" href="#/judge">Judge login</a></div>
    </div></section>
  </div>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); setBusy(btn, true, 'Logging in…');
    try {
      const d = await api('POST', '/api/admin/login', Object.fromEntries(new FormData(e.target)));
      Store.set(TK, d.token); admin = d.admin;
      navigate('#/admin/dashboard');
    } catch (err) { $('#err').innerHTML = `<div class="error-box">${esc(err.message)}</div>`; setBusy(btn, false); }
  };
}

/* ---------------------------- SHELL ---------------------------- */
function shell(active, content) {
  nav.innerHTML = `<span class="muted small hide-sm">Signed in as <b style="color:var(--text)">${esc(admin.username)}</b> · ${admin.hall === 'all' ? '<span class="gold">Super admin</span>' : hallTag(admin.hall)}</span><button class="btn sm" id="lo">Log out</button>`;
  $('#lo').onclick = () => logout();
  const link = (h, ico, label) => `<a href="#/admin/${h}" class="${active === h ? 'active' : ''}">${label}</a>`;
  app.innerHTML = `<div class="admin-layout">
    <nav class="sidebar">
      ${link('dashboard', '', 'Dashboard')}
      ${link('quizzes', '', 'Quizzes')}
      ${link('new', '', 'Upload Quiz')}
      ${link('bank', '', 'Question Bank')}
      ${link('suggestions', '', 'Suggestions <span class="nav-badge" id="sugBadge" hidden></span>')}
      ${link('final', '', 'Final')}
      ${link('certificates', '', 'Certificates <span class="nav-badge" id="certBadge" hidden></span>')}
      ${link('occupants', '', 'Occupants')}
      <div class="sep"></div>
      ${link('settings', '', 'Settings')}
      <a href="javascript:void 0" id="tourLink">What's new</a>
      <a href="#/">View site</a>
    </nav>
    <section class="admin-main" id="main">${content || '<div class="loading"><span class="spinner"></span></div>'}</section>
  </div>`;
  call('GET', '/api/admin/suggestions?count=1').then(d => { const b = $('#sugBadge'); if (b && d.fresh) { b.textContent = d.fresh; b.hidden = false; } }).catch(() => {});
  call('GET', '/api/admin/certificates').then(d => { const b = $('#certBadge'); if (b && d.pendingForMe) { b.textContent = d.pendingForMe; b.hidden = false; } }).catch(() => {});
  $('#tourLink').onclick = () => Tour.show('admin');
  stopFinalTick();
  maybeTour();
  if (admin.tourSeen === Tour.VERSION) setTimeout(maybeFinalReminder, 700);
  return $('#main');
}

/* -------------------------- DASHBOARD -------------------------- */
async function renderDashboard() {
  const main = shell('dashboard');
  try {
    const s = await call('GET', '/api/admin/stats');
    const [SA, SM] = s.standings;
    const ssum = (SA.points + SM.points) || 1;
    main.innerHTML = `
      <div class="spread" style="margin-bottom:20px"><div><h1>Dashboard</h1><p class="muted" style="margin:0">${isSuper() ? 'Overview of the whole AngloMoz competition' : `You manage <b>${esc(admin.hall)} Hall</b> quizzes and occupants only`}</p></div>
        <a class="btn primary" href="#/admin/new">Upload new quiz</a></div>
      <div id="finalBanner"></div>
      ${s.suggestions ? `<a class="sug-banner" href="#/admin/suggestions"><div><b>${s.suggestions} new question suggestion${s.suggestions > 1 ? 's' : ''}</b><div class="muted small">${isSuper() ? 'The halls have shared questions.' : `${otherHallName()} Hall shared questions you can add to your own quizzes.`}</div></div><span class="btn sm primary" style="margin-left:auto">Review →</span></a>` : ''}
      <div class="grid g4">
        <div class="card stat"><div class="v">${s.occupants}</div><div class="l">${isSuper() ? 'Registered occupants' : esc(admin.hall) + ' occupants'}</div></div>
        <div class="card stat"><div class="v">${s.quizzes}</div><div class="l">Quizzes (${s.openQuizzes} live now)</div></div>
        <div class="card stat"><div class="v gold">${s.submissions}</div><div class="l">Submissions</div></div>
        <div class="card stat"><div class="v" style="color:#7bb8f0">${s.inProgress}</div><div class="l">Attempts in progress</div></div>
      </div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card">
          <h3>Hall standings</h3>
          <div class="spread" style="margin:14px 0 8px">${hallTag('Angola')} <b>${SA.points} pts <span class="dim small">· avg ${SA.average}%</span></b></div>
          <div class="spread" style="margin-bottom:12px">${hallTag('Mozambique')} <b>${SM.points} pts <span class="dim small">· avg ${SM.average}%</span></b></div>
          <div class="bar"><div class="a" style="width:${SA.points / ssum * 100}%"></div><div class="m" style="width:${SM.points / ssum * 100}%"></div></div>
          <div class="spread dim small" style="margin-top:12px">${s.byHall.map(h => `<span>${esc(h.hall)}: ${h.count} registered</span>`).join('')}</div>
        </div>
        <div class="card">
          <h3>Recent submissions</h3>
          ${s.recent.length ? s.recent.map(r => `<div class="spread small" style="padding:8px 0;border-top:1px solid var(--border)">
            <div>${esc(r.name)} ${hallTag(r.hall)}<div class="dim">${esc(r.quiz)}${r.submitReason === 'left_page' ? ' · <span style="color:#ff6b81">left page</span>' : ''}</div></div>
            <div style="text-align:right"><b class="gold">${r.score}/${r.total}</b><div class="dim">${relTime(r.submittedAt)}</div></div></div>`).join('')
          : `<p class="muted small">No submissions yet.</p>`}
        </div>
      </div>`;
    call('GET', '/api/admin/final').then(f => {
      const el = $('#finalBanner'); if (!el) return;
      const hall = HALLS_LIST.includes(admin.hall) ? admin.hall : null;
      const todo = f.status === 'live' ? 'The Final is LIVE now. Open the quizmaster screen.' : f.status === 'ended' ? `The Final has ended${f.champion && f.champion !== 'tie' ? `: ${f.champion} Hall won` : ''}. See the results.`
        : `${f.pool.count} of ${f.pool.max} questions in the pool${hall && !f.nominees[hall] ? ' · your finalists are not nominated yet' : ''} · ${f.judgeList.length} of 4 judges. Keep adding your own questions!`;
      el.innerHTML = `<a class="sug-banner final-banner" href="#/admin/final"><div><b>${esc(f.title)}</b><div class="muted small">${esc(todo)}</div></div><span class="btn sm primary" style="margin-left:auto">Open →</span></a>`;
    }).catch(() => {});
  } catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; }
}

/* --------------------------- QUIZZES --------------------------- */
async function renderQuizzes() {
  const main = shell('quizzes');
  try {
    const { quizzes } = await call('GET', '/api/admin/quizzes');
    main.innerHTML = `
      <div class="spread" style="margin-bottom:20px"><div><h1>Quizzes</h1><p class="muted" style="margin:0">${isSuper() ? 'All quizzes for both halls' : `Quizzes for ${esc(admin.hall)} Hall`}. Create, schedule, publish and track them.</p></div>
        <a class="btn primary" href="#/admin/new">Upload new quiz</a></div>
      ${quizzes.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Quiz</th><th>Audience</th><th>Status</th><th>Questions</th><th>Schedule</th><th>Corrections</th><th>Submissions</th><th>Published</th><th></th></tr></thead>
        <tbody>${quizzes.map(q => `<tr>
          <td><b>${esc(q.title)}</b><div class="dim small">${q.timeLimit} min${q.strictMode ? ' · strict' : ''} · by ${esc(q.createdBy || '—')}</div></td>
          <td>${audienceTag(q.audience)}</td>
          <td>${statusBadge(q.status)}</td>
          <td>${q.perPerson < q.questionCount ? `<b>${q.perPerson}</b> <span class="dim">of ${q.questionCount}</span><div class="dim small">per occupant</div>` : `${q.questionCount} <span class="dim">(${q.totalPoints} pts)</span>`}</td>
          <td class="small">${q.startAt ? 'From ' + fmtDate(q.startAt) : 'Opens on publish'}<br><span class="dim">${q.endAt ? 'Until ' + fmtDate(q.endAt) : 'No end date'}</span></td>
          <td class="small">${ANSWER_MODE_LABEL[q.answerMode] || '—'}${q.answerMode === 'after_close' ? (q.status === 'closed' ? ' <span class="badge open">released</span>' : '') : ''}</td>
          <td><b>${q.submissions}</b>${q.inProgress ? ` <span class="dim small">+${q.inProgress} live</span>` : ''}</td>
          <td><label class="check"><input type="checkbox" data-pub="${q.id}" ${q.published ? 'checked' : ''}> ${q.published ? 'Yes' : 'No'}</label></td>
          <td><div class="row" style="flex-wrap:nowrap">
            <a class="btn sm" href="#/admin/results/${q.id}">Results</a>
            <a class="btn sm" href="#/admin/edit/${q.id}">Edit</a>
            ${q.status === 'open' ? `<button class="btn danger sm" data-close="${q.id}" data-title="${esc(q.title)}" title="End the quiz now">Close now</button>` : ''}
            <button class="icon-btn" title="Duplicate" data-dup="${q.id}">⧉</button>
            <button class="btn ghost sm" title="Delete" data-del="${q.id}" data-title="${esc(q.title)}">Delete</button>
          </div></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card empty"><h3>No quizzes yet</h3><p>Upload your first quiz to get the competition started.</p><a class="btn primary" href="#/admin/new">Upload a quiz</a></div>`}`;
    $$('[data-pub]').forEach(cb => cb.onchange = async () => {
      try { await call('PATCH', `/api/admin/quizzes/${cb.dataset.pub}/publish`, { published: cb.checked }); toast(cb.checked ? 'Quiz published. Occupants can see it now.' : 'Quiz unpublished.', 'success'); renderQuizzes(); }
      catch (e) { toast(e.message, 'error'); cb.checked = !cb.checked; }
    });
    $$('[data-close]').forEach(b => b.onclick = async () => {
      if (!(await confirmBox('Close quiz now?', `"${esc(b.dataset.title)}" will end immediately. Anyone still taking it will be submitted automatically, and corrections set to "after the quiz closes" will be released.`, { okText: 'Close now', danger: true }))) return;
      try { await call('POST', `/api/admin/quizzes/${b.dataset.close}/close`); toast('Quiz closed.', 'success'); renderQuizzes(); }
      catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-dup]').forEach(b => b.onclick = async () => {
      try { const d = await call('POST', `/api/admin/quizzes/${b.dataset.dup}/duplicate`); toast('Quiz duplicated as a draft.', 'success'); Router.go(`#/admin/edit/${d.quiz.id}`); }
      catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-del]').forEach(b => b.onclick = async () => {
      if (!(await confirmBox('Delete quiz?', `"${esc(b.dataset.title)}" and <b>all its submissions</b> will be permanently deleted.`, { okText: 'Delete', danger: true }))) return;
      try { await call('DELETE', `/api/admin/quizzes/${b.dataset.del}`); toast('Quiz deleted.', 'success'); renderQuizzes(); }
      catch (e) { toast(e.message, 'error'); }
    });
  } catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; }
}

/* ---------------------------- EDITOR ---------------------------- */
function blankQuestion() { return { text: '', options: ['', '', '', ''], answer: null, points: 1, explanation: '' }; }

async function renderEditor(id) {
  const main = shell(id ? 'quizzes' : 'new');
  let attempts = 0;
  if (id) {
    try { const d = await call('GET', `/api/admin/quizzes/${id}`); editor = JSON.parse(JSON.stringify(d.quiz)); attempts = d.attempts; }
    catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  } else {
    editor = { title: '', description: '', timeLimit: 15, startAt: null, endAt: null, audience: isSuper() ? 'both' : admin.hall, answerMode: 'after_close', strictMode: true, shuffleQuestions: true, shuffleOptions: true, questionsPerAttempt: 0, showLeaderboard: true, shareQuestions: true, published: false, questions: [] };
  }
  dirty = false;
  engResult = null;
  if (!id && pendingQuestions) { editor.questions = pendingQuestions; pendingQuestions = null; dirty = true; }
  if (!id && pendingQuizSettings) { if (pendingQuizSettings.title) editor.title = pendingQuizSettings.title; editor.questionsPerAttempt = pendingQuizSettings.questionsPerAttempt || 0; pendingQuizSettings = null; }
  main.innerHTML = `
    <div class="spread" style="margin-bottom:20px">
      <div><h1>${id ? 'Edit quiz' : 'Upload a new quiz'}</h1><p class="muted" style="margin:0">${id ? esc(editor.title) : 'Add questions by hand, upload a CSV, or paste them from a document.'}</p></div>
      <div class="row">
        <button class="btn" id="saveDraft">Save ${editor.published ? '' : 'as draft'}</button>
        ${editor.published ? `<button class="btn ghost" id="unpub">Unpublish</button>` : `<button class="btn primary" id="savePub">Save &amp; publish</button>`}
      </div>
    </div>
    ${attempts ? `<div class="error-box" style="background:#2a2410;border-color:#FCD116;color:var(--gold)">${attempts} occupant(s) have already attempted this quiz. If you change a correct answer, submitted scores are recalculated automatically. Avoid deleting questions while the quiz is live.</div>` : ''}
    <div class="grid" style="grid-template-columns:minmax(0,1fr) 340px;align-items:start" id="edGrid" lang="en-GB" spellcheck="true">
      <div>
        <div class="card" style="margin-bottom:16px">
          <h3>Quiz details</h3>
          <div class="field" style="margin-top:12px"><label>Title *</label><input id="f_title" value="${esc(editor.title)}" placeholder="e.g. Round 1 — General Knowledge"></div>
          <div class="field"><label>Description / instructions</label><textarea id="f_desc" rows="2" placeholder="Shown to occupants before they start">${esc(editor.description)}</textarea></div>
          <div class="grid g3" style="gap:12px">
            <div class="field" style="margin:0"><label>Time limit (minutes) *</label><input id="f_time" type="number" min="1" max="600" value="${editor.timeLimit}"></div>
            <div class="field" style="margin:0"><label>Opens at</label><input id="f_start" type="datetime-local" value="${toLocalInput(editor.startAt)}"><div class="hint">Leave empty to open once published</div></div>
            <div class="field" style="margin:0"><label>Closes at</label><input id="f_end" type="datetime-local" value="${toLocalInput(editor.endAt)}"><div class="hint">Leave empty for no deadline</div></div>
          </div>
          <div class="grid g2" style="gap:12px;margin-top:14px">
            <div class="field" style="margin:0"><label>Who can see this quiz? *</label>
              ${isSuper() ? `<select id="f_aud">
                <option value="both" ${editor.audience === 'both' ? 'selected' : ''}>Both halls (Angola &amp; Mozambique)</option>
                <option value="Angola" ${editor.audience === 'Angola' ? 'selected' : ''}>Angola Hall only</option>
                <option value="Mozambique" ${editor.audience === 'Mozambique' ? 'selected' : ''}>Mozambique Hall only</option>
              </select>` : `<input value="${esc(admin.hall)} Hall only" disabled>`}
              <div class="hint">Occupants of other halls can't see hall-only quizzes at all.</div></div>
            <div class="field" style="margin:0"><label>Release corrections</label>
              <select id="f_mode">
                <option value="after_close" ${editor.answerMode === 'after_close' ? 'selected' : ''}>After the quiz closes (recommended)</option>
                <option value="immediate" ${editor.answerMode === 'immediate' ? 'selected' : ''}>Right after each person submits</option>
                <option value="hidden" ${editor.answerMode === 'hidden' ? 'selected' : ''}>Never (only show score)</option>
              </select>
              <div class="hint">Scores are always shown right away. "After close" stops early finishers sharing answers.</div></div>
          </div>
          <div class="row" style="margin-top:16px;gap:22px">
            <label class="check"><input type="checkbox" id="f_strict" ${editor.strictMode ? 'checked' : ''}> Strict mode: auto-submit if they leave the page; no copying</label>
            <label class="check"><input type="checkbox" id="f_shuffle" ${editor.shuffleQuestions ? 'checked' : ''}> Hard shuffle question order (different for everyone)</label>
            <label class="check"><input type="checkbox" id="f_shopt" ${editor.shuffleOptions ? 'checked' : ''}> Hard shuffle answer options (A–D) for each person</label>
            <label class="check"><input type="checkbox" id="f_lb" ${editor.showLeaderboard ? 'checked' : ''}> Show leaderboard &amp; count towards hall standings</label>
            <label class="check" title="The overall Top 5 of the whole competition get winners' certificates"><input type="checkbox" id="f_overall" ${(editor.countsOverall !== undefined ? editor.countsOverall : editor.audience === 'both') ? 'checked' : ''}> Counts towards the Overall Top 5 (winners' certificates)</label>
            <label class="check" id="shareWrap" ${editor.audience === 'both' ? 'hidden' : ''}><input type="checkbox" id="f_share" ${editor.shareQuestions !== false ? 'checked' : ''}> Share these questions with ${esc(otherHallName())}${isSuper() ? '' : ' Hall'} as suggestions</label>
          </div>
          <div class="hint" id="shareHint" ${editor.audience === 'both' ? 'hidden' : ''}>Shared questions (with answers) show up on the other hall admin's <b>Suggestions</b> page so they can reuse them. Untick to keep this quiz private.</div>
        </div>
        <div class="card" style="margin-bottom:16px" id="perCard">
          <h3>Questions per occupant</h3>
          <p class="muted small" style="margin:4px 0 10px">Upload a big pool of questions and let each occupant get only some of them. Everyone gets a <b>different random set</b> — the website avoids giving the same questions to people in the <b>same room</b>, and spreads questions evenly so no question repeats more than needed.</p>
          <div class="row" style="gap:8px;align-items:center">
            <div class="seg" id="perSeg">${[0, 10, 20, 30].map(n => `<button type="button" data-per="${n}">${n ? n : 'All'}</button>`).join('')}</div>
            <span class="muted small">or</span><input id="f_per" type="number" min="0" style="width:90px" value="${editor.questionsPerAttempt || ''}" placeholder="custom">
          </div>
          <div class="hint" id="perHint"></div>
        </div>
        <div class="spread" style="margin-bottom:12px"><h3 style="margin:0">Questions <span class="muted" id="qcount"></span></h3>
          <div class="row"><button class="btn sm danger" id="clearAll">Clear all</button><button class="btn sm primary" id="addQ">+ Add question</button></div></div>
        <div id="qList"></div>
        <button class="btn block" id="addQ2" style="border-style:dashed">+ Add another question</button>
      </div>
      <aside style="position:sticky;top:90px">
        <div class="card" style="margin-top:16px" id="engCard">
          <h3>English check</h3>
          <p class="muted small" id="engStatus">Checks spelling, grammar and punctuation in the title, questions, options and explanations. It also runs automatically when you save.</p>
          <button class="btn block" id="engBtn">Check English</button>
        </div>
        <div class="card">
          <h3>Bulk upload questions</h3>
          <p class="muted small">Import many questions at once.</p>
          <div class="drop" id="drop"><b>Drop a CSV file here</b><div class="small">or click to choose a file</div></div>
          <input type="file" id="file" accept=".csv,.txt,text/csv,text/plain" class="hidden">
          <div class="row" style="margin-top:10px">
            <button class="btn sm block" id="pasteBtn" style="flex:1">Paste questions as text</button>
          </div>
          <div class="row" style="margin-top:8px">
            <button class="btn sm block" id="sugBtn" style="flex:1">Add from ${esc(otherHallName())}${isSuper() ? '' : "'s"} suggestions</button>
          </div>
          <div class="row" style="margin-top:8px">
            <button class="btn sm block" id="fromBank" style="flex:1">Add from question bank</button>
          </div>
          <div class="row" style="margin-top:8px">
            <button class="btn sm block" id="toBank" style="flex:1">Save these questions to bank</button>
          </div>
          <div class="row" style="margin-top:8px">
            <button class="btn ghost sm" id="tplBtn" style="flex:1">CSV template</button>
            <button class="btn ghost sm" id="fmtBtn" style="flex:1">Formats</button>
          </div>
        </div>
        <div class="card tight" style="margin-top:14px">
          <div class="spread small"><span class="muted">Questions</span><b id="sumQ">0</b></div>
          <div class="spread small" style="margin-top:6px"><span class="muted">Each occupant gets</span><b id="sumPer">all</b></div>
          <div class="spread small" style="margin-top:6px"><span class="muted">Total points</span><b id="sumP">0</b></div>
          <div class="spread small" style="margin-top:6px"><span class="muted">Missing answers</span><b id="sumM">0</b></div>
        </div>
      </aside>
    </div>`;
  if (window.innerWidth < 1100) $('#edGrid').style.gridTemplateColumns = '1fr';

  const bindDetail = (sel, key, fn = v => v) => $(sel).addEventListener('input', e => { editor[key] = fn(e.target.type === 'checkbox' ? e.target.checked : e.target.value); dirty = true; });
  bindDetail('#f_title', 'title'); bindDetail('#f_desc', 'description'); bindDetail('#f_time', 'timeLimit', v => parseInt(v, 10) || 1);
  bindDetail('#f_start', 'startAt', v => v ? new Date(v).toISOString() : null);
  bindDetail('#f_end', 'endAt', v => v ? new Date(v).toISOString() : null);
  let overallTouched = editor.countsOverall !== undefined;
  if ($('#f_aud')) $('#f_aud').addEventListener('change', e => { editor.audience = e.target.value; dirty = true; $('#shareWrap').hidden = $('#shareHint').hidden = editor.audience === 'both'; if (!overallTouched) $('#f_overall').checked = editor.audience === 'both'; });
  $('#f_overall').addEventListener('change', e => { editor.countsOverall = e.target.checked; overallTouched = true; dirty = true; });
  $('#f_share').addEventListener('change', e => { editor.shareQuestions = e.target.checked; dirty = true; });
  $('#sugBtn').onclick = openSuggestionsModal;
  $('#engBtn').onclick = async () => {
    const btn = $('#engBtn'); setBusy(btn, true, 'Checking…');
    try { const d = await runEnglishCheck(); if (d.issues.length) showEnglishReview(d); else toast('No English mistakes found ', 'success'); }
    catch (e) { toast(e.message, 'error'); }
    setBusy(btn, false);
  };
  $('#f_mode').addEventListener('change', e => { editor.answerMode = e.target.value; dirty = true; });
  $$('#perSeg [data-per]').forEach(b => b.onclick = () => { editor.questionsPerAttempt = +b.dataset.per; $('#f_per').value = editor.questionsPerAttempt || ''; dirty = true; updatePer(); });
  $('#f_per').oninput = e => { editor.questionsPerAttempt = Math.max(0, parseInt(e.target.value, 10) || 0); dirty = true; updatePer(); };
  $('#fromBank').onclick = openBankPicker;
  $('#toBank').onclick = async () => {
    const ok = editor.questions.filter(q => q.text.trim() && q.options.filter(o => o.trim()).length >= 2 && q.answer !== null && q.answer !== undefined && String(q.options[q.answer] || '').trim());
    if (!ok.length) return toast('Add complete questions first (text, options and the correct answer).', 'error');
    let tags = []; try { tags = (await loadBank()).tags; } catch {}
    saveToBankDialog(ok, tags, { title: `Save ${ok.length} question(s) to the bank`, onDone: r => {
      // link the editor questions to their bank copies (helps avoid repeats across quizzes)
      const okIdx = r.added.concat(r.skipped.filter(x => x.id)); okIdx.forEach(x => { if (ok[x.index]) ok[x.index].bankId = x.id; }); dirty = true;
    } });
  };
  ['#f_strict:strictMode', '#f_shuffle:shuffleQuestions', '#f_shopt:shuffleOptions', '#f_lb:showLeaderboard'].forEach(s => { const [sel, key] = s.split(':'); $(sel).addEventListener('change', e => { editor[key] = e.target.checked; dirty = true; }); });

  const add = () => { editor.questions.push(blankQuestion()); dirty = true; renderQuestions(); setTimeout(() => { const all = $$('.q-editor textarea'); all[all.length - 1]?.focus(); }, 0); };
  $('#addQ').onclick = add; $('#addQ2').onclick = add;
  $('#clearAll').onclick = async () => { if (editor.questions.length && await confirmBox('Remove all questions?', 'This clears every question from the editor (nothing is saved until you click Save).', { danger: true, okText: 'Clear all' })) { editor.questions = []; dirty = true; renderQuestions(); } };
  $('#saveDraft').onclick = () => saveQuiz(id, editor.published);
  if ($('#savePub')) $('#savePub').onclick = () => saveQuiz(id, true);
  if ($('#unpub')) $('#unpub').onclick = () => saveQuiz(id, false);

  // Bulk upload
  const drop = $('#drop'), file = $('#file');
  drop.onclick = () => file.click();
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); };
  file.onchange = () => { if (file.files[0]) readFile(file.files[0]); file.value = ''; };
  $('#pasteBtn').onclick = pasteDialog;
  $('#tplBtn').onclick = () => downloadFile('anglomoz-quiz-template.csv', toCSV([
    ['question', 'option_a', 'option_b', 'option_c', 'option_d', 'answer', 'points', 'explanation'],
    ['What is the capital of Angola?', 'Luanda', 'Maputo', 'Huambo', 'Benguela', 'A', '1', 'Luanda is the capital and largest city of Angola.'],
    ['What is the capital of Mozambique?', 'Beira', 'Nampula', 'Maputo', 'Luanda', 'C', '1', 'Maputo is the capital of Mozambique.'],
    ['In what year was the University of Ife founded?', '1960', '1962', '1970', '1975', 'B', '2', 'The University of Ife was founded in 1962.'],
  ]));
  $('#fmtBtn').onclick = formatHelp;
  renderQuestions();
}

function renderQuestions() {
  const list = $('#qList');
  if (!list) return;
  const qs = editor.questions;
  $('#qcount').textContent = `(${qs.length})`;
  $('#sumQ').textContent = qs.length;
  $('#sumP').textContent = qs.reduce((s, q) => s + (parseInt(q.points, 10) || 1), 0);
  const missing = qs.filter(q => q.answer === null || q.answer === undefined || q.answer < 0 || q.answer >= q.options.length).length;
  $('#sumM').textContent = missing; $('#sumM').style.color = missing ? '#ff6b81' : '';
  updatePer();
  if (!qs.length) {
    list.innerHTML = `<div class="card empty" style="margin-bottom:14px"><h3>No questions yet</h3><p>Click <b>+ Add question</b>, drop a CSV file, or paste your questions as text.</p></div>`;
    return;
  }
  list.innerHTML = qs.map((q, i) => `
    <div class="q-editor" data-q="${i}">
      <div class="head">
        <span class="qn">Q${i + 1}${q.origin ? ` <span class="origin-tag" title="Added from ${esc(q.origin.title)}">from ${esc(q.origin.hall)}</span>` : ''}${q.bankId ? ` <span class="origin-tag" title="Linked to the question bank">bank</span>` : ''}</span>
        <div class="row" style="gap:4px">
          <label class="small muted" style="margin:0 6px 0 0;display:flex;align-items:center;gap:6px">Points <input type="number" min="1" max="100" value="${q.points || 1}" data-f="points" style="width:70px;padding:.35rem .5rem"></label>
          <button class="icon-btn" title="Move up" data-act="up" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="icon-btn" title="Move down" data-act="down" ${i === qs.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="icon-btn" title="Duplicate" data-act="dup">⧉</button>
          <button class="btn ghost sm" title="Delete" data-act="del">Delete</button>
        </div>
      </div>
      <textarea rows="2" data-f="text" placeholder="Type the question…" style="min-height:60px;margin-bottom:10px">${esc(q.text)}</textarea>
      ${q.options.map((o, j) => `
        <div class="opt-row ${q.answer === j ? 'is-correct' : ''}">
          <input type="radio" name="ans_${i}" title="Mark as correct answer" data-ans="${j}" ${q.answer === j ? 'checked' : ''}>
          <span class="ltr">${letter(j)}</span>
          <input type="text" data-opt="${j}" value="${esc(o)}" placeholder="Option ${letter(j)}">
          ${q.options.length > 2 ? `<button class="icon-btn" data-delopt="${j}" title="Remove option">✕</button>` : ''}
        </div>`).join('')}
      <input type="text" data-f="explanation" value="${esc(q.explanation || '')}" placeholder="Explanation shown in corrections (optional)" style="margin-top:4px;font-size:.88rem">
      <div class="spread" style="margin-top:6px">
        ${q.options.length < 6 ? `<button class="btn ghost sm" data-act="addopt">+ Add option</button>` : '<span></span>'}
        <span class="small ${q.answer === null || q.answer === undefined ? '' : 'muted'}" style="${q.answer === null || q.answer === undefined ? 'color:#ff6b81' : ''}">${q.answer === null || q.answer === undefined ? '● Select the correct answer (radio button)' : '✓ Correct answer: ' + letter(q.answer)}</span>
      </div>
    </div>`).join('');

  $$('.q-editor').forEach(box => {
    const i = +box.dataset.q, q = editor.questions[i];
    box.querySelector('[data-f=text]').oninput = e => { q.text = e.target.value; dirty = true; };
    box.querySelector('[data-f=explanation]').oninput = e => { q.explanation = e.target.value; dirty = true; };
    box.querySelector('[data-f=points]').oninput = e => { q.points = parseInt(e.target.value, 10) || 1; dirty = true; updateSums(); };
    box.querySelectorAll('[data-opt]').forEach(inp => inp.oninput = e => { q.options[+inp.dataset.opt] = e.target.value; dirty = true; });
    box.querySelectorAll('[data-ans]').forEach(r => r.onchange = () => { q.answer = +r.dataset.ans; dirty = true; renderQuestions(); });
    box.querySelectorAll('[data-delopt]').forEach(b => b.onclick = () => {
      const j = +b.dataset.delopt; q.options.splice(j, 1);
      if (q.answer === j) q.answer = null; else if (q.answer > j) q.answer--;
      dirty = true; renderQuestions();
    });
    box.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
      const a = b.dataset.act, Q = editor.questions;
      if (a === 'up' && i > 0) [Q[i - 1], Q[i]] = [Q[i], Q[i - 1]];
      if (a === 'down' && i < Q.length - 1) [Q[i + 1], Q[i]] = [Q[i], Q[i + 1]];
      if (a === 'del') Q.splice(i, 1);
      if (a === 'dup') { const c = JSON.parse(JSON.stringify(q)); delete c.id; Q.splice(i + 1, 0, c); }
      if (a === 'addopt') q.options.push('');
      dirty = true; renderQuestions();
    });
  });
}
function updateSums() { $('#sumP').textContent = editor.questions.reduce((s, q) => s + (parseInt(q.points, 10) || 1), 0); updatePer(); }
function updatePer() {
  if (!$('#perHint')) return;
  const n = editor.questionsPerAttempt || 0, pool = editor.questions.length;
  $$('#perSeg [data-per]').forEach(b => b.classList.toggle('on', +b.dataset.per === n));
  const h = $('#perHint');
  if (!n || n >= pool && pool && n === pool) { h.innerHTML = `Everyone gets <b>all ${pool}</b> question${pool === 1 ? '' : 's'}.`; h.style.color = ''; }
  else if (n > pool) { h.innerHTML = `You chose ${n} per occupant but the pool has only <b>${pool}</b>. Add ${n - pool} more question(s) or lower the number.`; h.style.color = '#ff6b81'; }
  else {
    const ratio = pool / n;
    h.innerHTML = `Each occupant gets <b>${n}</b> random questions out of <b>${pool}</b>. ` + (ratio >= 3 ? 'Great variety: roommates will rarely see the same question.' : ratio >= 2 ? 'Good variety. For even fewer repeats, add more questions (3× is ideal).' : `Little variety: people will share many questions. Aim for at least ${n * 2}–${n * 3} questions in the pool.`);
    h.style.color = ratio >= 2 ? '' : 'var(--gold)';
  }
  if ($('#sumPer')) $('#sumPer').textContent = n && n < pool ? `${n} of ${pool}` : 'all';
}

async function saveQuiz(id, publish, opts = {}) {
  // client-side validation
  const errs = [];
  if (!editor.title.trim()) errs.push('Give the quiz a title.');
  if (!editor.questions.length) errs.push('Add at least one question.');
  if (editor.questionsPerAttempt > editor.questions.length) errs.push(`You set ${editor.questionsPerAttempt} questions per occupant, but there are only ${editor.questions.length} questions. Add more or lower the number.`);
  editor.questions.forEach((q, i) => {
    q.options = q.options.map(o => o.trim());
    const filled = q.options.filter(Boolean);
    if (!q.text.trim()) errs.push(`Question ${i + 1}: question text is empty.`);
    if (filled.length < 2) errs.push(`Question ${i + 1}: needs at least 2 options.`);
    if (q.answer === null || q.answer === undefined || !q.options[q.answer]) errs.push(`Question ${i + 1}: select the correct answer.`);
  });
  if (errs.length) {
    return modal(`<h3>Please fix these first</h3><ul class="muted" style="padding-left:18px;max-height:300px;overflow:auto">${errs.slice(0, 15).map(e => `<li>${esc(e)}</li>`).join('')}${errs.length > 15 ? `<li>…and ${errs.length - 15} more</li>` : ''}</ul><div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>OK</button></div>`);
    return;
  }
  // Check the English before saving (never blocks saving if the checker is unavailable)
  if (!opts.skipCheck) {
    const b = publish && !editor.published ? $('#savePub') : $('#saveDraft');
    setBusy(b, true, 'Checking English…');
    let d = null;
    try { d = await runEnglishCheck(); } catch {}
    setBusy(b, false);
    if (d && d.issues.length) {
      return showEnglishReview(d, { label: publish && !editor.published ? 'Publish anyway' : 'Save anyway', fn: () => saveQuiz(id, publish, { skipCheck: true }) });
    }
  }
  // Remove empty options & remap answer index
  const payloadQs = editor.questions.map(q => {
    const correctText = q.options[q.answer];
    let correctIdx = -1;
    const opts = [];
    q.options.forEach((o, j) => { if (o) { if (j === q.answer) correctIdx = opts.length; opts.push(o); } });
    return { id: q.id, text: q.text.trim(), options: opts, answer: correctIdx, points: q.points || 1, explanation: (q.explanation || '').trim(), origin: q.origin };
  });
  const body = { ...editor, questions: payloadQs, published: publish };
  const btn = publish && !editor.published ? $('#savePub') : $('#saveDraft');
  setBusy(btn, true, 'Saving…');
  try {
    const d = id ? await call('PUT', `/api/admin/quizzes/${id}`, body) : await call('POST', '/api/admin/quizzes', body);
    dirty = false;
    toast(publish ? 'Quiz saved & published ' : 'Quiz saved.', 'success');
    Router.go('#/admin/quizzes');
  } catch (e) { toast(e.message, 'error', 5000); setBusy(btn, false); }
}

/* ---- English check ---- */
let engResult = null;
const SEG_RE = /^q(\d+)\.(text|exp|o(\d+))$/;
function collectSegments() {
  const segs = [];
  if (editor.title.trim()) segs.push({ key: 'title', kind: 'title', text: editor.title });
  if ((editor.description || '').trim()) segs.push({ key: 'desc', kind: 'text', text: editor.description });
  editor.questions.forEach((q, i) => {
    if (q.text.trim()) segs.push({ key: `q${i}.text`, kind: 'question', text: q.text });
    q.options.forEach((o, j) => { if (o && o.trim()) segs.push({ key: `q${i}.o${j}`, kind: 'option', text: o }); });
    if ((q.explanation || '').trim()) segs.push({ key: `q${i}.exp`, kind: 'text', text: q.explanation });
  });
  return segs;
}
function getSeg(key) {
  if (key === 'title') return editor.title;
  if (key === 'desc') return editor.description || '';
  const m = key.match(SEG_RE), q = m && editor.questions[+m[1]];
  if (!q) return null;
  return m[2] === 'text' ? q.text : m[2] === 'exp' ? (q.explanation || '') : q.options[+m[3]];
}
function setSeg(key, v) {
  if (key === 'title') { editor.title = v; return; }
  if (key === 'desc') { editor.description = v; return; }
  const m = key.match(SEG_RE), q = editor.questions[+m[1]];
  if (m[2] === 'text') q.text = v; else if (m[2] === 'exp') q.explanation = v; else q.options[+m[3]] = v;
}
function segLabel(key) {
  if (key === 'title') return 'Quiz title';
  if (key === 'desc') return 'Description';
  const m = key.match(SEG_RE);
  return `Q${+m[1] + 1} · ${m[2] === 'text' ? 'Question' : m[2] === 'exp' ? 'Explanation' : 'Option ' + letter(+m[3])}`;
}
const isSpelling = it => /MORFOLOGIK|SPELL/i.test(it.rule);
// "Fix all" only applies safe fixes: never changes names (capitalised words) or answer options, except pure capitalisation fixes
const safeFix = it => {
  if (!it.replacements.length) return false;
  const r = it.replacements[0], o = it.original || '';
  if (r.toLowerCase() === o.toLowerCase()) return true;
  if (/\.o\d+$/.test(it.key)) return false;
  if (isSpelling(it) && /^[A-Z]/.test(o)) return false;
  return true;
};
async function runEnglishCheck() {
  const segments = collectSegments();
  const d = segments.length ? await call('POST', '/api/admin/check-english', { segments }) : { issues: [], engine: 'none' };
  d.issues.forEach(it => { it.done = false; });
  engResult = d;
  updateEngCard();
  return d;
}
function updateEngCard() {
  const st = $('#engStatus'); if (!st || !engResult) return;
  const left = engResult.issues.filter(i => !i.done).length;
  st.innerHTML = left
    ? `<span style="color:#ff9f43">${left} possible mistake${left > 1 ? 's' : ''} found.</span> <a href="javascript:void 0" id="engReview" class="gold">Review</a>`
    : `<span style="color:#3fe0b5">No English mistakes found.</span>${engResult.engine === 'basic' ? ' <span class="dim">(basic check: the full grammar checker was unreachable)</span>' : ''}`;
  const r = $('#engReview'); if (r) r.onclick = () => showEnglishReview(engResult);
}
function refreshEditorFields() {
  if ($('#f_title')) $('#f_title').value = editor.title;
  if ($('#f_desc')) $('#f_desc').value = editor.description || '';
  renderQuestions(); updateEngCard();
}
function applyFix(d, idx, rep) {
  const it = d.issues[idx], cur = getSeg(it.key);
  if (cur == null || cur.substr(it.offset, it.length) !== it.original) { it.done = true; toast('That text was changed. Run the check again.', 'error'); return false; }
  setSeg(it.key, cur.slice(0, it.offset) + rep + cur.slice(it.offset + it.length));
  const delta = rep.length - it.length, end = it.offset + it.length;
  d.issues.forEach((o, k) => {
    if (k === idx || o.done || o.key !== it.key) return;
    if (o.offset >= end) o.offset += delta;
    else if (o.offset + o.length > it.offset) o.done = true; // overlapped: stale
  });
  it.done = true; dirty = true;
  return true;
}
let ignoredKeys = [];
function showEnglishReview(d, saveAnyway) {
  ignoredKeys = [];
  const m = modal(`
    <div class="spread"><h3 style="margin:0">English check</h3><span class="dim small">${d.engine === 'basic' ? 'Basic check' : 'Spelling &amp; grammar'}</span></div>
    <p class="muted small" id="engSum"></p>
    <div id="engList" style="max-height:56vh;overflow:auto;padding-right:4px"></div>
    <div class="row" style="justify-content:space-between;margin-top:16px">
      <button class="btn" id="fixAll">Fix all</button>
      <div class="row">${saveAnyway ? `<button class="btn ghost" id="saveAny">${saveAnyway.label}</button>` : ''}<button class="btn primary" id="engDone">Done</button></div>
    </div>`, { wide: true, onClose: refreshEditorFields });
  const draw = () => {
    const open = d.issues.map((it, idx) => ({ it, idx })).filter(x => !x.it.done);
    $('#engSum', m.el).innerHTML = open.length ? `${open.length} possible mistake${open.length > 1 ? 's' : ''}. Click a suggestion to fix it, or <b>Ignore</b> if it's correct (for example a name). <b>Fix all</b> never changes names or answer options.` : 'All done. Nothing left to fix.';
    const nSafe = open.filter(x => safeFix(x.it)).length;
    $('#fixAll', m.el).hidden = !nSafe;
    $('#fixAll', m.el).textContent = `Fix all safe ones (${nSafe})`;
    $('#fixAll', m.el).title = 'Names and answer options are never changed automatically. Check those yourself.';
    if (saveAnyway && !open.length) { $('#saveAny', m.el).textContent = 'Save now'; $('#saveAny', m.el).className = 'btn primary'; $('#engDone', m.el).className = 'btn ghost'; }
    $('#engList', m.el).innerHTML = open.map(({ it, idx }) => {
      const cur = getSeg(it.key) || '';
      const a = Math.max(0, it.offset - 50), b = Math.min(cur.length, it.offset + it.length + 50);
      return `<div class="eng-item">
        <div class="spread small" style="gap:10px"><b class="gold">${esc(segLabel(it.key))}</b><span class="muted" style="text-align:right">${esc(it.message)}</span></div>
        <div class="eng-ctx">${a > 0 ? '…' : ''}${esc(cur.slice(a, it.offset))}<mark>${it.length ? esc(cur.substr(it.offset, it.length)) : '&nbsp;'}</mark>${esc(cur.slice(it.offset + it.length, b))}${b < cur.length ? '…' : ''}</div>
        <div class="row" style="gap:6px">${it.replacements.map((r, ri) => `<button class="btn sm ${ri === 0 ? 'primary' : ''}" data-fix="${idx}" data-r="${ri}">${r === '' ? '(remove)' : r === ' ' ? '(single space)' : esc(r)}</button>`).join('')}
          <button class="btn ghost sm" data-ign="${idx}">Ignore</button>
          ${isSpelling(it) && it.original ? `<button class="btn ghost sm" data-dict="${idx}" title="The checker will accept this word for every admin from now on">Add "${esc(it.original)}" to dictionary</button>` : ''}</div>
      </div>`;
    }).join('');
    $$('[data-fix]', m.el).forEach(b => b.onclick = () => { applyFix(d, +b.dataset.fix, d.issues[+b.dataset.fix].replacements[+b.dataset.r]); draw(); });
    $$('[data-ign]', m.el).forEach(b => b.onclick = () => { const it = d.issues[+b.dataset.ign]; it.done = true; ignoredKeys.push(it.key + '|' + it.original); draw(); });
    $$('[data-dict]', m.el).forEach(b => b.onclick = async () => {
      const w = d.issues[+b.dataset.dict].original;
      try { await call('POST', '/api/admin/dictionary', { word: w }); } catch (e) { return toast(e.message, 'error'); }
      d.issues.forEach(o => { if (!o.done && isSpelling(o) && o.original.toLowerCase() === w.toLowerCase()) o.done = true; });
      toast(`"${w}" added to the dictionary.`, 'success'); draw();
    });
  };
  $('#fixAll', m.el).onclick = async () => {
    let n = 0;
    d.issues.forEach((it, idx) => { if (!it.done && safeFix(it) && applyFix(d, idx, it.replacements[0])) n++; });
    // Re-check: fixes that overlapped (e.g. "the the" + capital letter) show up again
    const btn = $('#fixAll', m.el); setBusy(btn, true, 'Re-checking…');
    try {
      
      const nd = await call('POST', '/api/admin/check-english', { segments: collectSegments() });
      d.engine = nd.engine;
      d.issues = nd.issues.map(it => ({ ...it, done: false }));
      // anything the admin already chose to ignore stays ignored
      const ignored = new Set(ignoredKeys);
      d.issues.forEach(it => { if (ignored.has(it.key + '|' + it.original)) it.done = true; });

    } catch {}
    setBusy(btn, false);
    engResult = d;
    toast(`Fixed ${n} mistake${n === 1 ? '' : 's'}.`, 'success'); draw();
  };
  $('#engDone', m.el).onclick = () => m.close();
  if (saveAnyway) $('#saveAny', m.el).onclick = () => { m.close(); saveAnyway.fn(); };
  draw();
}

/* ---- Question suggestions (shared by the other hall) ---- */
function suggestionsHTML(quizzes) {
  return quizzes.map(q => `
    <div class="card sug-quiz">
      <div class="spread" style="margin-bottom:8px"><label class="check"><input type="checkbox" data-allq="${q.id}"> <b>${esc(q.title)}</b></label>
        <span class="dim small">${hallTag(q.hall)} · ${q.questions.length} question${q.questions.length > 1 ? 's' : ''} · ${relTime(q.updatedAt)}</span></div>
      ${q.questions.map(x => `<label class="sug-q ${x.used ? 'used' : ''}">
        <input type="checkbox" data-sq="${x.id}" data-quiz="${q.id}">
        <div style="flex:1;min-width:0"><div class="sug-text">${esc(x.text)}</div>
          <div class="small sug-opts">${x.options.map((o, j) => `<span class="${j === x.answer ? 'ok' : ''}">${letter(j)}. ${esc(o)}${j === x.answer ? ' ✓' : ''}</span>`).join('')}</div>
          ${x.explanation ? `<div class="dim small" style="margin-top:4px">${esc(x.explanation)}</div>` : ''}</div>
        ${x.used ? '<span class="badge open">Added</span>' : x.dismissed ? '<span class="badge closed">Dismissed</span>' : '<span class="badge upcoming">New</span>'}
      </label>`).join('')}
    </div>`).join('');
}
function bindSuggestionChecks(root, onChange) {
  $$('[data-allq]', root).forEach(c => c.onchange = () => { $$(`[data-quiz="${c.dataset.allq}"]`, root).forEach(x => { x.checked = c.checked; }); onChange(); });
  $$('[data-sq]', root).forEach(c => c.onchange = onChange);
}
function selectedSuggestions(root, quizzes) {
  const ids = new Set($$('[data-sq]:checked', root).map(c => c.dataset.sq));
  const out = [];
  quizzes.forEach(q => q.questions.forEach(x => {
    if (ids.has(x.id)) out.push({ text: x.text, options: x.options.slice(), answer: x.answer, points: x.points || 1, explanation: x.explanation || '', origin: { questionId: x.id, quizId: q.id, hall: q.hall, title: q.title } });
  }));
  return out;
}
async function openSuggestionsModal() {
  let d;
  try { d = await call('GET', '/api/admin/suggestions'); } catch (e) { return toast(e.message, 'error'); }
  if (!d.quizzes.length) return modal(`<h3>No suggestions yet</h3><p class="muted">${esc(otherHallName())}${isSuper() ? '' : ' Hall'} hasn't shared any questions yet. Shared questions appear here as soon as they upload a quiz.</p><div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>OK</button></div>`);
  const m = modal(`<h3>Add questions from ${esc(otherHallName())}${isSuper() ? '' : ' Hall'}</h3>
    <p class="muted small">Tick the questions you want. They're copied into this quiz, and you can edit them afterwards.</p>
    <div style="max-height:58vh;overflow:auto" id="sugList">${suggestionsHTML(d.quizzes)}</div>
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="sugAdd" disabled>Add selected</button></div>`, { wide: true });
  const upd = () => { const n = $$('[data-sq]:checked', m.el).length; $('#sugAdd', m.el).disabled = !n; $('#sugAdd', m.el).textContent = n ? `Add ${n} question${n > 1 ? 's' : ''}` : 'Add selected'; };
  bindSuggestionChecks(m.el, upd);
  $('#sugAdd', m.el).onclick = () => {
    const qs = selectedSuggestions(m.el, d.quizzes);
    editor.questions = editor.questions.concat(qs); dirty = true; m.close(); renderQuestions();
    toast(`${qs.length} question(s) added. Review them, then save.`, 'success');
  };
}
async function renderSuggestions() {
  const main = shell('suggestions');
  let showDismissed = false;
  const load = async () => {
    let d, mine;
    try { [d, mine] = await Promise.all([call('GET', `/api/admin/suggestions${showDismissed ? '?dismissed=1' : ''}`), call('GET', '/api/admin/quizzes')]); }
    catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
    const myQuizzes = mine.quizzes;
    main.innerHTML = `
      <div class="spread" style="margin-bottom:16px"><div><h1>Question suggestions</h1>
        <p class="muted" style="margin:0;max-width:760px">${isSuper() ? 'Questions each hall has shared with the other.' : `Questions <b>${esc(otherHallName())} Hall</b> has shared. Add any of them to your own quizzes.`} Your own hall-only quizzes are shared with them the same way (you can switch this off per quiz).</p></div>
        <label class="check small"><input type="checkbox" id="showDis" ${showDismissed ? 'checked' : ''}> Show dismissed</label></div>
      ${d.quizzes.length ? `
        <div class="card sug-bar">
          <b id="selCount">0 selected</b>
          <select id="target" style="width:auto;flex:1;min-width:200px"><option value="">Start a new quiz with them</option>${myQuizzes.map(q => `<option value="${q.id}">Add to: ${esc(q.title)}</option>`).join('')}</select>
          <button class="btn primary" id="addSel" disabled>Add selected</button>
          <button class="btn ghost" id="disSel" disabled>${showDismissed ? 'Restore / dismiss' : 'Dismiss'}</button>
        </div>
        <div id="sugList">${suggestionsHTML(d.quizzes)}</div>`
      : `<div class="card empty"><h3>No suggestions ${showDismissed ? '' : 'right now'}</h3><p>${isSuper() ? 'Neither hall has shared questions yet.' : `When ${esc(otherHallName())} Hall uploads a quiz with sharing on, its questions appear here.`}</p></div>`}`;
    $('#showDis').onchange = e => { showDismissed = e.target.checked; load(); };
    if (!d.quizzes.length) return;
    const upd = () => { const n = $$('[data-sq]:checked').length; $('#selCount').textContent = `${n} selected`; $('#addSel').disabled = $('#disSel').disabled = !n; };
    bindSuggestionChecks(main, upd);
    $('#addSel').onclick = async () => {
      const qs = selectedSuggestions(main, d.quizzes), target = $('#target').value;
      if (!target) { pendingQuestions = qs; return Router.go('#/admin/new'); }
      try { const r = await call('POST', `/api/admin/quizzes/${target}/add-questions`, { questionIds: qs.map(q => q.origin.questionId) }); toast(`${r.added} question(s) added to "${myQuizzes.find(q => q.id === target).title}".`, 'success'); load(); }
      catch (e) { toast(e.message, 'error'); }
    };
    $('#disSel').onclick = async () => {
      const ids = $$('[data-sq]:checked').map(c => c.dataset.sq);
      const all = d.quizzes.flatMap(q => q.questions);
      const restore = showDismissed && ids.every(id => all.find(x => x.id === id)?.dismissed);
      try { await call('POST', '/api/admin/suggestions/dismiss', { questionIds: ids, restore }); toast(restore ? 'Restored.' : `${ids.length} suggestion(s) dismissed. They won't show again.`, 'success'); load(); }
      catch (e) { toast(e.message, 'error'); }
    };
  };
  load();
}

/* ---- Import helpers ---- */
function parseCSV(text) {
  const rows = []; let row = [], field = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' && !text.slice(0, 2000).includes(',')) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
function resolveAnswer(ans, options) {
  const a = String(ans ?? '').trim();
  if (!a) return null;
  if (/^[A-Fa-f]$/.test(a)) { const i = a.toUpperCase().charCodeAt(0) - 65; return i < options.length ? i : null; }
  if (/^\(?[A-Fa-f][\).:]?$/.test(a)) return resolveAnswer(a.replace(/[^A-Fa-f]/g, ''), options);
  if (/^[1-6]$/.test(a) && options.length >= +a && !options.some(o => o.trim() === a)) return +a - 1;
  const i = options.findIndex(o => o.trim().toLowerCase() === a.toLowerCase());
  return i >= 0 ? i : null;
}
function importFromCSV(text) {
  const rows = parseCSV(text);
  if (!rows.length) return { questions: [], warnings: ['The file is empty.'] };
  const head = rows[0].map(h => h.trim().toLowerCase());
  const hasHeader = head.some(h => /question/.test(h));
  let qi = 0, ai = -1, pi = -1, optIdx = [];
  if (hasHeader) {
    qi = head.findIndex(h => /question/.test(h));
    ai = head.findIndex(h => /^(answer|correct|correct[_ ]?answer|ans|key)$/.test(h));
    pi = head.findIndex(h => /^(points?|marks?|score)$/.test(h));
    var ei = head.findIndex(h => /^(explanation|explain|reason|note)$/.test(h));
    var ti = head.findIndex(h => /^(tags?|category|categories|topic|subject)$/.test(h));
    optIdx = head.map((h, i) => (/^(option|opt|choice)?[\s_]*([a-f]|[1-6])$/.test(h) ? i : -1)).filter(i => i >= 0 && i !== qi && i !== ai && i !== pi && i !== ei && i !== ti);
  }
  const warnings = [];
  const questions = (hasHeader ? rows.slice(1) : rows).map((r, n) => {
    let text, options, ans, points = 1;
    if (hasHeader) {
      text = r[qi]; options = optIdx.map(i => (r[i] || '').trim()).filter(Boolean);
      ans = ai >= 0 ? r[ai] : ''; if (pi >= 0) points = parseInt(r[pi], 10) || 1;
    } else {
      const cells = r.map(c => c.trim());
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (/^\d+$/.test(cells[cells.length - 1]) && /^[A-Fa-f]$/.test(cells[cells.length - 2] || '')) points = +cells.pop();
      ans = cells.pop(); text = cells.shift(); options = cells.filter(Boolean);
    }
    const answer = resolveAnswer(ans, options);
    if (answer === null) warnings.push(`Row ${n + (hasHeader ? 2 : 1)}: couldn't find the correct answer "${ans || ''}". Please select it manually.`);
    return { text: (text || '').trim(), options: options.length ? options : ['', ''], answer, points, explanation: hasHeader && ei >= 0 ? (r[ei] || '').trim() : '', ...(hasHeader && ti >= 0 && r[ti] ? { tags: r[ti].split(/[;|,]/).map(t => t.trim()).filter(Boolean) } : {}) };
  }).filter(q => q.text);
  return { questions, warnings };
}
function importFromText(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const questions = []; const warnings = [];
  let cur = null;
  const push = () => { if (cur && cur.text.trim()) questions.push(cur); cur = null; };
  for (let raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    let m;
    if ((m = line.match(/^(?:answer|ans|correct(?:\s*answer)?|key)\s*[:\-=.]?\s*\(?([A-Fa-f])\)?\b/i)) && cur) {
      cur.answer = m[1].toUpperCase().charCodeAt(0) - 65; continue;
    }
    if ((m = line.match(/^(?:answer|ans|correct(?:\s*answer)?)\s*[:\-=]\s*(.+)$/i)) && cur) {
      const r = resolveAnswer(m[1], cur.options); if (r !== null) cur.answer = r; continue;
    }
    if ((m = line.match(/^(?:points?|marks?)\s*[:\-=]\s*(\d+)/i)) && cur) { cur.points = +m[1]; continue; }
    if ((m = line.match(/^(?:explanation|explain|reason)\s*[:\-=]\s*(.+)$/i)) && cur) { cur.explanation = m[1].trim(); continue; }
    if ((m = line.match(/^(?:tags?|category|topic)\s*[:\-=]\s*(.+)$/i)) && cur) { cur.tags = m[1].split(/[;|,]/).map(t => t.trim()).filter(Boolean); continue; }
    if ((m = line.match(/^(\*)?\s*\(?([A-Fa-f])[\).:\]]\s*(.+?)\s*(\*)?$/)) && cur) {
      const idx = m[2].toUpperCase().charCodeAt(0) - 65;
      if (idx === cur.options.length) { cur.options.push(m[3].replace(/\s*\(correct\)\s*$/i, '').trim()); if (m[1] || m[4] || /\(correct\)\s*$/i.test(m[3])) cur.answer = idx; continue; }
    }
    if ((m = line.match(/^(?:q(?:uestion)?\s*)?(\d+)\s*[\).:\-]\s*(.+)$/i))) { push(); cur = { text: m[2], options: [], answer: null, points: 1 }; continue; }
    if (cur && !cur.options.length) cur.text += '\n' + line;
    else if (!cur) cur = { text: line, options: [], answer: null, points: 1 };
    else { push(); cur = { text: line, options: [], answer: null, points: 1 }; }
  }
  push();
  questions.forEach((q, i) => {
    if (q.options.length < 2) { warnings.push(`Question ${i + 1}: fewer than 2 options found.`); while (q.options.length < 2) q.options.push(''); }
    if (q.answer === null) warnings.push(`Question ${i + 1}: no answer found. Please select it manually.`);
  });
  return { questions, warnings };
}
function readFile(f, onParsed) {
  if (f.size > 2 * 1024 * 1024) return toast('File too large (max 2MB).', 'error');
  if (/\.xlsx?$/i.test(f.name)) return toast('Please save your Excel sheet as CSV (File → Save As → CSV) and upload that.', 'error', 6000);
  const r = new FileReader();
  r.onload = () => {
    const text = String(r.result);
    const looksCSV = /\.csv$/i.test(f.name) || (text.split('\n')[0].split(',').length >= 3);
    const res = looksCSV ? importFromCSV(text) : importFromText(text);
    onParsed ? onParsed(res, f.name) : previewImport(res, f.name);
  };
  r.readAsText(f);
}
function pasteDialog() {
  const m = modal(`
    <h3>Paste questions</h3>
    <p class="muted small">Copy questions straight from Word, Google Docs or WhatsApp and paste them below. Mark the answer with an <code>Answer: B</code> line, or put an asterisk <code>*</code> after the correct option.</p>
    <textarea id="pasteArea" rows="14" style="font-family:ui-monospace,Consolas,monospace;font-size:.85rem" placeholder="1. What is the capital of Angola?
A. Luanda
B. Maputo
C. Huambo
D. Benguela
Answer: A

2. Mozambique Hall's motto is…
A) Cradles of Great Ife Queens *
B) Pride of Ife
C) The Great Hall"></textarea>
    <div class="row" style="justify-content:flex-end;margin-top:14px">
      <button class="btn ghost" data-close>Cancel</button>
      <button class="btn primary" id="parseBtn">Preview import →</button>
    </div>`, { wide: true });
  setTimeout(() => $('#pasteArea')?.focus(), 50);
  $('#parseBtn').onclick = () => {
    const t = $('#pasteArea').value;
    if (!t.trim()) return toast('Paste some questions first.', 'error');
    const firstLine = t.trim().split('\n')[0];
    const res = /^question\s*,/i.test(firstLine) ? importFromCSV(t) : importFromText(t);
    m.close();
    previewImport(res, 'pasted text');
  };
}
function previewImport({ questions, warnings }, source, bankOpts) {
  if (!questions.length) return modal(`<h3>No questions found</h3><p class="muted">We couldn't read any questions from ${esc(source)}. Click <b>Formats</b> to see the supported layouts.</p><div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>OK</button></div>`);
  const m = modal(`
    <h3>Import ${questions.length} question${questions.length > 1 ? 's' : ''}</h3>
    <p class="muted small">From ${esc(source)}</p>
    ${warnings.length ? `<div class="error-box" style="background:#2a2410;border-color:#FCD116;color:var(--gold);max-height:120px;overflow:auto">${warnings.slice(0, 10).map(esc).join('<br>')}${warnings.length > 10 ? `<br>…and ${warnings.length - 10} more` : ''}</div>` : ''}
    <div style="max-height:340px;overflow:auto;border:1px solid var(--border);border-radius:10px;padding:4px 14px">
      ${questions.map((q, i) => `<div style="padding:10px 0;border-bottom:1px solid var(--border)">
        <b>${i + 1}. ${esc(q.text)}</b>
        <div class="small" style="margin-top:4px">${q.options.map((o, j) => `<span style="margin-right:14px;${j === q.answer ? 'color:#3fe0b5;font-weight:700' : 'color:var(--muted)'}">${letter(j)}. ${esc(o)}${j === q.answer ? ' ✓' : ''}</span>`).join('')}</div>
        ${q.tags && q.tags.length ? `<div class="small" style="margin-top:4px">${tagsLine(q.tags)}</div>` : ''}
      </div>`).join('')}
    </div>
    ${bankOpts ? `<div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="impBank">Next: choose tags →</button></div>` : `<div class="row" style="justify-content:flex-end;margin-top:16px">
      <button class="btn ghost" data-close>Cancel</button>
      ${editor.questions.length ? `<button class="btn" id="impReplace">Replace existing (${editor.questions.length})</button>` : ''}
      <button class="btn primary" id="impAppend">${editor.questions.length ? 'Add to existing' : 'Import questions'}</button>
    </div>`}`, { wide: true });
  if (bankOpts) {
    $('#impBank').onclick = () => {
      const ready = questions.filter(q => q.answer !== null && q.options.filter(o => o.trim()).length >= 2);
      if (!ready.length) return toast('None of these questions has a correct answer marked.', 'error');
      m.close();
      saveToBankDialog(ready, bankOpts.tags, { title: `Add ${ready.length} question(s) to the bank${ready.length < questions.length ? ` (${questions.length - ready.length} without an answer skipped)` : ''}`, onDone: () => { if (Router.current === '#/admin/bank') renderBank(); } });
    };
    return;
  }
  const go = replace => { editor.questions = replace ? questions : editor.questions.concat(questions); dirty = true; m.close(); renderQuestions(); toast(`${questions.length} question(s) imported. Checking the English…`, 'success');
    runEnglishCheck().then(d => { if (d.issues.length) toast(`Found ${d.issues.length} possible English mistake(s). Click "Review" in the English check box.`, 'error', 6000); }).catch(() => {}); };
  $('#impAppend').onclick = () => go(false);
  if ($('#impReplace')) $('#impReplace').onclick = () => go(true);
}
function formatHelp() {
  modal(`<h3>Supported upload formats</h3>
    <h4 style="margin-top:14px">1. CSV file (Excel / Google Sheets → Save as CSV)</h4>
    <pre class="sample">question,option_a,option_b,option_c,option_d,answer,points
What is the capital of Angola?,Luanda,Maputo,Huambo,Benguela,A,1
"Who wrote ""Things Fall Apart""?",Soyinka,Achebe,Okri,Adichie,B,2</pre>
    <p class="muted small" style="margin-top:8px">• You can have 2–6 options (option_a … option_f). • <b>answer</b> can be a letter (A–F) or the exact option text. • <b>points</b> and <b>explanation</b> are optional.</p>
    <h4 style="margin-top:14px">2. Plain text (paste from Word / WhatsApp)</h4>
    <pre class="sample">1. What is the capital of Angola?
A. Luanda
B. Maputo
C. Huambo
D. Benguela
Answer: A

2. Which hall's motto is "Cradles of Great Ife Queens"?
A) Angola
B) Mozambique *</pre>
    <p class="muted small" style="margin-top:8px">• Mark the correct answer with <code>Answer: X</code> or a <code>*</code> after the option. • Optional <code>Points: 2</code> and <code>Explanation: …</code> lines.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>Got it</button></div>`, { wide: true });
}

/* --------------------------- RESULTS --------------------------- */
async function renderResults(id) {
  const main = shell('quizzes');
  let d;
  try { d = await call('GET', `/api/admin/quizzes/${id}/results`); }
  catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  const [A, M] = d.halls;
  const done = d.attempts.filter(a => a.submittedAt);
  const avg = done.length ? (done.reduce((s, a) => s + a.score, 0) / done.length).toFixed(1) : '—';
  main.innerHTML = `
    <a href="#/admin/quizzes" class="muted small">← All quizzes</a>
    <div class="spread" style="margin:6px 0 20px"><div><h1>Results</h1><p class="muted row" style="margin:0">${esc(d.quiz.title)} · ${d.quiz.questionCount} questions · ${d.quiz.totalPoints} pts ${audienceTag(d.quiz.audience)}</p></div>
      <div class="row"><button class="btn" id="refresh">↻ Refresh</button><button class="btn primary" id="csv" ${d.attempts.length ? '' : 'disabled'}>Export CSV</button></div></div>
    <div class="grid g4" style="margin-bottom:16px">
      <div class="card stat"><div class="v">${done.length}</div><div class="l">Submitted</div></div>
      <div class="card stat"><div class="v">${d.attempts.length - done.length}</div><div class="l">In progress</div></div>
      <div class="card stat"><div class="v gold">${avg}</div><div class="l">Average score</div></div>
      <div class="card stat"><div class="v">${done.length ? Math.max(...done.map(a => a.score)) : '—'}</div><div class="l">Highest score</div></div>
    </div>
    <div class="score-board" style="margin-bottom:20px">
      <div class="hall-score Angola"><img src="/img/angola.jpg" alt=""><div><div class="muted small">ANGOLA</div><div class="pts">${A.points}</div><div class="dim small">${A.participants} entries · avg ${A.average}%</div></div></div>
      <div class="mid">VS</div>
      <div class="hall-score Mozambique"><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"><div><div class="muted small">MOZAMBIQUE</div><div class="pts">${M.points}</div><div class="dim small">${M.participants} entries · avg ${M.average}%</div></div></div>
    </div>
    ${d.distribution ? `<div class="card" style="margin-bottom:16px"><h3>Question variety</h3>
      <p class="muted small" style="margin:4px 0 10px">Each occupant got <b>${d.distribution.perPerson}</b> random questions out of a pool of <b>${d.distribution.pool}</b>.</p>
      <div class="grid g4">
        <div class="stat"><div class="v">${d.distribution.minServed}–${d.distribution.maxServed}</div><div class="l">Times each question was given</div></div>
        <div class="stat"><div class="v">${d.distribution.roommatePairs}</div><div class="l">Pairs of roommates</div></div>
        <div class="stat"><div class="v ${d.distribution.avgShared ? 'gold' : ''}">${d.distribution.avgShared}</div><div class="l">Avg. shared questions per roommate pair</div></div>
        <div class="stat"><div class="v">${d.distribution.maxShared}</div><div class="l">Most shared by any roommates</div></div>
      </div></div>` : ''}
    <div class="toolbar"><input id="search" placeholder="Search name or matric no…"><select id="hallF"><option value="">All halls</option><option>Angola</option><option>Mozambique</option></select></div>
    <div id="tbl"></div>`;
  const draw = () => {
    const s = $('#search').value.toLowerCase(), h = $('#hallF').value;
    const rows = d.attempts.filter(a => (!h || a.hall === h) && (!s || a.name.toLowerCase().includes(s) || a.matricNo.toLowerCase().includes(s)));
    $('#tbl').innerHTML = rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Rank</th><th>Name</th><th>Matric no</th><th>Hall</th><th>Room</th><th>Score</th><th>Correct</th><th>Time</th><th title="Times the occupant left the quiz page">Left page</th><th>Submitted</th><th></th></tr></thead>
      <tbody>${rows.map(a => `<tr>
        <td><b>${a.rank ? (a.rank <= 3 ? ['1st', '2nd', '3rd'][a.rank - 1] : a.rank) : '—'}</b></td>
        <td>${esc(a.name)}</td><td class="mono">${esc(a.matricNo)}</td><td>${hallTag(a.hall)}</td><td>${esc(a.room)}</td>
        <td>${a.submittedAt ? `<b class="gold">${a.score}</b><span class="dim">/${a.total}</span>` : '<span class="badge upcoming">In progress</span>'}</td>
        <td>${a.correct != null ? `${a.correct}<span class="dim">/${a.questionCount}</span>` : `${a.answered}/${a.questionCount} answered`}</td><td>${fmtDuration(a.timeTakenSec)}</td>
        <td>${a.tabSwitches ? `<span style="color:${a.tabSwitches > 3 ? '#ff6b81' : 'var(--gold)'}">${a.tabSwitches}</span>` : '0'}</td>
        <td class="small">${a.submittedAt ? fmtDate(a.submittedAt) + `<div style="color:${a.submitReason === 'left_page' ? '#ff6b81' : 'var(--dim)'}">${REASON_LABEL[a.submitReason] || ''}</div>` : '—'}</td>
        <td><div class="row" style="flex-wrap:nowrap"><button class="btn danger sm" data-reset="${a.id}" data-name="${esc(a.name)}" title="Delete attempt so the occupant can retake">Reset</button></div></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card empty">No attempts${s || h ? ' match your filter' : ' yet'}.</div>`;
    $$('[data-reset]').forEach(b => b.onclick = async () => {
      if (!(await confirmBox('Reset attempt?', `This deletes <b>${esc(b.dataset.name)}</b>'s attempt so they can take the quiz again.`, { okText: 'Reset', danger: true }))) return;
      try { await call('DELETE', `/api/admin/attempts/${b.dataset.reset}`); toast('Attempt reset.', 'success'); renderResults(id); } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#search').oninput = draw; $('#hallF').onchange = draw; $('#refresh').onclick = () => renderResults(id);
  $('#csv').onclick = () => downloadFile(`${d.quiz.title.replace(/[^a-z0-9]+/gi, '-')}-results.csv`, toCSV([
    ['Rank', 'Name', 'Matric No', 'Hall', 'Room', 'Department', 'Phone', 'Score', 'Total', 'Correct', 'Time (s)', 'Times left page', 'How submitted', 'Started', 'Submitted'],
    ...d.attempts.map(a => [a.rank ?? '', a.name, a.matricNo, a.hall, a.room, a.department, a.phone, a.score ?? '', a.total, a.correct ?? '', a.timeTakenSec ?? '', a.tabSwitches, REASON_LABEL[a.submitReason] || '', a.startedAt, a.submittedAt || 'In progress']),
    [], ['Hall', 'Participants', 'Points', 'Average %'], ...d.halls.map(h => [h.hall, h.participants, h.points, h.average]),
  ]));
  draw();
}


/* -------------------------- QUESTION BANK (v1.5) -------------------------- */
let bankCache = null;
const tagChip = (t, on, attr = 'data-tag') => `<button class="tag-chip ${on ? 'on' : ''}" ${attr}="${esc(t)}">${esc(t)}</button>`;
const tagsLine = tags => (tags || []).map(t => `<span class="tag-pill">${esc(t)}</span>`).join(' ');
async function loadBank() { bankCache = await call('GET', '/api/admin/bank'); return bankCache; }
function tagInputHint(tags) {
  return tags && tags.length ? `<div class="hint">Existing tags: ${tags.slice(0, 14).map(t => `<a href="javascript:void 0" class="tag-suggest" data-t="${esc(t.tag)}">${esc(t.tag)}</a>`).join(', ')}</div>` : '<div class="hint">Separate tags with commas, e.g. <i>Sports, History, Round 1</i></div>';
}
function wireTagSuggest(root, input) {
  root.querySelectorAll('.tag-suggest').forEach(a => a.onclick = () => {
    const cur = input.value.split(',').map(s => s.trim()).filter(Boolean);
    if (!cur.some(c => c.toLowerCase() === a.dataset.t.toLowerCase())) cur.push(a.dataset.t);
    input.value = cur.join(', ');
  });
}
// Weighted random pick: questions used least so far come first, random among equals
function pickLeastUsed(list, n) {
  return list.map(q => ({ q, k: (q.usedIn?.length || 0) * 1000 + (q.served || 0), r: Math.random() }))
    .sort((a, b) => a.k - b.k || a.r - b.r).slice(0, n).map(x => x.q);
}
const bankToQuiz = b => ({ text: b.text, options: b.options.slice(), answer: b.answer, points: b.points || 1, explanation: b.explanation || '', bankId: b.id });

async function renderBank() {
  const main = shell('bank');
  let data;
  try { data = await loadBank(); } catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  const sel = new Set();
  const activeTags = new Set();
  main.innerHTML = `
    <div class="spread" style="margin-bottom:16px"><div><h1>Question bank</h1><p class="muted" style="margin:0">Keep your questions here once, tag them (Sports, History…), and build new quizzes from them in seconds.${isSuper() ? '' : ` You see ${esc(admin.hall)} questions and questions shared with both halls.`}</p></div>
      <div class="row"><button class="btn" id="bkImport">Import CSV / text</button><button class="btn" id="bkAdd">+ Add question</button><button class="btn primary" id="bkBuild">Build a random quiz</button></div></div>
    <div class="grid g4" style="margin-bottom:16px">
      <div class="card stat"><div class="v">${data.questions.length}</div><div class="l">Questions in bank</div></div>
      <div class="card stat"><div class="v">${data.tags.length}</div><div class="l">Tags</div></div>
      <div class="card stat"><div class="v">${data.questions.filter(q => !q.usedIn.length).length}</div><div class="l">Never used in a quiz</div></div>
      <div class="card stat"><div class="v">${data.questions.filter(q => !q.tags.length).length}</div><div class="l">Without tags</div></div>
    </div>
    <div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:6px;align-items:center"><span class="muted small" style="margin-right:4px">Filter by tag:</span><div id="tagBar" class="row" style="gap:6px"></div></div></div>
    <div class="toolbar"><input id="bkSearch" placeholder="Search questions…">
      ${isSuper() ? `<select id="bkHall"><option value="">All halls</option><option value="both">Both halls</option><option value="Angola">Angola only</option><option value="Mozambique">Mozambique only</option></select>` : ''}
      <select id="bkUse"><option value="">Used or unused</option><option value="unused">Never used</option><option value="used">Used in a quiz</option></select></div>
    <div id="bulkBar" class="card tight" style="margin-bottom:12px;display:none"><div class="spread"><b id="selCount"></b><div class="row">
      <button class="btn sm primary" id="bkToQuiz">New quiz from selected</button><button class="btn sm" id="bkTag">Add tag</button><button class="btn sm" id="bkUntag">Remove tag</button><button class="btn sm danger" id="bkDel">Delete</button><button class="btn sm ghost" id="bkClear">Clear selection</button></div></div></div>
    <div id="bkList"></div>`;
  const drawTags = () => {
    $('#tagBar').innerHTML = data.tags.length ? data.tags.map(t => tagChip(t.tag, activeTags.has(t.tag)).replace('</button>', ` <span class="dim">${t.count}</span></button>`)).join('') + (activeTags.size ? `<button class="btn ghost sm" id="tagClear">Clear</button>` : '') : '<span class="dim small">No tags yet. Add tags when you add or import questions.</span>';
    $$('#tagBar [data-tag]').forEach(b => b.onclick = () => { activeTags.has(b.dataset.tag) ? activeTags.delete(b.dataset.tag) : activeTags.add(b.dataset.tag); drawTags(); draw(); });
    if ($('#tagClear')) $('#tagClear').onclick = () => { activeTags.clear(); drawTags(); draw(); };
  };
  const filtered = () => {
    const s = $('#bkSearch').value.toLowerCase().trim(), h = $('#bkHall') ? $('#bkHall').value : '', u = $('#bkUse').value;
    return data.questions.filter(q => (!activeTags.size || q.tags.some(t => activeTags.has(t))) && (!h || q.hall === h) && (!u || (u === 'used' ? q.usedIn.length : !q.usedIn.length))
      && (!s || q.text.toLowerCase().includes(s) || q.options.some(o => o.toLowerCase().includes(s)) || q.tags.some(t => t.toLowerCase().includes(s))));
  };
  const drawBulk = () => { $('#bulkBar').style.display = sel.size ? '' : 'none'; $('#selCount').textContent = `${sel.size} selected`; };
  const draw = () => {
    const rows = filtered();
    $('#bkList').innerHTML = rows.length ? `<div class="spread small" style="margin-bottom:8px"><label class="check"><input type="checkbox" id="selAll" ${rows.every(q => sel.has(q.id)) ? 'checked' : ''}> Select all ${rows.length} shown</label><span class="muted">${rows.length} of ${data.questions.length} questions</span></div>
      ${rows.map(q => `<div class="card tight bank-q ${sel.has(q.id) ? 'sel' : ''}" style="margin-bottom:8px">
        <div class="row" style="align-items:flex-start;flex-wrap:nowrap;gap:12px">
          <input type="checkbox" data-sel="${q.id}" ${sel.has(q.id) ? 'checked' : ''} style="margin-top:4px">
          <div style="flex:1;min-width:0">
            <b>${esc(q.text)}</b>
            <div class="small" style="margin-top:4px">${q.options.map((o, j) => `<span style="margin-right:12px;${j === q.answer ? 'color:#3fe0b5;font-weight:700' : 'color:var(--muted)'}">${letter(j)}. ${esc(o)}${j === q.answer ? ' ✓' : ''}</span>`).join('')}</div>
            <div class="row small" style="margin-top:6px;gap:6px">${tagsLine(q.tags) || '<span class="dim">no tags</span>'}
              <span class="dim">· ${q.points} pt${q.points > 1 ? 's' : ''} · ${q.hall === 'both' ? 'both halls' : '' + esc(q.hall)} · ${q.usedIn.length ? `used in ${q.usedIn.length} quiz${q.usedIn.length > 1 ? 'zes' : ''}${q.served ? `, given to ${q.served} occupant${q.served > 1 ? 's' : ''}` : ''}` : 'never used'}</span></div>
          </div>
          ${q.canEdit ? `<div class="row" style="flex-wrap:nowrap"><button class="icon-btn" title="Edit" data-edit="${q.id}">✎</button><button class="btn ghost sm" title="Delete" data-bdel="${q.id}">Delete</button></div>` : '<span class="dim small" title="Shared by the super admin">read-only</span>'}
        </div></div>`).join('')}`
      : `<div class="card empty"><h3>${data.questions.length ? 'No questions match your filter' : 'Your question bank is empty'}</h3><p>${data.questions.length ? 'Try another tag or search.' : 'Import a CSV / pasted list, add questions one by one, or save questions from any quiz editor with “Save to bank”.'}</p></div>`;
    $$('[data-sel]').forEach(cb => cb.onchange = () => { cb.checked ? sel.add(cb.dataset.sel) : sel.delete(cb.dataset.sel); cb.closest('.bank-q').classList.toggle('sel', cb.checked); drawBulk(); });
    if ($('#selAll')) $('#selAll').onchange = e => { rows.forEach(q => e.target.checked ? sel.add(q.id) : sel.delete(q.id)); draw(); };
    $$('[data-edit]').forEach(b => b.onclick = () => bankEditDialog(data.questions.find(q => q.id === b.dataset.edit), data.tags, renderBank));
    $$('[data-bdel]').forEach(b => b.onclick = async () => {
      const q = data.questions.find(x => x.id === b.dataset.bdel);
      if (!(await confirmBox('Delete from bank?', `This permanently removes the question from the bank.${q.usedIn.length ? ' Quizzes that already use it keep their copy.' : ''}`, { danger: true, okText: 'Delete' }))) return;
      try { await call('DELETE', `/api/admin/bank/${q.id}`); toast('Question deleted.', 'success'); renderBank(); } catch (e) { toast(e.message, 'error'); }
    });
    drawBulk();
  };
  $('#bkSearch').oninput = draw; $('#bkUse').onchange = draw; if ($('#bkHall')) $('#bkHall').onchange = draw;
  $('#bkClear').onclick = () => { sel.clear(); draw(); };
  $('#bkAdd').onclick = () => bankEditDialog(null, data.tags, renderBank);
  $('#bkImport').onclick = () => bankImportDialog(data.tags);
  $('#bkBuild').onclick = () => randomQuizDialog(data, [...activeTags]);
  $('#bkToQuiz').onclick = () => {
    const qs = data.questions.filter(q => sel.has(q.id));
    pendingQuestions = qs.map(bankToQuiz); Router.go('#/admin/new');
  };
  const editable = () => data.questions.filter(q => sel.has(q.id) && q.canEdit).map(q => q.id);
  $('#bkTag').onclick = () => {
    const m = modal(`<h3>Add tag to ${sel.size} question(s)</h3><div class="field"><label>Tags</label><input id="tIn" placeholder="e.g. Sports, Finals">${tagInputHint(data.tags)}</div>
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="tOk">Add tag</button></div>`);
    wireTagSuggest(m.el, $('#tIn')); setTimeout(() => $('#tIn').focus(), 30);
    $('#tOk').onclick = async () => { if (!$('#tIn').value.trim()) return toast('Type a tag first.', 'error'); try { await call('POST', '/api/admin/bank/bulk', { ids: editable(), action: 'addTags', tags: $('#tIn').value }); m.close(); toast('Tags added.', 'success'); renderBank(); } catch (e) { toast(e.message, 'error'); } };
  };
  $('#bkUntag').onclick = () => {
    const tags = [...new Set(data.questions.filter(q => sel.has(q.id)).flatMap(q => q.tags))];
    if (!tags.length) return toast('The selected questions have no tags.', 'error');
    const m = modal(`<h3>Remove a tag</h3><p class="muted small">From the ${sel.size} selected question(s):</p><div class="row" style="gap:6px">${tags.map(t => tagChip(t, false, 'data-rm')).join('')}</div><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-close>Cancel</button></div>`);
    m.el.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { try { await call('POST', '/api/admin/bank/bulk', { ids: editable(), action: 'removeTag', tag: b.dataset.rm }); m.close(); toast(`Removed “${b.dataset.rm}”.`, 'success'); renderBank(); } catch (e) { toast(e.message, 'error'); } });
  };
  $('#bkDel').onclick = async () => {
    const ids = editable();
    if (!ids.length) return toast("You can't delete the selected questions (shared by the super admin).", 'error');
    if (!(await confirmBox(`Delete ${ids.length} question(s)?`, 'They are removed from the bank permanently. Quizzes that already use them keep their copies.', { danger: true, okText: 'Delete' }))) return;
    try { await call('POST', '/api/admin/bank/bulk', { ids, action: 'delete' }); toast('Deleted.', 'success'); renderBank(); } catch (e) { toast(e.message, 'error'); }
  };
  drawTags(); draw();
}

function bankEditDialog(q, tags, after) {
  const isNew = !q;
  const d = q ? JSON.parse(JSON.stringify(q)) : { text: '', options: ['', '', '', ''], answer: null, points: 1, explanation: '', tags: [], hall: isSuper() ? 'both' : admin.hall };
  const m = modal(`<h3>${isNew ? '+ Add question to bank' : '✎ Edit bank question'}</h3>
    <div class="field"><label>Question *</label><textarea id="bqText" rows="2" lang="en-GB" spellcheck="true">${esc(d.text)}</textarea></div>
    <label class="small muted">Options (tick the correct one) *</label>
    <div id="bqOpts"></div>
    <button class="btn ghost sm" id="bqAddOpt" style="margin:6px 0 12px">+ Add option</button>
    <div class="grid g2" style="gap:12px">
      <div class="field" style="margin:0"><label>Tags</label><input id="bqTags" value="${esc(d.tags.join(', '))}" placeholder="e.g. Sports, History">${tagInputHint(tags)}</div>
      <div class="field" style="margin:0"><label>Points</label><input id="bqPts" type="number" min="1" max="100" value="${d.points}"></div>
    </div>
    ${isSuper() ? `<div class="field" style="margin-top:12px"><label>Available to</label><select id="bqHall"><option value="both" ${d.hall === 'both' ? 'selected' : ''}>Both hall admins</option><option value="Angola" ${d.hall === 'Angola' ? 'selected' : ''}>Angola admin only</option><option value="Mozambique" ${d.hall === 'Mozambique' ? 'selected' : ''}>Mozambique admin only</option></select></div>` : ''}
    <div class="field" style="margin-top:12px"><label>Explanation (optional)</label><textarea id="bqExp" rows="2">${esc(d.explanation || '')}</textarea></div>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="bqSave">${isNew ? 'Add to bank' : 'Save changes'}</button></div>`, { wide: true });
  const drawOpts = () => {
    $('#bqOpts').innerHTML = d.options.map((o, j) => `<div class="row" style="flex-wrap:nowrap;margin-top:6px"><input type="radio" name="bqAns" data-a="${j}" ${d.answer === j ? 'checked' : ''}><b style="width:18px">${letter(j)}</b><input data-o="${j}" value="${esc(o)}" style="flex:1">${d.options.length > 2 ? `<button class="icon-btn" data-x="${j}">✕</button>` : ''}</div>`).join('');
    m.el.querySelectorAll('[data-o]').forEach(i => i.oninput = () => { d.options[+i.dataset.o] = i.value; });
    m.el.querySelectorAll('[data-a]').forEach(r => r.onchange = () => { d.answer = +r.dataset.a; });
    m.el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { const j = +b.dataset.x; d.options.splice(j, 1); if (d.answer === j) d.answer = null; else if (d.answer > j) d.answer--; drawOpts(); });
  };
  drawOpts();
  wireTagSuggest(m.el, $('#bqTags'));
  $('#bqAddOpt').onclick = () => { if (d.options.length < 6) { d.options.push(''); drawOpts(); } };
  $('#bqSave').onclick = async () => {
    const body = { text: $('#bqText').value, options: d.options.map(o => o.trim()).filter(Boolean), answer: d.answer, points: $('#bqPts').value, explanation: $('#bqExp').value, tags: $('#bqTags').value, hall: $('#bqHall') ? $('#bqHall').value : undefined };
    // keep the answer pointing at the same option after removing blanks
    if (d.answer !== null) body.answer = d.options.slice(0, d.answer).filter(o => o.trim()).length;
    if (d.answer === null || !String(d.options[d.answer] || '').trim()) return toast('Select the correct answer.', 'error');
    try {
      if (isNew) { const r = await call('POST', '/api/admin/bank', { questions: [body] }); if (!r.added.length) throw new Error(r.skipped[0]?.reason || 'Not added.'); }
      else await call('PUT', `/api/admin/bank/${q.id}`, body);
      m.close(); toast(isNew ? 'Added to the bank.' : 'Saved.', 'success'); after && after();
    } catch (e) { toast(e.message, 'error'); }
  };
}

// Save a list of questions to the bank with tags (used by the bank import and the quiz editor)
function saveToBankDialog(questions, tags, { title, onDone } = {}) {
  const m = modal(`<h3>${title || `Save ${questions.length} question(s) to the bank`}</h3>
    <p class="muted small">Questions that are already in the bank (same wording) are skipped automatically — their tags are updated instead.</p>
    <div class="field"><label>Tags for these questions</label><input id="sbTags" placeholder="e.g. Sports, History">${tagInputHint(tags)}</div>
    ${isSuper() ? `<div class="field"><label>Available to</label><select id="sbHall"><option value="both">Both hall admins</option><option value="Angola">Angola admin only</option><option value="Mozambique">Mozambique admin only</option></select></div>` : ''}
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="sbOk">Save to bank</button></div>`);
  wireTagSuggest(m.el, $('#sbTags')); setTimeout(() => $('#sbTags').focus(), 30);
  $('#sbOk').onclick = async () => {
    const btn = $('#sbOk'); setBusy(btn, true, 'Saving…');
    try {
      const r = await call('POST', '/api/admin/bank', { questions: questions.map(q => ({ ...q, options: q.options.filter(o => String(o).trim()) , answer: q.options.slice(0, q.answer).filter(o => String(o).trim()).length })), tags: $('#sbTags').value, hall: $('#sbHall') ? $('#sbHall').value : undefined });
      m.close();
      const dup = r.skipped.filter(s => s.id).length, bad = r.skipped.length - dup;
      toast(`${r.added.length} added to the bank${dup ? `, ${dup} already there` : ''}${bad ? `, ${bad} skipped (incomplete)` : ''}.`, 'success', 5000);
      onDone && onDone(r);
    } catch (e) { setBusy(btn, false); toast(e.message, 'error'); }
  };
}

function bankImportDialog(tags) {
  const m = modal(`<h3>Import questions into the bank</h3>
    <p class="muted small">Upload a CSV (same format as quizzes — you can add a <b>tags</b> column) or paste questions as text. You'll choose tags on the next step.</p>
    <div class="drop" id="bDrop"><b>Drop a CSV file here</b><div class="small">or click to choose a file</div></div>
    <input type="file" id="bFile" accept=".csv,.txt,text/csv,text/plain" class="hidden">
    <div class="field" style="margin-top:12px"><label>…or paste questions</label><textarea id="bPaste" rows="8" style="font-family:ui-monospace,Consolas,monospace;font-size:.85rem" placeholder="1. Who won the 2023 AFCON?\nA. Nigeria\nB. Côte d'Ivoire *\nC. Senegal\nTags: Sports"></textarea></div>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="bParse">Preview →</button></div>`, { wide: true });
  const onParsed = (res, src) => { m.close(); previewImport(res, src, { bank: true, tags }); };
  const drop = $('#bDrop'), file = $('#bFile');
  drop.onclick = () => file.click();
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0], onParsed); };
  file.onchange = () => { if (file.files[0]) readFile(file.files[0], onParsed); };
  $('#bParse').onclick = () => {
    const t = $('#bPaste').value;
    if (!t.trim()) return toast('Paste some questions or choose a file.', 'error');
    onParsed(/^question\s*,/i.test(t.trim().split('\n')[0]) ? importFromCSV(t) : importFromText(t), 'pasted text');
  };
}

function randomQuizDialog(data, preTags) {
  const chosen = new Set(preTags);
  const m = modal(`<h3>Build a random quiz from the bank</h3>
    <p class="muted small">Pick the tags and how many questions. Questions that have been used the least are picked first, so quizzes stay fresh.</p>
    <label class="small muted">Tags (leave empty to use every tag)</label>
    <div class="row" style="gap:6px;margin:6px 0 12px" id="rqTags">${data.tags.map(t => tagChip(t.tag, chosen.has(t.tag)).replace('</button>', ` <span class="dim">${t.count}</span></button>`)).join('') || '<span class="dim small">No tags yet</span>'}</div>
    <div class="grid g2" style="gap:12px">
      <div class="field" style="margin:0"><label>Questions in the quiz pool</label><input id="rqN" type="number" min="1" value="30"><div class="hint" id="rqAvail"></div></div>
      <div class="field" style="margin:0"><label>Questions per occupant</label><input id="rqPer" type="number" min="0" value="20"><div class="hint">Each occupant gets this many, drawn from the pool. 0 = all.</div></div>
    </div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="rqUnused"> Only questions never used in a quiz</label>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="rqGo">Create quiz →</button></div>`, { wide: true });
  const pool = () => data.questions.filter(q => (!chosen.size || q.tags.some(t => chosen.has(t))) && (!$('#rqUnused').checked || !q.usedIn.length));
  const upd = () => { const n = pool().length; $('#rqAvail').textContent = `${n} question${n === 1 ? '' : 's'} available with these filters`; };
  m.el.querySelectorAll('#rqTags [data-tag]').forEach(b => b.onclick = () => { chosen.has(b.dataset.tag) ? chosen.delete(b.dataset.tag) : chosen.add(b.dataset.tag); b.classList.toggle('on'); upd(); });
  $('#rqUnused').onchange = upd; upd();
  $('#rqGo').onclick = () => {
    const p = pool(), n = parseInt($('#rqN').value, 10) || 0, per = parseInt($('#rqPer').value, 10) || 0;
    if (!p.length) return toast('No questions match. Choose other tags.', 'error');
    if (n < 1) return toast('Enter how many questions you want.', 'error');
    const picked = pickLeastUsed(p, n);
    m.close();
    pendingQuestions = picked.map(bankToQuiz);
    pendingQuizSettings = { questionsPerAttempt: per > 0 && per < picked.length ? per : 0, title: chosen.size ? [...chosen].join(' & ') + ' Quiz' : '' };
    if (picked.length < n) toast(`Only ${picked.length} questions were available, so the quiz has ${picked.length}.`, 'error', 6000);
    Router.go('#/admin/new');
  };
}

async function openBankPicker() {
  let data;
  try { data = await loadBank(); } catch (e) { return toast(e.message, 'error'); }
  if (!data.questions.length) return modal(`<h3>The question bank is empty</h3><p class="muted">Add questions on the <b>Question Bank</b> page first, or click <b>Save these questions to bank</b> in any quiz.</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Close</button><a class="btn primary" href="#/admin/bank" data-close>Open question bank</a></div>`);
  const inQuiz = new Set(editor.questions.map(q => q.bankId).filter(Boolean));
  const inQuizText = new Set(editor.questions.map(q => q.text.trim().toLowerCase()));
  const sel = new Set(), tags = new Set();
  const m = modal(`<h3>Add from the question bank</h3>
    <div class="row" style="gap:6px;margin:8px 0" id="pkTags">${data.tags.map(t => tagChip(t.tag, false)).join('')}</div>
    <div class="row" style="gap:8px"><input id="pkSearch" placeholder="Search…" style="flex:1"><input id="pkN" type="number" min="1" placeholder="How many?" style="width:120px"><button class="btn sm" id="pkRand">Pick at random</button></div>
    <div id="pkList" style="max-height:360px;overflow:auto;border:1px solid var(--border);border-radius:10px;padding:4px 12px;margin-top:10px"></div>
    <div class="spread" style="margin-top:14px"><span class="muted small" id="pkCount"></span><div class="row"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="pkAdd">Add selected</button></div></div>`, { wide: true });
  const avail = () => { const s = $('#pkSearch').value.toLowerCase(); return data.questions.filter(q => !inQuiz.has(q.id) && !inQuizText.has(q.text.trim().toLowerCase()) && (!tags.size || q.tags.some(t => tags.has(t))) && (!s || q.text.toLowerCase().includes(s))); };
  const draw = () => {
    const list = avail();
    $('#pkList').innerHTML = list.length ? list.map(q => `<label class="check" style="display:flex;padding:9px 0;border-bottom:1px solid var(--border);align-items:flex-start;gap:10px"><input type="checkbox" data-pk="${q.id}" ${sel.has(q.id) ? 'checked' : ''}><span><b>${esc(q.text)}</b><br><span class="small">${tagsLine(q.tags)} <span class="dim">${q.usedIn.length ? `used in ${q.usedIn.length} quiz(zes)` : 'never used'}</span></span></span></label>`).join('') : '<p class="muted small" style="padding:10px 0">No more questions match (questions already in this quiz are hidden).</p>';
    $$('[data-pk]').forEach(cb => cb.onchange = () => { cb.checked ? sel.add(cb.dataset.pk) : sel.delete(cb.dataset.pk); cnt(); });
    cnt();
  };
  const cnt = () => { $('#pkCount').textContent = `${sel.size} selected · ${avail().length} available`; };
  m.el.querySelectorAll('#pkTags [data-tag]').forEach(b => b.onclick = () => { tags.has(b.dataset.tag) ? tags.delete(b.dataset.tag) : tags.add(b.dataset.tag); b.classList.toggle('on'); draw(); });
  $('#pkSearch').oninput = draw;
  $('#pkRand').onclick = () => { const n = parseInt($('#pkN').value, 10); if (!n) return toast('Type how many questions to pick.', 'error'); sel.clear(); pickLeastUsed(avail(), n).forEach(q => sel.add(q.id)); draw(); };
  $('#pkAdd').onclick = () => {
    if (!sel.size) return toast('Select at least one question.', 'error');
    const add = data.questions.filter(q => sel.has(q.id)).map(bankToQuiz);
    editor.questions = editor.questions.concat(add); dirty = true; m.close(); renderQuestions();
    toast(`${add.length} question(s) added from the bank.`, 'success');
  };
  draw();
}

/* -------------------------- CERTIFICATE VIEW -------------------------- */
function showCertificate(c) { Certificates.open(c); }


/* -------------------------- CERTIFICATE APPROVAL (v1.5.1) -------------------------- */
const HALLS_LIST = ['Angola', 'Mozambique'];
const HALL_IMG = { Angola: '/img/angola-emblem.png', Mozambique: '/img/mozambique.jpg' };
const CERT_KIND_LABEL = { first: 'Winner · 1st', second: 'Winner · 2nd', third: 'Winner · 3rd', fourth: 'Winner · 4th', fifth: 'Winner · 5th', participation: 'Participation' };
const apprChip = (h, ap) => ap && ap.valid ? `<span class="chip ok">✓ ${h}</span>` : ap ? `<span class="chip wait" title="Results changed after approval">↻ ${h} again</span>` : `<span class="chip">${h}</span>`;
function maybeTour() {
  if (!admin || admin.tourSeen === Tour.VERSION || window.__adminTourShown) return;
  window.__adminTourShown = true;
  setTimeout(() => Tour.show('admin', { onDone: () => { admin.tourSeen = Tour.VERSION; call('POST', '/api/admin/tour-seen', { version: Tour.VERSION }).catch(() => {}); setTimeout(maybeFinalReminder, 400); } }), 400);
}
/* ---------------------------- THE GRAND FINAL (v2.4: board, speed, knockout, final stage) ---------------------------- */
const FINAL_STATE_A = { setup: ['upcoming', 'Getting ready'], live: ['open', 'LIVE NOW'], ended: ['closed', 'Finished'] };
let finalMountA = null;
const OPT_ROUND = k => ['normal', 'team', 'speed'].includes(k);
const stopFinalTick = () => { if (finalMountA) finalMountA.stop(); finalMountA = null; };
// Reminder shown after an admin logs in while the Final is being prepared
async function maybeFinalReminder() {
  if (!admin || window.__finalNagShown || sessionStorage.getItem('amz_final_nag') === '1') return;
  window.__finalNagShown = true;
  let f; try { f = await call('GET', '/api/admin/final'); } catch { return; }
  if (f.status !== 'setup' || document.querySelector('.modal-bg, .tour-bg')) { if (document.querySelector('.tour-bg')) window.__finalNagShown = false; return; }
  const hall = HALLS_LIST.includes(admin.hall) ? admin.hall : null, mine = hall && f.nominees[hall];
  const m = modal(`<div class="center"><h3 style="margin:6px 0">Help prepare the Final!</h3>
    <p class="muted" style="margin:0 0 14px">${hall ? `Hello ${esc(admin.username)}, please <b>add your own questions</b> to the Final pool${mine ? '' : ' and <b>nominate your hall\u2019s finalists</b>'}.` : 'Both hall admins are adding questions and nominating finalists. As super admin, you also register the 4 judges.'}</p></div>
    <div class="final-nag">
      <div><div><b>${f.pool.count} of ${f.pool.max} questions</b> in the Final pool${hall ? ` &middot; you added ${f.pool.mine}` : ''}<div class="dim small">Aim for ${f.pool.targetMin} to ${f.pool.max}. The Final uses ${f.need.total}: <b>60% your own</b> (${f.need.own}) and <b>40% generated</b> (${f.need.generated}). Questions the finalists already answered in earlier quizzes are never used.</div></div></div>
      ${HALLS_LIST.map(h => `<div><div><b>${h} finalists:</b> ${f.nominees[h] ? `${f.nominees[h].people.length} nominated` : 'not nominated yet'}</div></div>`).join('')}
      <div><div><b>Judges:</b> ${f.judgeList.length} of 4 registered</div></div>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:18px;flex-wrap:wrap">
      <button class="btn ghost" id="nagLater">Remind me later</button>
      ${hall && !mine ? '<button class="btn" id="nagNom">Nominate finalists</button>' : ''}
      <button class="btn primary" id="nagQs">Add questions now</button></div>`);
  $('#nagLater').onclick = () => { sessionStorage.setItem('amz_final_nag', '1'); m.close(); };
  if ($('#nagNom')) $('#nagNom').onclick = () => { m.close(); Router.go('#/admin/final/finalists'); };
  $('#nagQs').onclick = () => { m.close(); Router.go('#/admin/final/questions'); };
}
async function renderFinalAdmin(tab) {
  stopFinalTick();
  tab = ['rounds', 'finalists', 'questions', 'judges'].includes(tab) ? tab : 'control';
  const main = shell('final');
  let f;
  try { f = await call('GET', '/api/admin/final'); } catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  const [cls, label] = FINAL_STATE_A[f.status];
  main.innerHTML = `
    <div class="spread" style="margin-bottom:6px"><div><h1>${esc(f.title)} <span class="badge ${cls}" id="finBadge" style="vertical-align:middle">${label}</span></h1>
      <p class="muted" style="margin:0;max-width:820px">The Final is played live in <b>${f.plan.length} rounds</b>. You are the quizmaster: you call each turn, start the timers and reveal the answers, and every logged-in device follows you at the same moment. <b>4 judges</b> approve each round, end the quiz and reveal the places.</p></div>
      <a class="btn" href="/#/final" target="_blank" rel="noopener">Open the big screen</a></div>
    <div class="cert-tabs" style="margin-top:16px">
      <a href="#/admin/final/control" class="${tab === 'control' ? 'on' : ''}">Quizmaster</a>
      <a href="#/admin/final/rounds" class="${tab === 'rounds' ? 'on' : ''}">Rounds <span class="dim small">${f.plan.length}</span></a>
      <a href="#/admin/final/finalists" class="${tab === 'finalists' ? 'on' : ''}">Finalists <span class="dim small">${HALLS_LIST.map(h => f.nominees[h] ? f.nominees[h].people.length : 0).join(' + ')}</span></a>
      <a href="#/admin/final/questions" class="${tab === 'questions' ? 'on' : ''}">Questions <span class="dim small">${f.pool.count}/${f.pool.max}</span></a>
      <a href="#/admin/final/judges" class="${tab === 'judges' ? 'on' : ''}">Judges <span class="dim small">${f.judgeList.length}/4</span></a>
    </div>
    <div id="finTest"></div>
    <div id="finTab"></div>`;
  finalTestPanel(f, tab);
  if (tab === 'rounds') return finalRoundsTab(f);
  if (tab === 'finalists') return finalFinalistsTab(f);
  if (tab === 'questions') return finalQuestionsTab(f);
  if (tab === 'judges') return finalJudgesTab(f);
  return finalControlTab(f);
}
/* ---- Quizmaster control screen ---- */
function finalControlTab(f0) {
  const box = $('#finTab');
  box.innerHTML = `<div id="qmPanel"></div><div id="qmStage" style="margin-top:14px"><div class="loading"><span class="spinner"></span></div></div><div id="qmLog"></div>`;
  let seq = null, acting = false;
  const act = async (action, extra = {}) => {
    if (acting) return; acting = true;
    try { await call('POST', '/api/admin/final/control', { action, seq, ...extra }); }
    catch (e) { toast(e.message, 'error', 6000); }
    acting = false; finalMountA && finalMountA.refresh();
  };
  const panel = st => {
    const hall = HALLS_LIST.includes(admin.hall) ? admin.hall : null;
    if (st.status === 'setup') {
      return `<div class="grid g2"><div class="card"><h3>Checklist</h3>${st.checks.map(c => `<div class="final-check ${c.ok ? 'ok' : ''}"><span class="fc-dot"></span>${esc(c.text)}</div>`).join('')}
        <div class="row" style="margin-top:16px;flex-wrap:wrap">
          ${hall ? (st.ready[hall] ? `<button class="btn" id="notReady">We're not ready</button>` : `<button class="btn green" id="ready">${esc(hall)} is ready</button>`) : ''}
          <button class="btn primary" id="startFinal" ${st.canStart ? '' : 'disabled'}>Start the Final</button></div>
        <p class="hint" style="margin-top:10px">${st.canStart ? 'Everything is ready. Starting draws the questions and opens Round 1 on every screen.' : 'The Start button unlocks when every item is ticked.'}</p></div>
        <div class="card"><h3>On the day</h3><ol class="small muted" style="padding-left:18px;margin:0;line-height:1.7">
          <li>Put <b>the big screen</b> on a projector (button above). No login needed.</li>
          <li>Finalists log in on their phones and open <b>My Quizzes &rarr; Final</b>.</li>
          <li>Judges log in from the Admin page &rarr; <b>Judge login</b>.</li>
          <li>Press <b>Start the Final</b>. Normal and Team rounds: <b>Next turn</b> &rarr; the player (or hall) taps a number &rarr; <b>Start timer</b> &rarr; <b>Reveal answer</b>.</li>
          <li>Speed round: <b>Start</b>, it runs on every phone, then <b>Reveal results</b>.</li>
          <li>Knockout: <b>Reveal who goes through</b> (names only). The top 2 of each hall play the final stage.</li>
          <li>After each round, wait for 3 of the 4 judges to approve, then start the next round.</li>
          <li>When the final stage is done, 3 of the 4 judges press <b>End quiz</b> and reveal the places from 5th to 1st.</li></ol></div></div>`;
    }
    const run = st.run, R = st.round, ph = run && run.phase;
    let primary = '', secondary = '', extra = '';
    const B = st.board, cur = B && B.current, nx = B && B.next;
    const whoS = t => t ? (t.name ? `${esc(t.name)}, ${esc(t.hall)} Hall` : `${esc(t.hall)} Hall`) : '';
    const sk = R && OPT_ROUND(R.key) ? `<button class="btn ghost sm" data-act="endRound" data-force="1">Skip the rest of this round</button>` : '';
    if (st.status === 'ended') primary = '<div class="final-q yes">The Final is over and every place has been revealed.</div>';
    else if (ph === 'ceremony') {
      const c = st.ceremony, nextPlace = c.total - c.revealed;
      primary = `<div class="final-q wait">The judges are revealing the places: <b>${c.revealed} of ${c.total}</b> shown. Next: <b>${FinalStage.PLACE[nextPlace - 1]} place</b>.</div>`;
      if (st.isSuper) secondary = `<button class="btn sm" data-act="revealNext" data-next="${c.revealed + 1}">Reveal ${FinalStage.PLACE[nextPlace - 1]} place myself (only if no judge can)</button>`;
    } else if (ph === 'summary') {
      const rr = st.rounds[run.r], okA = rr.approvals >= st.approvalsNeeded, next = st.rounds[run.r + 1];
      primary = `<button class="btn primary lg" data-act="nextRound" ${okA ? '' : 'disabled'}>${next ? 'Start the ' + esc(next.name) : 'Next'}</button>
        <div class="dim small" style="margin-top:6px">${okA ? 'The judges have approved this round.' : `Waiting for the judges: ${rr.approvals} of ${st.approvalsNeeded} approvals.`}${R.key === 'knockout' ? ' Starting the final stage fixes who went through.' : ''}</div>`;
    } else if (R && R.kind === 'board') {
      if (ph === 'intro') { primary = `<button class="btn primary lg" data-act="next">Call the first turn: ${whoS(nx)}</button>`; secondary = sk; }
      else if (ph === 'pick') {
        primary = `<div class="final-q wait" style="margin:0 0 10px">Waiting for <b>${whoS(cur)}</b> to tap a number on ${cur && cur.name ? 'their' : 'a'} phone.</div>
          <div class="row" style="flex-wrap:wrap;gap:8px"><span class="small muted">Or pick for them:</span><input id="qmNum" type="number" min="1" max="${B.size}" placeholder="No." style="width:90px"><button class="btn sm" id="qmPick">Pick this number</button><button class="btn sm" data-act="pick" data-n="random">Random number</button></div>`;
        secondary = sk;
      }
      else if (ph === 'shown') primary = `<button class="btn primary lg" data-act="open">Start the ${R.seconds}-second timer (number ${cur.n})</button>`;
      else if (ph === 'open') { primary = `<button class="btn primary lg" data-act="reveal">Reveal the answer</button>`; secondary = `<button class="btn sm" data-act="lock">Lock answers now</button>`; }
      else if (ph === 'locked') primary = `<button class="btn primary lg" data-act="reveal">Reveal the answer</button>`;
      else if (ph === 'reveal') {
        primary = nx ? `<button class="btn primary lg" data-act="next">Next turn: ${whoS(nx)}</button>` : `<button class="btn primary lg" data-act="endRound">End ${esc(R.name)}</button>`;
        if (nx) secondary = `<button class="btn ghost sm" data-act="endRound" data-force="1">End this round early</button>`;
      }
      extra = `<div class="dim small" style="margin-top:8px">Turn ${Math.max(0, B.turn + (ph === 'intro' ? 0 : 1))} of ${B.turns} &middot; ${Object.keys(B.picks).length} of ${B.size} numbers used</div>`;
    } else if (R && R.kind === 'self') {
      if (ph === 'intro') { primary = `<button class="btn primary lg" data-act="open">Start the ${esc(R.name)} for everyone</button>`; secondary = R.key === 'speed' ? sk : ''; }
      else if (ph === 'running') { primary = `<div class="final-q wait" style="margin:0">${R.key === 'speed' ? 'The speed round is running on every finalist\u2019s phone. It ends by itself when the time is up or everyone has finished.' : 'The 4 finalists are answering on their phones. When all have finished, the judges press End quiz.'}</div>`; secondary = `<button class="btn ghost sm" data-act="lock" data-confirm="1">Finish now for everyone</button>`; }
      else if (ph === 'locked') primary = R.key === 'speed' ? `<button class="btn primary lg" data-act="reveal">Reveal the speed round results</button>` : `<div class="final-q wait">All finished. Waiting for the judges to press <b>End quiz</b>: ${st.endQuiz.approvals} of ${st.approvalsNeeded}.</div>`;
      else if (ph === 'reveal') primary = `<button class="btn primary lg" data-act="endRound">End ${esc(R.name)}</button>`;
    } else if (R && R.key === 'knockout') {
      if (ph === 'intro') primary = `<button class="btn primary lg" data-act="reveal">Reveal who goes through</button><div class="dim small" style="margin-top:6px">Only the names are shown to everyone. You and the judges can see the points below.</div>`;
      else if (ph === 'reveal') primary = `<button class="btn primary lg" data-act="endRound">End the knockout</button>`;
    }
    const sup = st.isSuper ? '<button class="btn ghost sm" id="resetFinal">Reset the Final (rehearsal)</button>' : '';
    return `<div class="card qm-card"><div class="spread"><div><div class="dim small">${R && st.status === 'live' ? `Round ${run.r + 1} of ${st.rounds.length} &middot; ${esc(R.name)}` : 'Quizmaster'}</div>
      <div class="qm-phase">${st.status === 'ended' ? 'Finished' : FinalStage.phaseLabel(st)}</div></div><div class="row" style="gap:6px">${sup}</div></div>
      <div class="qm-actions">${primary}${secondary ? `<div class="row" style="margin-top:8px;flex-wrap:wrap">${secondary}</div>` : ''}${extra}</div></div>`;
  };
  finalMountA = FinalStage.mount({
    el: $('#qmStage'), interval: 1000,
    fetch: () => call('GET', '/api/admin/final/live'),
    render: st => st.status === 'setup' ? '' : FinalStage.html(st, { priv: true }),
    after: (st, changed) => {
      seq = st.run ? st.run.seq : null;
      if (!changed) return;
      const fb = $('#finBadge'); if (fb) { const [c2, l2] = FINAL_STATE_A[st.status]; fb.className = 'badge ' + c2; fb.textContent = l2; }
      $('#qmPanel').innerHTML = panel(st);
      $('#qmLog').innerHTML = st.log && st.log.length ? `<div class="card tight" style="margin-top:14px"><b>Activity log</b><div class="qm-log">${st.log.map(l => `<div><span class="dim small">${esc(fmtDate(l.at).split(', ').pop())}</span> <b>${esc(l.who)}</b> ${esc(l.text)}</div>`).join('')}</div></div>` : '';
      $$('[data-act]', $('#qmPanel')).forEach(b => b.onclick = async () => {
        const a = b.dataset.act;
        if (b.dataset.force && !(await confirmBox(a === 'endRound' && st.run.phase === 'intro' ? 'Skip this round?' : 'End this round now?', 'The remaining turns or questions of this round are not played. The judges still approve the round.', { okText: 'Yes, end it', danger: true }))) return;
        if (b.dataset.confirm && !(await confirmBox('Finish this round now?', 'Every finalist stops where they are. Questions they have not reached count as unanswered.', { okText: 'Finish now', danger: true }))) return;
        act(a, { ...(b.dataset.force ? { force: true } : {}), ...(b.dataset.n ? { n: b.dataset.n } : {}), ...(b.dataset.next ? { next: +b.dataset.next } : {}) });
      });
      if ($('#qmPick')) $('#qmPick').onclick = () => { const n = parseInt($('#qmNum').value, 10); if (!n) return toast('Type a number from the board.', 'error'); act('pick', { n }); };
      const hall = HALLS_LIST.includes(admin.hall) ? admin.hall : null;
      if ($('#ready')) $('#ready').onclick = async () => { try { await call('POST', '/api/admin/final/ready', { ready: true }); toast(`${hall} Hall is marked ready.`, 'success'); } catch (e) { toast(e.message, 'error'); } finalMountA.refresh(); };
      if ($('#notReady')) $('#notReady').onclick = async () => { try { await call('POST', '/api/admin/final/ready', { ready: false }); } catch (e) { toast(e.message, 'error'); } finalMountA.refresh(); };
      if ($('#startFinal')) $('#startFinal').onclick = async () => {
        if (!(await confirmBox('Start the Final now?', `The questions are drawn now (60% own, 40% generated, none the finalists have seen before) and <b>Round 1</b> opens on every screen. Make sure the finalists, judges and the big screen are ready.`, { okText: 'Start the Final' }))) return;
        act('start');
      };
      if ($('#resetFinal')) $('#resetFinal').onclick = async () => {
        if (!(await confirmBox('Reset the Final?', 'All Final answers, scores, approvals and adjustments are <b>deleted</b> and the Final goes back to "Getting ready". Finalists, rounds, judges and the question pool are kept. Use this only after a rehearsal.', { danger: true, okText: 'Reset' }))) return;
        try { await call('POST', '/api/admin/final/reset'); toast('The Final was reset.', 'success'); } catch (e) { toast(e.message, 'error'); }
        finalMountA.refresh();
      };
    },
  });
}
/* ---- Rounds ---- */
function finalRoundsTab(f) {
  const box = $('#finTab'), setup = f.status === 'setup', S = JSON.parse(JSON.stringify(f.settings.rounds));
  const nFin = HALLS_LIST.reduce((n, h) => n + (f.nominees[h] ? f.nominees[h].people.length : 0), 0) || 10;
  const dis = setup ? '' : 'disabled';
  const inp = (k, fld, min, max, w = 76) => `<label class="rs-f"><span>${{ board: 'Board size', turns: k === 'normal' ? 'Turns each' : 'Turns per hall', seconds: k === 'speed' ? '' : 'Seconds each', points: 'Points', count: 'Questions', total: 'Total seconds' }[fld]}</span><input type="number" min="${min}" max="${max}" data-k="${k}" data-f="${fld}" value="${S[k][fld]}" style="width:${w}px" ${dis}></label>`;
  const qn = k => (!S[k].on ? 0 : f.roundTypes[k].kind === 'board' ? +S[k].board : f.roundTypes[k].kind === 'self' ? +S[k].count : 0);
  const draw = () => {
    const total = f.roundOrder.reduce((n, k) => n + qn(k), 0), own = Math.round(total * 0.6);
    const optOn = f.roundOrder.filter(k => f.roundTypes[k].optional && S[k].on).length;
    const warn = [];
    if (S.normal.on && nFin * S.normal.turns > S.normal.board) warn.push(`Normal round: ${nFin} finalists x ${S.normal.turns} turns = ${nFin * S.normal.turns} picks, but the board has only ${S.normal.board} numbers.`);
    if (S.team.on && 2 * S.team.turns > S.team.board) warn.push(`Team round: 2 halls x ${S.team.turns} turns = ${2 * S.team.turns} picks, but the board has only ${S.team.board} numbers.`);
    if (!optOn) warn.push('Turn on at least one of the Normal, Team and Speed rounds.');
    const fields = k => k === 'normal' || k === 'team' ? inp(k, 'board', 6, 40) + inp(k, 'turns', 1, k === 'normal' ? 6 : 20) + inp(k, 'seconds', 10, 180) + inp(k, 'points', 1, 10)
      : k === 'speed' ? inp(k, 'count', 5, 40) + inp(k, 'total', 30, 600, 86) + inp(k, 'points', 1, 10) + `<span class="dim small rs-note">${FinalStage.mmss(+S[k].total || 0)} for the whole round</span>`
      : k === 'final' ? inp(k, 'count', 3, 20) + inp(k, 'seconds', 10, 120) + '<span class="dim small rs-note">Only the top 2 of each hall play. Scores decide 1st to 4th.</span>'
      : `<span class="dim small rs-note">No questions. Top ${S[k].keep || 2} of each hall go through.</span>`;
    box.innerHTML = `<div class="card">
      <div class="field"><label>Title</label><input id="fTitle" value="${esc(f.title)}" maxlength="100" ${dis}></div>
      <p class="muted small" style="margin-top:0">The rounds are always played in this order. Normal, Team and Speed are optional (at least one). The Knockout and the Final stage are always played.</p>
      <div class="rs-list">${f.roundOrder.map((k, i) => `<div class="rs-row ${S[k].on ? '' : 'off'}">
        <div class="rs-head"><span class="n">${i + 1}</span>${f.roundTypes[k].optional ? `<input type="checkbox" data-on="${k}" ${S[k].on ? 'checked' : ''} ${dis} title="Play this round">` : '<span class="tag-pill" style="font-size:.7rem">Always</span>'}
          <div style="min-width:0"><b>${esc(f.roundTypes[k].name)}</b><div class="dim small">${esc(f.roundTypes[k].desc)}</div></div></div>
        ${S[k].on ? `<div class="rs-fields">${fields(k)}</div>` : ''}</div>`).join('')}</div>
      ${warn.map(w => `<div class="final-q no" style="margin-top:10px">${esc(w)}</div>`).join('')}
      <div class="final-q ${warn.length ? 'wait' : 'yes'}" style="margin-top:12px">The Final draws <b>${total} questions</b>: <b>${own} own</b> (60%) and <b>${total - own} generated</b> (40%). Each board number hides one question; unpicked numbers are simply not used.</div>
      ${setup ? '<div class="row" style="margin-top:14px"><button class="btn primary" id="saveRounds">Save rounds</button><span class="hint">Saving a change asks both halls to confirm "ready" again.</span></div>' : '<p class="hint" style="margin-top:12px">The Final has started, so the rounds are locked.</p>'}</div>`;
    $$('[data-on]').forEach(c => c.onchange = () => { S[c.dataset.on].on = c.checked; draw(); });
    $$('[data-k]').forEach(i => i.onchange = () => { S[i.dataset.k][i.dataset.f] = +i.value; draw(); });
    if ($('#saveRounds')) $('#saveRounds').onclick = async () => {
      try { const r = await call('PUT', '/api/admin/final/settings', { title: $('#fTitle').value, rounds: S }); toast(r.readyCleared ? 'Rounds saved. Both halls need to click "ready" again.' : 'Saved.', 'success', 4500); renderFinalAdmin('rounds'); }
      catch (e) { toast(e.message, 'error', 5000); }
    };
  };
  draw();
}
function finalFinalistsTab(f) {
  const box = $('#finTab'), hall = HALLS_LIST.includes(admin.hall) ? admin.hall : null, setup = f.status === 'setup';
  const listFor = h => f.nominees[h] ? f.nominees[h].people.map(p => `<div class="final-person"><span class="av">${esc(p.name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase())}</span><div style="flex:1;min-width:0"><b>${esc(p.name)}</b><div class="dim small">${esc(p.matricNo)} · ${esc(p.room)}${p.rank ? ` · #${p.rank} in hall · ${p.score}/${p.total} pts` : ''}</div></div></div>`).join('') + `<div class="dim small" style="margin-top:6px">Nominated by ${esc(f.nominees[h].by)} · ${fmtDate(f.nominees[h].at)}</div>` : '<p class="dim small">Not nominated yet.</p>';
  if (!hall || !setup) {
    box.innerHTML = `<div class="grid g2">${HALLS_LIST.map(h => `<div class="card final-team ${h}"><h3>${h} Hall finalists</h3>${listFor(h)}</div>`).join('')}</div>
      ${!hall && setup ? '<p class="hint" style="margin-top:12px">Each hall admin nominates their own finalists. As super admin you can see both lists.</p>' : ''}`;
    return;
  }
  const other = hall === 'Angola' ? 'Mozambique' : 'Angola';
  const cands = f.candidates[hall] || [], chosen = new Set(f.nominees[hall] ? f.nominees[hall].people.map(p => p.id) : []);
  let showAll = false;
  const draw = () => {
    const rows = showAll ? cands : cands.filter((c, i) => i < 15 || chosen.has(c.occupantId));
    box.innerHTML = `<div class="final-grid">
      <div class="card"><div class="spread" style="margin-bottom:10px"><h3 style="margin:0">Choose ${esc(hall)} Hall's finalists</h3><b id="nomCount" class="${chosen.size >= f.min && chosen.size <= f.max ? 'gold' : ''}">${chosen.size} / ${f.max} chosen</b></div>
        <p class="muted small" style="margin-top:0">Your hall's highest scorers are at the top (points from all quizzes). Tick <b>${f.min} or ${f.max}</b>, then save. Occupants see straight away if they qualified.</p>
        ${cands.length ? `<div class="table-wrap"><table><thead><tr><th></th><th>#</th><th>Name</th><th>Room</th><th>Points</th><th>Quizzes</th></tr></thead><tbody>
          ${rows.map(c => `<tr class="${chosen.has(c.occupantId) ? 'me-row' : ''}" data-pick="${c.occupantId}" style="cursor:pointer"><td><input type="checkbox" ${chosen.has(c.occupantId) ? 'checked' : ''} tabindex="-1"></td><td>${c.rank ? (c.rank <= 3 ? ['1st', '2nd', '3rd'][c.rank - 1] : '#' + c.rank) : '—'}</td><td><b>${esc(c.name)}</b><div class="dim small">${esc(c.matricNo)}</div></td><td class="small">${esc(c.room)}</td><td><b class="gold">${c.score}</b><span class="dim small">/${c.total}${c.total ? ` · ${c.pct}%` : ''}</span></td><td>${c.quizzes}</td></tr>`).join('')}
        </tbody></table></div>${cands.length > 15 ? `<button class="btn ghost sm" id="showAll" style="margin-top:8px">${showAll ? 'Show top 15 only' : `Show all ${cands.length} occupants`}</button>` : ''}` : '<p class="dim">No occupants in your hall yet.</p>'}
        <div class="row" style="margin-top:14px"><button class="btn primary" id="saveNom" ${chosen.size >= f.min && chosen.size <= f.max ? '' : 'disabled'}>Save ${esc(hall)} finalists</button></div></div>
      <div class="card final-team ${other}"><h3>${other} Hall finalists</h3>${listFor(other)}</div></div>`;
    $$('[data-pick]').forEach(tr => tr.onclick = () => {
      const id = tr.dataset.pick;
      if (chosen.has(id)) chosen.delete(id); else if (chosen.size >= f.max) return toast(`You can nominate at most ${f.max} finalists.`, 'error'); else chosen.add(id);
      draw();
    });
    if ($('#showAll')) $('#showAll').onclick = () => { showAll = !showAll; draw(); };
    $('#saveNom').onclick = async () => { try { await call('POST', '/api/admin/final/nominees', { occupantIds: [...chosen] }); toast(`✓ ${hall} Hall's ${chosen.size} finalists are saved and announced.`, 'success', 4500); renderFinalAdmin('finalists'); } catch (e) { toast(e.message, 'error'); } };
  };
  draw();
}
/* ---- Question pool with pages (up to 150 questions) ---- */
async function finalQuestionsTab(f) {
  const box = $('#finTab'), setup = f.status === 'setup';
  let d; try { d = await call('GET', '/api/admin/final/questions'); } catch (e) { box.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  const S = { view: 'pool', subj: '', src: '', q: '', page: 1, size: 20 };
  const sel = new Set();
  const qHtml = (q, mode) => `<div class="final-qrow ${mode === 'suggest' && sel.has(q.id) ? 'on' : ''} ${q.seen ? 'seen' : ''}" ${mode === 'suggest' ? `data-s="${q.id}"` : ''}>
    ${mode === 'suggest' ? `<input type="checkbox" ${sel.has(q.id) ? 'checked' : ''} tabindex="-1">` : ''}
    <div style="flex:1;min-width:0"><div><span class="tag-pill">${esc(q.subject)}</span> ${mode === 'pool' ? `<span class="tag-pill ${q.source === 'generated' ? 'gen' : 'own'}">${q.source === 'generated' ? 'Generated' : 'Own'}</span> ` : ''}${q.seen ? '<span class="tag-pill warn" title="A finalist already answered this in an earlier quiz, so it will not be used">Seen by a finalist</span> ' : ''}<b>${esc(q.text)}</b></div>
      <div class="small" style="margin-top:4px">${q.options.map((o, i) => `<span class="${i === q.answer ? 'final-right' : 'dim'}">${letter(i)}. ${esc(o)}</span>`).join(' &nbsp; ')}</div>
      ${mode === 'pool' ? `<div class="dim small" style="margin-top:2px">Added by ${esc(q.by)}${q.bankId ? ' &middot; from question bank' : ''}</div>` : ''}</div>
    ${mode === 'pool' && setup ? `<div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn ghost sm" data-ed="${q.id}">Edit</button><button class="btn ghost sm" data-del="${q.id}">Remove</button></div>` : ''}</div>`;
  const pager = (n, pages) => pages <= 1 ? '' : `<div class="pager">
    <button class="btn sm" data-pg="${S.page - 1}" ${S.page <= 1 ? 'disabled' : ''}>&larr; Prev</button>
    ${Array.from({ length: pages }, (_, i) => i + 1).filter(p => p === 1 || p === pages || Math.abs(p - S.page) <= 2).map((p, i, arr) => `${i && p - arr[i - 1] > 1 ? '<span class="dim">&hellip;</span>' : ''}<button class="btn sm ${p === S.page ? 'primary' : 'ghost'}" data-pg="${p}">${p}</button>`).join('')}
    <button class="btn sm" data-pg="${S.page + 1}" ${S.page >= pages ? 'disabled' : ''}>Next &rarr;</button></div>`;
  const draw = () => {
    const pool = d.pool, own = pool.filter(q => q.source !== 'generated').length, gen = pool.length - own, seen = pool.filter(q => q.seen).length;
    const src = S.view === 'suggest' ? d.suggestions : pool;
    const term = S.q.trim().toLowerCase();
    const list = src.filter(q => (!S.subj || q.subject === S.subj) && (!term || q.text.toLowerCase().includes(term) || q.options.some(o => o.toLowerCase().includes(term)))
      && (S.view === 'suggest' || !S.src || (S.src === 'seen' ? q.seen : S.src === 'generated' ? q.source === 'generated' : q.source !== 'generated')));
    const pages = Math.max(1, Math.ceil(list.length / S.size)); if (S.page > pages) S.page = pages;
    const pageItems = list.slice((S.page - 1) * S.size, S.page * S.size);
    const pct = (n, t) => t ? Math.round(n / t * 100) : 0;
    box.innerHTML = `
      <div class="card tight" style="margin-bottom:14px"><div class="spread" style="align-items:flex-start">
        <div style="flex:1;min-width:260px"><div><b style="font-size:1.25rem">${pool.length}</b> <span class="muted">of ${d.max} questions in the pool</span> <span class="dim small">(aim for ${f.pool.targetMin} to ${d.max}; the Final uses ${f.need.total})</span></div>
          <div class="mix-bar" title="Own vs generated"><div class="own" style="width:${pct(own, pool.length)}%"></div><div class="gen" style="width:${pct(gen, pool.length)}%"></div></div>
          <div class="small"><span class="tag-pill own">Own: ${own}</span> <span class="tag-pill gen">Generated: ${gen}</span> ${seen ? `<span class="tag-pill warn">Seen by finalists: ${seen} (never used)</span>` : ''}</div>
          <div class="dim small" style="margin-top:4px">The Final draws <b>${f.need.own} own</b> (60%) and <b>${f.need.generated} generated</b> (40%) questions, skipping any question a finalist already answered in an earlier quiz.</div></div>
        ${setup ? `<div class="row" style="flex-wrap:wrap;justify-content:flex-end"><button class="btn sm primary" id="writeQ">Write a question</button><button class="btn sm" id="uploadQ">Upload or paste</button><button class="btn sm" id="fromBank">From question bank</button><button class="btn sm danger" id="clearQ">Remove questions</button></div>` : '<span class="chip">Locked: the Final has started</span>'}</div></div>
      <div class="toolbar">
        <div class="seg"><button data-view="pool" class="${S.view === 'pool' ? 'on' : ''}">In the pool (${pool.length})</button>${setup ? `<button data-view="suggest" class="${S.view === 'suggest' ? 'on' : ''}">Generated suggestions (${d.suggestions.length})</button>` : ''}</div>
        <input id="qSearch" placeholder="Search questions" value="${esc(S.q)}" style="max-width:220px">
        <select id="subjF"><option value="">All subjects</option>${d.subjects.map(s => `<option ${S.subj === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        ${S.view === 'pool' ? `<select id="srcF"><option value="">Own and generated</option><option value="own" ${S.src === 'own' ? 'selected' : ''}>Own only</option><option value="generated" ${S.src === 'generated' ? 'selected' : ''}>Generated only</option><option value="seen" ${S.src === 'seen' ? 'selected' : ''}>Seen by finalists</option></select>` : ''}
        <select id="sizeF">${[10, 20, 50].map(n => `<option value="${n}" ${S.size === n ? 'selected' : ''}>${n} per page</option>`).join('')}</select>
        ${S.view === 'suggest' ? `<button class="btn sm" id="selPage">${pageItems.length && pageItems.every(q => sel.has(q.id)) ? 'Unselect this page' : 'Select this page'}</button><button class="btn primary sm" id="addSel" ${sel.size ? '' : 'disabled'}>Add ${sel.size || ''} to the pool</button>` : ''}
      </div>
      ${S.view === 'suggest' ? '<p class="hint" style="margin:0 0 10px">Generated Nigeria-focused questions (well-known facts and current affairs) in Art, Education, Science and Mathematics. They make up the 40% generated share. Tick the ones you like and add them.</p>' : ''}
      <div class="dim small" style="margin-bottom:8px">Showing ${list.length ? `${(S.page - 1) * S.size + 1} to ${Math.min(list.length, S.page * S.size)} of ${list.length}` : '0'} &middot; page ${S.page} of ${pages}</div>
      <div id="qList">${pageItems.length ? pageItems.map(q => qHtml(q, S.view)).join('') : `<div class="card empty">${S.view === 'suggest' ? 'No suggestions left here.' : 'No questions here yet. Write, upload or paste your own questions.'}</div>`}</div>
      ${pager(list.length, pages)}`;
    $$('[data-view]').forEach(b => b.onclick = () => { S.view = b.dataset.view; S.page = 1; draw(); });
    $('#subjF').onchange = e => { S.subj = e.target.value; S.page = 1; draw(); };
    if ($('#srcF')) $('#srcF').onchange = e => { S.src = e.target.value; S.page = 1; draw(); };
    $('#sizeF').onchange = e => { S.size = +e.target.value; S.page = 1; draw(); };
    let t; $('#qSearch').oninput = e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value; S.page = 1; draw(); const i = $('#qSearch'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); };
    $$('[data-pg]').forEach(b => b.onclick = () => { S.page = +b.dataset.pg; draw(); $('#finTab').scrollIntoView({ block: 'start' }); });
    $$('[data-s]').forEach(el => el.onclick = () => { const id = el.dataset.s; sel.has(id) ? sel.delete(id) : sel.add(id); draw(); });
    if ($('#selPage')) $('#selPage').onclick = () => { const all = pageItems.every(q => sel.has(q.id)); pageItems.forEach(q => all ? sel.delete(q.id) : sel.add(q.id)); draw(); };
    if ($('#addSel')) $('#addSel').onclick = async () => {
      try { const r = await call('POST', '/api/admin/final/questions', { suggestionIds: [...sel] }); toast(`${r.added} question${r.added === 1 ? '' : 's'} added${r.skipped ? `, ${r.skipped} already there` : ''}${r.full ? `, ${r.full} not added: the pool is full (${r.max})` : ''}.`, r.full ? 'error' : 'success', 5000); sel.clear(); reload(); } catch (e) { toast(e.message, 'error'); }
    };
    $$('[data-del]').forEach(b => b.onclick = async () => { try { await call('DELETE', `/api/admin/final/questions/${b.dataset.del}`); toast('Removed from the pool.', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } });
    $$('[data-ed]').forEach(b => b.onclick = () => finalQuestionDialog(d.pool.find(q => q.id === b.dataset.ed), d.subjects, reload));
    if ($('#writeQ')) $('#writeQ').onclick = () => finalQuestionDialog(null, d.subjects, reload);
    if ($('#fromBank')) $('#fromBank').onclick = () => finalBankPicker(reload);
    if ($('#uploadQ')) $('#uploadQ').onclick = () => finalUploadDialog(d.subjects, reload);
    if ($('#clearQ')) $('#clearQ').onclick = () => {
      const m = modal(`<h3>Remove questions from the pool</h3><p class="muted small">This cannot be undone. The generated suggestions stay available to add again.</p>
        <div class="final-nag">${[['all', `Remove all ${pool.length} questions`, 'Empty the pool and start again.'], ['generated', `Remove the ${gen} generated questions`, 'Keep your own questions.'], ['own', `Remove the ${own} own questions`, 'Keep the generated questions.'], ['seen', `Remove the ${seen} questions finalists have seen`, 'They are never used anyway.']].map(([k, a, b]) => `<button class="btn ghost" style="justify-content:flex-start;text-align:left" data-clear="${k}"><div><b>${a}</b><div class="dim small">${b}</div></div></button>`).join('')}</div>
        <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-close>Cancel</button></div>`);
      $$('[data-clear]', m.el).forEach(b => b.onclick = async () => {
        if (!(await confirmBox('Remove these questions?', 'They are removed from the Final pool permanently.', { danger: true, okText: 'Remove' }))) return;
        try { const r = await call('POST', '/api/admin/final/questions/clear', { scope: b.dataset.clear }); toast(`${r.removed} question${r.removed === 1 ? '' : 's'} removed.`, 'success'); m.close(); reload(); } catch (e) { toast(e.message, 'error'); }
      });
    };
  };
  const reload = async () => { try { d = await call('GET', '/api/admin/final/questions'); f = await call('GET', '/api/admin/final'); } catch {} if ($('#finTab')) draw(); };
  draw();
}
// Upload a CSV/text file or paste questions (these count as the admins' own questions)
function finalUploadDialog(subjects, after) {
  let parsed = null;
  const m = modal(`<h3>Upload or paste your own questions</h3>
    <p class="muted small" style="margin-top:0">Use the same formats as quiz uploads: a <b>CSV</b> (question, option_a&hellip;option_d, answer) or text like <code>1. Question</code> / <code>A. option</code> / <code>Answer: B</code>. A <code>subject</code> column or <code>Subject:</code> line is used if present.</p>
    <div class="row" style="flex-wrap:wrap"><input type="file" id="fuFile" accept=".csv,.txt,text/csv,text/plain"><select id="fuSubj">${subjects.map(s => `<option ${s === 'General' ? 'selected' : ''}>${s}</option>`).join('')}</select><span class="dim small">subject for questions without one</span></div>
    <textarea id="fuText" rows="10" style="margin-top:10px;font-family:ui-monospace,Consolas,monospace;font-size:.85rem" placeholder="1. Which river is the longest in Nigeria?
A. River Benue
B. River Niger
C. Cross River
D. River Ogun
Answer: B"></textarea>
    <div id="fuOut" class="small" style="margin-top:8px"></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" data-close>Cancel</button><button class="btn" id="fuCheck">Check</button><button class="btn primary" id="fuAdd" disabled>Add to the pool</button></div>`, { wide: true });
  const check = text => {
    const t = (text || '').trim(); if (!t) { $('#fuOut').innerHTML = '<span class="dim">Paste questions or choose a file.</span>'; return; }
    const res = /^question\s*,/i.test(t.split('\n')[0]) || t.split('\n')[0].split(',').length >= 3 ? importFromCSV(t) : importFromText(t);
    const SUBJ = subjects.map(s => s.toLowerCase());
    const ready = res.questions.filter(q => q.answer !== null && q.options.filter(o => o.trim()).length >= 2).map(q => {
      const tag = (q.tags || []).map(x => x.toLowerCase()).find(x => SUBJ.includes(x));
      return { text: q.text, options: q.options.filter(o => o.trim()), answer: q.answer, explanation: q.explanation || '', subject: tag ? subjects[SUBJ.indexOf(tag)] : $('#fuSubj').value };
    });
    parsed = ready;
    $('#fuOut').innerHTML = `Found <b>${res.questions.length}</b> question${res.questions.length === 1 ? '' : 's'}; <b>${ready.length}</b> ready to add${res.questions.length - ready.length ? ` (${res.questions.length - ready.length} skipped: no correct answer marked)` : ''}.`;
    $('#fuAdd').disabled = !ready.length;
  };
  $('#fuCheck').onclick = () => check($('#fuText').value);
  $('#fuText').oninput = () => { $('#fuAdd').disabled = true; };
  $('#fuFile').onchange = e => { const file = e.target.files[0]; if (!file) return; if (file.size > 2 * 1024 * 1024) return toast('File too large (max 2MB).', 'error'); const r = new FileReader(); r.onload = () => { $('#fuText').value = String(r.result); check($('#fuText').value); }; r.readAsText(file); };
  $('#fuAdd').onclick = async () => {
    if (!parsed || !parsed.length) return;
    try { const r = await call('POST', '/api/admin/final/questions', { questions: parsed }); toast(`${r.added} own question${r.added === 1 ? '' : 's'} added${r.skipped ? `, ${r.skipped} already in the pool` : ''}${r.full ? `, ${r.full} not added: the pool is full` : ''}${r.seen ? `. ${r.seen} were already answered by a finalist and will not be used` : ''}.`, 'success', 6000); m.close(); after(); }
    catch (e) { toast(e.message, 'error'); }
  };
}
/* ---- Judges ---- */
function finalJudgesTab(f) {
  const box = $('#finTab'), sup = isSuper(), test = !!f.test;
  const pwLine = j => !sup ? '' : j.password ? `<div class="dim small">Password: <span class="mono" data-pwtxt="${j.id}">&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;</span> <button class="btn ghost sm" data-pwshow="${j.id}" style="padding:2px 8px">Show</button></div>`
    : '<div class="dim small">Password: not saved yet. Use <b>New password</b> once and it will show here.</div>';
  box.innerHTML = `<div class="grid g2">
    <div class="card"><h3>${test ? 'Test judges' : 'The judges'} (${f.judgeList.length} of 4)</h3>
      ${f.judgeList.length ? f.judgeList.map(j => `<div class="final-person"><span class="av">${esc(j.name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase())}</span><div style="flex:1;min-width:0"><b>${esc(j.name)}</b><div class="dim small">Username: <span class="mono">${esc(j.username)}</span></div>${pwLine(j)}</div>
        ${sup && !test ? `<button class="btn ghost sm" data-jpw="${j.id}">New password</button>${f.status !== 'live' ? `<button class="btn ghost sm" data-jdel="${j.id}">Remove</button>` : ''}` : ''}</div>`).join('') : '<p class="dim">No judges yet.</p>'}
      <p class="hint" style="margin-top:12px">Judges log in on the <b>Admin</b> page with the <b>Judge login</b> button. They see everything live (including each finalist's answer), can add or remove points with a written reason, approve each round, press End quiz and reveal the places.${sup ? ' Only you (the super admin) can see the passwords.' : ' The passwords are only visible to the super admin.'}</p></div>
    <div class="card">${test ? '<h3>Test mode is on</h3><p class="muted small">These are temporary test judges. The real judges come back when Twingod ends the test.</p>' : sup ? (f.judgeList.length < 4 ? `<h3>Add a judge</h3>
      <div class="field"><label>Full name</label><input id="jName" maxlength="80" placeholder="e.g. Dr. A. Bello"></div>
      <div class="field"><label>Username</label><input id="jUser" maxlength="40" placeholder="e.g. judge1"></div>
      <div class="field"><label>Password (at least 6 characters)</label><input id="jPass" type="password" maxlength="100"></div>
      <button class="btn primary" id="jAdd">Add judge</button>` : '<h3>All 4 judges are registered</h3><p class="muted small">Remove a judge to add someone else.</p>')
      : '<h3>Judges are added by the super admin</h3><p class="muted small">Ask the super admin (Twingod) to register the 4 judges and give them their passwords.</p>'}</div></div>`;
  const pwOf = Object.fromEntries(f.judgeList.map(j => [j.id, j.password]));
  $$('[data-pwshow]').forEach(b => b.onclick = () => {
    const t = $(`[data-pwtxt="${b.dataset.pwshow}"]`), on = b.textContent === 'Show';
    t.textContent = on ? pwOf[b.dataset.pwshow] : '\u2022'.repeat(8); b.textContent = on ? 'Hide' : 'Show';
  });
  if ($('#jAdd')) $('#jAdd').onclick = async () => {
    try { await call('POST', '/api/admin/final/judges', { name: $('#jName').value, username: $('#jUser').value, password: $('#jPass').value }); toast('Judge added. Give them their username and password.', 'success', 5000); renderFinalAdmin('judges'); } catch (e) { toast(e.message, 'error', 5000); }
  };
  $$('[data-jdel]').forEach(b => b.onclick = async () => {
    if (!(await confirmBox('Remove this judge?', 'They will no longer be able to log in.', { danger: true, okText: 'Remove' }))) return;
    try { await call('DELETE', `/api/admin/final/judges/${b.dataset.jdel}`); toast('Judge removed.', 'success'); renderFinalAdmin('judges'); } catch (e) { toast(e.message, 'error'); }
  });
  $$('[data-jpw]').forEach(b => b.onclick = () => {
    const m = modal(`<h3>New password</h3><div class="field"><label>New password (at least 6 characters)</label><input id="jNew" type="password"></div><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="jSave">Save</button></div>`);
    $('#jSave').onclick = async () => { try { await call('PUT', `/api/admin/final/judges/${b.dataset.jpw}`, { password: $('#jNew').value }); toast('Password changed.', 'success'); m.close(); renderFinalAdmin('judges'); } catch (e) { toast(e.message, 'error'); } };
  });
}
/* ---- Test mode (rehearsal on the live site) ---- */
function finalTestPanel(f, tab) {
  const box = $('#finTest'), sup = isSuper(), T = f.test;
  if (!T) {
    if (tab !== 'control') { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card test-card off"><div class="spread" style="align-items:flex-start;gap:14px"><div style="min-width:0"><h3 style="margin:0 0 4px">Test mode: rehearse the Final on this site</h3>
      <p class="muted small" style="margin:0;max-width:760px">Try every round with the two hall admins before the real day. The real finalists, question pool, rounds, results and judges are put aside safely. Test finalists and 4 test judges are created. When you press <b>End test</b>, all test accounts and test answers are deleted and the real Final comes back exactly as it was.</p></div>
      <button class="btn" id="testStart" ${f.status === 'live' ? 'disabled title="The real Final is running"' : ''}>Set up a test run</button></div></div>`;
    $('#testStart').onclick = () => {
      const m = modal(`<h3>Start test mode</h3>
        <div class="field"><label>Test finalists per hall (played by people)</label><select id="tmHumans"><option value="1">1 per hall</option><option value="2">2 per hall</option><option value="3">3 per hall</option><option value="4">4 per hall</option></select></div>
        <label class="row small" style="gap:8px;margin:0 0 8px"><input type="checkbox" id="tmComputer"> Add computer players so each hall has 4 finalists (they pick numbers and answer by themselves)</label>
        <label class="row small" style="gap:8px;margin:6px 0 14px"><input type="checkbox" id="tmShort" checked> Use shorter rounds for the test (about 15 minutes)</label>
        <div class="final-q wait small">Passwords: test finalists <b class="mono">test1234</b>${isSuper() ? ', test judges <b class="mono">judge1234</b>' : ''}. The Final can start once at least 1 test judge has logged in, and 1 judge approval moves each round on.<br>While test mode is on, occupants only see a short note, finalists, questions and judges cannot be edited, and the real judges cannot log in.</div>
        <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="tmGo">Start test mode</button></div>`);
      $('#tmGo').onclick = async () => {
        try { await call('POST', '/api/admin/final/test/start', { humans: +$('#tmHumans').value, computer: $('#tmComputer').checked, short: $('#tmShort').checked }); m.close(); toast('Test mode is on. Share the test logins below.', 'success', 5000); renderFinalAdmin('control'); }
        catch (e) { toast(e.message, 'error', 6000); }
      };
    };
    return;
  }
  const fin = h => T.finalists.filter(x => x.hall === h).map(x => `<tr><td>${esc(x.name)}</td><td class="mono">${esc(x.matricNo)}</td><td>${x.computer ? '<span class="dim">Computer</span>' : `<span class="mono">${esc(x.password)}</span>`}</td></tr>`).join('');
  box.innerHTML = `<div class="card test-card"><div class="spread" style="align-items:flex-start;gap:12px"><div><span class="badge test">TEST MODE ON</span>
      <h3 style="margin:8px 0 2px">Rehearsal in progress</h3><div class="muted small">Started by ${esc(T.by)}, ${esc(fmtDate(T.startedAt))}${T.short ? ' &middot; shorter rounds' : ''}. The real Final is saved and comes back when an admin presses <b>End test</b>.</div></div>
      <button class="btn danger" id="testEnd">End test and restore the real Final</button></div>
    <div class="grid g2" style="margin-top:12px;gap:12px">
      <div><b class="small">Test finalists</b> <span class="dim small">(Occupant page, matric number and password)</span>
        <div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Name</th><th>Matric no.</th><th>Password</th></tr></thead><tbody>${fin('Angola')}${fin('Mozambique')}</tbody></table></div></div>
      <div><b class="small">Test judges</b> <span class="dim small">(Admin page, then Judge login)</span>
        <div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Name</th><th>Username</th><th>Password</th><th>Status</th></tr></thead><tbody>${T.judges.map(j => `<tr><td>${esc(j.name)}</td><td class="mono">${esc(j.username)}</td><td>${sup ? `<span class="mono">${esc(j.password || '')}</span>` : '<span class="dim">Ask Twingod</span>'}</td><td>${j.loggedIn ? '<span style="color:#34d399">Logged in</span>' : '<span class="dim">Not yet</span>'}</td></tr>`).join('')}</tbody></table></div>
        <div class="hint" style="margin-top:6px">In test mode the Final can start once at least 1 test judge has logged in, and ${T.approvalsNeeded} judge approval moves each round on. Judges log in from the Admin page with <b>Judge login</b>.</div></div></div></div>`;
  if ($('#testEnd')) $('#testEnd').onclick = async () => {
    if (!(await confirmBox('End test mode?', 'All test accounts, test answers and test results are <b>deleted</b>. The real finalists, question pool, rounds, results and judges come back exactly as they were before the test.', { okText: 'End test and restore', danger: true }))) return;
    try { await call('POST', '/api/admin/final/test/end'); toast('Test mode ended. The real Final is back.', 'success', 5000); renderFinalAdmin('control'); } catch (e) { toast(e.message, 'error', 6000); }
  };
}
function finalQuestionDialog(q, subjects, after) {
  const v = q || { text: '', options: ['', '', '', ''], answer: 0, subject: 'General', explanation: '' };
  const m = modal(`<h3>${q ? 'Edit Final question' : 'Write a Final question'}</h3>
    <div class="field"><label>Subject</label><select id="fqS">${subjects.map(s => `<option ${v.subject === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <div class="field"><label>Question</label><textarea id="fqT" rows="2" maxlength="600">${esc(v.text)}</textarea></div>
    ${[0, 1, 2, 3].map(i => `<div class="field" style="margin-bottom:8px"><label><input type="radio" name="fqA" value="${i}" ${v.answer === i ? 'checked' : ''}> Option ${letter(i)} ${i < 2 ? '' : '<span class="dim">(optional)</span>'} <span class="dim small">· tick the correct one</span></label><input id="fqO${i}" value="${esc(v.options[i] || '')}" maxlength="300"></div>`).join('')}
    <div class="field"><label>Explanation <span class="dim">(optional, shown in corrections)</span></label><input id="fqE" value="${esc(v.explanation || '')}" maxlength="600"></div>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="fqSave">Save</button></div>`);
  $('#fqSave').onclick = async () => {
    const raw = [0, 1, 2, 3].map(i => $(`#fqO${i}`).value.trim()), ans = +((m.el.querySelector('[name=fqA]:checked') || {}).value ?? -1);
    if (ans < 0 || !raw[ans]) return toast('Tick the correct option (it must not be empty).', 'error');
    const options = [], map = {}; raw.forEach((o, i) => { if (o) { map[i] = options.length; options.push(o); } });
    const body = { text: $('#fqT').value, options, answer: map[ans], subject: $('#fqS').value, explanation: $('#fqE').value };
    try {
      if (q) await call('PUT', `/api/admin/final/questions/${q.id}`, body);
      else { const r = await call('POST', '/api/admin/final/questions', { questions: [body] }); if (!r.added) throw new Error(r.skipped ? 'That question is already in the Final.' : 'Please fill in the question and at least 2 options.'); }
      toast(q ? 'Question updated.' : 'Question added to the Final.', 'success'); m.close(); after();
    } catch (e) { toast(e.message, 'error'); }
  };
}
async function finalBankPicker(after) {
  let bank; try { bank = await loadBank(); } catch (e) { return toast(e.message, 'error'); }
  const items = bank.questions || bank.items || bank.bank || [];
  if (!items.length) return toast('Your question bank is empty.', 'error');
  const sel = new Set();
  const m = modal(`<h3>Add from the question bank</h3><p class="muted small" style="margin-top:0">Questions tagged Art, Education, Science or Mathematics keep that subject.</p>
    <input id="fbS" placeholder="Search…" style="margin-bottom:10px"><div id="fbL" style="max-height:50vh;overflow:auto"></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="fbAdd" disabled>Add</button></div>`, { wide: true });
  const draw = () => {
    const q = $('#fbS').value.trim().toLowerCase();
    $('#fbL').innerHTML = items.filter(b => !q || b.text.toLowerCase().includes(q) || (b.tags || []).some(t => t.toLowerCase().includes(q))).slice(0, 300).map(b => `<label class="final-qrow ${sel.has(b.id) ? 'on' : ''}" style="cursor:pointer"><input type="checkbox" data-b="${b.id}" ${sel.has(b.id) ? 'checked' : ''}><div style="flex:1"><b>${esc(b.text)}</b> ${tagsLine(b.tags)}</div></label>`).join('') || '<p class="dim">No matches.</p>';
    $$('[data-b]', m.el).forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.b) : sel.delete(c.dataset.b); $('#fbAdd').disabled = !sel.size; $('#fbAdd').textContent = `Add ${sel.size || ''}`; c.closest('.final-qrow').classList.toggle('on', c.checked); });
  };
  $('#fbS').oninput = draw; draw();
  $('#fbAdd').onclick = async () => { try { const r = await call('POST', '/api/admin/final/questions', { bankIds: [...sel] }); toast(`✓ ${r.added} added${r.skipped ? `, ${r.skipped} already in the Final` : ''}.`, 'success'); m.close(); after(); } catch (e) { toast(e.message, 'error'); } };
}

/* ------------------- CERTIFICATE DESIGN (v2.0): upload your own design ------------------- */
const DESIGN_HELP = `<b>How to make a design:</b> In Canva, Word, PowerPoint or Photoshop, design an A4 certificate (landscape or portrait) with your logos, border, title and signatures,
  but leave <b>empty space</b> where the details go (name, position, date…). Export it as <b>PNG or JPG</b> (at least 2000 pixels wide is best; a PDF must be saved as an image first).
  Upload it here, drag the details into place, and save. The app fills in every occupant's details for you.`;
const slotType = slot => (slot === 'award' ? 'award' : 'participation');
const slotHall = slot => (slot.startsWith('participation_') ? slot.split('_')[1] : null);
function sampleCert(slot) {
  const now = new Date().toISOString(), year = new Date().getFullYear();
  if (slotType(slot) === 'award') return { type: 'award', kind: 'first', status: 'approved', name: 'Adaeze Okafor', matricNo: 'ANG/22/001', hall: 'Angola', rank: 1, participants: 120, score: 87, total: 100, pct: 87, quizCount: 5,
    approvals: [{ hall: 'Angola', by: 'ANG/26/27/002', at: now }, { hall: 'Mozambique', by: 'MOZ/20/27/002', at: now }], code: 'AMZ-SAMPLE01', date: now, year };
  const hall = slotHall(slot) || 'Mozambique';
  return { type: 'participation', kind: 'participation', status: 'approved', name: 'Feranmi Adeyemi', matricNo: 'MOZ/22/014', hall, issuer: hall, quizTitles: ['Round 1 General Knowledge', 'Round 2 Current Affairs', 'Science & Technology Quiz'], quizCount: 3, points: 42, possible: 60, pct: 70,
    approvals: [{ hall, by: hall === 'Angola' ? 'ANG/26/27/002' : 'MOZ/20/27/002', at: now }], code: 'AMZ-SAMPLE02', date: now, year };
}
let fieldSeq = 0;
const newField = (key, x, y, w, h, extra = {}) => ({ id: 'f' + Date.now().toString(36) + (fieldSeq++), key, x, y, w, h, color: '#111111', align: 'center', font: 'serif', bold: false, italic: false, upper: false, ...extra });
function defaultFields(slot, W, H) {
  const sq = (key, x, y, w) => newField(key, x, y, w, w * W / H); // square boxes
  if (slotType(slot) === 'award') return [
    newField('name', 0.2, 0.42, 0.6, 0.09, { bold: true, italic: true }),
    newField('placeText', 0.3, 0.535, 0.4, 0.055, { bold: true, color: '#b8901d', upper: true }),
    newField('score', 0.3, 0.6, 0.4, 0.035),
    newField('date', 0.38, 0.88, 0.24, 0.035),
    newField('code', 0.3, 0.935, 0.4, 0.022, { font: 'mono', color: '#555555' }),
    sq('qr', 0.06, 0.76, 0.09), sq('stampAngola', 0.2, 0.7, 0.12), sq('stampMozambique', 0.68, 0.7, 0.12),
  ];
  return [
    newField('name', 0.2, 0.42, 0.6, 0.09, { bold: true, italic: true }),
    newField('hall', 0.3, 0.525, 0.4, 0.04),
    newField('quizList', 0.15, 0.585, 0.7, 0.07, { bold: true }),
    newField('date', 0.62, 0.84, 0.24, 0.035),
    newField('code', 0.3, 0.935, 0.4, 0.022, { font: 'mono', color: '#555555' }),
    sq('qr', 0.06, 0.76, 0.09), sq('stampIssuer', 0.2, 0.7, 0.12), newField('approverIssuer', 0.16, 0.86, 0.2, 0.03, { italic: true }),
  ];
}
function readDesignFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file chosen.'));
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return reject(new Error('Please choose a PNG or JPG image. If your design is a PDF, save or export it as a PNG first.'));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Could not read the file.'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This image could not be opened.'));
      img.onload = () => {
        if (img.naturalWidth < 400 || img.naturalHeight < 300) return reject(new Error('The image is too small. Use at least 1200 pixels wide (2000+ is best for printing).'));
        const k = Math.min(1, 2480 / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
        let q = 0.92, data = cv.toDataURL('image/jpeg', q);
        while (data.length > 7 * 1024 * 1024 && q > 0.4) { q -= 0.1; data = cv.toDataURL('image/jpeg', q); }
        resolve({ image: data, width: cv.width, height: cv.height, small: img.naturalWidth < 1500 });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
async function renderDesignTab() {
  const box = $('#certTab');
  let d;
  try { d = await call('GET', '/api/admin/cert-templates'); } catch (e) { box.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  if (!$('#certTab')) return;
  box.innerHTML = `
    <div class="card tight" style="margin-bottom:16px"><p class="small" style="margin:0">${DESIGN_HELP}</p></div>
    <div class="tpl-slots">${d.slots.map(s => { const t = s.template; return `
      <div class="card tpl-slot">
        <div class="spread" style="margin-bottom:10px"><b>${esc(s.label)}</b>${t ? (t.active ? '<span class="chip ok">✓ In use</span>' : '<span class="chip">Off</span>') : '<span class="chip">Built-in design</span>'}</div>
        <div class="tpl-thumb">${t ? `<img src="/api/public/cert-template/${s.slot}?v=${t.version}" alt="">` : `<div class="dim small">${s.slot.startsWith('participation_') ? `No special design. ${esc(slotHall(s.slot))} Hall uses the “both halls” design${d.slots.find(x => x.slot === 'participation').template ? '' : ' (or the built-in one)'}.` : 'Using the built-in AngloMoz certificate.'}</div>`}</div>
        ${t ? `<div class="dim small" style="margin:8px 0">${t.width} × ${t.height} px · ${t.fields.length} details placed · saved by ${esc(t.by)} · ${fmtDate(t.updatedAt)}</div>` : ''}
        ${s.canEdit ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">
          <label class="btn sm ${t ? '' : 'primary'}" style="cursor:pointer">${t ? 'Replace image' : 'Upload design'}<input type="file" accept="image/png,image/jpeg,image/webp" data-up="${s.slot}" hidden></label>
          ${t ? `<button class="btn primary sm" data-edit="${s.slot}">Place details</button><button class="btn sm" data-prevt="${s.slot}">Sample</button>
          <button class="btn ghost sm" data-act="${s.slot}" data-on="${t.active ? 0 : 1}">${t.active ? 'Use built-in instead' : 'Use this design'}</button>
          <button class="btn danger sm" data-del="${s.slot}">Delete design</button>` : ''}</div>` : '<div class="dim small" style="margin-top:8px">Only the ' + esc(slotHall(s.slot) || '') + ' Hall admin or super admin can change this design.</div>'}
      </div>`; }).join('')}</div>`;
  const find = slot => d.slots.find(x => x.slot === slot);
  $$('[data-up]').forEach(inp => inp.onchange = async () => {
    const slot = inp.dataset.up, old = find(slot).template;
    try {
      toast('Preparing the image…');
      const f = await readDesignFile(inp.files[0]);
      if (f.small) toast('Tip: this image is quite small, so it may look blurry when printed. 2000+ pixels wide is best.', 'error', 6000);
      const fields = old && old.fields.length ? old.fields : defaultFields(slot, f.width, f.height);
      const r = await call('PUT', `/api/admin/cert-templates/${slot}`, { image: f.image, width: f.width, height: f.height, fields, active: true });
      toast('Design uploaded. Now drag the details into place.', 'success', 4500);
      renderTemplateEditor(slot, r.template);
    } catch (e) { toast(e.message, 'error', 6000); inp.value = ''; }
  });
  $$('[data-edit]').forEach(b => b.onclick = () => renderTemplateEditor(b.dataset.edit, find(b.dataset.edit).template));
  $$('[data-prevt]').forEach(b => b.onclick = () => { const t = find(b.dataset.prevt).template; Certificates.open({ ...sampleCert(b.dataset.prevt), template: t }); });
  $$('[data-act]').forEach(b => b.onclick = async () => {
    try { await call('PUT', `/api/admin/cert-templates/${b.dataset.act}`, { active: b.dataset.on === '1' }); toast(b.dataset.on === '1' ? 'Your design is now used.' : 'The built-in design is used again. Your design is kept.', 'success'); renderDesignTab(); } catch (e) { toast(e.message, 'error'); }
  });
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!(await confirmBox('Remove this design?', 'The certificates will go back to the built-in design (or the “both halls” design). You can upload it again any time.', { danger: true, okText: 'Remove' }))) return;
    try { await call('DELETE', `/api/admin/cert-templates/${b.dataset.del}`); toast('Design removed.', 'success'); renderDesignTab(); } catch (e) { toast(e.message, 'error'); }
  });
}
function renderTemplateEditor(slot, tpl) {
  const box = $('#certTab'); if (!box) return;
  const type = slotType(slot), sample = sampleCert(slot);
  let fields = JSON.parse(JSON.stringify(tpl.fields || [])), selected = fields[0] ? fields[0].id : null, changed = false;
  const avail = Object.entries(Certificates.FIELDS).filter(([, v]) => v.types === 'both' || v.types === type);
  const label = k => (Certificates.FIELDS[k] || {}).label || k;
  box.innerHTML = `
    <div class="spread" style="margin-bottom:12px"><div><a href="javascript:void 0" id="tBack" class="muted small">← All designs</a><h2 style="margin:4px 0 0">Place the details</h2>
      <div class="muted small">Drag a box to move it. Drag its corner ◢ to make it bigger or smaller (the text size follows the box height). Arrow keys nudge the selected box.</div></div>
      <div class="row"><button class="btn" id="tPrev">Preview with sample details</button><button class="btn primary" id="tSave">Save design</button></div></div>
    <div class="tpl-editor">
      <div class="tpl-stage-wrap"><div class="tpl-stage" id="tStage" style="aspect-ratio:${tpl.width}/${tpl.height}"><img src="/api/public/cert-template/${slot}?v=${tpl.version}" alt="" draggable="false"><div id="tBoxes"></div></div></div>
      <aside class="card tpl-side">
        <div id="tProps"></div>
        <h3 style="margin:16px 0 8px">Details on this certificate</h3>
        <div id="tList"></div>
        <div class="field" style="margin-top:10px"><select id="tAdd"><option value="">+ Add a detail…</option>${avail.map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div>
      </aside>
    </div>`;
  const stage = $('#tStage');
  const sel = () => fields.find(f => f.id === selected);
  const isSquare = k => (Certificates.FIELDS[k] || {}).box === 'square';
  const drawBoxes = () => {
    const H = stage.clientHeight;
    $('#tBoxes').innerHTML = fields.map(f => {
      const val = isSquare(f.key) ? (f.key === 'qr' ? '▦ QR' : '◉ STAMP') : (Certificates.fieldValue(sample, f) || label(f.key));
      const st = `left:${f.x * 100}%;top:${f.y * 100}%;width:${f.w * 100}%;height:${f.h * 100}%;`;
      const ts = `font-family:${Certificates.FONT_CSS[f.font]};color:${f.color};font-weight:${f.bold ? 700 : 400};font-style:${f.italic ? 'italic' : 'normal'};text-align:${f.align};font-size:${Math.max(7, f.h * H * (isSquare(f.key) ? 0.18 : ['quizList', 'custom'].includes(f.key) ? 0.4 : 0.72))}px;${['quizList', 'custom'].includes(f.key) ? 'white-space:normal;' : ''}justify-content:${isSquare(f.key) ? 'center' : { left: 'flex-start', center: 'center', right: 'flex-end' }[f.align]}`;
      return `<div class="tpl-box ${f.id === selected ? 'on' : ''} ${isSquare(f.key) ? 'sq' : ''}" data-id="${f.id}" style="${st}" title="${esc(label(f.key))}"><span style="${ts.replace(/"/g, "'")}">${esc(f.upper ? String(val).toUpperCase() : val)}</span><i class="tpl-h" data-h="${f.id}"></i></div>`;
    }).join('');
  };
  const drawList = () => {
    $('#tList').innerHTML = fields.length ? fields.map(f => `<div class="tpl-item ${f.id === selected ? 'on' : ''}" data-pick="${f.id}"><span>${esc(label(f.key))}${f.key === 'custom' && f.text ? `: <i>${esc(f.text.slice(0, 24))}</i>` : ''}</span><button class="btn ghost sm" data-rm="${f.id}" title="Remove">✕</button></div>`).join('') : '<div class="dim small">No details yet. Add some below.</div>';
    const f = sel();
    $('#tProps').innerHTML = f ? `<h3 style="margin:0 0 8px">${esc(label(f.key))}</h3>
      ${f.key === 'custom' ? `<div class="field"><label>Text</label><input id="pText" value="${esc(f.text || '')}" maxlength="200" placeholder="e.g. Signed by the Hall Chairman"></div>` : ''}
      ${isSquare(f.key) ? '<p class="dim small" style="margin:0">Drag the corner to change the size.</p>' : `
      <div class="grid g2" style="gap:8px">
        <div class="field" style="margin:0"><label>Font</label><select id="pFont">${[['serif', 'Classic (serif)'], ['sans', 'Modern (sans)'], ['script', 'Handwriting'], ['mono', 'Typewriter']].map(([v, n]) => `<option value="${v}" ${f.font === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="field" style="margin:0"><label>Colour</label><input type="color" id="pColor" value="${f.color}" style="height:42px;padding:4px"></div>
      </div>
      <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">
        <div class="seg">${['left', 'center', 'right'].map(a => `<button type="button" data-al="${a}" class="${f.align === a ? 'on' : ''}">${{ left: '⇤', center: '↔', right: '⇥' }[a]}</button>`).join('')}</div>
        <button type="button" class="btn sm ${f.bold ? 'primary' : ''}" data-tg="bold"><b>B</b></button>
        <button type="button" class="btn sm ${f.italic ? 'primary' : ''}" data-tg="italic"><i>I</i></button>
        <button type="button" class="btn sm ${f.upper ? 'primary' : ''}" data-tg="upper">AA</button>
      </div>`}` : '<p class="dim small" style="margin:0">Click a box on the design to change it.</p>';
    $$('[data-pick]').forEach(el => el.onclick = e => { if (e.target.closest('[data-rm]')) return; selected = el.dataset.pick; refresh(); });
    $$('[data-rm]').forEach(b => b.onclick = () => { fields = fields.filter(x => x.id !== b.dataset.rm); if (selected === b.dataset.rm) selected = fields[0] ? fields[0].id : null; changed = true; refresh(); });
    if (!f) return;
    const set = (k, v) => { f[k] = v; changed = true; drawBoxes(); };
    if ($('#pText')) $('#pText').oninput = e => { set('text', e.target.value); };
    if ($('#pFont')) $('#pFont').onchange = e => set('font', e.target.value);
    if ($('#pColor')) $('#pColor').oninput = e => set('color', e.target.value);
    $$('[data-al]').forEach(b => b.onclick = () => { set('align', b.dataset.al); drawList(); });
    $$('[data-tg]').forEach(b => b.onclick = () => { set(b.dataset.tg, !f[b.dataset.tg]); drawList(); });
  };
  const refresh = () => { drawBoxes(); drawList(); };
  // dragging / resizing
  let drag = null;
  stage.addEventListener('pointerdown', e => {
    const boxEl = e.target.closest('.tpl-box'); if (!boxEl) return;
    e.preventDefault();
    const f = fields.find(x => x.id === boxEl.dataset.id); if (!f) return;
    if (selected !== f.id) { selected = f.id; refresh(); }
    drag = { f, resize: !!e.target.closest('.tpl-h'), sx: e.clientX, sy: e.clientY, x: f.x, y: f.y, w: f.w, h: f.h, W: stage.clientWidth, H: stage.clientHeight };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    const { f, W, H } = drag, dx = (e.clientX - drag.sx) / W, dy = (e.clientY - drag.sy) / H;
    if (drag.resize) {
      f.w = Math.max(0.02, Math.min(1 - f.x, drag.w + dx));
      f.h = isSquare(f.key) ? Math.min(1 - f.y, f.w * W / H) : Math.max(0.012, Math.min(1 - f.y, drag.h + dy));
      if (isSquare(f.key)) f.w = f.h * H / W;
    } else {
      f.x = Math.max(0, Math.min(1 - f.w, drag.x + dx));
      f.y = Math.max(0, Math.min(1 - f.h, drag.y + dy));
    }
    changed = true; drawBoxes();
  });
  const end = () => { drag = null; };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  const onKey = e => {
    if (!$('#tStage')) { document.removeEventListener('keydown', onKey); return; }
    const f = sel(); if (!f || /input|select|textarea/i.test(document.activeElement.tagName) || document.querySelector('.modal-bg')) return;
    const step = e.shiftKey ? 0.01 : 0.002, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!mv) return;
    e.preventDefault(); f.x = Math.max(0, Math.min(1 - f.w, f.x + mv[0])); f.y = Math.max(0, Math.min(1 - f.h, f.y + mv[1])); changed = true; drawBoxes();
  };
  document.addEventListener('keydown', onKey);
  $('#tAdd').onchange = e => {
    const k = e.target.value; if (!k) return;
    const f = isSquare(k) ? newField(k, 0.44, 0.4, 0.12, 0.12 * tpl.width / tpl.height) : newField(k, 0.3, 0.45, 0.4, 0.05);
    fields.push(f); selected = f.id; changed = true; e.target.value = ''; refresh();
  };
  $('#tPrev').onclick = () => Certificates.open({ ...sampleCert(slot), template: { ...tpl, fields } });
  $('#tSave').onclick = async () => {
    const btn = $('#tSave'); setBusy(btn, true, 'Saving…');
    try { const r = await call('PUT', `/api/admin/cert-templates/${slot}`, { fields }); tpl = r.template; changed = false; toast('✓ Design saved. All certificates now use it.', 'success', 4000); }
    catch (e) { toast(e.message, 'error'); }
    setBusy(btn, false);
  };
  $('#tBack').onclick = async () => {
    if (changed && !(await confirmBox('Leave without saving?', 'Your changes to the positions will be lost.', { danger: true, okText: 'Leave' }))) return;
    renderDesignTab();
  };
  const img = stage.querySelector('img');
  if (img.complete) refresh(); else img.onload = refresh;
  window.addEventListener('resize', () => { if ($('#tStage')) drawBoxes(); });
}

/* ------------------- CERTIFICATES (v2.0): overall winners + participation ------------------- */
// Podium: the first three winners in order (ties keep their real position number)
const podiumHtml = rows => `<div class="podium">${[1, 0, 2].map(i => { const r = rows[i], slot = i + 1; return r ? `<div class="pod p${slot}"><div class="pod-medal">${PLACE_ICON(r.rank) || ''}</div><b>${esc(r.name)}</b><div>${hallTag(r.hall)}</div><div class="gold" style="font-weight:800">${r.score} pts</div><div class="pod-step">${r.rank}</div></div>` : `<div class="pod p${slot} empty"><div class="pod-step">–</div></div>`; }).join('')}</div>`;
const certRender = (type, occupantIds, preview) => call('POST', '/api/admin/certificates/render', { type, occupantIds, preview: !!preview }).then(d => d.certificates);
const PLACE_ICON = r => (r <= 3 ? ['1st', '2nd', '3rd'][r - 1] : r <= 5 ? ['4th', '5th'][r - 4] : '');
// Let the admin pick a batch when there are many certificates to print
function chooseBatch(list, size = 50) {
  if (list.length <= size) return Promise.resolve(list);
  return new Promise(resolve => {
    const groups = [];
    for (let i = 0; i < list.length; i += size) groups.push([i, Math.min(i + size, list.length)]);
    const m = modal(`<h3>${list.length} certificates</h3><p class="muted small">Printing many at once can be slow, especially on a phone. Print them in groups of ${size}:</p>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">${groups.map(([a, b], k) => `<button class="btn" data-g="${k}">${a + 1}–${b}</button>`).join('')}<button class="btn ghost" data-g="all">All ${list.length} at once</button></div>`,
    { onClose: () => resolve(null) });
    m.el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { m.el.remove(); resolve(b.dataset.g === 'all' ? list : list.slice(...groups[+b.dataset.g])); });
  });
}
async function renderCertificates(tab) {
  tab = ['participation', 'design'].includes(tab) ? tab : 'winners';
  const main = shell('certificates');
  let s;
  try { s = await call('GET', '/api/admin/certificates'); } catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  const mine = HALLS_LIST.includes(s.myHall) ? s.myHall : null;
  main.innerHTML = `
    <h1>Certificates</h1>
    <p class="muted" style="margin-top:0;max-width:860px">Two kinds of certificate for the whole competition. <b>Winners (overall 1st–5th)</b> get a Certificate of Recognition, approved by <b>both</b> the Angola and Mozambique admins. <b>Every occupant who took at least one quiz</b> gets a Certificate of Participation from their own hall, approved by <b>their own hall admin</b>. Approved certificates can be printed one per A4 page.${mine ? '' : ' <span class="gold">As super admin you can see everything, withhold awards and remove approvals, but approvals come from the hall admins.</span>'}</p>
    <div class="cert-tabs">
      <a href="#/admin/certificates/winners" class="${tab === 'winners' ? 'on' : ''}">Overall winners (Top ${s.topAwards}) ${s.awards.needsMe ? '<span class="nav-badge">1</span>' : s.awards.approved ? '<span class="chip ok">✓ Released</span>' : ''}</a>
      <a href="#/admin/certificates/participation" class="${tab === 'participation' ? 'on' : ''}">Participation${mine ? ` · ${mine}` : ''} ${mine && s.participation.pending ? `<span class="nav-badge">${s.participation.pending}</span>` : `<span class="dim small">${s.participation.approved}/${s.participation.eligible}</span>`}</a>
      <a href="#/admin/certificates/design" class="${tab === 'design' ? 'on' : ''}">Certificate design</a>
    </div>
    <div id="certTab"><div class="loading"><span class="spinner"></span></div></div>`;
  if (tab === 'winners') renderWinnersTab(mine); else if (tab === 'design') renderDesignTab(); else renderParticipationTab(mine);
}

async function renderWinnersTab(mine) {
  const box = $('#certTab');
  let d;
  try { d = await call('GET', '/api/admin/certificates/awards'); } catch (e) { box.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  if (!$('#certTab')) return;
  const active = d.top.filter(r => !r.withheld);
  const myAp = mine && d.approvals[mine];
  const reload = () => renderCertificates('winners');
  box.innerHTML = `
    <div class="spread" style="margin:4px 0 14px"><div class="muted small">Ranked by <b>total points</b> from <b>${d.quizzes.length}</b> closed quiz${d.quizzes.length === 1 ? '' : 'zes'} that count towards the overall ranking (ties: less total time wins) · ${d.participants} occupant${d.participants === 1 ? '' : 's'} ranked</div>
      ${d.approved ? `<span class="badge open" style="font-size:.9rem">✓ Released ${fmtDate(d.releasedAt)}</span>` : '<span class="badge upcoming" style="font-size:.9rem">Not released yet</span>'}</div>
    ${d.notClosed.length ? `<div class="error-box" style="background:#2a2410;border-color:#FCD116;color:var(--gold)"><b>${d.notClosed.length}</b> quiz${d.notClosed.length === 1 ? '' : 'zes'} that count towards the overall ranking ${d.notClosed.length === 1 ? 'has' : 'have'} not closed yet: ${d.notClosed.map(q => `<b>${esc(q.title)}</b> (${q.status})`).join(', ')}. When ${d.notClosed.length === 1 ? 'it closes' : 'they close'}, the ranking can change and both halls will have to approve again. The best time to approve is after the <b>last quiz</b> closes.</div>` : ''}
    ${d.top.length ? `
    <div class="appr-grid" style="margin-bottom:16px">${HALLS_LIST.map(h => { const ap = d.approvals[h]; return `
      <div class="appr ${ap && ap.valid ? 'ok' : ap ? 'stale' : ''}"><img src="${HALL_IMG[h]}" alt="" style="${h === 'Mozambique' ? 'object-fit:cover' : ''}">
        <div><div class="muted small">${h.toUpperCase()} HALL ADMIN</div>
        ${ap && ap.valid ? `<b style="color:#3fe0b5">✓ Approved</b><div class="dim small">by ${esc(ap.by)} · ${fmtDate(ap.at)}</div>` : ap ? `<b class="gold">↻ Needs approval again</b><div class="dim small">The ranking changed after ${esc(ap.by)} approved</div>` : `<b>Waiting for approval</b>`}</div></div>`; }).join('')}</div>
    <div class="card tight" style="margin-bottom:16px"><div class="spread">
      <div class="small muted" style="max-width:620px">${mine ? (myAp && myAp.valid ? `You approved the overall Top ${d.topAwards} for <b>${mine}</b>. ${d.approved ? 'Both halls have approved, so the winners can now download and print their certificates.' : `They will be released once the <b>${HALLS_LIST.find(h => h !== mine)}</b> admin also approves.`}` : `Check the winners below. Untick anyone who should <b>not</b> get a winner's certificate (e.g. cheating), then approve for <b>${mine}</b>.`) : 'Only the Angola and Mozambique hall admins can approve. You can withhold a certificate or remove a hall\u2019s approval.'}</div>
      <div class="row">${d.approved ? `<button class="btn" id="printWin">Print winners' certificates</button>` : ''}${mine ? (myAp && myAp.valid ? `<button class="btn danger sm" id="unappr">Remove my approval</button>` : `<button class="btn primary" id="appr" ${active.length ? '' : 'disabled'}>✓ Approve Top ${d.topAwards} for ${mine}</button>`) : HALLS_LIST.filter(h => d.approvals[h]).map(h => `<button class="btn danger sm" data-unh="${h}">Remove ${h} approval</button>`).join('')}</div>
    </div></div>
    ${podiumHtml(active)}
    <div class="table-wrap"><table>
      <thead><tr><th>Give</th><th>Position</th><th>Name</th><th>Matric no</th><th>Hall</th><th>Total score</th><th>Quizzes</th><th>Certificate</th><th></th></tr></thead>
      <tbody>${d.top.map(r => `<tr class="${r.withheld ? 'withheld' : ''}">
        <td><input type="checkbox" data-wh="${r.occupantId}" ${r.withheld ? '' : 'checked'} title="Untick to withhold this certificate"></td>
        <td><b>${PLACE_ICON(r.rank)} ${r.rank}</b></td><td>${esc(r.name)}</td><td class="mono">${esc(r.matricNo)}</td><td>${hallTag(r.hall)}</td>
        <td><b class="gold">${r.score}</b><span class="dim">/${r.total}</span> <span class="dim small">${r.pct}%</span></td><td>${r.quizzes}</td>
        <td>${r.withheld ? '<span class="dim">Withheld</span>' : CERT_KIND_LABEL[r.kind]}</td>
        <td><button class="btn sm" data-prev="${r.occupantId}">Preview</button></td></tr>`).join('')}
        ${d.next.length ? `<tr><td colspan="9" class="dim small" style="background:#16171b">Next in line (no winner's certificate)</td></tr>${d.next.map(r => `<tr class="withheld"><td></td><td>${r.rank}</td><td>${esc(r.name)}</td><td class="mono">${esc(r.matricNo)}</td><td>${hallTag(r.hall)}</td><td>${r.score}/${r.total}</td><td>${r.quizzes}</td><td>Participation only</td><td></td></tr>`).join('')}` : ''}
      </tbody></table></div>
    <details class="card tight" style="margin-top:16px"><summary class="small"><b>Quizzes counted (${d.quizzes.length})</b> <span class="muted">· change this with “Counts towards the Overall Top 5” in each quiz’s settings</span></summary>
      <div class="row" style="gap:6px;margin-top:10px">${d.quizzes.map(q => `<span class="chip">${esc(q.title)}</span>`).join('') || '<span class="dim small">None yet</span>'}</div></details>`
    : `<div class="card empty"><h3>No overall ranking yet</h3><p>The overall Top ${d.topAwards} appear here after at least one quiz that counts towards the overall ranking has closed and has submissions.</p></div>`}`;
  if ($('#appr')) $('#appr').onclick = async () => {
    if (!(await confirmBox(`Approve the overall Top ${d.topAwards} for ${mine}?`, `You are approving <b>${active.length}</b> winner's certificate${active.length === 1 ? '' : 's'}:<br>${active.map(r => `${PLACE_ICON(r.rank)} <b>${esc(r.name)}</b> (${esc(r.hall)}) · ${r.score} pts`).join('<br>')}${d.top.length - active.length ? `<br><span class="dim">${d.top.length - active.length} withheld</span>` : ''}`, { okText: 'Approve' }))) return;
    try { const r = await call('POST', '/api/admin/certificates/awards/approve', { hash: d.hash }); if (r.approved) { toast("Both halls approved. The winners' certificates are released!", 'success', 5000); Certificates.celebrate(); } else toast('Approved. Waiting for the other hall admin.', 'success', 5000); reload(); }
    catch (e) { toast(e.message, 'error'); if (e.data && e.data.code === 'STALE') reload(); }
  };
  if ($('#unappr')) $('#unappr').onclick = async () => {
    if (!(await confirmBox('Remove your approval?', "The winners' certificates will be hidden again until both halls approve.", { danger: true, okText: 'Remove' }))) return;
    try { await call('POST', '/api/admin/certificates/awards/unapprove'); toast('Approval removed.', 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
  };
  $$('[data-unh]').forEach(b => b.onclick = async () => {
    if (!(await confirmBox(`Remove ${b.dataset.unh} approval?`, `The ${esc(b.dataset.unh)} admin will need to approve again.`, { danger: true, okText: 'Remove' }))) return;
    try { await call('POST', '/api/admin/certificates/awards/unapprove', { hall: b.dataset.unh }); toast('Approval removed.', 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
  });
  $$('[data-wh]').forEach(cb => cb.onchange = async () => {
    const anyAp = HALLS_LIST.some(h => d.approvals[h] && d.approvals[h].valid);
    if (anyAp && !(await confirmBox(cb.checked ? 'Give this certificate?' : 'Withhold this certificate?', 'Changing the list means <b>both halls must approve again</b>.', { okText: 'Continue' }))) { cb.checked = !cb.checked; return; }
    try { await call('POST', '/api/admin/certificates/awards/withhold', { occupantId: cb.dataset.wh, withheld: !cb.checked }); reload(); } catch (e) { toast(e.message, 'error'); cb.checked = !cb.checked; }
  });
  $$('[data-prev]').forEach(b => b.onclick = async () => {
    try { const [c] = await certRender('award', [b.dataset.prev], true); if (c) Certificates.open(c); else toast('Nothing to preview.', 'error'); } catch (e) { toast(e.message, 'error'); }
  });
  if ($('#printWin')) $('#printWin').onclick = async () => {
    try { Certificates.printMany(await certRender('award', []), { title: "winners' certificates" }); } catch (e) { toast(e.message, 'error'); }
  };
}

async function renderParticipationTab(mine) {
  const box = $('#certTab');
  const hallSel = mine || window.__certHall || 'all';
  let d;
  try { d = await call('GET', `/api/admin/certificates/participation${mine ? '' : `?hall=${hallSel}`}`); } catch (e) { box.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  if (!$('#certTab')) return;
  const reload = () => renderCertificates('participation');
  const approved = d.rows.filter(r => r.approval), pending = d.rows.filter(r => !r.approval);
  const sel = new Set();
  box.innerHTML = `
    <div class="grid g3" style="margin:4px 0 16px">
      <div class="card stat"><div class="v">${d.rows.length}</div><div class="l">Took at least one quiz</div></div>
      <div class="card stat"><div class="v" style="color:#3fe0b5">${approved.length}</div><div class="l">✓ Approved</div></div>
      <div class="card stat"><div class="v gold">${pending.length}</div><div class="l">Waiting for ${mine ? 'you' : 'the hall admin'}</div></div>
    </div>
    <div class="card tight" style="margin-bottom:14px"><div class="spread">
      <div class="small muted" style="max-width:560px">${mine ? `You approve the Certificates of Participation for <b>${mine} Hall</b> occupants. Approve them one by one or all at once. Occupants can download and print theirs as soon as you approve.` : 'Each hall admin approves the participation certificates of their own hall. You can view, print and remove approvals.'}</div>
      <div class="row">${mine && pending.length ? `<button class="btn primary" id="apprAll">✓ Approve all pending (${pending.length})</button>` : ''}<button class="btn" id="printAll" ${approved.length ? '' : 'disabled'}>Print all approved (${approved.length})</button></div>
    </div></div>
    <div class="toolbar">
      <input id="pSearch" placeholder="Search name, matric no or room…">
      <select id="pStatus"><option value="">All</option><option value="pending">Pending</option><option value="approved">✓ Approved</option></select>
      ${mine ? '' : `<select id="pHall"><option value="all">Both halls</option><option ${hallSel === 'Angola' ? 'selected' : ''}>Angola</option><option ${hallSel === 'Mozambique' ? 'selected' : ''}>Mozambique</option></select>`}
    </div>
    <div class="row" id="selBar" style="margin:0 0 10px;gap:8px;display:none"><b class="small" id="selN"></b>${mine ? '<button class="btn primary sm" id="selAppr">✓ Approve selected</button>' : ''}<button class="btn sm" id="selPrint">Print selected</button><button class="btn danger sm" id="selUn">Remove approval</button></div>
    <div id="pTbl"></div>`;
  const filtered = () => {
    const q = $('#pSearch').value.trim().toLowerCase(), st = $('#pStatus').value;
    return d.rows.filter(r => (!st || (st === 'approved') === !!r.approval) && (!q || [r.name, r.matricNo, r.room].some(v => String(v || '').toLowerCase().includes(q))));
  };
  const syncSel = () => {
    $('#selBar').style.display = sel.size ? 'flex' : 'none'; $('#selN').textContent = `${sel.size} selected`;
    const all = $('#pAll'); if (all) { const ids = filtered().map(r => r.occupantId); all.checked = ids.length > 0 && ids.every(id => sel.has(id)); }
  };
  const draw = () => {
    const rows = filtered();
    $('#pTbl').innerHTML = rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th><input type="checkbox" id="pAll" title="Select all shown"></th><th>Name</th><th>Matric no</th>${mine ? '' : '<th>Hall</th>'}<th>Room</th><th>Quizzes</th><th>Points</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td><input type="checkbox" data-sel="${r.occupantId}" ${sel.has(r.occupantId) ? 'checked' : ''}></td>
        <td><b>${esc(r.name)}</b></td><td class="mono">${esc(r.matricNo)}</td>${mine ? '' : `<td>${hallTag(r.hall)}</td>`}<td>${esc(r.room || '')}</td>
        <td>${r.quizzes}</td><td><b class="gold">${r.points}</b><span class="dim">/${r.possible}</span></td>
        <td>${r.approval ? `<span class="chip ok" title="by ${esc(r.approval.by)} · ${esc(fmtDate(r.approval.at))}">✓ Approved</span><div class="dim small">${esc(r.approval.by)}</div>` : '<span class="chip wait">Pending</span>'}</td>
        <td><div class="row" style="flex-wrap:nowrap;gap:6px">${mine && !r.approval ? `<button class="btn primary sm" data-ap1="${r.occupantId}">✓ Approve</button>` : ''}<button class="btn sm" data-pv="${r.occupantId}" title="Preview / print"></button></div></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card empty"><h3>${d.rows.length ? 'No one matches your filter' : 'No participants yet'}</h3><p>${d.rows.length ? '' : 'Occupants appear here as soon as they submit their first quiz.'}</p></div>`;
    $$('[data-sel]').forEach(cb => cb.onchange = () => { cb.checked ? sel.add(cb.dataset.sel) : sel.delete(cb.dataset.sel); syncSel(); });
    if ($('#pAll')) $('#pAll').onchange = e => { rows.forEach(r => e.target.checked ? sel.add(r.occupantId) : sel.delete(r.occupantId)); draw(); };
    $$('[data-ap1]').forEach(b => b.onclick = async () => {
      setBusy(b, true, '…');
      try { await call('POST', '/api/admin/certificates/participation/approve', { occupantIds: [b.dataset.ap1] }); toast('Approved ✓', 'success'); reload(); } catch (e) { toast(e.message, 'error'); setBusy(b, false); }
    });
    $$('[data-pv]').forEach(b => b.onclick = async () => {
      try { const [c] = await certRender('participation', [b.dataset.pv], true); if (c) Certificates.open(c); } catch (e) { toast(e.message, 'error'); }
    });
    syncSel();
  };
  $('#pSearch').oninput = draw; $('#pStatus').onchange = draw;
  if ($('#pHall')) $('#pHall').onchange = e => { window.__certHall = e.target.value; reload(); };
  const approveIds = async (ids, label) => {
    if (!ids.length) return toast('Nothing to approve.', 'error');
    if (!(await confirmBox(`Approve ${ids.length} certificate${ids.length === 1 ? '' : 's'}?`, `${label} Certificate${ids.length === 1 ? '' : 's'} of Participation from <b>${mine} Hall</b>. The occupants can download and print them straight away.`, { okText: 'Approve' }))) return;
    try { const r = await call('POST', '/api/admin/certificates/participation/approve', { occupantIds: ids }); toast(`✓ ${r.changed} approved${r.skipped ? ` · ${r.skipped} skipped` : ''}`, 'success', 4500); reload(); } catch (e) { toast(e.message, 'error'); }
  };
  const printIds = async ids => {
    if (!ids.length) return toast('There are no approved certificates to print. Approve them first.', 'error');
    try { const list = await certRender('participation', ids); const batch = await chooseBatch(list); if (batch) Certificates.printMany(batch, { title: 'Certificates of Participation' }); } catch (e) { toast(e.message, 'error'); }
  };
  if ($('#apprAll')) $('#apprAll').onclick = () => approveIds(pending.map(r => r.occupantId), 'All pending');
  $('#printAll').onclick = () => printIds(approved.map(r => r.occupantId));
  if ($('#selAppr')) $('#selAppr').onclick = () => approveIds([...sel].filter(id => pending.some(r => r.occupantId === id)), 'The selected');
  $('#selPrint').onclick = () => printIds([...sel].filter(id => approved.some(r => r.occupantId === id)));
  $('#selUn').onclick = async () => {
    const ids = [...sel].filter(id => approved.some(r => r.occupantId === id));
    if (!ids.length) return toast('None of the selected certificates are approved.', 'error');
    if (!(await confirmBox(`Remove ${ids.length} approval${ids.length === 1 ? '' : 's'}?`, 'These occupants will no longer be able to download their Certificate of Participation until it is approved again.', { danger: true, okText: 'Remove' }))) return;
    try { const r = await call('POST', '/api/admin/certificates/participation/unapprove', { occupantIds: ids }); toast(`${r.changed} approval(s) removed.`, 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
  };
  draw();
}

/* -------------------------- OCCUPANTS -------------------------- */
async function renderOccupants() {
  const main = shell('occupants');
  let list;
  try { list = (await call('GET', '/api/admin/occupants')).occupants; }
  catch (e) { main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
  main.innerHTML = `
    <div class="spread" style="margin-bottom:20px"><div><h1>Occupants</h1><p class="muted" style="margin:0">${list.length} registered</p></div>
      <div class="row"><button class="btn ghost" id="removedBtn">Removed accounts</button><button class="btn" id="csv" ${list.length ? '' : 'disabled'}>Export CSV</button></div></div>
    <div class="toolbar"><input id="search" placeholder="Search name, matric, room…"><select id="hallF"><option value="">All halls</option><option>Angola</option><option>Mozambique</option></select></div>
    <div id="tbl"></div>`;
  const draw = () => {
    const s = $('#search').value.toLowerCase(), h = $('#hallF').value;
    const rows = list.filter(o => (!h || o.hall === h) && (!s || [o.fullName, o.matricNo, o.room, o.department, o.phone].join(' ').toLowerCase().includes(s)));
    $('#tbl').innerHTML = rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Matric no</th><th>Hall</th><th>Room</th><th>Department</th><th>Phone</th><th>Quizzes</th><th>Total pts</th><th>Joined</th><th></th></tr></thead>
      <tbody>${rows.map(o => `<tr>
        <td><b>${esc(o.fullName)}</b>${o.email ? `<div class="dim small">${esc(o.email)}</div>` : ''}${o.duplicates && o.duplicates.length ? `<div class="dup-flag" title="Same name, phone or email as another account">Possible duplicate of ${o.duplicates.map(x => `${esc(x.fullName)} (${esc(x.matricNo)})`).join(', ')}</div>` : ''}</td><td class="mono">${esc(o.matricNo)}</td><td>${hallTag(o.hall)}</td>
        <td>${esc(o.room)}</td><td>${esc(o.department || '—')}</td><td>${esc(o.phone || '—')}</td><td>${o.quizzesTaken}</td><td><b class="gold">${o.totalScore}</b></td>
        <td class="small">${fmtDate(o.createdAt)}</td>
        <td><div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-pw="${o.id}" data-name="${esc(o.fullName)}">Reset password</button><button class="icon-btn" data-del="${o.id}" data-name="${esc(o.fullName)}" data-matric="${esc(o.matricNo)}" title="Delete">Delete</button></div></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card empty">${list.length ? 'No occupants match your search.' : 'No occupants have signed up yet. Share the link to the Occupant Portal!'}</div>`;
    $$('[data-del]').forEach(b => b.onclick = async () => {
      if (!(await confirmBox('Delete occupant?', `<b>${esc(b.dataset.name)}</b> and all their quiz attempts will be permanently deleted. They are logged out straight away, and matric number <b>${esc(b.dataset.matric)}</b> can't be used to sign up again. You can undo the block later under <b>Removed accounts</b>.`, { okText: 'Delete', danger: true }))) return;
      try { await call('DELETE', `/api/admin/occupants/${b.dataset.del}`); toast('Occupant deleted and blocked from signing up again.', 'success'); renderOccupants(); } catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-pw]').forEach(b => b.onclick = () => {
      const m = modal(`<h3>Reset password</h3><p class="muted">Set a new password for <b>${esc(b.dataset.name)}</b>, then share it with them.</p>
        <div class="field"><label>New password</label><input id="npw" value="${Math.random().toString(36).slice(2, 10)}"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="setpw">Set password</button></div>`);
      $('#setpw').onclick = async () => {
        try { await call('POST', `/api/admin/occupants/${b.dataset.pw}/reset-password`, { password: $('#npw').value }); m.close(); toast('Password reset.', 'success'); } catch (e) { toast(e.message, 'error'); }
      };
    });
  };
  $('#search').oninput = draw; $('#hallF').onchange = draw;
  $('#removedBtn').onclick = async () => {
    let r; try { r = (await call('GET', '/api/admin/removed')).removed; } catch (e) { return toast(e.message, 'error'); }
    const m = modal(`<h3>Removed accounts</h3><p class="muted small">These matric numbers were deleted and are blocked from logging in or signing up again.</p>
      ${r.length ? `<div style="max-height:50vh;overflow:auto">${r.map(x => `<div class="spread" style="padding:10px 0;border-top:1px solid var(--border)">
        <div><b>${esc(x.fullName)}</b> ${hallTag(x.hall)}<div class="dim small"><span class="mono">${esc(x.matricNo)}</span> · removed ${relTime(x.removedAt)} by ${esc(x.removedBy)}</div></div>
        <button class="btn sm" data-allow="${esc(x.matricNo)}">Allow sign-up again</button></div>`).join('')}</div>` : '<p class="muted">No removed accounts.</p>'}
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn primary" data-close>Close</button></div>`);
    $$('[data-allow]', m.el).forEach(b => b.onclick = async () => {
      try { await call('POST', '/api/admin/removed/allow', { matricNo: b.dataset.allow }); toast(`${b.dataset.allow} can sign up again.`, 'success'); b.closest('.spread').remove(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#csv').onclick = () => downloadFile('anglomoz-occupants.csv', toCSV([
    ['Full name', 'Matric No', 'Hall', 'Room', 'Department', 'Phone', 'Email', 'Quizzes taken', 'Total points', 'Joined'],
    ...list.map(o => [o.fullName, o.matricNo, o.hall, o.room, o.department, o.phone, o.email, o.quizzesTaken, o.totalScore, o.createdAt]),
  ]));
  draw();
}

/* --------------------------- SETTINGS --------------------------- */
async function renderSettings() {
  const main = shell('settings');
  let admins = [];
  try { admins = (await call('GET', '/api/admin/admins')).admins; } catch {}
  const hallOptions = sel => ['all', 'Angola', 'Mozambique'].map(h => `<option value="${h}" ${sel === h ? 'selected' : ''}>${h === 'all' ? 'Super admin (both halls)' : h + ' Hall only'}</option>`).join('');
  main.innerHTML = `
    <h1>Settings</h1><p class="muted">Your account: <b style="color:var(--text)">${esc(admin.username)}</b> · ${esc(scopeLabel(admin.hall))}</p>
    <div class="grid g2" style="align-items:start">
      <form class="card" id="pwForm">
        <h3>Change your password</h3>
        <div class="field" style="margin-top:12px"><label>Current password</label><input type="password" name="currentPassword" required></div>
        <div class="field"><label>New password (min 8 characters)</label><input type="password" name="newPassword" minlength="8" required></div>
        <div class="field"><label>Confirm new password</label><input type="password" name="confirm" minlength="8" required></div>
        <button class="btn primary">Update password</button>
      </form>
      ${isSuper() ? `<div class="card">
        <h3>Admin accounts &amp; hall access</h3>
        <p class="muted small">Hall admins only see their own hall's quizzes, results and occupants. Super admins see everything.</p>
        ${admins.map(a => `<div class="spread" style="padding:10px 0;border-top:1px solid var(--border)">
          <div><b>${esc(a.username)}</b> ${a.id === admin.id ? '<span class="badge done">You</span>' : ''}<div class="dim small">Added ${fmtDate(a.createdAt)}</div></div>
          <div class="row" style="flex-wrap:nowrap">
            <select data-scope="${a.id}" style="width:auto;padding:.4rem .6rem;font-size:.85rem">${hallOptions(a.hall)}</select>
            ${a.id !== admin.id ? `<button class="btn danger sm" data-deladm="${a.id}" data-name="${esc(a.username)}">Remove</button>` : ''}
          </div></div>`).join('')}
        <form id="addAdm" style="margin-top:14px;border-top:1px solid var(--border);padding-top:14px">
          <h4>Add another admin</h4>
          <div class="grid g2" style="gap:10px"><input name="username" placeholder="Username" required><input name="password" type="password" placeholder="Password (8+ chars)" minlength="8" required></div>
          <select name="hall" style="margin-top:10px">${hallOptions('Angola')}</select>
          <button class="btn" style="margin-top:10px">+ Add admin</button>
        </form>
      </div>
      <div class="card">
        <h3>Backup &amp; restore</h3>
        <p class="muted small">Download everything (admins, occupants, quizzes, scores) as one file. Keep a backup before big changes, or use it to move the site to new hosting.</p>
        <div class="row" style="margin-top:12px"><button class="btn primary" id="bkDl">Download backup</button><button class="btn" id="bkUp">Restore from backup…</button></div>
        <input type="file" id="bkFile" accept=".json,application/json" class="hidden">
        <p class="dim small" style="margin-top:10px">Restoring <b>replaces all current data</b> with the backup.</p>
      </div>` : `<div class="card"><h3>Your access</h3><p class="muted">You are the <b>${esc(admin.hall)} Hall admin</b>. You can only see and manage ${esc(admin.hall)} Hall quizzes, results and occupants. Only the super admin can manage admin accounts.</p></div>`}
    </div>`;
  $('#pwForm').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (f.newPassword !== f.confirm) return toast('New passwords do not match.', 'error');
    try { await call('POST', '/api/admin/password', f); toast('Password updated.', 'success'); e.target.reset(); } catch (err) { toast(err.message, 'error'); }
  };
  if (!isSuper()) return;
  $('#bkDl').onclick = async () => {
    try {
      const d = await call('GET', '/api/admin/backup');
      downloadFile(`anglomoz-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d), 'application/json');
      toast('Backup downloaded.', 'success');
    } catch (e) { toast(e.message, 'error'); }
  };
  $('#bkUp').onclick = () => $('#bkFile').click();
  $('#bkFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    let backup;
    try { backup = JSON.parse(await f.text()); } catch { return toast('That file is not a valid backup.', 'error'); }
    const d = backup && backup.data;
    if (!d || !Array.isArray(d.occupants)) return toast('That file is not a valid AngloMoz backup.', 'error');
    if (!(await confirmBox('Restore this backup?', `This <b>replaces all current data</b> with the backup from ${esc(fmtDate(backup.exportedAt))}: ${d.occupants.length} occupants, ${d.quizzes.length} quizzes, ${d.attempts.length} attempts.`, { okText: 'Restore', danger: true }))) return;
    try { const r = await call('POST', '/api/admin/restore', { data: d }); toast(`Restored: ${r.counts.occupants} occupants, ${r.counts.quizzes} quizzes.`, 'success'); setTimeout(() => logout(), 1500); }
    catch (err) { toast(err.message, 'error', 6000); }
  };
  $('#addAdm').onsubmit = async e => {
    e.preventDefault();
    try { await call('POST', '/api/admin/admins', Object.fromEntries(new FormData(e.target))); toast('Admin added.', 'success'); renderSettings(); } catch (err) { toast(err.message, 'error'); }
  };
  $$('[data-scope]').forEach(sel => sel.onchange = async () => {
    try {
      await call('PATCH', `/api/admin/admins/${sel.dataset.scope}`, { hall: sel.value });
      toast('Access updated.', 'success');
      if (sel.dataset.scope === admin.id) { admin.hall = sel.value; }
      renderSettings();
    } catch (err) { toast(err.message, 'error'); renderSettings(); }
  });
  $$('[data-deladm]').forEach(b => b.onclick = async () => {
    if (!(await confirmBox('Remove admin?', `<b>${esc(b.dataset.name)}</b> will no longer be able to log in.`, { danger: true, okText: 'Remove' }))) return;
    try { await call('DELETE', `/api/admin/admins/${b.dataset.deladm}`); toast('Admin removed.', 'success'); renderSettings(); } catch (err) { toast(err.message, 'error'); }
  });
}

/* ---------------------------- ROUTER ---------------------------- */
function navigate(h) { if (Router.current === h) route(); else Router.go(h); }
async function route() {
  if (!admin) {
    if (!Store.get(TK)) return renderLogin();
    try { admin = (await call('GET', '/api/admin/me')).admin; } catch { return; }
  }
  const parts = Router.current.replace(/^#\/?/, '').split('/'); // ['admin', page, id]
  const page = parts[1], id = parts[2];
  if (page === 'quizzes') return renderQuizzes();
  if (page === 'new') return renderEditor(null);
  if (page === 'edit' && id) return renderEditor(id);
  if (page === 'results' && id) return renderResults(id);
  if (page === 'occupants') return renderOccupants();
  if (page === 'suggestions') return renderSuggestions();
  if (page === 'bank') return renderBank();
  if (page === 'certificates') return renderCertificates(id);
  if (page === 'final') return renderFinalAdmin(id);
  if (page === 'settings') return renderSettings();
  return renderDashboard();
}
function leaveGuard() {
  return dirty ? { title: 'Discard changes?', message: 'You have unsaved changes to this quiz.', okText: 'Discard', danger: true, onConfirm: () => { dirty = false; } } : null;
}
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
window.AdminPortal = { route, leaveGuard, unmount: () => { dirty = false; }, title: 'Admin Portal' };
})();
