/* Judges' page: the judges RUN the Final (start, timer, reveal and next-round buttons), see everything live, adjust points with a reason, approve rounds and reveal the places.
   Reached from the Admin login page ("Judge login"). */
(function () {
const TK = 'anglomoz_judge_token';
const app = $('#app');
const nav = $('#nav');
let judge = null, mount = null;
const call = (m, u, b) => api(m, u, b, TK).catch(e => { if (e.status === 401) logout(true); throw e; });
function logout(expired) {
  Store.del(TK); judge = null; stop();
  if (expired) toast('Please log in again.', 'error');
  Router.go('#/judge');
}
const stop = () => { if (mount) mount.stop(); mount = null; };

function renderLogin() {
  stop();
  nav.innerHTML = `<a class="btn ghost sm" href="#/">Home</a><a class="btn sm" href="#/admin">Admin login</a>`;
  app.innerHTML = `
  <div class="auth-wrap">
    <aside class="auth-side">
      <div class="logos"><img src="/img/angola-emblem.png" alt=""><img class="flag" src="/img/mozambique.jpg" alt=""></div>
      <div><h2 style="font-size:1.8rem">Final <span class="gold">Judges</span></h2>
      <p class="muted hide-sm" style="max-width:380px;margin:0 auto">Watch the Grand Final live, settle disputes, approve each round, end the quiz and reveal the places.</p></div>
    </aside>
    <section class="auth-main"><div class="auth-box">
      <div id="err"></div>
      <form id="jf">
        <h2>Judge login</h2><p class="muted">Use the username and password the super admin gave you.</p>
        <div class="field"><label>Username</label><input name="username" required autocomplete="username"></div>
        <div class="field"><label>Password</label><input name="password" type="password" required autocomplete="current-password"></div>
        <button class="btn primary block lg" type="submit">Log in</button>
      </form>
    </div></section>
  </div>`;
  $('#jf').onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]'); setBusy(btn, true, 'Logging in...');
    try {
      const d = await api('POST', '/api/judge/login', Object.fromEntries(new FormData(e.target)));
      Store.set(TK, d.token); judge = d.judge; renderPanel();
    } catch (err) { $('#err').innerHTML = `<div class="error-box">${esc(err.message)}</div>`; setBusy(btn, false); }
  };
}

function renderPanel() {
  stop();
  nav.innerHTML = `<span class="muted small hide-sm">Judge: <b style="color:var(--text)">${esc(judge.name)}</b></span><a class="btn ghost sm" href="/#/final" target="_blank" rel="noopener">Big screen</a><button class="btn sm" id="lo">Log out</button>`;
  $('#lo').onclick = () => logout();
  app.innerHTML = `<div class="container fs-page" style="padding:22px 0 60px">
    <div class="spread" style="margin-bottom:10px"><div><h1 style="margin:0" id="jTitle">The Final</h1><div class="muted small">Judges' view: you see every answer live and the correct answer before it is revealed.</div></div></div>
    <div id="jPick" style="margin-bottom:16px"></div>
    <div class="judge-grid">
      <div id="jStage"><div class="loading"><span class="spinner"></span></div></div>
      <div class="judge-side">
        <div id="jQm"></div>
        <div class="card" id="jApprove" style="margin-top:14px"></div>
        <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Adjust points</h3>
          <p class="muted small" style="margin-top:0">For disputes, oral answers or penalties. Every change is shown to everyone with your name and reason. It resets the approvals for that round, so the judges approve again.</p>
          <div class="field"><label>Who</label><select id="aWho"></select></div>
          <div class="field"><label>Round</label><select id="aRound"></select></div>
          <div class="grid g2" style="gap:10px"><div class="field"><label>Add or remove</label><select id="aSign"><option value="1">Add points</option><option value="-1">Remove points</option></select></div>
            <div class="field"><label>Points</label><input id="aPts" type="number" min="0.1" max="20" step="0.5" value="1"></div></div>
          <div class="field"><label>Reason (required)</label><textarea id="aReason" rows="2" maxlength="300" placeholder="e.g. Oral answer accepted by the panel"></textarea></div>
          <button class="btn primary" id="aGo">Apply adjustment</button>
        </div>
      </div>
    </div></div>`;
  let lastWho = '', lastRounds = '', seq = null, acting = false;
  const qmWho = { role: 'judge' };
  const act = async (action, extra = {}) => {
    if (acting) return; acting = true;
    try { await call('POST', '/api/judge/final/control', { action, seq, ...extra }); }
    catch (e) { toast(e.message, 'error', 6000); }
    acting = false; mount && mount.refresh();
  };
  Quizmaster.picker($('#jPick'), { base: '/api/judge/final', call });
  mount = FinalStage.mount({
    el: $('#jStage'), interval: 1500,
    fetch: () => call('GET', '/api/judge/final'),
    render: st => FinalStage.html(st, { priv: true }),
    after: (st, changed) => {
      seq = st.run ? st.run.seq : null;
      if (!changed) return;
      $('#jTitle').textContent = st.title;
      $('#jQm').innerHTML = Quizmaster.html(st, qmWho);
      Quizmaster.bind($('#jQm'), st, qmWho, { act, call, refresh: () => mount && mount.refresh() });
      // approvals
      const ph = st.run && st.run.phase;
      let ap;
      if (st.status === 'setup') ap = `<h3 style="margin-top:0">Before the start</h3><p class="muted small">This page updates by itself. You and the other judges run the Final: when every item in the checklist is ticked, any judge can press <b>Start the Final</b>. You will then see every question, every finalist's answer and the scores live.</p>`;
      else if (st.status === 'ended') ap = `<h3 style="margin-top:0">The winner has been announced</h3><p class="muted small">${st.champion === 'tie' ? 'The Final ended in a tie.' : esc(st.champion) + ' Hall won.'} Thank you for judging.</p>`;
      else if (ph === 'summary') {
        const rr = st.rounds[st.run.r];
        ap = `<h3 style="margin-top:0">Approve ${esc(rr.name)}</h3><p class="muted small">Check the round scores. The next round can start once ${st.approvalsNeeded} of the ${st.judgesNeeded} judges approve (${rr.approvals} so far${rr.approvedBy.length ? ': ' + rr.approvedBy.map(esc).join(', ') : ''}).</p>
          ${st.myApprovals.round ? '<div class="final-q yes">You approved this round.</div>' : `<button class="btn green lg" id="apRound" data-r="${st.run.r}">Approve ${esc(rr.name)}</button>`}`;
      } else if (ph === 'locked' && st.round && st.round.key === 'final') {
        const e = st.endQuiz;
        ap = `<h3 style="margin-top:0">End the quiz</h3><p class="muted small">All 4 finalists have finished the final stage. Check the answers on the left. When at least ${st.approvalsNeeded} of the ${st.judgesNeeded} judges press <b>End quiz</b>, the places are fixed and the reveal begins (${e.approvals} so far${e.by.length ? ': ' + e.by.map(esc).join(', ') : ''}).</p>
          <div class="fs-dots" style="justify-content:flex-start;margin-bottom:12px">${Array.from({ length: st.judgesNeeded }, (_, i) => `<i class="${i < e.approvals ? 'on' : ''}"></i>`).join('')}</div>
          ${st.myApprovals.endQuiz ? '<div class="final-q yes">You pressed End quiz. Waiting for the other judges.</div>' : '<button class="btn green lg block" id="apEnd">End quiz</button>'}`;
      } else if (ph === 'ceremony') {
        const c = st.ceremony, k = c.revealed, nextPlace = c.total - k;
        const wait = c.revealAt ? Math.max(0, (k === 0 ? 0 : nextPlace === 1 ? 13000 : nextPlace === 2 ? 11000 : 8000) - (Date.now() + (st.serverNow - Date.now()) - c.revealAt)) : 0;
        ap = `<h3 style="margin-top:0">The reveal</h3><p class="muted small">Reveal the places one at a time, from ${FinalStage.PLACE[c.total - 1]} up to 1st. Each press plays a drumroll and the reveal on every screen (big screen, phones, admins). Any judge can press it. Only you and the admins can see the names below before they are revealed.</p>
          <div class="jrev">${c.places.slice().reverse().map(p => `<div class="jrev-row ${p.place > nextPlace ? 'done' : p.place === nextPlace ? 'next' : ''}"><b>${FinalStage.PLACE[p.place - 1]}</b><span>${esc(p.name)} <span class="dim small">${esc(p.hall)}</span></span><span class="small">${p.stage === 'final' ? `${p.correct}/${p.of}` : `${FinalStage.num(p.score)} pts`}</span></div>`).join('')}</div>
          <button class="btn primary lg block" id="apReveal" data-next="${k + 1}" ${wait > 0 ? `data-wait="${wait}"` : ''}>Reveal ${FinalStage.PLACE[nextPlace - 1]} place${nextPlace === 1 ? ' (the champion)' : ''}</button>`;
      } else if (st.round && st.round.key === 'knockout') {
        ap = `<h3 style="margin-top:0">Knockout</h3><p class="muted small">No questions in this round. The scores from the earlier rounds are added together and the top ${st.keepPerHall} finalists of each hall go through. You can see their points on the left; everyone else only sees the names. Approve when a judge ends the round.</p>`;
      } else ap = `<h3 style="margin-top:0">Round in progress</h3><p class="muted small">Use the buttons above to move the Final on. Any judge can press them. You can approve ${st.round ? esc(st.round.name) : 'the round'} when it ends.</p>`;
      $('#jApprove').innerHTML = ap;
      if ($('#apRound')) $('#apRound').onclick = async e => { try { await call('POST', '/api/judge/final/approve', { stage: 'round', r: +e.target.dataset.r }); toast('Approved.', 'success'); } catch (er) { toast(er.message, 'error'); } mount.refresh(); };
      if ($('#apEnd')) $('#apEnd').onclick = async () => { if (!(await confirmBox('End the quiz?', 'When enough judges press End quiz, the places are fixed and cannot be changed. The reveal then starts.', { okText: 'End quiz' }))) return; try { await call('POST', '/api/judge/final/approve', { stage: 'endquiz' }); toast('You pressed End quiz.', 'success'); } catch (er) { toast(er.message, 'error', 5000); } mount.refresh(); };
      const rb = $('#apReveal');
      if (rb) {
        if (rb.dataset.wait) { rb.disabled = true; setTimeout(() => { if (rb.isConnected) rb.disabled = false; }, +rb.dataset.wait); }
        rb.onclick = async () => { rb.disabled = true; try { await call('POST', '/api/judge/final/approve', { stage: 'reveal', next: +rb.dataset.next }); } catch (er) { toast(er.message, 'error', 4000); rb.disabled = false; } mount.refresh(); };
      }
      // adjustment form options (only rebuilt when they change, so typing is never lost)
      const live = st.status === 'live';
      $('#aGo').disabled = !live;
      if (st.players) {
        const who = JSON.stringify(st.players.map(p => p.id));
        if (who !== lastWho) { lastWho = who; $('#aWho').innerHTML = `<optgroup label="Halls">${['Angola', 'Mozambique'].map(h => `<option value="hall:${h}">${h} Hall (whole hall)</option>`).join('')}</optgroup><optgroup label="Finalists">${st.players.map(p => `<option value="player:${p.id}">${esc(p.name)} (${p.hall})</option>`).join('')}</optgroup>`; }
      }
      if (st.rounds) {
        const played = st.rounds.map((r, i) => ({ r, i })).filter(x => x.r.status === 'playing' || x.r.status === 'done');
        const key = JSON.stringify(played.map(x => x.i)) + (st.run ? st.run.r : '');
        if (key !== lastRounds) { lastRounds = key; $('#aRound').innerHTML = played.map(x => `<option value="${x.i}" ${st.run && st.run.r === x.i ? 'selected' : ''}>${x.i + 1}. ${esc(x.r.name)}</option>`).join(''); }
      }
    },
  });
  $('#aGo').onclick = async () => {
    const [target, id] = $('#aWho').value.split(':');
    const points = (+$('#aSign').value) * (+$('#aPts').value || 0);
    const body = { target, points, round: +$('#aRound').value, reason: $('#aReason').value };
    if (target === 'hall') body.hall = id; else body.playerId = id;
    if (!(await confirmBox('Apply this adjustment?', `${points > 0 ? 'Add' : 'Remove'} <b>${Math.abs(points)}</b> point(s) ${points > 0 ? 'to' : 'from'} <b>${esc($('#aWho').selectedOptions[0].textContent)}</b>.<br>Reason: ${esc(body.reason)}`, { okText: 'Apply' }))) return;
    try { const r = await call('POST', '/api/judge/final/adjust', body); toast(r.approvalsCleared ? 'Adjustment applied. Approvals for that round were reset.' : 'Adjustment applied.', 'success', 4500); $('#aReason').value = ''; }
    catch (e) { toast(e.message, 'error', 5000); }
    mount && mount.refresh();
  };
}

async function route() {
  if (!judge) {
    if (!Store.get(TK)) return renderLogin();
    try { judge = (await call('GET', '/api/judge/me')).judge; } catch { return; }
  }
  renderPanel();
}
window.JudgePortal = { route, unmount: stop, title: 'Judges' };
})();
