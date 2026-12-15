/* The quizmaster buttons for the Final. On the day the JUDGES run the quiz (any judge can press any button).
   The super admin sees the same buttons as a backup. Hall admins (exco) see the status, press Ready before the start,
   and confirm the result at the end.
   Quizmaster.html(st, who) -> HTML. Quizmaster.bind(root, st, who, { act(action, extra), call(method, url, body), refresh() }).
   who = { role: 'judge' | 'super' | 'hall', hall } */
(function () {
  const OPT = k => ['normal', 'team', 'speed'].includes(k);
  const whoS = t => (t ? (t.name ? `${esc(t.name)}, ${esc(t.hall)} Hall` : `${esc(t.hall)} Hall`) : '');
  const canRun = who => who.role === 'judge' || who.role === 'super';

  function confirmCard(st, who) {
    if (st.status !== 'ended') return '';
    const C = st.confirm || {}, H = ['Angola', 'Mozambique'];
    const row = h => `<div class="final-check ${C[h] ? 'ok' : ''}"><span class="fc-dot"></span>${h} Hall: ${C[h] ? `confirmed by ${esc(C[h].by)}` : 'not confirmed yet'}</div>`;
    let btns = '';
    if (who.role === 'hall' && who.hall) btns = C[who.hall] ? `<button class="btn ghost sm" data-confirm-undo="${who.hall}">Withdraw ${esc(who.hall)} confirmation</button>` : `<button class="btn green lg" data-confirm="${who.hall}">Confirm the result for ${esc(who.hall)} Hall</button>`;
    if (who.role === 'super') btns = H.filter(h => !C[h]).map(h => `<button class="btn sm" data-confirm="${h}">Confirm for ${h} (backup)</button>`).join(' ');
    return `<div class="card qm-card" style="margin-top:14px"><h3 style="margin-top:0">${st.official ? 'The result is official' : 'Confirm the result'}</h3>
      <p class="muted small" style="margin-top:0">${st.official ? 'Both halls have confirmed the result of the Final.' : 'After the reveal, each hall\u2019s exco checks the result and confirms it. When both halls have confirmed, the result is official on every screen.'}</p>
      ${H.map(row).join('')}${btns ? `<div class="row" style="margin-top:12px;flex-wrap:wrap;gap:8px">${btns}</div>` : ''}</div>`;
  }

  function setupCard(st, who) {
    const hallBtn = who.role === 'hall' && who.hall ? (st.ready[who.hall] ? '<button class="btn" id="qmNotReady">We\'re not ready</button>' : `<button class="btn green" id="qmReady">${esc(who.hall)} is ready</button>`) : '';
    const startBtn = canRun(who) ? `<button class="btn primary" id="qmStart" ${st.canStart ? '' : 'disabled'}>Start the Final</button>` : '';
    const hint = canRun(who) ? (st.canStart ? 'Everything is ready. Starting draws the questions and opens Round 1 on every screen.' : 'The Start button unlocks when every item is ticked.')
      : (st.canStart ? 'Everything is ready. A judge will start the Final.' : 'When every item is ticked, any judge can start the Final.');
    return `<div class="grid g2"><div class="card"><h3>Checklist</h3>${(st.checks || []).map(c => `<div class="final-check ${c.ok ? 'ok' : ''}"><span class="fc-dot"></span>${esc(c.text)}</div>`).join('')}
      <div class="row" style="margin-top:16px;flex-wrap:wrap">${hallBtn}${startBtn}</div><p class="hint" style="margin-top:10px">${hint}</p></div>
      <div class="card"><h3>Who does what on the day</h3><ol class="small muted" style="padding-left:18px;margin:0;line-height:1.7">
        <li><b>Exco (hall admins):</b> nominate the finalists, press <b>Ready</b>, watch live, and confirm the result at the end.</li>
        <li><b>Judges:</b> run the whole quiz. Any judge can press <b>Start the Final</b>, <b>Next turn</b>, <b>Start timer</b>, <b>Reveal</b> and <b>Next round</b>, approve rounds, adjust points, end the quiz and reveal the places.</li>
        <li><b>Finalists:</b> log in on their phones (My Quizzes &rarr; Final). Everything updates by itself.</li>
        <li><b>Big screen:</b> open <b>/final</b> on a projector. No login needed.</li>
        <li>The super admin is not needed, but can step in with the same buttons as a backup.</li></ol></div></div>`;
  }

  function html(st, who) {
    if (st.status === 'setup') return setupCard(st, who);
    const run = st.run, R = st.round, ph = run && run.phase, B = st.board, cur = B && B.current, nx = B && B.next;
    let primary = '', secondary = '', extra = '';
    const sk = R && OPT(R.key) ? '<button class="btn ghost sm" data-act="endRound" data-force="1">Skip the rest of this round</button>' : '';
    if (st.status === 'ended') primary = '<div class="final-q yes">The Final is over and every place has been revealed.</div>';
    else if (ph === 'ceremony') {
      const c = st.ceremony, nextPlace = c.total - c.revealed;
      primary = `<div class="final-q wait">The judges are revealing the places: <b>${c.revealed} of ${c.total}</b> shown. Next: <b>${FinalStage.PLACE[nextPlace - 1]} place</b>.</div>`;
      if (who.role === 'super') secondary = `<button class="btn sm" data-act="revealNext" data-next="${c.revealed + 1}">Reveal ${FinalStage.PLACE[nextPlace - 1]} place myself (only if no judge can)</button>`;
    } else if (ph === 'summary') {
      const rr = st.rounds[run.r], okA = rr.approvals >= st.approvalsNeeded, next = st.rounds[run.r + 1];
      primary = `<button class="btn primary lg" data-act="nextRound" ${okA ? '' : 'disabled'}>${next ? 'Start the ' + esc(next.name) : 'Next'}</button>
        <div class="dim small" style="margin-top:6px">${okA ? 'The judges have approved this round.' : `Waiting for the judges: ${rr.approvals} of ${st.approvalsNeeded} approvals.`}${R.key === 'knockout' ? ' Starting the final stage fixes who went through.' : ''}</div>`;
    } else if (R && R.kind === 'board') {
      if (ph === 'intro') { primary = `<button class="btn primary lg" data-act="next">Call the first turn: ${whoS(nx)}</button>`; secondary = sk; }
      else if (ph === 'pick') {
        primary = `<div class="final-q wait" style="margin:0 0 10px">Waiting for <b>${whoS(cur)}</b> to tap a number on ${cur && cur.name ? 'their' : 'a'} phone.</div>
          <div class="row" style="flex-wrap:wrap;gap:8px"><span class="small muted">Phone problem? Pick for them:</span><input id="qmNum" type="number" min="1" max="${B.size}" placeholder="No." style="width:90px"><button class="btn sm" id="qmPick">Pick this number</button><button class="btn sm" data-act="pick" data-n="random">Random number</button></div>`;
        secondary = sk;
      } else if (ph === 'shown') primary = `<button class="btn primary lg" data-act="open">Start the timer (number ${cur.n})</button><div class="dim small" style="margin-top:6px">The question appears on every screen with 5 seconds to read, then the ${R.seconds}-second countdown starts.</div>`;
      else if (ph === 'open') { primary = '<button class="btn primary lg" data-act="reveal">Reveal the answer</button>'; secondary = '<button class="btn sm" data-act="lock">Lock answers now</button>'; }
      else if (ph === 'locked') primary = '<button class="btn primary lg" data-act="reveal">Reveal the answer</button>';
      else if (ph === 'reveal') {
        primary = nx ? `<button class="btn primary lg" data-act="next">Next turn: ${whoS(nx)}</button>` : `<button class="btn primary lg" data-act="endRound">End ${esc(R.name)}</button>`;
        if (nx) secondary = '<button class="btn ghost sm" data-act="endRound" data-force="1">End this round early</button>';
      }
      extra = `<div class="dim small" style="margin-top:8px">Turn ${Math.max(0, B.turn + (ph === 'intro' ? 0 : 1))} of ${B.turns} &middot; ${Object.keys(B.picks).length} of ${B.size} numbers used</div>`;
    } else if (R && R.kind === 'self') {
      if (ph === 'intro') { primary = `<button class="btn primary lg" data-act="open">${R.key === 'speed' ? 'Start the Speed round (one player at a time)' : `Start the ${esc(R.name)} for everyone`}</button>`; secondary = R.key === 'speed' ? sk : ''; }
      else if (ph === 'running') {
        primary = `<div class="final-q wait" style="margin:0">${R.key === 'speed' ? `The speed round runs by itself: one player at a time, Angola and Mozambique alternating. Each player gets ${FinalStage.mmss(R.total || 0)}; the next one starts automatically when the current one finishes.${st.speed && st.speed.cur !== null ? ` Now: <b>${esc(st.speed.queue[st.speed.cur].name)}</b> (player ${st.speed.cur + 1} of ${st.speed.queue.length}).` : ''}` : 'The finalists are answering on their phones. When all have finished, the judges press End quiz.'}</div>`;
        secondary = '<button class="btn ghost sm" data-act="lock" data-confirm="1">Finish the round now</button>';
      } else if (ph === 'locked') primary = R.key === 'speed' ? '<button class="btn primary lg" data-act="reveal">Close the speed round</button><div class="dim small" style="margin-top:6px">Only judges and admins see the speed results. Students see scores at the final reveal.</div>' : `<div class="final-q wait">All finished. Waiting for the judges to press <b>End quiz</b>: ${st.endQuiz.approvals} of ${st.approvalsNeeded}.</div>`;
      else if (ph === 'reveal') primary = `<button class="btn primary lg" data-act="endRound">End ${esc(R.name)}</button>`;
    } else if (R && R.key === 'knockout') {
      if (ph === 'intro') primary = '<button class="btn primary lg" data-act="reveal">Reveal who goes through</button><div class="dim small" style="margin-top:6px">Only the names are shown to everyone. The judges can see the points.</div>';
      else if (ph === 'reveal') primary = '<button class="btn primary lg" data-act="endRound">End the knockout</button>';
    }
    if (!canRun(who) && st.status === 'live') { primary = `<div class="final-q wait" style="margin:0">The judges are running the Final. Current step: <b>${esc(FinalStage.phaseLabel(st))}</b>${R ? ' &middot; ' + esc(R.name) : ''}.</div>`; secondary = ''; extra = ''; }
    const sup = who.role === 'super' ? '<button class="btn ghost sm" id="qmReset">Reset the Final (rehearsal)</button>' : '';
    return `<div class="card qm-card"><div class="spread"><div><div class="dim small">${R && st.status === 'live' ? `Round ${run.r + 1} of ${st.rounds.length} &middot; ${esc(R.name)}` : who.role === 'judge' ? 'Quizmaster (judges)' : 'The Final'}</div>
      <div class="qm-phase">${st.status === 'ended' ? 'Finished' : FinalStage.phaseLabel(st)}</div></div><div class="row" style="gap:6px">${sup}</div></div>
      <div class="qm-actions">${primary}${secondary ? `<div class="row" style="margin-top:8px;flex-wrap:wrap">${secondary}</div>` : ''}${extra}</div></div>${confirmCard(st, who)}`;
  }

  function bind(root, st, who, h) {
    root.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const a = b.dataset.act;
      if (b.dataset.force && !(await confirmBox(a === 'endRound' && st.run.phase === 'intro' ? 'Skip this round?' : 'End this round now?', 'The remaining turns or questions of this round are not played. The judges still approve the round.', { okText: 'Yes, end it', danger: true }))) return;
      if (b.dataset.confirm && !(await confirmBox('Finish this round now?', 'Every finalist stops where they are. Questions they have not reached count as unanswered.', { okText: 'Finish now', danger: true }))) return;
      b.disabled = true;
      h.act(a, { ...(b.dataset.force ? { force: true } : {}), ...(b.dataset.n ? { n: b.dataset.n } : {}), ...(b.dataset.next ? { next: +b.dataset.next } : {}) });
    });
    const q = s => root.querySelector(s);
    if (q('#qmPick')) q('#qmPick').onclick = () => { const n = parseInt(q('#qmNum').value, 10); if (!n) return toast('Type a number from the board.', 'error'); h.act('pick', { n }); };
    if (q('#qmStart')) q('#qmStart').onclick = async () => {
      if (!(await confirmBox('Start the Final now?', 'The questions are drawn now (60% own, 40% generated, none the finalists have seen before) and <b>Round 1</b> opens on every screen. Make sure the finalists and the big screen are ready.', { okText: 'Start the Final' }))) return;
      h.act('start');
    };
    const post = async (url, body, ok) => { try { await h.call('POST', url, body); if (ok) toast(ok, 'success'); } catch (e) { toast(e.message, 'error', 5000); } h.refresh(); };
    if (q('#qmReady')) q('#qmReady').onclick = () => post('/api/admin/final/ready', { ready: true }, `${who.hall} Hall is marked ready.`);
    if (q('#qmNotReady')) q('#qmNotReady').onclick = () => post('/api/admin/final/ready', { ready: false });
    root.querySelectorAll('[data-confirm]').forEach(b => { if (b.dataset.act) return; b.onclick = async () => {
      if (!(await confirmBox(`Confirm the result for ${b.dataset.confirm} Hall?`, 'You agree that the places revealed by the judges are correct. When both halls confirm, the result is official.', { okText: 'Confirm' }))) return;
      post('/api/admin/final/confirm', { hall: b.dataset.confirm }, 'Result confirmed.');
    }; });
    root.querySelectorAll('[data-confirm-undo]').forEach(b => b.onclick = () => post('/api/admin/final/confirm', { hall: b.dataset.confirmUndo, undo: true }, 'Confirmation withdrawn.'));
    if (q('#qmReset')) q('#qmReset').onclick = async () => {
      if (!(await confirmBox('Reset the Final?', 'All Final answers, scores, approvals and adjustments are <b>deleted</b> and the Final goes back to "Getting ready". Finalists, rounds, judges and the question pool are kept. Use this only after a rehearsal.', { danger: true, okText: 'Reset' }))) return;
      post('/api/admin/final/reset', {}, 'The Final was reset.');
    };
  }
  /* v2.9: the question picker. Judges (and super admins) browse every available question page by page and
     show one on all screens. No timer, no scoring. base = '/api/judge/final' or '/api/admin/final'. */
  function picker(el, { base, call }) {
    const S = { page: 1, q: '', src: '', subject: '', unused: false };
    let busy = false, subjectsDone = false, timer = null;
    el.innerHTML = `<div class="card qp-card">
      <div class="spread" style="align-items:flex-start"><div><h3 style="margin:0">Show a question</h3><div class="muted small">Pick any question and it appears on the big screen and every phone at once. No timer and no scoring.</div></div>
        <a class="btn ghost sm" href="/#/final" target="_blank" rel="noopener">Open the big screen</a></div>
      <div id="qpNow" class="qp-now"></div>
      <div class="qp-filters">
        <input id="qpQ" type="search" placeholder="Search the questions">
        <select id="qpSrc"><option value="">All sources</option><option value="final">Final questions</option><option value="bank">Question bank</option><option value="quiz">Past quizzes</option></select>
        <select id="qpSub"><option value="">All subjects</option></select>
        <label class="qp-chk"><input type="checkbox" id="qpUnused"> Hide questions already shown</label>
      </div>
      <div id="qpList"><div class="loading"><span class="spinner"></span></div></div>
      <div id="qpPager" class="qp-pager"></div></div>`;
    const $q = sel => el.querySelector(sel);
    const optsLine = x => x.options.map((o, i) => `<span class="${i === x.answer ? 'qp-right' : ''}">${'ABCDEF'[i]}. ${esc(o)}</span>`).join('');
    async function act(action, key) {
      if (busy) return; busy = true;
      try { await call('POST', base + '/display', { action, key }); } catch (e) { toast(e.message, 'error', 5000); }
      busy = false; load();
    }
    function drawNow(d) {
      $q('#qpNow').innerHTML = d ? `<div class="qp-live"><div class="spread"><b class="gold">ON THE SCREEN NOW &middot; Question ${d.n}</b><span class="dim small">${d.by ? 'by ' + esc(d.by) : ''}</span></div>
          <div class="qp-text big">${esc(d.text)}</div><div class="qp-opts">${optsLine(d)}</div>
          <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">${d.revealed ? '<button class="btn" data-qa="hideAnswer">Hide the answer</button>' : '<button class="btn primary" data-qa="reveal">Reveal the answer</button>'}<button class="btn ghost" data-qa="clear">Clear the screen</button></div></div>`
        : '<div class="qp-live idle">The screen is clear. Choose a question below and press <b>Show</b>.</div>';
      el.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => act(b.dataset.qa));
    }
    async function load() {
      if (!el.isConnected) return stop();
      const qs = new URLSearchParams({ page: S.page, q: S.q, src: S.src, subject: S.subject, unused: S.unused ? '1' : '' });
      let r; try { r = await call('GET', `${base}/questions?${qs}`); } catch (e) { $q('#qpList').innerHTML = `<div class="error-box">${esc(e.message)}</div>`; return; }
      S.page = r.page;
      if (!subjectsDone && r.subjects.length) { subjectsDone = true; $q('#qpSub').innerHTML = '<option value="">All subjects</option>' + r.subjects.map(x => `<option>${esc(x)}</option>`).join(''); }
      $q('#qpSrc').options[1].textContent = `Final questions (${r.counts.final})`; $q('#qpSrc').options[2].textContent = `Question bank (${r.counts.bank})`; $q('#qpSrc').options[3].textContent = `Past quizzes (${r.counts.quiz})`;
      drawNow(r.display);
      const cur = r.display ? r.display.text : null;
      $q('#qpList').innerHTML = r.items.length ? r.items.map(x => `<div class="qp-item ${x.shown ? 'shown' : ''} ${cur === x.text ? 'live' : ''}">
          <div class="qp-no">${x.no}</div>
          <div class="qp-body"><div class="qp-text">${esc(x.text)}</div><div class="qp-opts">${optsLine(x)}</div>
            <div class="dim small">${esc(x.srcName)}${x.subject ? ' &middot; ' + esc(x.subject) : ''}${x.shown ? ' &middot; <b>Shown already</b>' : ''}</div></div>
          <button class="btn ${cur === x.text ? 'ghost' : 'primary'} sm" data-show="${esc(x.key)}">${cur === x.text ? 'On screen' : 'Show'}</button></div>`).join('')
        : '<div class="muted" style="padding:14px 0">No questions match. Clear the search or change the filters.</div>';
      el.querySelectorAll('[data-show]').forEach(b => b.onclick = () => act('show', b.dataset.show));
      $q('#qpPager').innerHTML = `<button class="btn sm" data-pg="${r.page - 1}" ${r.page <= 1 ? 'disabled' : ''}>&larr; Previous</button>
        <span class="small">Page <select id="qpPage">${Array.from({ length: r.pages }, (_, i) => `<option value="${i + 1}" ${i + 1 === r.page ? 'selected' : ''}>${i + 1}</option>`).join('')}</select> of ${r.pages} &middot; ${r.total} question${r.total === 1 ? '' : 's'} &middot; ${r.shownCount} shown</span>
        <button class="btn sm" data-pg="${r.page + 1}" ${r.page >= r.pages ? 'disabled' : ''}>Next &rarr;</button>
        ${r.shownCount ? '<button class="btn ghost sm" id="qpReset">Mark all as not shown</button>' : ''}`;
      el.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { S.page = +b.dataset.pg; load(); });
      $q('#qpPage').onchange = e => { S.page = +e.target.value; load(); };
      if ($q('#qpReset')) $q('#qpReset').onclick = async () => { if (await confirmBox('Mark all as not shown?', 'The "Shown already" marks are cleared and numbering starts again from 1. The screen is cleared.', { okText: 'Reset' })) act('resetShown'); };
    }
    $q('#qpQ').oninput = e => { clearTimeout(timer); timer = setTimeout(() => { S.q = e.target.value.trim(); S.page = 1; load(); }, 300); };
    $q('#qpSrc').onchange = e => { S.src = e.target.value; S.page = 1; load(); };
    $q('#qpSub').onchange = e => { S.subject = e.target.value; S.page = 1; load(); };
    $q('#qpUnused').onchange = e => { S.unused = e.target.checked; S.page = 1; load(); };
    // Another judge pressed something: follow it straight away
    const unsub = FinalStage.subscribe(() => { if (!busy) load(); });
    function stop() { unsub(); clearTimeout(timer); }
    load();
    return { stop, refresh: load };
  }
  window.Quizmaster = { html, bind, picker };
})();
