/* The Grand Final: the shared live stage.
   Every device (finalists, judges, admins, the big screen and the home page) gets the same state and draws it with
   these helpers, so everyone sees the same round, board and question at the same time. The server PUSHES a signal the
   moment anything changes (Server-Sent Events), so screens update instantly without anyone refreshing; a slower poll
   stays on as a safety net, and coming back to the tab or reconnecting to the network updates at once.
   It also plays the end-of-Final reveal (5th place down to 1st) on every screen at the same moment. */
(function () {
  const PHASE_LABEL = { intro: 'Round starting', pick: 'Picking a number', shown: 'Get ready', open: 'Answer now', locked: 'Time is up', reveal: 'Answer revealed', running: 'In progress', summary: 'Round complete', ceremony: 'The reveal' };
  const HALL_SHORT = { Angola: 'ANG', Mozambique: 'MOZ' };
  const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
  const num = n => (Math.round((n || 0) * 10) / 10).toString();
  const pts = n => `${num(n)} point${Math.abs(n) === 1 ? '' : 's'}`;
  const initials = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  let offset = 0;
  const serverNow = () => Date.now() + offset;
  const phaseLabel = st => {
    const ph = st.run && st.run.phase, R = st.round;
    if (ph === 'locked' && R && R.kind === 'self') return 'Finished';
    if (ph === 'reveal' && R && R.key === 'knockout') return 'Going through';
    if (ph === 'reveal' && R && R.key === 'speed') return 'Results';
    return PHASE_LABEL[ph] || '';
  };

  function roundStrip(st) {
    if (!st.rounds) return '';
    return `<div class="fs-strip">${st.rounds.map((r, i) => {
      const cur = st.run && st.run.r === i && st.status === 'live' && st.run.phase !== 'ceremony';
      return `<div class="fs-chip ${r.status} ${cur ? 'cur' : ''}"><span class="n">${i + 1}</span><span>${esc(r.name)}</span></div>`;
    }).join('')}</div>`;
  }
  function hallBoard(st, big) {
    if (!st.halls) {
      const box = h => `<div class="fs-hall ${h}"><img src="${HALL_LOGO[h]}" alt=""><div style="min-width:0"><div class="fs-hall-n">${h.toUpperCase()} HALL</div><div class="fs-hall-p fs-hidden">?</div></div></div>`;
      return `<div class="fs-halls">${box('Angola')}<div class="fs-vs">VS</div>${box('Mozambique')}</div><div class="dim small center" style="margin-top:6px">Scores are hidden until the final reveal.</div>`;
    }
    const [A, M] = st.halls, lead = A.total === M.total ? null : (A.total > M.total ? 'Angola' : 'Mozambique');
    const box = h => `<div class="fs-hall ${h.hall} ${lead === h.hall ? 'lead' : ''}">
      <img src="${HALL_LOGO[h.hall]}" alt="">
      <div style="min-width:0"><div class="fs-hall-n">${h.hall.toUpperCase()} HALL</div>
        <div class="fs-hall-p">${num(h.total)}</div>
        ${big ? '' : `<div class="dim small">${(st.rounds || []).map((r, i) => r.status === 'pending' || !['normal', 'team', 'speed'].includes(r.key) ? '' : `${esc(r.name.split(' ')[0])} ${num((h.rounds || [])[i] || 0)}`).filter(Boolean).join(' &middot; ') || 'No points yet'}</div>`}
      </div></div>`;
    return `<div class="fs-halls">${box(A)}<div class="fs-vs">VS</div>${box(M)}</div>${st.status === 'ended' ? '<div class="dim small center" style="margin-top:6px">Hall points from the Normal, Team and Speed rounds. The winner is the hall of the 1st-place finalist.</div>' : ''}`;
  }
  function playerList(st, opts) {
    if (!st.players) return '';
    const R = st.round, ph = st.run && st.run.phase, q = st.question;
    const rows = st.players.slice().sort((x, y) => (x.out - y.out) || ((x.rank || 99) - (y.rank || 99)) || x.hall.localeCompare(y.hall));
    return `<div class="fs-players">${rows.map((p, i) => {
      let tag = '';
      if (p.out) tag = '<span class="fs-tag out">Knocked out</span>';
      if (R && R.kind === 'board' && p.playing) {
        if (ph === 'pick') tag = '<span class="fs-tag wait">Picking</span>';
        else if (q && ph === 'reveal') tag = `<span class="fs-tag ${p.result}">${p.result === 'right' ? 'Right' : p.result === 'wrong' ? 'Wrong' : p.left ? 'Left page' : 'No answer'}${p.choice !== undefined && p.choice !== null ? ' (' + letter(p.choice) + ')' : ''}</span>`;
        else if (q && p.choice !== undefined) tag = `<span class="fs-tag ans">${p.left ? 'Left page' : 'Picked ' + letter(p.choice)}${p.ms !== undefined && !p.left ? ' &middot; ' + (p.ms / 1000).toFixed(1) + 's' : ''}</span>`;
        else if (q) tag = p.answered ? '<span class="fs-tag ans">Locked in</span>' : (ph === 'open' ? '<span class="fs-tag wait">Thinking</span>' : '<span class="fs-tag">Answering</span>');
      }
      if (R && R.kind === 'self' && p.progress) {
        const pr = p.progress;
        tag = pr.turn === 'waiting' ? `<span class="fs-tag">Plays ${ord(pr.pos)}</span>` : pr.turn === 'ready' ? '<span class="fs-tag wait">Get ready</span>'
          : `<span class="fs-tag ${pr.done ? 'right' : 'ans'}">${pr.done ? 'Done' : `${pr.i + 1}/${pr.count}`}${p.roundCorrect !== undefined ? ` &middot; ${p.roundCorrect} right` : ''}</span>`;
      }
      if (R && R.key === 'final' && !p.playing && !p.out) tag = '<span class="fs-tag out">Watching</span>';
      return `<div class="fs-player ${p.hall} ${p.me ? 'me' : ''} ${p.out ? 'dimmed' : ''}">
        <span class="fs-rank">${p.rank || initials(p.name).slice(0, 1)}</span>
        <span class="fs-pname">${esc(p.name)}${p.me ? ' <span class="chip ok">You</span>' : ''}<span class="dim small"> ${HALL_SHORT[p.hall] || ''}${p.leaves && opts.priv ? ' &middot; left page ' + p.leaves + 'x' : ''}</span></span>
        ${tag}${p.individual !== undefined ? `<b class="fs-ppts" title="Points from the Normal, Team and Speed rounds">${num(p.individual)}</b>` : ''}${opts.priv && R && R.key === 'final' && p.playing ? `<b class="fs-ppts" title="Final stage points" style="color:#8cc4f5">${num(p.finalPts)}</b>` : ''}</div>`;
    }).join('')}</div><div class="dim small" style="margin-top:6px">${st.hideScores ? 'Scores stay hidden until the final reveal.' : 'Ranked by points from the Normal, Team and Speed rounds.'}${opts.priv && R && R.key === 'final' ? ' Blue: final stage points (judges and admins only).' : ''}</div>`;
  }

  /* ---------- board rounds (Normal, Team) ---------- */
  function whoLine(c, R) { return c ? (c.name ? `<b>${esc(c.name)}</b> ${hallTag(c.hall)}` : `<b>${esc(c.hall)} Hall</b> ${R.key === 'team' ? '(the whole team)' : ''}`) : ''; }
  function boardView(st, opts, mini) {
    const b = st.board, R = st.round, ph = st.run.phase, me = st.me || {}, c = b.current;
    const canPick = opts.onAnswer && me.canPick;
    let head;
    if (ph === 'intro') head = `<b>${b.turns} turns</b> on a board of ${b.size}. ${b.next ? `First up: ${whoLine(b.next, R)}` : ''}`;
    else if (ph === 'pick') head = canPick ? `<b class="gold">Your turn${R.key === 'team' ? ' for ' + esc(c.hall) + ' Hall' : ''}! Tap a number.</b>` : `${whoLine(c, R)} ${c && c.name ? 'is' : 'are'} choosing a number&hellip;`;
    else head = `Number <b>${c && c.n}</b> &middot; ${whoLine(c, R)} ${c && c.name ? 'answers' : 'answer'}`;
    const cells = Array.from({ length: b.size }, (_, i) => {
      const n = i + 1, p = b.picks[n];
      if (p) {
        const cur = c && c.n === n && ph !== 'pick';
        const res = p.done ? (p.of > 1 ? `${p.right}/${p.of}` : (p.right ? 'Right' : 'Wrong')) : (cur ? 'Now' : '');
        return `<div class="fs-cell picked ${p.hall} ${cur ? 'cur' : ''} ${p.done ? (p.right ? 'ok' : 'no') : ''}" title="${esc(p.name)}"><span class="cn">${n}</span><span class="cw">${esc(p.name && !/ Hall$/.test(p.name) ? initials(p.name) : HALL_SHORT[p.hall])}</span>${res ? `<span class="cr">${res}</span>` : ''}</div>`;
      }
      return canPick ? `<button class="fs-cell free can" data-pick="${n}">${n}</button>` : `<div class="fs-cell free">${n}</div>`;
    }).join('');
    if (mini) return `<div class="fs-boardwrap mini"><div class="dim small" style="margin-bottom:6px">The board &middot; turn ${b.turn + 1} of ${b.turns}</div><div class="fs-board mini">${cells}</div></div>`;
    return `<div class="fs-boardwrap">
      <div class="fs-qhead"><div><div class="fs-phase ${ph}">${phaseLabel(st)}</div><div class="dim small">${esc(R.name)} &middot; turn ${Math.max(0, b.turn) + (ph === 'intro' ? 0 : 1)} of ${b.turns}</div></div></div>
      <div class="fs-turn">${head}</div>
      <div class="fs-board ${canPick ? 'pickable' : ''} ${opts.big ? 'big' : ''}" style="--cols:${b.size > 30 ? 8 : b.size > 20 ? 6 : 5}">${cells}</div>
      ${b.upcoming && b.upcoming.length ? `<div class="dim small" style="margin-top:10px">Next turns: ${b.upcoming.filter(Boolean).map(x => x.name ? `${esc(x.name)} (${HALL_SHORT[x.hall]})` : `${x.hall} Hall`).join(' &rarr; ')}</div>` : ''}
    </div>`;
  }
  function questionPanel(st, opts) {
    const q = st.question, ph = st.run.phase, me = st.me || {}, R = st.round, c = st.board && st.board.current;
    const canAnswer = opts.onAnswer && me.canAnswer;
    const myPick = me.answer ? me.answer.o : null;
    const ru = ph === 'open' && q.readUntil && q.readUntil > serverNow() ? q.readUntil : 0; // 5 seconds to read before the countdown
    const clock = ph === 'open' ? `<div class="fs-clock" data-ends="${st.run.endsAt}" data-total="${R.seconds}" ${q.readUntil ? `data-start="${q.readUntil}"` : ''}>${ru ? R.seconds : Math.max(0, Math.ceil((st.run.endsAt - st.serverNow) / 1000))}</div>`
      : `<div class="fs-clock idle">${ph === 'shown' ? R.seconds + 's' : ph === 'locked' ? 'Time up' : 'Answer'}</div>`;
    if (q.hidden) return `<div class="fs-q shown"><div class="fs-qhead"><div><div class="fs-phase shown">Number ${q.num} picked</div><div class="dim small">${esc(R.name)}${q.subject ? ' &middot; ' + esc(q.subject) : ''}</div><div class="small" style="margin-top:4px">${whoLine(c, R)}</div></div>${clock}</div>
      <div class="fs-hiddenq"><div class="big">${q.num}</div><div>The question appears when a judge starts the timer.<br>You will get <b>5 seconds to read</b> it, then <b>${R.seconds} seconds</b> to answer.</div></div></div>`;
    const opt = (o, i) => {
      let cls = '';
      if (q.answer !== null && q.answer !== undefined && (ph === 'reveal' || opts.priv)) cls = i === q.answer ? (ph === 'reveal' ? 'right' : 'key') : '';
      if (myPick === i) cls += ph === 'reveal' && i !== q.answer ? ' wrong mine' : ' mine';
      return `<button class="fs-opt ${cls}" ${canAnswer ? `data-opt="${i}" data-q="${q.id}"${ru ? ` disabled data-enable-at="${ru}"` : ''}` : 'disabled'}><span class="l">${letter(i)}</span><span class="t">${esc(o)}</span></button>`;
    };
    let note = '';
    if (me.player) {
      if (!me.playing) note = `This is ${c && c.name ? esc(c.name) + '\u2019s' : 'another finalist\u2019s'} question. Wait for your turn.`;
      else if (me.answer && me.answer.left) note = 'You left the Final page, so this question was forfeited.';
      else if (me.answer && ph !== 'reveal') note = `Your answer <b>${letter(me.answer.o)}</b> is locked in.`;
      else if (ph === 'shown') note = 'Read the question. You can answer when the timer starts.';
      else if (ph === 'open' && !me.answer) note = ru ? 'Read the question. The countdown starts in a moment.' : '<b>Tap your answer, then confirm it.</b> You cannot change it after you lock it in.';
      else if (ph === 'locked' && !me.answer) note = 'Time is up. No answer was recorded for you.';
      else if (ph === 'reveal') note = myPick === null || myPick === undefined ? 'No answer from you this time.' : myPick === q.answer ? '<b>Correct!</b>' : 'Not this time.';
    }
    return `<div class="fs-q ${ph}">
      <div class="fs-qhead"><div><div class="fs-phase ${ph}">${phaseLabel(st)}</div><div class="dim small">${esc(R.name)} &middot; Number ${q.num}${q.subject ? ' &middot; ' + esc(q.subject) : ''}${opts.priv && q.source ? ' &middot; ' + (q.source === 'generated' ? 'generated' : 'own') + ' question' : ''}</div><div class="small" style="margin-top:4px">${whoLine(c, R)}</div></div>${clock}</div>
      ${ph === 'open' ? `<div class="fs-bar"><div data-bar="${st.run.endsAt}" data-total="${R.seconds}" style="width:100%"></div></div>` : ''}
      ${ru ? `<div class="fs-read" data-until="${ru}"><span>Get ready</span><b>${Math.ceil((ru - serverNow()) / 1000)}</b><span>seconds to read</span></div>` : ''}
      <div class="fs-qtext">${esc(q.text)}</div>
      <div class="fs-opts">${q.options.map(opt).join('')}</div>
      ${canAnswer ? sureBox() : ''}
      ${note ? `<div class="fs-note">${note}</div>` : ''}
      ${q.explanation && ph === 'reveal' ? `<div class="fs-expl">${esc(q.explanation)}</div>` : ''}
      <div class="dim small" style="margin-top:10px">${st.answeredCount} of ${st.eligibleCount} locked in${opts.priv && ph !== 'reveal' ? ' &middot; correct answer: <b>' + letter(q.answer) + '</b> (only admins and judges see this)' : ''}</div>
    </div>`;
  }

  const sureBox = () => '<div class="fs-sure" hidden><div><b>Lock in <span data-sure-l></span>?</b><div class="small">You cannot change it after this.</div></div><div class="row" style="gap:8px"><button class="btn ghost" data-sure-no>Change</button><button class="btn primary lg" data-sure-yes>Yes, lock it in</button></div></div>';

  /* ---------- Speed round: one player at a time ---------- */
  const ord = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
  // The finalist's own phone before their turn: how many are before them / get-ready countdown
  function speedWait(st) {
    const s = st.me.self, R = st.round;
    if (s.turn === 'ready') return `<div class="fs-intro fs-getready"><div class="fs-phase open">Speed round &middot; your turn</div><h2>Get ready!</h2>
      <div class="fs-bigcount" data-until="${s.startsAt}"><b>${Math.max(1, Math.ceil((s.startsAt - serverNow()) / 1000))}</b></div>
      <p class="muted">You have <b>${mmss(R.total)}</b> for up to <b>${s.count}</b> questions. Tap an answer to move straight on, or skip.</p></div>`;
    return `<div class="fs-intro"><div class="fs-phase intro">Speed round</div><h2>${s.ahead === 1 ? 'You are next' : `You play ${ord(s.pos)}`}</h2>
      <p class="muted">${s.ahead === 1 ? 'Stay on this page. Your turn starts as soon as the current player finishes.' : `${s.ahead} players go before you. Stay on this page; your turn starts automatically.`}</p></div>`;
  }
  // Everyone else (big screen, judges, other finalists): who is playing now, their clock and the order
  function speedBoard(st, opts) {
    const S = st.speed, R = st.round, ph = st.run.phase;
    if (!S) return '';
    const cur = S.cur !== null ? S.queue[S.cur] : null, ready = cur && !S.live && S.startsAt > serverNow();
    const clock = cur && ph === 'running' ? `<div class="fs-clock" data-ends="${S.endsAt}" data-total="${S.total}" data-mmss="1" data-start="${S.startsAt}">${mmss(ready ? S.total : Math.max(0, Math.ceil((S.endsAt - st.serverNow) / 1000)))}</div>` : `<div class="fs-clock idle">${ph === 'running' ? 'Next' : 'Done'}</div>`;
    const now = cur && ph === 'running' ? `<div class="fs-nowplay ${cur.hall}">
        <div class="dim small">${ready ? 'Up next' : 'Now playing'} &middot; player ${cur.pos} of ${S.queue.length}</div>
        <div class="nm">${esc(cur.name)} ${hallTag(cur.hall)}</div>
        ${ready ? `<div class="fs-read" data-until="${S.startsAt}"><span>Starts in</span><b>${Math.max(1, Math.ceil((S.startsAt - serverNow()) / 1000))}</b><span>seconds</span></div>`
          : `<div class="fs-bar"><div data-bar="${S.endsAt}" data-total="${S.total}" style="width:100%"></div></div><div class="small" style="margin-top:6px">Question ${Math.min(cur.i + 1, cur.count)} of ${cur.count}${cur.skips ? ` &middot; ${cur.skips} skipped` : ''}${opts.priv && cur.correct !== undefined ? ` &middot; <b class="gold">${cur.correct} right</b>` : ''}</div>`}
        ${opts.priv && S.q ? `<div class="fs-jq"><div class="dim small">Their question now (judges only)</div><b>${esc(S.q.text)}</b><div class="small">${S.q.options.map((o, i) => `<span class="${i === S.q.answer ? 'gold' : 'dim'}">${letter(i)}. ${esc(o)}</span>`).join(' &nbsp; ')}</div></div>` : ''}
      </div>` : '';
    return `<div class="fs-q">
      <div class="fs-qhead"><div><div class="fs-phase ${ph === 'running' ? 'open' : 'reveal'}">${phaseLabel(st)}</div><div class="dim small">Speed round &middot; one player at a time &middot; ${mmss(S.total)} each</div></div>${clock}</div>
      ${now}
      <div class="fs-squeue">${S.queue.map(p => `<div class="fs-sq ${p.hall} ${p.playing && ph === 'running' ? 'cur' : ''} ${p.done ? 'done' : ''} ${p.me ? 'me' : ''}"><span class="n">${p.pos}</span><span class="nm">${esc(p.name)}${p.me ? ' <span class="chip ok">You</span>' : ''}</span><span class="dim small">${HALL_SHORT[p.hall] || ''}</span>
        <span class="st small">${p.done ? `Finished${opts.priv && p.correct !== undefined ? ` &middot; <b class="gold">${p.correct} right</b>` : ''}` : p.playing && ph === 'running' ? '<b>Playing</b>' : 'Waiting'}</span></div>`).join('')}</div>
      ${ph === 'locked' ? '<p class="dim small center" style="margin-top:12px">Every player has finished. The judges will close the round.</p>' : ''}
      ${!opts.priv ? '<p class="dim small center" style="margin-top:10px">Scores stay secret until the final reveal.</p>' : ''}
    </div>`;
  }

  /* ---------- self-paced rounds (Speed, Final stage) ---------- */
  function selfMine(st) {
    const s = st.me.self, R = st.round;
    if (s.done || !s.q) return `<div class="fs-intro"><div class="fs-phase reveal">Finished</div><h2>Well done!</h2><p class="muted">You have answered all your questions in the ${esc(R.name)}. ${R.key === 'final' ? 'The judges will end the quiz when all 4 finalists have finished, then reveal the places.' : 'Wait for the others and the results.'}</p></div>`;
    const gap = R.key === 'final' && s.qStart && s.qStart > serverNow() ? s.qStart : 0; // dramatic pause after the last locked answer
    const clock = R.key === 'speed' ? `<div class="fs-clock" data-ends="${s.endsAt}" data-total="${R.total}" data-mmss="1">${mmss(Math.max(0, Math.ceil((s.endsAt - st.serverNow) / 1000)))}</div>`
      : `<div class="fs-clock tense" data-ends="${s.qEndsAt}" data-total="${R.seconds}" data-start="${s.qStart || 0}">${gap ? R.seconds : Math.max(0, Math.ceil((s.qEndsAt - st.serverNow) / 1000))}</div>`;
    const bar = R.key === 'speed' ? `<div class="fs-bar"><div data-bar="${s.endsAt}" data-total="${R.total}" style="width:100%"></div></div>` : `<div class="fs-bar"><div data-bar="${s.qEndsAt}" data-total="${R.seconds}" style="width:100%"></div></div>`;
    return `<div class="fs-q open fs-selfq ${R.key === 'final' ? 'fs-final-q' : ''}">
      <div class="fs-qhead"><div><div class="fs-phase open">${R.key === 'speed' ? 'Speed round' : 'Final stage'}</div><div class="dim small">Question ${s.q.n} of ${s.count}${s.q.subject ? ' &middot; ' + esc(s.q.subject) : ''}${R.key === 'speed' && s.skips ? ` &middot; skipped ${s.skips}` : ''}</div></div>${clock}</div>
      ${bar}
      <div class="fs-dotsline">${Array.from({ length: s.count }, (_, i) => `<i class="${i < s.i ? 'done' : i === s.i ? 'cur' : ''}"></i>`).join('')}</div>
      <div class="fs-qtext">${esc(s.q.text)}</div>
      ${gap ? `<div class="fs-gap" data-until="${gap}"><div class="stamp">${s.i ? 'LOCKED IN' : 'GET READY'}</div><div class="small">Question ${s.q.n} of ${s.count} in <b>${Math.ceil((gap - serverNow()) / 1000)}</b></div></div>` : ''}
      <div class="fs-opts ${gap ? 'veiled' : ''}">${s.q.options.map((o, i) => `<button class="fs-opt" data-sopt="${i}" data-q="${s.q.id}" ${gap ? `disabled data-enable-at="${gap}"` : ''}><span class="l">${letter(i)}</span><span class="t">${esc(o)}</span></button>`).join('')}</div>
      ${R.key === 'final' ? sureBox() : ''}
      ${s.canSkip ? `<div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn" data-skip="${s.q.id}">Skip this question &rarr;</button></div>` : ''}
      <div class="dim small" style="margin-top:10px">${R.key === 'speed' ? 'Tap an answer to move straight to the next question. Skipped questions do not come back.' : `${R.seconds} seconds per question. Tap an answer, then confirm it. If time runs out, the next question appears.`}</div>
    </div>`;
  }
  function selfBoard(st, opts) {
    const R = st.round, ph = st.run.phase, rows = st.players.filter(p => p.playing);
    if (R.key === 'speed' && st.speed) return speedBoard(st, opts);
    const clock = ph === 'running' && R.key === 'speed' ? `<div class="fs-clock" data-ends="${st.run.endsAt}" data-total="${R.total}" data-mmss="1">${mmss(Math.max(0, Math.ceil((st.run.endsAt - st.serverNow) / 1000)))}</div>` : `<div class="fs-clock idle">${ph === 'running' ? 'Live' : 'Done'}</div>`;
    const showRes = R.key === 'speed' && (ph === 'reveal' || R.status === 'done');
    const sorted = showRes ? rows.slice().sort((a, b) => (b.roundPts || 0) - (a.roundPts || 0)) : rows;
    return `<div class="fs-q">
      <div class="fs-qhead"><div><div class="fs-phase ${ph === 'running' ? 'open' : 'reveal'}">${phaseLabel(st)}</div><div class="dim small">${esc(R.name)} &middot; ${R.count} questions${R.key === 'speed' ? ` in ${mmss(R.total)}` : ` &middot; ${R.seconds}s each`}</div></div>${clock}</div>
      <div class="fs-progress">${sorted.map(p => {
        const pr = p.progress || { i: 0, count: R.count, done: false };
        const pct = Math.round(((pr.done ? pr.count : pr.i) / pr.count) * 100);
        return `<div class="fs-prow ${p.hall} ${p.me ? 'me' : ''}"><div class="spread"><span><b>${esc(p.name)}</b> <span class="dim small">${HALL_SHORT[p.hall]}</span></span>
          <span class="small">${showRes ? `<b class="gold">${p.roundCorrect} right</b>${opts.priv ? '' : ''}` : pr.done ? '<b>Finished</b>' : `Question ${pr.i + 1} of ${pr.count}`}${opts.priv && !showRes && p.roundCorrect !== undefined ? ` &middot; <b>${p.roundCorrect}</b> right` : ''}${R.key === 'speed' && pr.skips ? ` &middot; ${pr.skips} skipped` : ''}</span></div>
          <div class="fs-pbar"><div style="width:${pct}%"></div></div></div>`;
      }).join('')}</div>
      ${ph === 'locked' && R.key === 'final' ? endQuizLine(st) : ''}
      ${ph === 'locked' && R.key === 'speed' ? '<p class="dim small center" style="margin-top:12px">Time is up. The judges will reveal the results.</p>' : ''}
      ${R.key === 'final' && ph === 'running' ? '<p class="dim small center" style="margin-top:12px">Scores stay secret. When all 4 have finished, the judges end the quiz and reveal the places from 5th to 1st.</p>' : ''}
    </div>`;
  }
  function endQuizLine(st) {
    const e = st.endQuiz || { approvals: 0, by: [] };
    return `<div class="fs-approve"><b>All finalists have finished.</b><div class="small muted" style="margin-top:4px">The judges press <b>End quiz</b>: ${e.approvals} of ${st.approvalsNeeded} so far${e.by.length ? ' (' + e.by.map(esc).join(', ') + ')' : ''}.</div><div class="fs-dots">${Array.from({ length: st.judgesNeeded }, (_, i) => `<i class="${i < e.approvals ? 'on' : ''}"></i>`).join('')}</div></div>`;
  }

  /* ---------- knockout ---------- */
  function knockoutView(st) {
    const k = st.knockout, ph = st.run.phase, R = st.round;
    if (ph === 'intro' || !k || !k.revealed) return `<div class="fs-intro fs-ko-wait"><div class="fs-phase intro">Knockout</div><h2>Adding up the scores&hellip;</h2>
      <p class="muted">The top ${st.keepPerHall} finalists from each hall go through to the final stage. Only the names will be shown.</p><div class="fs-ko-pulse"><i></i><i></i><i></i></div></div>`;
    const col = h => `<div class="fs-ko-col ${h}"><div class="fs-ko-h"><img src="${HALL_LOGO[h]}" alt=""><b>${h} Hall</b></div>
      ${k.advance.filter(p => p.hall === h).map((p, i) => `<div class="fs-ko-card ${p.me ? 'me' : ''}" style="animation-delay:${0.6 + i * 0.9 + (h === 'Mozambique' ? 0.45 : 0)}s"><span class="av">${esc(initials(p.name))}</span><span>${esc(p.name)}${p.me ? ' <span class="chip ok">You</span>' : ''}</span>${p.individual !== undefined ? `<span class="dim small" style="margin-left:auto">${num(p.individual)} pts</span>` : ''}</div>`).join('')}</div>`;
    return `<div class="fs-intro"><div class="fs-phase reveal">Through to the final stage</div><h2>The final four</h2>
      <div class="fs-ko">${col('Angola')}${col('Mozambique')}</div>
      ${k.out.length ? `<div class="fs-ko-out"><span class="dim small">Knocked out:</span> ${k.out.map(p => `<span class="${p.me ? 'gold' : ''}">${esc(p.name)}${p.individual !== undefined ? ` <span class="dim">(${num(p.individual)})</span>` : ''}</span>`).join(' &middot; ')}</div>` : ''}
      ${ph === 'summary' ? approvalLine(st.rounds[st.run.r].approvals, st, st.rounds[st.run.r].approvedBy) : ''}</div>`;
  }

  /* ---------- intros, summaries ---------- */
  function roundIntro(st) {
    const R = st.round;
    const facts = R.kind === 'board' ? [`<b>${R.board}</b> numbers on the board`, `<b>${st.rounds[R.index].turns}</b> turns`, `<b>${R.seconds}s</b> per question`, `${pts(R.points)} per correct answer`]
      : R.key === 'speed' ? ['<b>One player at a time</b>', `<b>${R.count}</b> questions each`, `<b>${mmss(R.total)}</b> per player`, 'Skipping allowed', `${pts(R.points)} per correct answer`]
      : [`<b>${R.count}</b> questions each`, `<b>${R.seconds}s</b> per question`, 'No skipping', 'Scores stay secret until the reveal'];
    return `<div class="fs-intro">
      <div class="fs-phase intro">Round ${R.index + 1} of ${st.rounds.length}</div>
      <h2>${esc(R.name)}</h2>
      <p class="muted" style="max-width:640px;margin:0 auto">${esc(R.desc)}</p>
      <div class="fs-facts">${facts.map(f => `<span>${f}</span>`).join('')}</div>
      ${R.key === 'final' && st.knockout ? `<div class="fs-facts" style="margin-top:14px">${st.knockout.advance.map(p => `<span><b>${esc(p.name)}</b> ${HALL_SHORT[p.hall]}</span>`).join('')}</div>` : ''}
      <p class="dim small" style="margin-top:14px">${R.kind === 'board' ? 'The judges will call the first turn shortly.' : R.key === 'speed' ? `Order: ${speedOrder(st)}. When the judges start the round, each player goes straight after the one before.` : 'The judges will start the round for everyone at the same moment.'}</p>
    </div>`;
  }
  function speedOrder(st) {
    const P = (st.players || []).filter(p => !p.out), A = P.filter(p => p.hall === 'Angola'), M = P.filter(p => p.hall === 'Mozambique'), out = [];
    for (let i = 0; i < Math.max(A.length, M.length); i++) { if (A[i]) out.push(A[i]); if (M[i]) out.push(M[i]); }
    return out.map((p, i) => `${i + 1}. ${esc(p.name)}${p.me ? ' (you)' : ''}`).join(', ');
  }
  function approvalLine(n, st, names) {
    return `<div class="fs-approve"><b>${n} of ${st.approvalsNeeded}</b> judge approvals needed${names && names.length ? ` &middot; approved by ${names.map(esc).join(', ')}` : ''}<div class="fs-dots">${Array.from({ length: st.judgesNeeded }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div></div>`;
  }
  function summary(st) {
    const R = st.round, rr = st.rounds[R.index], i = R.index;
    if (R.key === 'knockout') return knockoutView(st);
    return `<div class="fs-intro">
      <div class="fs-phase summary">Round ${i + 1} complete</div><h2>${esc(R.name)}</h2>
      ${st.halls ? `<div class="fs-facts">${st.halls.map(h => `<span>${h.hall}: <b>${num(h.rounds[i] || 0)}</b> this round</span>`).join('')}</div>` : ''}
      ${approvalLine(rr.approvals, st, rr.approvedBy)}
      <p class="dim small">The next round starts when at least ${st.approvalsNeeded} of the ${st.judgesNeeded} judges approve this round.</p></div>`;
  }
  function breakdown(st) {
    if (!st.rounds || !st.halls) return '';
    const rows = st.rounds.map((r, i) => ({ r, i })).filter(x => ['normal', 'team', 'speed'].includes(x.r.key));
    return `<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Round</th>${st.halls.map(h => `<th>${h.hall}</th>`).join('')}<th>Judges</th></tr></thead><tbody>
      ${rows.map(({ r, i }) => `<tr><td>${i + 1}. ${esc(r.name)}</td>${st.halls.map(h => `<td>${r.status === 'pending' ? '<span class="dim">-</span>' : `<b>${num((h.rounds || [])[i] || 0)}</b>`}</td>`).join('')}<td class="small">${r.status === 'done' ? `${r.approvals}/${st.approvalsNeeded}` : '-'}</td></tr>`).join('')}
      <tr><td><b>Total</b></td>${st.halls.map(h => `<td><b class="gold">${num(h.total)}</b></td>`).join('')}<td></td></tr></tbody></table></div>`;
  }
  function adjustments(st) {
    if (!st.adjustments || !st.adjustments.length) return '';
    return `<div class="card tight" style="margin-top:14px"><b>Judges' point adjustments</b>${st.adjustments.slice().reverse().map(a => `<div class="fs-adj"><b class="${a.sign > 0 ? 'plus' : 'minus'}">${a.points === undefined ? (a.sign > 0 ? 'Added' : 'Removed') : (a.points > 0 ? '+' : '') + num(a.points)}</b> ${esc(a.name)} <span class="dim small">&middot; ${esc(a.roundName)} &middot; ${esc(a.by)}</span><div class="small muted">${esc(a.reason)}</div></div>`).join('')}</div>`;
  }
  function setupView(st) {
    const team = h => `<div class="final-team ${h}"><div class="spread"><b>${h} Hall</b><img src="${HALL_LOGO[h]}" alt=""></div>
      ${st.finalists && st.finalists[h] ? st.finalists[h].map(p => `<div class="final-person ${p.me ? 'me' : ''}"><span class="av">${esc(initials(p.name))}</span>${esc(p.name)}${p.me ? ' <span class="chip ok">You</span>' : ''}</div>`).join('') : '<p class="dim small" style="margin:6px 0 0">Finalists not announced yet.</p>'}</div>`;
    const sub = r => r.kind === 'board' ? `board of ${r.board} &middot; ${r.key === 'normal' ? r.turns + ' turns each' : r.turns + ' turns per hall'} &middot; ${r.seconds}s each` : r.key === 'speed' ? `${r.count} questions in ${mmss(r.total)}` : r.key === 'final' ? `${r.count} questions &middot; ${r.seconds}s each` : `top ${r.keep} per hall go through`;
    return `<div class="fs-plan"><h3 style="margin:0 0 10px">How the Final works</h3>${st.plan.map((r, i) => `<div class="fs-plan-row"><span class="n">${i + 1}</span><div><b>${esc(r.name)}</b> <span class="dim small">&middot; ${sub(r)}</span><div class="small muted">${esc(r.desc)}</div></div></div>`).join('')}
      <div class="small muted" style="margin-top:8px">${st.judgesNeeded} judges watch everything live. Each round needs at least ${st.approvalsNeeded} judge approvals before the next one starts.</div></div>
      <div class="grid g2 final-teams" style="margin-top:14px">${team('Angola')}${team('Mozambique')}</div>`;
  }

  /* ---------- the reveal (5th to 1st) ---------- */
  function ceremonyView(st, opts) {
    const c = st.ceremony, ended = st.status === 'ended';
    const tiles = c.places.slice().reverse().map(p => {
      if (p.hidden) return `<div class="fs-place hidden p${p.place}"><span class="pl">${PLACE[p.place - 1]}</span><span class="q">?</span></div>`;
      return `<div class="fs-place ${p.hall} p${p.place} ${p.me ? 'me' : ''}"><span class="pl">${PLACE[p.place - 1]}</span><img src="${HALL_LOGO[p.hall]}" alt="">
        <div style="min-width:0;flex:1"><b class="nm">${esc(p.name)}</b><div class="small">${esc(p.hall)} Hall${p.me ? ' &middot; <b>You</b>' : ''}</div></div>
        <div class="sc">${p.stage === 'final' ? `<b>${p.correct}</b><span>of ${p.of}</span>` : `<b>${num(p.score)}</b><span>points</span>`}</div></div>`;
    }).join('');
    const next = c.revealed < c.total ? c.total - c.revealed : null;
    const champ = ended && c.places[0] && !c.places[0].hidden ? c.places[0] : null;
    return `<div class="fs-intro fs-cer">
      <div class="fs-phase ${ended ? 'reveal' : 'intro'}">${ended ? 'Final results' : 'The reveal'}</div>
      <h2>${ended && champ ? `${esc(champ.name)} wins it for ${esc(champ.hall)} Hall!` : 'From 5th place to the champion'}</h2>
      ${champ ? `<div class="final-champ ${champ.hall}">${esc(champ.hall)} Hall wins the ${esc(st.title)}!</div>` : `<p class="muted">${next ? `Next: <b>${PLACE[next - 1]} place</b>. The judges reveal each place in turn.` : ''}</p>`}
      ${ended ? `<div class="fs-official ${st.official ? 'ok' : ''}">${st.official ? 'OFFICIAL RESULT &middot; confirmed by both halls' : `Waiting for the exco of both halls to confirm the result${st.confirm ? ` (${['Angola', 'Mozambique'].filter(h => st.confirm[h]).length} of 2 so far)` : ''}`}</div>` : ''}
      <div class="fs-places">${tiles}</div>
      <p class="dim small" style="margin-top:10px">1st to 4th: the final stage (correct answers out of ${c.places.find(p => p.stage === 'final' && !p.hidden) ? c.places.find(p => p.stage === 'final' && !p.hidden).of : 10}). 5th: the best finalist knocked out, by points.${st.announcedAt ? ' &middot; ' + esc(fmtDate(st.announcedAt)) : ''}</p>
      <div class="row" style="justify-content:center;margin-top:8px"><button class="btn ghost sm" data-sound>${Sound.on() ? 'Sound: on' : 'Sound: off'}</button></div>
    </div>`;
  }
  // Sound effects are made in the browser (no files): a drumroll, a hit, and a fanfare for the champion
  const Sound = (() => {
    let ctx = null;
    const on = () => localStorage.getItem('amz_sound') !== '0';
    const unlock = () => { try { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch {} };
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock);
    const noise = (t, dur, vol) => {
      const n = ctx.sampleRate * dur, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 900; s.buffer = buf; g.gain.value = vol;
      s.connect(f); f.connect(g); g.connect(ctx.destination); s.start(t);
    };
    const tone = (t, freq, dur, vol, type = 'triangle') => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur);
    };
    function roll(sec) {
      if (!on() || !ctx || ctx.state !== 'running' || sec <= 0) return;
      const t0 = ctx.currentTime;
      for (let x = 0; x < sec; ) { const gap = 0.11 - 0.07 * (x / sec); noise(t0 + x, 0.09, 0.25 + 0.35 * (x / sec)); x += gap; }
    }
    function hit(big) {
      if (!on() || !ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      noise(t, 1.2, 0.8); tone(t, 65, 0.6, 0.6, 'sine');
      const chord = big ? [523.25, 659.25, 783.99, 1046.5] : [392, 493.88, 587.33];
      chord.forEach((f, i) => tone(t + 0.05 + i * (big ? 0.12 : 0.04), f, big ? 2.4 : 1.2, 0.12));
      if (big) [783.99, 1046.5, 1318.5].forEach((f, i) => tone(t + 0.9 + i * 0.18, f, 1.6, 0.1));
    }
    // A heartbeat thump for the last seconds of a final-stage question
    function beat(fast) {
      if (!on() || !ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      tone(t, fast ? 70 : 58, 0.18, 0.5, 'sine'); tone(t + 0.16, fast ? 62 : 52, 0.16, 0.35, 'sine');
      if (fast) tone(t, 1400, 0.05, 0.05, 'square');
    }
    return { on, set: v => { localStorage.setItem('amz_sound', v ? '1' : '0'); if (v) unlock(); }, roll, hit, unlock, beat };
  })();
  let lastFx = null;
  function revealFx(st) {
    const c = st.ceremony; if (!c || !c.revealed || !c.revealAt) return;
    const key = c.revealAt + ':' + c.revealed;
    if (lastFx === key) return;
    lastFx = key;
    const elapsed = serverNow() - c.revealAt;
    const place = c.total - c.revealed + 1, p = c.places.find(x => x.place === place);
    if (!p || p.hidden || elapsed > 25000) return;
    const pool = (st.knockout ? (p.stage === 'final' ? st.knockout.advance : st.knockout.out) : []).map(x => x.name);
    playReveal(p, c, elapsed, pool.length ? pool : [p.name], st.title);
  }
  function playReveal(p, c, elapsed, pool, title) {
    document.querySelectorAll('.fx-ov').forEach(x => x.remove());
    const first = p.place === 1, D = first ? 9000 : p.place === 2 ? 6500 : 4800, HOLD = first ? 16000 : 6500;
    const ov = document.createElement('div');
    ov.className = `fx-ov ${p.hall} ${first ? 'champ' : ''}`;
    const intro = first ? `And the champion of the ${esc(title)} is&hellip;` : `In ${PLACE[p.place - 1]} place&hellip;`;
    ov.innerHTML = `<div class="fx-beams"><i></i><i></i><i></i></div>
      <div class="fx-suspense"><div class="fx-intro">${intro}</div><div class="fx-roulette">&nbsp;</div><div class="fx-count"></div></div>
      <div class="fx-card"><div class="fx-place">${PLACE[p.place - 1]}${first ? ' &middot; CHAMPION' : ''}</div>
        <img src="${HALL_LOGO[p.hall]}" alt=""><div class="fx-name">${esc(p.name)}</div><div class="fx-hall">${esc(p.hall)} Hall</div>
        <div class="fx-score">${p.stage === 'final' ? `<b data-count="${p.correct}">0</b> of ${p.of} correct in the final stage` : `<b data-count="${p.score}">0</b> points (best of the knocked-out finalists)`}</div>
        ${first ? `<div class="fx-win">${esc(p.hall)} Hall wins the Final!</div>` : ''}
        <button class="btn ghost sm fx-close">Close</button></div>`;
    document.body.appendChild(ov);
    ov.querySelector('.fx-close').onclick = () => ov.remove();
    const rou = ov.querySelector('.fx-roulette'), cnt = ov.querySelector('.fx-count');
    let stopped = false;
    const finish = () => {
      if (stopped) return; stopped = true;
      ov.classList.add('show');
      Sound.hit(first);
      const b = ov.querySelector('[data-count]'), target = +b.dataset.count, t0 = performance.now();
      const step = now => { const k = Math.min(1, (now - t0) / 1200); b.textContent = Number.isInteger(target) ? Math.round(target * k) : (Math.round(target * k * 10) / 10).toString(); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
      if (first && window.Certificates && Certificates.celebrate) { Certificates.celebrate(); setTimeout(() => Certificates.celebrate(), 1600); }
      setTimeout(() => { ov.classList.add('out'); setTimeout(() => ov.remove(), 900); }, HOLD);
    };
    if (elapsed >= D) { finish(); return; }
    Sound.roll((D - elapsed) / 1000);
    const start = performance.now() - elapsed;
    const spin = () => {
      if (stopped || !ov.isConnected) return;
      const t = performance.now() - start, left = D - t;
      if (left <= 0) { rou.textContent = p.name; return finish(); }
      cnt.textContent = Math.ceil(left / 1000);
      // slows down as the moment approaches; never shows the real name before the end
      const others = pool.filter(n => n !== p.name);
      rou.textContent = others.length ? others[Math.floor(Math.random() * others.length)] : '. . .';
      rou.classList.toggle('alt');
      setTimeout(spin, 70 + Math.pow(t / D, 3) * 420);
    };
    spin();
  }

  // The full stage. opts: { priv, onAnswer, big, compact }
  // v2.9: a question picked by the judges, shown on every screen. No timer, no scores.
  function displayView(st, opts) {
    const d = st.display, rev = d.revealed;
    const opt = (o, i) => `<button class="fs-opt ${d.answer === i ? (rev ? 'right' : opts.priv ? 'key' : '') : ''}" disabled><span class="l">${letter(i)}</span><span class="t">${esc(o)}</span></button>`;
    return `<div class="fs-stage card fs-display ${opts.big ? 'big' : ''}">
      <div class="fs-dhead"><span class="fs-phase ${rev ? 'reveal' : 'open'}">Question ${d.n}</span>${d.subject ? `<span class="dim">${esc(d.subject)}</span>` : ''}${rev ? '<span class="fs-phase reveal">Answer</span>' : ''}</div>
      <div class="fs-dtext">${esc(d.text)}</div>
      <div class="fs-opts">${d.options.map(opt).join('')}</div>
      ${rev && d.explanation ? `<div class="fs-expl">${esc(d.explanation)}</div>` : ''}
      ${opts.priv && !rev && d.answer !== null && d.answer !== undefined ? `<div class="dim small" style="margin-top:12px">Correct answer: <b class="gold">${letter(d.answer)}</b> (only judges and admins see this until it is revealed)</div>` : ''}
    </div>`;
  }
  function html(st, opts = {}) {
    const tb = st.test ? '<div class="fs-testbar">TEST RUN: test accounts only. This is not the real Final, and nothing in it counts.</div>' : '';
    if (st.display && st.display.on) return tb + displayView(st, opts);
    return tb + htmlInner(st, opts);
  }
  function htmlInner(st, opts) {
    if (st.status === 'setup') return setupView(st);
    const ph = st.run ? st.run.phase : null, R = st.round;
    let main;
    if (st.ceremony) main = ceremonyView(st, opts);
    else if (ph === 'summary') main = summary(st);
    else if (R && R.key === 'knockout') main = knockoutView(st);
    else if (ph === 'intro') main = roundIntro(st);
    else if (R && R.kind === 'board') main = st.question ? questionPanel(st, opts) + '<div style="height:16px"></div>' + boardView(st, opts, true) : boardView(st, opts);
    else if (R && R.kind === 'self') main = selfActive(st, opts) ? (st.me.self.speed && st.me.self.turn === 'ready' ? speedWait(st) : selfMine(st))
      : (opts.onAnswer && st.me && st.me.self && st.me.self.speed && st.me.self.turn === 'waiting' && ph === 'running' ? speedWait(st) + '<div style="height:14px"></div>' : '') + selfBoard(st, opts);
    else main = '<div class="fs-intro"><p class="muted">Waiting for the judges.</p></div>';
    if (R && R.key === 'final' && ph === 'locked' && !(opts.onAnswer && st.me && st.me.self && !st.me.self.done)) main = selfBoard(st, opts);
    // A finalist answering in a self-paced round gets a focused screen (no scoreboard to distract)
    if (selfActive(st, opts)) return `${roundStrip(st)}<div class="fs-stage card">${main}</div>`;
    if (opts.compact) return `${roundStrip(st)}${hallBoard(st)}<div class="fs-main-only">${main}</div>`;
    return `${roundStrip(st)}<div class="fs-grid ${opts.big ? 'big' : ''}">
      <div class="fs-stage card">${main}</div>
      <div class="fs-side">${hallBoard(st, opts.big)}<div class="card tight" style="margin-top:12px"><b>Finalists</b>${playerList(st, opts)}</div></div></div>
      ${st.status === 'ended' || ph === 'summary' ? `<div class="card" style="margin-top:14px"><b>Round by round (hall points)</b>${breakdown(st)}</div>` : ''}
      ${opts.big ? '' : adjustments(st)}`;
  }
  // A finalist who is answering right now (or about to, in the speed round) gets a focused screen
  function selfActive(st, opts) {
    const s = st.me && st.me.self;
    return !!(opts.onAnswer && s && !s.done && st.run && st.run.phase === 'running' && st.round && st.round.kind === 'self' && (!s.speed || s.turn !== 'waiting'));
  }
  // Redraw key for a finalist in a self-paced round: only their own question matters
  function focusKey(st) {
    if (selfActive(st, { onAnswer: true })) return JSON.stringify(['focus', st.me.self, st.run.r]);
    return null;
  }

  /* Clock: one ticker updates every countdown on the page using the server's time */
  let lastBeat = -1;
  function tick() {
    const now = serverNow();
    document.querySelectorAll('.fs-clock[data-ends]').forEach(el => {
      const start = +el.dataset.start || 0, waiting = start && now < start;
      const left = waiting ? +el.dataset.total : Math.max(0, Math.ceil((+el.dataset.ends - now) / 1000));
      el.textContent = el.dataset.mmss ? mmss(left) : left; el.classList.toggle('warn', !waiting && left <= 5); el.classList.toggle('waiting', !!waiting);
      // Final stage pressure: the last 10 seconds pulse red and tick, the last 5 shake
      if (el.classList.contains('tense')) {
        const hot = !waiting && left > 0 && left <= 10, q = el.closest('.fs-q');
        el.classList.toggle('hot', hot);
        if (q) { q.classList.toggle('pressure', hot); q.classList.toggle('shake', hot && left <= 5); }
        if (hot && left !== lastBeat) { lastBeat = left; Sound.beat(left <= 5); }
      }
    });
    document.querySelectorAll('[data-until]').forEach(el => {
      const left = Math.ceil((+el.dataset.until - now) / 1000), b = el.querySelector('b');
      if (left <= 0) { el.remove(); document.querySelectorAll('.fs-opts.veiled').forEach(o => o.classList.remove('veiled')); return; }
      if (b) b.textContent = left;
    });
    document.querySelectorAll('[data-enable-at]').forEach(el => { if (now >= +el.dataset.enableAt) { el.disabled = false; el.removeAttribute('data-enable-at'); } });
    document.querySelectorAll('[data-bar]').forEach(el => { el.style.width = Math.max(0, Math.min(100, ((+el.dataset.bar - now) / (+el.dataset.total * 1000)) * 100)) + '%'; });
  }
  setInterval(tick, 200);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-sound]'); if (!b) return;
    Sound.set(!Sound.on()); b.textContent = Sound.on() ? 'Sound: on' : 'Sound: off';
  });

  /* Live push: one connection per page. Every change on the server fires a signal and each mounted screen
     fetches its own view at once. Also refresh when the tab comes back, the network returns or the window gets focus. */
  const subs = new Set();
  let es = null, esOk = false;
  const fire = () => subs.forEach(fn => { try { fn(); } catch {} });
  function connect() {
    if (es || !window.EventSource) return;
    try {
      es = new EventSource('/api/final/stream');
      es.onopen = () => { esOk = true; };
      es.onmessage = fire;
      es.onerror = () => { esOk = false; }; // the browser reconnects by itself
    } catch { es = null; }
  }
  const wake = () => { if (!document.hidden) fire(); };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('focus', wake);
  function subscribe(fn) { subs.add(fn); connect(); return () => subs.delete(fn); }

  /* Fetch a state URL and redraw only when something changed.
     cfg: { el, fetch: () => Promise<state>, interval, render(st) => html, key(st), after(st, changed), onError(e) } */
  function mount(cfg) {
    let stopped = false, last = '', timer = null, busy = false, again = false, lastState = null, gen = 0, flip = 0;
    const draw = st => { cfg.el.innerHTML = cfg.render(st); tick(); };
    const run = async () => {
      if (stopped) return;
      if (busy) { again = true; return; }
      const g = gen;
      if (!cfg.el.isConnected) return stop();
      busy = true; clearTimeout(timer);
      try {
        const st = await cfg.fetch();
        if (stopped || !cfg.el.isConnected || g !== gen) return;
        offset = st.serverNow - Date.now();
        const { serverNow: _s, ...rest } = st, key = (cfg.key && cfg.key(st)) || JSON.stringify(rest);
        lastState = st;
        const changed = key !== last;
        if (changed) { last = key; draw(st); }
        revealFx(st);
        cfg.after && cfg.after(st, changed);
        // redraw by itself when a read-time / pause ends (no server change happens at that moment)
        const q = st.question, s2 = st.me && st.me.self, until = Math.max(q && q.readUntil || 0, s2 && s2.qStart || 0);
        clearTimeout(flip);
        if (until > serverNow()) flip = setTimeout(() => { if (!stopped && lastState === st) { last = ''; draw(st); cfg.after && cfg.after(st, true); } }, until - serverNow() + 60);
      } catch (e) { cfg.onError && cfg.onError(e); }
      finally {
        if (g === gen) {
          busy = false;
          if (!stopped) { if (again) { again = false; run(); } else timer = setTimeout(run, esOk ? Math.max(cfg.interval || 1500, 4000) : (cfg.interval || 1500)); }
        }
      }
    };
    const unsub = subscribe(run);
    const stop = () => { stopped = true; clearTimeout(timer); clearTimeout(flip); unsub(); };
    run();
    return { stop, refresh: () => { gen++; clearTimeout(timer); busy = false; again = false; run(); }, rerender: () => { last = ''; if (lastState) draw(lastState); }, state: () => lastState };
  }
  window.FinalStage = { html, hallBoard, breakdown, adjustments, playerList, mount, subscribe, focusKey, PHASE_LABEL, phaseLabel, num, mmss, PLACE, Sound };
})();
