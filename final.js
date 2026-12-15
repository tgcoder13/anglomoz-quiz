/* ===================== THE GRAND FINAL (live, run by the judges) =====================
   Format (always played in this order):
     1. Normal round   - a board of numbered questions (1 to 30). Finalists take turns, alternating between
                         the halls; the finalist whose turn it is picks a number on their phone and answers it alone.
     2. Team round     - the same kind of board. The halls take turns; each turn goes to the next member of that hall
                         in rotation (so every finalist gets a question), who picks and answers alone. Points go to that player.
     3. Speed round    - ONE finalist at a time, alternating halls (Angola 1, Mozambique 1, Angola 2, ...). The next
                         player starts only when the current one has finished. No choosing, skipping allowed:
                         20 questions in 1 minute 30 seconds each, different questions per player where the pool allows.
     4. Knockout       - no questions: the scores so far are added up and the top 2 finalists of each hall go through.
                         Only the names are shown, not the scores.
     5. Final stage    - the 4 remaining finalists answer 10 questions each. When they finish, the judges press
                         "End quiz" (3 of 4) and then reveal the places from 5th down to 1st, one at a time.
   Rounds 1 to 3 can be switched off (at least one stays), so the Final has 3 to 5 sections.
   - A quizmaster (any admin) runs it from the admin portal. Every logged-in device polls one shared state,
     so everyone sees the same round, board and question at the same moment.
   - 4 judges have their own logins, see everything live, can add or remove points with a written reason,
     and must approve each round (at least 3 of 4) before the next one starts.
   - Questions: 60% the admins' own, 40% generated, never one a finalist already saw in an earlier quiz.
   Everything lives in db.final; judge accounts live in db.judges. */

const crypto = require('crypto');
const FINAL_SUGGESTIONS = require('./final-questions');
const FINAL_SUBJECTS = ['Art', 'Education', 'Science', 'Mathematics', 'General'];
const FINALISTS_MIN = 4, FINALISTS_MAX = 5;
const JUDGES_NEEDED = 4, APPROVALS_NEEDED = 3;
const POOL_MAX = 150, POOL_TARGET_MIN = 100;
const OWN_SHARE = 0.6; // 60% own questions, 40% generated
const READ_MS = 5000;   // Normal and Team rounds: 5 seconds to read the question before the countdown starts
const SPEED_GAP_MS = 6000; // Speed round: "Get ready" countdown before each player's run
const FINAL_GAP_MS = 2000; // Final stage: a short dramatic pause after each locked-in answer before the next question's clock starts
const KEEP_PER_HALL = 2; // knockout: top 2 of each hall go through
const ROUND_ORDER = ['normal', 'team', 'speed', 'knockout', 'final'];
const OPTIONAL = ['normal', 'team', 'speed'];
const ROUND_TYPES = {
  normal: { name: 'Normal round', kind: 'board', desc: 'A board of numbered questions. Finalists take turns, alternating between the halls: the finalist whose turn it is picks a number on their phone and answers that question alone before the timer ends.', defaults: { on: true, board: 30, turns: 3, seconds: 45, points: 1 } },
  team: { name: 'Team round', kind: 'board', desc: 'The same numbered board. The halls take turns, and each turn goes to the next member of that hall, so every finalist gets a question. That finalist picks a number and answers it alone, and the points go to their own score.', defaults: { on: true, board: 30, turns: 5, seconds: 45, points: 2 } },
  speed: { name: 'Speed round', kind: 'self', desc: 'One finalist at a time, alternating between the halls. Questions keep coming on the player\'s phone, one after another. You cannot choose the questions, but you can skip. Answer as many as you can before your time runs out, then the next player starts.', defaults: { on: true, count: 20, total: 90, points: 1 } },
  knockout: { name: 'Knockout', kind: 'calc', desc: 'No questions. All the scores so far are added up and the top 2 finalists from each hall go through to the final stage. Only the names are shown, not the scores.', defaults: { on: true, keep: KEEP_PER_HALL } },
  final: { name: 'Final stage', kind: 'self', desc: 'The tie-breaker. The 4 remaining finalists each answer the same set of questions on their phones. When everyone has finished, the judges end the quiz and reveal the places from 5th down to 1st.', defaults: { on: true, count: 10, seconds: 45, points: 1 } },
};
const r1 = n => Math.round(n * 10) / 10;
const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const normQ = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const qCount = (k, cfg) => (ROUND_TYPES[k].kind === 'board' ? cfg.board : ROUND_TYPES[k].kind === 'self' ? cfg.count : 0);

function defaultRounds() {
  const out = {};
  for (const k of ROUND_ORDER) out[k] = { ...ROUND_TYPES[k].defaults };
  return out;
}
function blankFinal() {
  return {
    version: 4, title: 'AngloMoz Grand Final', status: 'setup', settings: { rounds: defaultRounds() },
    nominees: {}, ready: {}, pool: [], players: [], rounds: [], run: null, adjustments: [], log: [],
    startedAt: null, endedAt: null, announcedAt: null, result: null, confirm: {}, timer45: true,
  };
}
// Bring any older Final up to the current format. Nominees, the title and the question pool are kept.
function migrateFinal(d) {
  let changed = false;
  if (!Array.isArray(d.judges)) { d.judges = []; changed = true; }
  if (!d.final || typeof d.final !== 'object') { d.final = blankFinal(); return true; }
  const f = d.final;
  if (f.version !== 4) {
    const keep = { title: f.title || 'AngloMoz Grand Final', nominees: f.nominees || {}, pool: Array.isArray(f.pool) ? f.pool : [] };
    if (!f.version && Array.isArray(f.attempts) && f.attempts.length) d.finalLegacyV22 = { questions: f.questions, attempts: f.attempts, startedAt: f.startedAt, endedAt: f.endedAt };
    d.final = Object.assign(blankFinal(), keep);
    changed = true;
  }
  const b = blankFinal();
  for (const [k, v] of Object.entries(b)) if (d.final[k] === undefined) { d.final[k] = v; changed = true; }
  if (!d.final.settings || !d.final.settings.rounds) { d.final.settings = { rounds: defaultRounds() }; changed = true; }
  for (const k of ROUND_ORDER) {
    const cur = d.final.settings.rounds[k] || {}, def = ROUND_TYPES[k].defaults, next = {};
    for (const key of Object.keys(def)) next[key] = cur[key] === undefined ? def[key] : cur[key];
    if (k === 'knockout' || k === 'final') next.on = true;
    if (JSON.stringify(next) !== JSON.stringify(cur)) { d.final.settings.rounds[k] = next; changed = true; }
  }
  for (const k of Object.keys(d.final.settings.rounds)) if (!ROUND_TYPES[k]) { delete d.final.settings.rounds[k]; changed = true; }
  if (d.final.status === 'setup' && !d.final.timer45) {
    for (const k of ['normal', 'final']) if (d.final.settings.rounds[k] && d.final.settings.rounds[k].seconds === 30) d.final.settings.rounds[k].seconds = 45;
    d.final.timer45 = true; changed = true;
  }
  if (!d.final.confirm) { d.final.confirm = {}; changed = true; }
  for (const q of d.final.pool) if (!q.source) { q.source = q.sourceId ? 'generated' : 'own'; changed = true; }
  return changed;
}

function mountFinal(ctx) {
  const { app, getDb, saveDb: rawSave, auth, superOnly, clean, uid, shuffle, hashPassword, verifyPassword, signToken, HALLS, occMap, hallRanking, bankVisible, attemptQuestionIds } = ctx;
  const F = () => getDb().final;
  /* ---------- live push: every device is told the moment the Final changes (no refreshing needed) ---------- */
  const streams = new Set();
  let lastSig = '', sigTimer = null;
  function signature() {
    const D = getDb(); if (!D || !D.final) return '';
    const f = D.final, L = f.log[f.log.length - 1];
    return JSON.stringify([f.status, f.run && f.run.seq, f.run && f.run.phase, f.log.length, L && L.at, f.adjustments.length, f.ready, f.nominees, f.title, f.settings, f.pool.length,
      f.announcedAt, f.confirm, f.display, (f.shown || []).length, !!D.finalTest, D.judges.map(j => j.id + (j.loggedInAt ? '+' : ''))]);
  }
  function pushNow() {
    sigTimer = null;
    const sig = signature(); if (sig === lastSig) return;
    lastSig = sig;
    const msg = `data: ${Date.now()}\n\n`;
    for (const r of streams) { try { r.write(msg); } catch { streams.delete(r); } }
  }
  const notify = () => { if (!sigTimer) sigTimer = setTimeout(pushNow, 60); };
  const saveDb = () => { rawSave(); notify(); };
  app.get('/api/final/stream', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders && res.flushHeaders();
    res.write('retry: 2000\n\n');
    streams.add(res);
    req.on('close', () => streams.delete(res));
  });
  setInterval(() => { try { const D = getDb(); if (D && D.final && D.final.status === 'live') sweep(); } catch (e) { console.error('final sweep', e.message); } }, 400).unref();
  setInterval(() => { for (const r of streams) { try { r.write(': ping\n\n'); } catch { streams.delete(r); } } }, 20000).unref();
  const db = () => getDb();
  const enabledKeys = (s = F().settings) => ROUND_ORDER.filter(k => !OPTIONAL.includes(k) || (s.rounds[k] && s.rounds[k].on));
  const finalistIds = () => HALLS.flatMap(h => (F().nominees[h] && F().nominees[h].ids) || []);
  const isFinalist = o => !!o && ((F().nominees[o.hall] && F().nominees[o.hall].ids) || []).includes(o.id);
  const isPlayer = id => F().players.some(p => p.id === id);
  const playerOf = id => F().players.find(p => p.id === id);
  const nameOf = id => (playerOf(id) || {}).name || '?';
  const log = (who, text) => { const f = F(); f.log.push({ at: new Date().toISOString(), who, text }); if (f.log.length > 800) f.log = f.log.slice(-800); };
  const curRound = () => { const f = F(); return f.run ? f.rounds[f.run.r] : null; };
  const roundIndex = key => F().rounds.findIndex(x => x.key === key);
  // Test mode: 1 judge approval is enough; the real Final needs 3 of the 4 judges
  const approvalsNeeded = () => (db().finalTest ? 1 : APPROVALS_NEEDED);
  const fail = (msg, code = 409) => { const e = new Error(msg); e.code = code; throw e; };

  // Test mode: the real finalists, question pool and judges are saved away and come back exactly when the test ends,
  // so changes to them during the test are blocked (they would be lost).
  app.use((req, res, next) => {
    if (!db() || !db().finalTest || req.method === 'GET') return next();
    if (/^\/api\/admin\/final\/(questions|nominees|judges)/.test(req.path)) return res.status(409).json({ error: 'Test mode is on. Finalists, questions and judges cannot be changed until Twingod ends the test (the real ones come back then).' });
    next();
  });

  /* ---------- judge passwords: kept encrypted so that only the super admin can read them ---------- */
  const pwKey = () => crypto.createHash('sha256').update('judge-pw|' + db().secret).digest();
  function encPw(pw) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', pwKey(), iv);
    const enc = Buffer.concat([c.update(String(pw), 'utf8'), c.final()]);
    return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
  }
  function decPw(s) {
    try { const [iv, tag, enc] = String(s).split('.').map(x => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', pwKey(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(enc), d.final()]).toString('utf8'); }
    catch { return null; }
  }

  /* ---------- question pool helpers ---------- */
  // Question texts any finalist already saw in the selection-stage quizzes (never used again in the Final)
  function seenTexts() {
    const D = db(), ids = new Set(F().status === 'setup' ? finalistIds() : F().players.map(p => p.id)), out = new Set();
    const qz = new Map(D.quizzes.map(q => [q.id, q]));
    for (const a of D.attempts) {
      if (!ids.has(a.occupantId)) continue;
      const quiz = qz.get(a.quizId); if (!quiz) continue;
      const byId = new Map(quiz.questions.map(q => [q.id, q]));
      for (const id of attemptQuestionIds(a, quiz)) { const q = byId.get(id); if (q) out.add(normQ(q.text)); }
    }
    return out;
  }
  function needed(s = F().settings) {
    const total = enabledKeys(s).reduce((n, k) => n + qCount(k, s.rounds[k]), 0);
    const own = Math.round(total * OWN_SHARE);
    return { total, own, generated: total - own };
  }
  function poolStats() {
    const f = F(), seen = seenTexts();
    const st = { count: f.pool.length, own: 0, generated: 0, seen: 0, ownUsable: 0, generatedUsable: 0, bySubject: {} };
    for (const q of f.pool) {
      st[q.source === 'generated' ? 'generated' : 'own']++;
      st.bySubject[q.subject] = (st.bySubject[q.subject] || 0) + 1;
      if (seen.has(normQ(q.text))) st.seen++;
      else st[q.source === 'generated' ? 'generatedUsable' : 'ownUsable']++;
    }
    return st;
  }
  // Even mix of subjects, random inside each subject
  function drawBalanced(list, n) {
    const groups = {};
    for (const q of shuffle(list)) (groups[q.subject] || (groups[q.subject] = [])).push(q);
    const order = shuffle(Object.keys(groups)), out = [];
    while (out.length < n && order.some(s => groups[s].length)) for (const s of order) if (out.length < n && groups[s].length) out.push(groups[s].shift());
    return out;
  }

  /* ---------- readiness ---------- */
  function checks() {
    const f = F(), out = [], s = f.settings, keys = enabledKeys(s), need = needed(s), ps = poolStats(), nf = finalistIds().length;
    const T = db().finalTest;
    for (const h of HALLS) { const n = (f.nominees[h] && f.nominees[h].ids.length) || 0; out.push(T ? { ok: n >= 1, text: `${h} Hall: ${n} test finalist${n === 1 ? '' : 's'}` } : { ok: n >= FINALISTS_MIN && n <= FINALISTS_MAX, text: `${h} Hall has nominated ${n ? n + ' finalist' + (n > 1 ? 's' : '') : 'no finalists yet'} (needs ${FINALISTS_MIN} or ${FINALISTS_MAX})` }); }
    out.push({ ok: keys.filter(k => OPTIONAL.includes(k)).length >= 1, text: `${keys.length} sections: ${keys.map(k => ROUND_TYPES[k].name).join(', ')}` });
    if (s.rounds.normal.on) { const n = nf * s.rounds.normal.turns; out.push({ ok: n <= s.rounds.normal.board, text: `Normal round: ${nf} finalists x ${s.rounds.normal.turns} turns = ${n} picks on a board of ${s.rounds.normal.board}` }); }
    if (s.rounds.team.on) {
      const fp = finalistIds().map(id => ({ hall: (occMap().get(id) || {}).hall })), tt = teamTurns(s.rounds.team, fp), n = 2 * tt;
      out.push({ ok: n <= s.rounds.team.board, text: `Team round: 2 halls x ${tt} turns = ${n} picks on a board of ${s.rounds.team.board}${tt > s.rounds.team.turns ? ` (raised from ${s.rounds.team.turns} so every finalist gets a question)` : ''}` });
    }
    if (s.rounds.speed.on) out.push({ ok: true, text: `Speed round: ${nf} finalists one at a time, ${mmss(s.rounds.speed.total)} each (about ${Math.ceil(nf * (s.rounds.speed.total + SPEED_GAP_MS / 1000) / 60)} minutes in total)` });
    const nj = db().judges.length;
    if (T) { const inn = db().judges.filter(j => j.test && j.loggedInAt).length; out.push({ ok: inn >= 1, text: inn ? `${inn} test judge${inn === 1 ? ' has' : 's have'} logged in (at least 1 needed)` : 'No test judge has logged in yet (at least 1 needed)' }); }
    else out.push({ ok: nj === JUDGES_NEEDED, text: `${nj} of ${JUDGES_NEEDED} judges registered` });
    out.push({ ok: ps.ownUsable >= need.own, text: `Own (uploaded) questions: ${ps.ownUsable} usable, ${need.own} needed (60% of ${need.total})` });
    out.push({ ok: ps.generatedUsable >= need.generated, text: `Generated questions: ${ps.generatedUsable} usable, ${need.generated} needed (40% of ${need.total})` });
    for (const h of HALLS) out.push({ ok: !!f.ready[h], text: f.ready[h] ? `${h} admin is ready (${f.ready[h].by})` : `${h} admin has not clicked "We're ready" yet` });
    return out;
  }

  /* ---------- who plays what ---------- */
  // Board rounds: who answers (and who may pick) on turn t
  function answerersOf(R, t) {
    const T = R.turns && R.turns[t]; if (!T) return [];
    if (T.playerId) return [T.playerId];
    return F().players.filter(p => p.hall === T.hall).map(p => p.id); // (old team-round data from before 2.8)
  }
  const boardQuestion = (R, t) => (R && R.kind === 'board' && t >= 0 && R.turnQ[t] !== undefined ? R.questions[R.turnQ[t]] : null);
  function buildTurns(k, cfg, players) {
    const A = players.filter(p => p.hall === HALLS[0]), M = players.filter(p => p.hall === HALLS[1]), out = [];
    if (k === 'normal') {
      for (let t = 0; t < cfg.turns; t++) for (let i = 0; i < Math.max(A.length, M.length); i++) {
        if (A[i]) out.push({ hall: A[i].hall, playerId: A[i].id });
        if (M[i]) out.push({ hall: M[i].hall, playerId: M[i].id });
      }
    } else {
      // Team round: halls alternate; each hall's turns rotate through its members, so everyone gets at least one question
      const n = teamTurns(cfg, players);
      for (let t = 0; t < n; t++) {
        if (A.length) out.push({ hall: HALLS[0], playerId: A[t % A.length].id });
        if (M.length) out.push({ hall: HALLS[1], playerId: M[t % M.length].id });
      }
    }
    return out;
  }
  // Turns per hall in the team round: at least one for every member of the bigger hall
  function teamTurns(cfg, players) {
    const big = Math.max(0, ...HALLS.map(h => players.filter(p => p.hall === h).length));
    return Math.max(cfg.turns, big);
  }
  // Speed round order: Angola 1, Mozambique 1, Angola 2, Mozambique 2, ...
  function speedQueue(ids) {
    const ps = ids.map(playerOf).filter(Boolean), A = ps.filter(p => p.hall === HALLS[0]), M = ps.filter(p => p.hall === HALLS[1]), out = [];
    for (let i = 0; i < Math.max(A.length, M.length); i++) { if (A[i]) out.push(A[i].id); if (M[i]) out.push(M[i].id); }
    return out;
  }
  // Self-paced rounds (speed, final stage): each finalist moves through the questions on their own phone
  function selfStart(R, now) {
    R.order = {}; R.prog = {}; R.startedAt = now;
    if (R.key === 'speed') {
      // One player at a time. Each player gets R.count questions, spreading them so players share as few as possible.
      R.queue = speedQueue(R.players); R.cur = 0;
      const per = Math.min(R.count || R.questions.length, R.questions.length), used = R.questions.map(() => 0);
      for (const pid of R.queue) {
        const pick = shuffle(R.questions.map((_, i) => i)).sort((a, b) => used[a] - used[b]).slice(0, per);
        pick.forEach(i => used[i]++);
        R.order[pid] = shuffle(pick);
        R.prog[pid] = { i: 0, qStart: null, done: false, finishedAt: null, skips: 0, startsAt: null, endsAt: null, live: false };
      }
      speedBegin(R, 0, now + SPEED_GAP_MS);
      return;
    }
    for (const pid of R.players) { R.order[pid] = shuffle(R.questions.map((_, i) => i)); R.prog[pid] = { i: 0, qStart: now, done: false, finishedAt: null, skips: 0 }; }
  }
  function speedBegin(R, k, at) {
    R.cur = k;
    const pid = R.queue[k]; if (!pid) { R.endsAt = null; F().run.endsAt = null; return; }
    const P = R.prog[pid];
    Object.assign(P, { startsAt: at, qStart: at, endsAt: at + R.total * 1000, live: false });
    R.endsAt = P.endsAt; F().run.endsAt = P.endsAt;
  }
  const speedPlayer = R => (R.key === 'speed' && R.queue ? R.queue[R.cur] || null : null);
  // Move the speed round on: start the current player's clock, end it on time, then hand over to the next player
  function speedStep(R, now) {
    if (R.key !== 'speed' || !R.queue) return false;
    const pid = speedPlayer(R); if (!pid) return false;
    const P = R.prog[pid]; let ch = false;
    if (!P.live && now >= P.startsAt) { P.live = true; ch = true; }
    if (!P.done && now > P.endsAt + 1500) { P.done = true; P.finishedAt = P.endsAt; ch = true; }
    if (P.done) { speedBegin(R, R.cur + 1, now + SPEED_GAP_MS); if (speedPlayer(R)) log('System', `Speed round: ${nameOf(pid)} finished. ${nameOf(speedPlayer(R))} is next.`); ch = true; }
    return ch;
  }
  // Can this player answer right now? (speed: only the current player, after "Get ready")
  function selfTurnError(R, pid, now) {
    if (R.key !== 'speed' || !R.queue) return null;
    if (speedPlayer(R) !== pid) return R.prog[pid] && R.prog[pid].done ? 'You have finished this round.' : 'It is not your turn yet. Wait for the player before you to finish.';
    const P = R.prog[pid];
    if (now < P.startsAt - 300) return 'Get ready. Your time starts in a moment.';
    if (now > P.endsAt + 1000) return 'Time is up.';
    return null;
  }
  const selfCur = (R, pid) => { const P = R.prog && R.prog[pid]; return !P || P.done ? null : R.questions[R.order[pid][P.i]]; };
  function selfAdvance(R, pid, rec, at) {
    const q = selfCur(R, pid); if (!q) return;
    (R.answers[q.id] || (R.answers[q.id] = {}))[pid] = rec;
    const P = R.prog[pid]; P.i++; P.qStart = at + (R.key === 'final' ? FINAL_GAP_MS : 0);
    if (rec.skipped) P.skips++;
    if (P.i >= (R.order[pid] || R.questions).length) { P.done = true; P.finishedAt = at; }
  }
  function selfFinishIfDone(R) {
    const f = F();
    if (R.key === 'speed') speedStep(R, Date.now());
    if (f.run.phase === 'running' && R.players.every(pid => R.prog[pid].done)) { f.run.phase = 'locked'; f.run.seq++; log('System', `${R.name}: every finalist has finished.`); return true; }
    return false;
  }

  /* ---------- scoring ---------- */
  // Which answers count: board turns once revealed; self-paced rounds once revealed (or always, for judges/admins)
  function counted(R, all) {
    if (R.kind === 'board') return (R.revealed || []).map(t => ({ q: R.questions[R.turnQ[t]], who: answerersOf(R, t) })).filter(x => x.q);
    if (R.kind === 'self' && R.players && (R.revealed || all)) return R.questions.map(q => ({ q, who: R.players }));
    return [];
  }
  function scores(all) {
    const f = F(), players = f.players, adj = f.adjustments;
    const per = Object.fromEntries(players.map(p => [p.id, { id: p.id, name: p.name, hall: p.hall, rounds: [], individual: 0, normal: 0, team: 0, speed: 0, ms: 0, finalPts: 0, finalCorrect: 0, finalMs: 0 }]));
    const halls = Object.fromEntries(HALLS.map(h => [h, { hall: h, total: 0, rounds: [] }]));
    f.rounds.forEach((R, i) => {
      const rp = Object.fromEntries(players.map(p => [p.id, { pts: 0, correct: 0, answered: 0, ms: 0 }]));
      for (const { q, who } of counted(R, all)) {
        const ans = R.answers[q.id] || {};
        for (const pid of who) {
          const a = ans[pid], x = rp[pid]; if (!x) continue;
          if (a && a.o !== null && a.o !== undefined) x.answered++;
          if (a && a.o === q.answer) { x.correct++; x.pts = r1(x.pts + R.points); x.ms += a.ms || 0; }
        }
      }
      for (const a of adj) if (a.round === i && a.target === 'player' && rp[a.playerId]) rp[a.playerId].pts = r1(rp[a.playerId].pts + a.points);
      for (const p of players) {
        const P = per[p.id], x = rp[p.id];
        P.rounds.push(x);
        if (OPTIONAL.includes(R.key)) { P.individual = r1(P.individual + x.pts); P[R.key] = r1(P[R.key] + x.pts); P.ms += x.ms; }
        if (R.key === 'final') { P.finalPts = r1(P.finalPts + x.pts); P.finalCorrect += x.correct; P.finalMs += x.ms; }
      }
      for (const h of HALLS) {
        const hp = players.filter(p => p.hall === h);
        let s = OPTIONAL.includes(R.key) && hp.length ? hp.reduce((t, p) => t + rp[p.id].pts, 0) / hp.length : 0;
        s = r1(s + adj.filter(a => a.round === i && a.target === 'hall' && a.hall === h).reduce((t, a) => t + a.points, 0));
        halls[h].rounds.push(s); halls[h].total = r1(halls[h].total + s);
      }
    });
    const ranked = Object.values(per).sort(cmpInd);
    let rank = 0, prev = null;
    ranked.forEach((p, i) => { if (p.individual !== prev) rank = i + 1; p.rank = rank; prev = p.individual; });
    return { per, players: ranked, halls: HALLS.map(h => halls[h]) };
  }
  // Ties: total, then speed round, then normal round, then faster correct answers
  const cmpInd = (a, b) => b.individual - a.individual || b.speed - a.speed || b.normal - a.normal || a.ms - b.ms || a.name.localeCompare(b.name);
  function knockoutCalc() {
    const K = F().rounds[roundIndex('knockout')];
    if (K && K.frozen) return { advance: K.advance, out: K.out };
    const sc = scores(true), advance = [], out = [];
    for (const h of HALLS) { const hp = Object.values(sc.per).filter(p => p.hall === h).sort(cmpInd); advance.push(...hp.slice(0, KEEP_PER_HALL).map(p => p.id)); out.push(...hp.slice(KEEP_PER_HALL).map(p => p.id)); }
    return { advance, out };
  }
  // The places revealed at the end: 1st to 4th from the final stage, 5th = best knocked-out finalist
  function placesCalc() {
    const f = F(), sc = scores(true), fin = f.rounds[roundIndex('final')], ko = knockoutCalc();
    const four = (fin.players || []).map(id => sc.per[id]).filter(Boolean)
      .sort((a, b) => b.finalPts - a.finalPts || b.individual - a.individual || a.finalMs - b.finalMs || a.name.localeCompare(b.name));
    const rest = ko.out.map(id => sc.per[id]).filter(Boolean).sort(cmpInd);
    const places = four.map((p, i) => ({ place: i + 1, id: p.id, name: p.name, hall: p.hall, stage: 'final', score: p.finalPts, correct: p.finalCorrect, of: fin.questions.length, before: p.individual }));
    if (rest[0]) places.push({ place: places.length + 1, id: rest[0].id, name: rest[0].name, hall: rest[0].hall, stage: 'knockout', score: rest[0].individual });
    return { places, halls: sc.halls.map(h => ({ hall: h.hall, total: h.total })) };
  }

  /* ---------- the shared live state that every device polls ---------- */
  const planItem = (k, cfg) => ({ key: k, name: ROUND_TYPES[k].name, kind: ROUND_TYPES[k].kind, desc: ROUND_TYPES[k].desc, ...cfg, count: qCount(k, cfg) });
  // viewer: { role: 'public'|'occupant'|'judge'|'admin', id }
  function state(viewer) {
    const f = F(), priv = viewer.role === 'judge' || viewer.role === 'admin', run = f.run, now = Date.now();
    const occ = occMap();
    const out = {
      version: 4, title: f.title, status: f.status, serverNow: now, test: !!db().finalTest, gapMs: FINAL_GAP_MS,
      confirm: Object.fromEntries(HALLS.map(h => [h, f.confirm && f.confirm[h] ? { by: f.confirm[h].by, at: f.confirm[h].at } : null])), official: f.status === 'ended' && HALLS.every(h => f.confirm && f.confirm[h]),
      approvalsNeeded: approvalsNeeded(), judgesNeeded: JUDGES_NEEDED, keepPerHall: KEEP_PER_HALL, display: displayOut(priv),
      judges: db().judges.map(j => ({ id: priv ? j.id : undefined, name: j.name })),
      plan: enabledKeys().map(k => planItem(k, f.settings.rounds[k])),
    };
    if (f.status === 'setup') {
      out.finalists = {};
      for (const h of HALLS) { const n = f.nominees[h]; out.finalists[h] = n && n.ids.length ? n.ids.map(id => { const o = occ.get(id); return { name: o ? o.fullName : 'Removed occupant', me: viewer.role === 'occupant' && id === viewer.id }; }) : null; }
      return out;
    }
    const koIdx = roundIndex('knockout'), R = curRound(), meId = viewer.role === 'occupant' ? viewer.id : null;
    const hide = !priv && f.status === 'live'; // students and the big screen see no scores until the places are revealed
    out.hideScores = hide;
    const sc = scores(priv), byId = sc.per;
    out.run = { r: run.r, phase: run.phase, t: run.t, seq: run.seq, endsAt: run.endsAt || null, openedAt: run.openedAt || null, revealed: run.revealed || 0, revealAt: run.revealAt || null };
    out.rounds = f.rounds.map(x => ({ key: x.key, name: x.name, kind: x.kind, desc: ROUND_TYPES[x.key].desc, status: x.status, count: x.key === 'speed' && x.count ? x.count : x.questions.length, seconds: x.seconds || null, total: x.total || null, points: x.points || 0,
      board: x.board || null, turns: x.turns ? x.turns.length : null, approvals: Object.keys(x.approvals || {}).length, approvedBy: Object.values(x.approvals || {}).map(a => a.name) }));
    if (R) out.round = { key: R.key, name: R.name, kind: R.kind, desc: ROUND_TYPES[R.key].desc, index: run.r, status: R.status, points: R.points || 0, seconds: R.seconds || null, total: R.total || null, count: R.key === 'speed' && R.count ? R.count : R.questions.length, board: R.board || null };

    // board rounds
    let who = [], Q = null, ans = {};
    const showPh = ['shown', 'open', 'locked', 'reveal'];
    if (R && R.kind === 'board') {
      Q = boardQuestion(R, run.t); who = run.t >= 0 ? answerersOf(R, run.t) : [];
      ans = Q ? R.answers[Q.id] || {} : {};
      const turnInfo = t => { const T = R.turns[t]; return T ? { t, hall: T.hall, name: T.playerId ? nameOf(T.playerId) : null, me: !!meId && (T.playerId ? T.playerId === meId : (playerOf(meId) || {}).hall === T.hall), n: R.turnQ[t] !== undefined ? R.turnQ[t] + 1 : null } : null; };
      const picks = {};
      for (const [n, p] of Object.entries(R.picks)) {
        const done = (R.revealed || []).includes(p.t), q = R.questions[+n - 1], a = R.answers[q.id] || {}, ids = answerersOf(R, p.t);
        const right = done ? ids.filter(id => a[id] && a[id].o === q.answer).length : null;
        picks[n] = { t: p.t, hall: R.turns[p.t].hall, name: R.turns[p.t].playerId ? nameOf(R.turns[p.t].playerId) : R.turns[p.t].hall + ' Hall', by: p.byName, done, right, of: ids.length };
      }
      out.board = { size: R.board, turn: run.t, turns: R.turns.length, picks, current: run.t >= 0 ? turnInfo(run.t) : null, next: turnInfo(run.t + 1),
        upcoming: priv ? R.turns.slice(run.t + 1, run.t + 7).map((_, i) => turnInfo(run.t + 1 + i)) : undefined };
      if (Q && showPh.includes(run.phase)) {
        const reveal = run.phase === 'reveal';
        const hid = !priv && run.phase === 'shown'; // the question stays hidden until a judge starts the timer
        out.question = { id: Q.id, num: R.turnQ[run.t] + 1, text: hid ? '' : Q.text, options: hid ? [] : Q.options, subject: Q.subject, hidden: hid, readUntil: run.phase === 'open' ? run.readUntil || null : null,
          answer: reveal || priv ? Q.answer : null, explanation: reveal || priv ? (Q.explanation || '') : '', source: priv ? Q.source : undefined };
        out.answeredCount = who.filter(id => ans[id]).length; out.eligibleCount = who.length;
      }
    }
    // speed round: one player at a time
    if (R && R.key === 'speed' && R.queue && run.phase !== 'intro') {
      const cp = speedPlayer(R), CP = cp ? R.prog[cp] : null;
      out.speed = { total: R.total, per: R.count, gapMs: SPEED_GAP_MS, cur: cp ? R.cur : null,
        queue: R.queue.map((id, k) => { const P = R.prog[id]; return { name: nameOf(id), hall: (playerOf(id) || {}).hall, me: id === meId, pos: k + 1, done: !!P.done, playing: id === cp, i: P.i, count: (R.order[id] || []).length, skips: P.skips, correct: priv ? (byId[id].rounds[run.r] || {}).correct : undefined }; }),
        startsAt: CP ? CP.startsAt : null, endsAt: CP ? CP.endsAt : null, live: CP ? !!CP.live : false };
      if (priv && CP && CP.live && !CP.done) { const q = selfCur(R, cp); if (q) out.speed.q = { text: q.text, options: q.options, answer: q.answer, subject: q.subject, n: CP.i + 1 }; }
    }
    // knockout (names only for the public)
    if (koIdx >= 0 && f.rounds[koIdx].status !== 'pending') {
      const K = f.rounds[koIdx], shown = priv || !!K.revealedAt || K.status === 'done';
      if (shown) { const ko = knockoutCalc(); out.knockout = { revealed: !!K.revealedAt || K.status === 'done', frozen: !!K.frozen, advance: ko.advance.map(id => ({ name: nameOf(id), hall: (playerOf(id) || {}).hall, me: id === meId, id: priv ? id : undefined, individual: priv ? byId[id].individual : undefined })), out: ko.out.map(id => ({ name: nameOf(id), hall: (playerOf(id) || {}).hall, me: id === meId, individual: priv ? byId[id].individual : undefined })) }; }
    }
    const koOut = out.knockout && out.knockout.revealed ? new Set(knockoutCalc().out) : new Set();
    // players
    out.players = f.players.map(p => {
      const s = byId[p.id];
      const row = { name: p.name, hall: p.hall, me: p.id === meId, out: koOut.has(p.id) };
      if (!hide) { row.individual = s.individual; row.rank = s.rank; }
      if (priv) { row.id = p.id; row.leaves = p.leaves || 0; row.finalPts = s.finalPts; }
      if (R && R.kind === 'board') {
        row.playing = who.includes(p.id);
        if (row.playing && Q && showPh.includes(run.phase)) {
          const a = ans[p.id]; row.answered = !!a;
          if (a && (priv || run.phase === 'reveal' || row.me)) { row.choice = a.o; row.ms = a.ms; row.left = !!a.left; }
          if (run.phase === 'reveal') row.result = a && a.o === Q.answer ? 'right' : a && a.o !== null ? 'wrong' : 'none';
        }
      } else if (R && R.kind === 'self') {
        row.playing = (R.players || []).includes(p.id);
        const P = R.prog && R.prog[p.id];
        if (row.playing && P) {
          row.progress = { i: P.i, count: (R.order[p.id] || R.questions).length, done: P.done, skips: P.skips };
          if (R.queue) { const k = R.queue.indexOf(p.id); row.progress.pos = k + 1; row.progress.turn = P.done ? 'done' : k === R.cur ? (P.live ? 'playing' : 'ready') : 'waiting'; }
          const showPts = priv; // students see no scores until the final reveal
          if (showPts) { const x = s.rounds[run.r] || { correct: 0, pts: 0 }; row.roundCorrect = x.correct; row.roundPts = x.pts; }
        }
      }
      return row;
    });
    out.halls = hide ? null : sc.halls.map(h => ({ hall: h.hall, total: h.total, rounds: h.rounds }));
    out.adjustments = f.adjustments.map(a => ({ id: a.id, round: a.round, roundName: f.rounds[a.round] ? f.rounds[a.round].name : '', target: a.target, name: a.target === 'player' ? nameOf(a.playerId) : a.hall + ' Hall', hall: a.target === 'player' ? (playerOf(a.playerId) || {}).hall || '' : a.hall,
        points: hide ? undefined : a.points, sign: a.points > 0 ? 1 : -1, reason: a.reason, by: a.byName, at: a.at }));
    // final stage: end-quiz approvals, then the ceremony (places revealed from the bottom)
    const fi = roundIndex('final');
    if (fi >= 0) { const FR = f.rounds[fi]; out.endQuiz = { approvals: Object.keys(FR.endApprovals || {}).length, by: Object.values(FR.endApprovals || {}).map(a => a.name) }; }
    if (f.result) {
      const P = f.result.places, k = f.status === 'ended' ? P.length : (run.revealed || 0);
      out.ceremony = { total: P.length, revealed: k, revealAt: run.revealAt || null,
        places: P.map(p => (priv || p.place > P.length - k ? { ...p, id: priv ? p.id : undefined, me: p.id === meId } : { place: p.place, hidden: true })) };
      if (f.status === 'ended') { out.champion = f.result.champion; out.announcedAt = f.announcedAt; out.halls = f.result.halls.map((h, i) => ({ ...h, rounds: sc.halls[i] ? sc.halls[i].rounds : [] })); }
    }
    if (priv) { out.log = f.log.slice(-100).reverse(); }
    if (viewer.role === 'judge') {
      out.myApprovals = { round: !!(R && R.approvals && R.approvals[viewer.id]), endQuiz: fi >= 0 && !!(f.rounds[fi].endApprovals || {})[viewer.id] };
    }
    if (viewer.role === 'occupant') {
      const me = playerOf(meId), m = { player: !!me, playing: false, canPick: false, canAnswer: false, answer: null, out: koOut.has(meId) };
      if (me && R && R.kind === 'board') {
        m.playing = who.includes(meId);
        m.canPick = run.phase === 'pick' && m.playing;
        m.canAnswer = run.phase === 'open' && m.playing && !ans[meId];
        if (Q && ans[meId] && showPh.includes(run.phase)) m.answer = { o: ans[meId].o, left: !!ans[meId].left };
      }
      if (me && R && R.kind === 'self' && (R.players || []).includes(meId)) {
        m.playing = true;
        const P = R.prog && R.prog[meId];
        if (P && run.phase === 'running' && R.queue) {
          // speed round: waiting for my turn, getting ready, playing, or done
          const k = R.queue.indexOf(meId), cur = R.cur, mine = k === cur && !P.done;
          const q = mine && P.live ? selfCur(R, meId) : null;
          m.self = { i: P.i, count: (R.order[meId] || []).length, done: P.done, canSkip: true, skips: P.skips, speed: true,
            turn: P.done ? 'done' : mine ? (P.live ? 'playing' : 'ready') : 'waiting', ahead: Math.max(0, k - cur), pos: k + 1, of: R.queue.length,
            startsAt: mine ? P.startsAt : null, endsAt: mine ? P.endsAt : null,
            q: q ? { id: q.id, text: q.text, options: q.options, subject: q.subject, n: P.i + 1 } : null };
        } else if (P && run.phase === 'running') {
          const q = selfCur(R, meId);
          m.self = { i: P.i, count: R.questions.length, done: P.done, canSkip: R.key === 'speed', skips: P.skips,
            q: q ? { id: q.id, text: q.text, options: q.options, subject: q.subject, n: P.i + 1 } : null,
            qStart: R.key === 'final' ? P.qStart : null, qEndsAt: R.key === 'final' && q ? P.qStart + R.seconds * 1000 : null, endsAt: R.key === 'speed' ? R.endsAt : null };
        } else if (P) m.self = { i: P.i, count: R.questions.length, done: true };
      }
      out.me = m;
    }
    return out;
  }

  /* ---------- auto-advance on the clock ---------- */
  function sweep() {
    const D = getDb(); if (!D || !D.final || D.final.status !== 'live' || !D.final.run) return;
    const f = D.final, run = f.run, R = f.rounds[run.r], now = Date.now();
    let changed = false;
    if (R && R.kind === 'board' && run.phase === 'open' && now > run.endsAt + 1500) { run.phase = 'locked'; run.seq++; changed = true; }
    if (R && R.kind === 'self' && run.phase === 'running') {
      if (R.key === 'speed' && R.queue) { while (speedStep(R, now)) { changed = true; if (!speedPlayer(R) || !R.prog[speedPlayer(R)].done) break; } }
      else if (R.key === 'speed' && now > R.endsAt + 1500) { // (a speed round started before 2.8: everyone at once)
        for (const pid of R.players) { const P = R.prog[pid]; if (!P.done) { P.done = true; P.finishedAt = R.endsAt; changed = true; } }
      }
      if (R.key === 'final') {
        const ms = R.seconds * 1000;
        for (const pid of R.players) {
          const P = R.prog[pid];
          while (!P.done && now > P.qStart + ms + 1500) { selfAdvance(R, pid, { o: null, timeout: true, ms, at: new Date().toISOString() }, P.qStart + ms + 1500); changed = true; }
        }
      }
      if (changed) run.seq++;
      if (selfFinishIfDone(R)) changed = true;
    }
    if (D.finalTest && botTick()) changed = true;
    if (changed) saveDb();
  }
  function lockIfAllAnswered() {
    const f = F(), R = curRound(), Q = boardQuestion(R, f.run.t);
    if (!R || !Q || f.run.phase !== 'open') return;
    const ans = R.answers[Q.id] || {};
    if (answerersOf(R, f.run.t).every(id => ans[id])) { f.run.phase = 'locked'; f.run.seq++; }
  }

  /* ---------- quizmaster actions ---------- */
  function startFinal(by) {
    const f = F(), s = f.settings, keys = enabledKeys(s), need = needed(s), seen = seenTexts();
    const usable = f.pool.filter(q => !seen.has(normQ(q.text)));
    const own = drawBalanced(usable.filter(q => q.source !== 'generated'), need.own);
    const gen = drawBalanced(usable.filter(q => q.source === 'generated'), need.generated);
    const nOwn = own.length, nGen = gen.length;
    const occ = occMap();
    f.players = finalistIds().map(id => { const o = occ.get(id); return { id, name: o ? o.fullName : 'Removed occupant', hall: o ? o.hall : '-', leaves: 0 }; });
    f.rounds = keys.map(k => {
      const cfg = s.rounds[k], T = ROUND_TYPES[k], n = qCount(k, cfg);
      let qs = own.splice(0, Math.min(own.length, Math.round(n * OWN_SHARE)));
      qs = qs.concat(gen.splice(0, n - qs.length));
      if (qs.length < n) qs = qs.concat(own.splice(0, n - qs.length));
      const R = { key: k, name: T.name, kind: T.kind, ...JSON.parse(JSON.stringify(cfg)), questions: shuffle(qs).map(q => ({ id: q.id, text: q.text, options: q.options.slice(), answer: q.answer, explanation: q.explanation || '', subject: q.subject, source: q.source })),
        answers: {}, status: 'pending', approvals: {} };
      delete R.on;
      if (T.kind === 'board') { R.turns = buildTurns(k, cfg, f.players); R.picks = {}; R.turnQ = {}; R.revealed = []; }
      if (T.kind === 'self') { R.players = null; R.order = {}; R.prog = {}; R.revealed = false; }
      if (k === 'knockout') { R.advance = []; R.out = []; R.frozen = false; R.revealedAt = null; }
      if (k === 'final') R.endApprovals = {};
      return R;
    });
    // Speed round: one player at a time, so give it spare pool questions (if any) to keep players' questions different
    const SR = f.rounds.find(x => x.key === 'speed');
    if (SR) {
      const used = new Set(f.rounds.flatMap(x => x.questions.map(q => q.id)));
      const want = SR.questions.length * Math.max(0, f.players.length - 1);
      const extra = drawBalanced(usable.filter(q => !used.has(q.id)), want);
      SR.questions.push(...extra.map(q => ({ id: q.id, text: q.text, options: q.options.slice(), answer: q.answer, explanation: q.explanation || '', subject: q.subject, source: q.source })));
    }
    Object.assign(f, { status: 'live', startedAt: new Date().toISOString(), endedAt: null, announcedAt: null, result: null, adjustments: [], log: [], confirm: {}, officialAt: null });
    f.run = { r: 0, phase: 'intro', t: -1, seq: 1, openedAt: null, endsAt: null, revealed: 0, revealAt: null };
    enterRound(0);
    log(by, `Started the Final with ${keys.length} sections and ${nOwn + nGen} questions (${nOwn} own, ${nGen} generated).`);
  }
  function enterRound(i) {
    const f = F(), R = f.rounds[i];
    Object.assign(f.run, { r: i, phase: 'intro', t: -1, openedAt: null, endsAt: null });
    R.status = 'playing';
    if (R.key === 'final') R.players = knockoutCalc().advance.slice();
    else if (R.kind === 'self') R.players = f.players.map(p => p.id);
  }
  function doPick(R, n, byName, byId) {
    const f = F(), run = f.run;
    n = parseInt(n, 10);
    if (run.phase !== 'pick') fail('It is not time to pick a number.');
    if (isNaN(n) || n < 1 || n > R.board) fail(`Pick a number from 1 to ${R.board}.`, 400);
    if (R.picks[n]) fail(`Number ${n} has already been picked. Choose another one.`);
    R.picks[n] = { t: run.t, byName, byId, at: new Date().toISOString() };
    R.turnQ[run.t] = n - 1; run.phase = 'shown'; run.openedAt = null; run.endsAt = null;
    const T = R.turns[run.t];
    log(byName, `${R.name}, turn ${run.t + 1}: picked number ${n} for ${T.playerId ? nameOf(T.playerId) : T.hall + ' Hall'}.`);
  }
  function control(action, A, b) {
    const f = F(), run = f.run, by = A.username, R = curRound();
    if (action === 'start') {
      if (f.status !== 'setup') fail('The Final has already started.');
      const c = checks(); if (!c.every(x => x.ok)) fail('The Final is not ready yet: ' + c.filter(x => !x.ok).map(x => x.text).join('; ') + '.', 400);
      return startFinal(by);
    }
    if (f.status !== 'live' || !run) fail('The Final is not running.');
    const approvalsOk = x => Object.keys(x || {}).length >= approvalsNeeded();
    const now = Date.now();
    switch (action) {
      case 'next': { // board rounds: move to the next turn
        if (R.kind !== 'board') fail('This round has no turns.');
        if (!['intro', 'reveal'].includes(run.phase)) fail('Reveal the answer first.');
        if (run.t + 1 >= R.turns.length) fail('That was the last turn of this round. End the round.');
        run.t++; run.phase = 'pick'; run.openedAt = null; run.endsAt = null; run.readUntil = null;
        const T = R.turns[run.t];
        log(by, `${R.name}: turn ${run.t + 1} of ${R.turns.length}, ${T.playerId ? nameOf(T.playerId) : T.hall + ' Hall'} to pick.`); break;
      }
      case 'pick': { // the quizmaster picks for the player (e.g. a phone problem). n = 'random' picks any free number
        if (R.kind !== 'board') fail('This round has no board.');
        let n = b.n;
        if (n === 'random') { const free = Array.from({ length: R.board }, (_, i) => i + 1).filter(x => !R.picks[x]); n = free[Math.floor(Math.random() * free.length)]; }
        doPick(R, n, `${by} (quizmaster)`, null); break;
      }
      case 'open': {
        if (R.kind === 'board') {
          if (run.phase !== 'shown') fail('Wait for a number to be picked first.');
          run.readUntil = now + READ_MS; run.openedAt = run.readUntil; run.endsAt = run.readUntil + R.seconds * 1000; run.phase = 'open';
          log(by, `${R.name}: started the timer for number ${R.turnQ[run.t] + 1} (5 seconds to read, then ${R.seconds} seconds).`); break;
        }
        if (R.kind === 'self') {
          if (run.phase !== 'intro') fail('This round has already started.');
          selfStart(R, now); run.phase = 'running'; run.openedAt = now; run.endsAt = R.key === 'speed' ? R.endsAt : null;
          log(by, R.key === 'speed' ? `Speed round: started. ${R.queue.length} finalists play one at a time, ${nameOf(R.queue[0])} first.` : `${R.name}: started for ${R.players.length} finalists.`); break;
        }
        fail('This round has no questions.');
      }
      case 'lock': {
        if (R.kind === 'board') { if (run.phase !== 'open') fail('The timer is not running.'); run.phase = 'locked'; log(by, `${R.name}: locked answers.`); break; }
        if (R.kind === 'self') {
          if (run.phase !== 'running') fail('This round is not running.');
          for (const pid of R.players) { const P = R.prog[pid]; if (!P.done) { P.done = true; P.finishedAt = now; } }
          if (R.queue) { R.cur = R.queue.length; R.endsAt = null; run.endsAt = null; }
          run.phase = 'locked'; log(by, `${R.name}: finished the round for everyone.`); break;
        }
        fail('Nothing to lock.');
      }
      case 'reveal': {
        if (R.kind === 'board') {
          if (!['open', 'locked'].includes(run.phase)) fail('Start the timer first.');
          run.phase = 'reveal'; if (!R.revealed.includes(run.t)) R.revealed.push(run.t);
          log(by, `${R.name}: revealed the answer to number ${R.turnQ[run.t] + 1}.`); break;
        }
        if (R.key === 'speed') { if (run.phase !== 'locked') fail('Wait for the round to finish.'); run.phase = 'reveal'; R.revealed = true; log(by, 'Speed round: revealed the results.'); break; }
        if (R.key === 'knockout') { if (run.phase !== 'intro') fail('Already revealed.'); run.phase = 'reveal'; R.revealedAt = new Date(now).toISOString(); log(by, `Knockout: revealed who goes through (${knockoutCalc().advance.map(nameOf).join(', ')}).`); break; }
        fail('In the final stage the judges end the quiz and reveal the places.');
      }
      case 'endRound': {
        if (R.key === 'final') fail('The judges end the final stage.');
        if (R.kind === 'board') {
          if (!['intro', 'pick', 'reveal'].includes(run.phase)) fail('Reveal the answer to the current question first.');
          if (run.phase === 'pick' && !b.force) fail('A turn is waiting for a pick.');
          const left = R.turns.length - (run.t + 1);
          if (left > 0 && !b.force) fail(`There are still ${left} turns left in this round.`);
        } else if (R.key === 'speed') {
          if (run.phase !== 'reveal' && !(b.force && run.phase === 'intro')) fail('Reveal the speed round results first.');
          R.revealed = true;
        } else if (R.key === 'knockout' && run.phase !== 'reveal') fail('Reveal who goes through first.');
        R.status = 'done'; run.phase = 'summary'; R.approvals = {};
        log(by, `${R.name} finished. Waiting for the judges to approve it.`); break;
      }
      case 'nextRound': {
        if (run.phase !== 'summary') fail('Finish the current round first.');
        if (!approvalsOk(R.approvals)) fail(`At least ${approvalsNeeded()} of the ${JUDGES_NEEDED} judges must approve ${R.name} first (${Object.keys(R.approvals || {}).length} so far).`);
        if (run.r + 1 >= f.rounds.length) fail('There is no next round.');
        if (R.key === 'knockout') { const ko = knockoutCalc(); R.advance = ko.advance; R.out = ko.out; R.frozen = true; }
        enterRound(run.r + 1); log(by, `Started ${f.rounds[run.r].name}.`); break;
      }
      case 'revealNext': { // super admin fallback if no judge can press it
        if (A.hall !== 'all') fail('Only the judges (or the super admin) reveal the places.', 403);
        revealNext(`${by} (super admin)`, b.next); break;
      }
      default: fail('Unknown action.', 400);
    }
  }
  // Reveal the next place (5th first, 1st last). A short pause is enforced so each reveal can play out on every screen.
  function revealNext(byName, next) {
    const f = F(), run = f.run;
    if (!f.result || run.phase !== 'ceremony') fail('The places can be revealed after the judges end the quiz.');
    const P = f.result.places, k = run.revealed || 0;
    if (k >= P.length) fail('Every place has been revealed.');
    if (next !== undefined && parseInt(next, 10) !== k + 1) fail('That place has just been revealed by another judge.');
    const gap = k === 0 ? 0 : (P.length - k === 1 ? 13000 : P.length - k === 2 ? 11000 : 8000);
    if (run.revealAt && Date.now() - run.revealAt < gap) fail('Wait for the current reveal to finish on the big screen.');
    run.revealed = k + 1; run.revealAt = Date.now();
    const p = P[P.length - k - 1];
    log(byName, `revealed place ${p.place}: ${p.name} (${p.hall}).`);
    if (run.revealed >= P.length) {
      f.status = 'ended'; f.endedAt = f.announcedAt = new Date().toISOString();
      log('System', `${p.name} wins the Final for ${p.hall} Hall.`);
    }
  }

  /* ================= routes ================= */
  app.get('/api/public/final', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(state({ role: 'public' })); });

  /* ---- occupants ---- */
  app.get('/api/occupant/final', auth('occupant'), (req, res) => {
    res.set('Cache-Control', 'no-store');
    const me = req.occupant, f = F();
    res.json({ ...state({ role: 'occupant', id: me.id }), qualified: f.status === 'setup' ? isFinalist(me) : isPlayer(me.id), myHallAnnounced: !!(f.nominees[me.hall] && f.nominees[me.hall].ids.length) });
  });
  // Board rounds: the finalist (normal) or any member of the hall (team) whose turn it is picks a number
  app.post('/api/occupant/final/pick', auth('occupant'), (req, res) => {
    const f = F(), me = req.occupant, run = f.run, R = curRound();
    if (f.status !== 'live' || !R || R.kind !== 'board') return res.status(409).json({ error: 'There is no number to pick right now.' });
    if (run.phase !== 'pick') return res.status(409).json({ error: 'A number has already been picked for this turn.' });
    if (!answerersOf(R, run.t).includes(me.id)) return res.status(403).json({ error: 'It is not your turn to pick.' });
    try { doPick(R, req.body?.n, me.fullName, me.id); } catch (e) { return res.status(e.code || 500).json({ error: e.message }); }
    run.seq++; saveDb(); res.json({ ok: true });
  });
  app.post('/api/occupant/final/answer', auth('occupant'), (req, res) => {
    const f = F(), me = req.occupant, run = f.run, R = curRound(), now = Date.now();
    if (f.status !== 'live' || !run || !R) return res.status(409).json({ error: 'There is no question open right now.' });
    const n = parseInt(req.body?.option, 10);
    if (R.kind === 'board') {
      const Q = boardQuestion(R, run.t);
      if (!Q) return res.status(409).json({ error: 'There is no question open right now.' });
      if (!answerersOf(R, run.t).includes(me.id)) return res.status(403).json({ error: 'This question belongs to another finalist.' });
      if (String(req.body?.questionId) !== Q.id) return res.status(409).json({ error: 'That question has closed. The quizmaster has moved on.' });
      if (run.phase !== 'open' || now > run.endsAt + 1000) return res.status(409).json({ error: run.phase === 'shown' ? 'Wait for the timer to start.' : 'Time is up for this question.' });
      if (run.readUntil && now < run.readUntil - 300) return res.status(409).json({ error: 'Read the question first. You can answer when the countdown starts.' });
      const ans = R.answers[Q.id] || (R.answers[Q.id] = {});
      if (ans[me.id]) return res.status(409).json({ error: 'Your answer is already locked in.' });
      if (isNaN(n) || n < 0 || n >= Q.options.length) return res.status(400).json({ error: 'Invalid option.' });
      ans[me.id] = { o: n, ms: Math.max(0, now - run.openedAt), at: new Date(now).toISOString() };
      lockIfAllAnswered();
      run.seq++; saveDb(); return res.json({ ok: true });
    }
    if (R.kind === 'self') {
      if (!(R.players || []).includes(me.id)) return res.status(403).json({ error: R.key === 'final' ? 'Only the 4 finalists who went through play the final stage.' : 'Only the finalists answer.' });
      if (run.phase !== 'running') return res.status(409).json({ error: run.phase === 'intro' ? 'Wait for the quizmaster to start the round.' : 'This round has finished.' });
      const q = selfCur(R, me.id), P = R.prog[me.id];
      if (!q) return res.status(409).json({ error: 'You have finished this round.' });
      const te = selfTurnError(R, me.id, now); if (te) return res.status(409).json({ error: te });
      if (String(req.body?.questionId) !== q.id) return res.status(409).json({ error: 'That question has already moved on.', moved: true });
      if (R.key === 'speed' && !R.queue && now > R.endsAt + 1000) return res.status(409).json({ error: 'Time is up.' });
      if (R.key === 'final' && now > P.qStart + R.seconds * 1000 + 1000) return res.status(409).json({ error: 'Time is up for this question.', moved: true });
      if (isNaN(n) || n < 0 || n >= q.options.length) return res.status(400).json({ error: 'Invalid option.' });
      if (R.key === 'final' && now < P.qStart - 300) return res.status(409).json({ error: 'Wait for the next question.' });
      selfAdvance(R, me.id, { o: n, ms: Math.max(0, now - P.qStart), at: new Date(now).toISOString() }, now);
      selfFinishIfDone(R);
      run.seq++; saveDb(); return res.json({ ok: true, done: P.done });
    }
    res.status(409).json({ error: 'There are no questions in this round.' });
  });
  app.post('/api/occupant/final/skip', auth('occupant'), (req, res) => {
    const f = F(), me = req.occupant, run = f.run, R = curRound(), now = Date.now();
    if (f.status !== 'live' || !R || R.key !== 'speed' || run.phase !== 'running' || !(R.players || []).includes(me.id)) return res.status(409).json({ error: 'You can only skip in the speed round.' });
    const q = selfCur(R, me.id), P = R.prog[me.id];
    if (!q) return res.status(409).json({ error: 'You have finished this round.' });
    const te = selfTurnError(R, me.id, now); if (te) return res.status(409).json({ error: te });
    if (String(req.body?.questionId) !== q.id) return res.status(409).json({ error: 'That question has already moved on.', moved: true });
    selfAdvance(R, me.id, { o: null, skipped: true, ms: Math.max(0, now - P.qStart), at: new Date(now).toISOString() }, now);
    selfFinishIfDone(R);
    run.seq++; saveDb(); res.json({ ok: true, done: P.done });
  });
  // Leaving the Final page while answering forfeits that question (strict mode, like the quizzes)
  app.post('/api/occupant/final/leave', auth('occupant'), (req, res) => {
    const f = F(), me = req.occupant, run = f.run, R = curRound(), now = Date.now();
    if (f.status !== 'live' || !run || !R) return res.json({ ok: true, forfeited: false });
    const p = playerOf(me.id);
    if (R.kind === 'board' && run.phase === 'open' && answerersOf(R, run.t).includes(me.id)) {
      const Q = boardQuestion(R, run.t), ans = R.answers[Q.id] || (R.answers[Q.id] = {});
      if (!ans[me.id]) {
        ans[me.id] = { o: null, ms: Math.max(0, now - run.openedAt), left: true, at: new Date(now).toISOString() };
        if (p) p.leaves = (p.leaves || 0) + 1;
        log(me.fullName, `left the Final page during ${R.name} (number ${R.turnQ[run.t] + 1}): that question is forfeited.`);
        lockIfAllAnswered(); run.seq++; saveDb(); return res.json({ ok: true, forfeited: true });
      }
    }
    if (R.kind === 'self' && run.phase === 'running' && (R.players || []).includes(me.id) && selfCur(R, me.id) && !selfTurnError(R, me.id, now)) {
      const P = R.prog[me.id];
      selfAdvance(R, me.id, { o: null, left: true, ms: Math.max(0, now - P.qStart), at: new Date(now).toISOString() }, now);
      if (p) p.leaves = (p.leaves || 0) + 1;
      log(me.fullName, `left the Final page during ${R.name}: the question on screen is forfeited.`);
      selfFinishIfDone(R); run.seq++; saveDb(); return res.json({ ok: true, forfeited: true });
    }
    res.json({ ok: true, forfeited: false });
  });

  /* ===================== QUESTION DISPLAY (v2.9) =====================
     The simple way to run the day: a judge (or a super admin) picks any question from the Final pool, the question bank
     or past quizzes, and it shows on every screen at once. No timer, no scoring, no finalist phones needed.
     The judges can reveal the answer, then show the next question or clear the screen. */
  function displayList() {
    const D = db(), f = F(), out = [], seen = new Set();
    const add = (key, src, srcName, q, subject) => {
      const k = normQ(q.text); if (!k || seen.has(k) || !Array.isArray(q.options) || q.options.length < 2) return; seen.add(k);
      out.push({ key, src, srcName, text: q.text, options: q.options, answer: q.answer, explanation: q.explanation || '', subject: subject || '' });
    };
    for (const q of f.pool || []) add('p:' + q.id, 'final', q.source === 'generated' ? 'Final (generated)' : 'Final (uploaded)', q, q.subject);
    for (const b of D.bank || []) add('b:' + b.id, 'bank', 'Question bank', b, (b.tags || []).slice(0, 2).join(', '));
    for (const qz of D.quizzes || []) for (const x of qz.questions || []) add(`q:${qz.id}:${x.id}`, 'quiz', 'Quiz: ' + qz.title, x, '');
    return out;
  }
  function displayOut(priv) {
    const d = F().display; if (!d || !d.on) return null;
    return { on: true, n: d.n, text: d.text, options: d.options, subject: d.subject, revealed: !!d.revealed, at: d.at, by: priv ? d.by : undefined,
      answer: d.revealed || priv ? d.answer : null, explanation: d.revealed ? d.explanation : '' };
  }
  function displayQuestions(req, res) {
    res.set('Cache-Control', 'no-store');
    const f = F(), shown = new Set(f.shown || []), all = displayList();
    const qs = String(req.query.q || '').toLowerCase().trim(), src = String(req.query.src || ''), subj = String(req.query.subject || ''), hide = req.query.unused === '1';
    const list = all.filter(x => (!src || x.src === src) && (!subj || x.subject === subj) && (!hide || !shown.has(x.key)) && (!qs || (x.text + ' ' + x.options.join(' ')).toLowerCase().includes(qs)));
    const per = Math.max(5, Math.min(50, parseInt(req.query.per, 10) || 10)), pages = Math.max(1, Math.ceil(list.length / per));
    const page = Math.max(1, Math.min(pages, parseInt(req.query.page, 10) || 1));
    const counts = { final: 0, bank: 0, quiz: 0 }; all.forEach(x => counts[x.src]++);
    res.json({ total: list.length, all: all.length, page, pages, per, counts, shownCount: shown.size,
      subjects: [...new Set(all.map(x => x.subject).filter(Boolean))].sort(),
      items: list.slice((page - 1) * per, page * per).map((x, i) => ({ ...x, no: (page - 1) * per + i + 1, shown: shown.has(x.key) })),
      display: displayOut(true) });
  }
  function displayAction(byName, b) {
    const f = F(), a = String(b.action || '');
    if (a === 'show') {
      const q = displayList().find(x => x.key === String(b.key || '')); if (!q) fail('That question was not found. Refresh the list.', 404);
      f.shown = f.shown || []; if (!f.shown.includes(q.key)) f.shown.push(q.key);
      f.display = { on: true, key: q.key, n: f.shown.indexOf(q.key) + 1, text: q.text, options: q.options.slice(), answer: q.answer, explanation: q.explanation, subject: q.subject, revealed: false, by: byName, at: new Date().toISOString() };
      log(byName, `showed question ${f.display.n} on every screen: "${q.text.slice(0, 80)}"`);
    } else if (a === 'reveal' || a === 'hideAnswer') {
      if (!f.display || !f.display.on) fail('No question is on the screen.');
      f.display.revealed = a === 'reveal'; log(byName, a === 'reveal' ? `revealed the answer to question ${f.display.n}.` : `hid the answer to question ${f.display.n}.`);
    } else if (a === 'clear') {
      f.display = { on: false }; log(byName, 'cleared the question from the screens.');
    } else if (a === 'resetShown') {
      f.shown = []; if (f.display) f.display.on = false; log(byName, 'reset the list of shown questions.');
    } else fail('Unknown action.', 400);
  }
  const displayRoute = who => (req, res) => {
    try { displayAction(who(req), req.body || {}); } catch (e) { return res.status(e.code || 500).json({ error: e.message }); }
    saveDb(); res.json({ ok: true, display: displayOut(true) });
  };
  app.get('/api/judge/final/questions', auth('judge'), displayQuestions);
  app.post('/api/judge/final/display', auth('judge'), displayRoute(req => 'Judge ' + req.judge.name));
  app.get('/api/admin/final/questions', auth('admin'), superOnly, displayQuestions);
  app.post('/api/admin/final/display', auth('admin'), superOnly, displayRoute(req => req.admin.username));

  /* ---- judges ---- */
  const publicJudge = j => ({ id: j.id, name: j.name, username: j.username, createdAt: j.createdAt, test: !!j.test });
  // Only the super admin gets the password (decrypted); hall admins, judges and occupants never do
  const judgeFor = A => j => (A && A.hall === 'all' ? { ...publicJudge(j), password: j.pwEnc ? decPw(j.pwEnc) : null } : publicJudge(j));
  app.post('/api/judge/login', (req, res) => {
    const username = clean(req.body?.username, 60).toLowerCase();
    const j = db().judges.find(x => x.username.toLowerCase() === username);
    if (!j || !verifyPassword(req.body?.password || '', j.salt, j.hash)) return res.status(401).json({ error: 'Incorrect judge username or password.' });
    if (j.test && !j.loggedInAt) { j.loggedInAt = new Date().toISOString(); saveDb(); }
    res.json({ token: signToken({ role: 'judge', id: j.id }), judge: publicJudge(j) });
  });
  app.get('/api/judge/me', auth('judge'), (req, res) => res.json({ judge: publicJudge(req.judge) }));
  app.get('/api/judge/final', auth('judge'), (req, res) => { res.set('Cache-Control', 'no-store'); if (req.judge.test && !req.judge.loggedInAt) { req.judge.loggedInAt = new Date().toISOString(); saveDb(); }
    const out = state({ role: 'judge', id: req.judge.id }), f = F(); out.ready = f.ready;
    if (f.status === 'setup') { out.checks = checks(); out.canStart = out.checks.every(x => x.ok); }
    res.json(out); });
  app.post('/api/judge/final/adjust', auth('judge'), (req, res) => {
    const f = F(), J = req.judge, b = req.body || {};
    if (f.status !== 'live' || !f.run) return res.status(409).json({ error: f.status === 'ended' ? 'The Final is over and the result has been announced.' : 'The Final has not started yet.' });
    if (f.result) return res.status(409).json({ error: 'The quiz has been ended and the places are locked. Points can no longer be changed.' });
    const points = Math.round(Number(b.points) * 10) / 10;
    if (!points || Math.abs(points) > 20) return res.status(400).json({ error: 'Points must be between -20 and 20 (not 0).' });
    const reason = clean(b.reason, 300);
    if (reason.length < 5) return res.status(400).json({ error: 'Write a reason (at least 5 characters), e.g. "Oral answer accepted" or "Dispute upheld".' });
    let round = parseInt(b.round, 10); if (isNaN(round)) round = f.run.r;
    const RR = f.rounds[round];
    if (!RR || RR.status === 'pending' || RR.key === 'knockout') return res.status(400).json({ error: 'Choose a round with questions that has been played.' });
    if (RR.key === 'final' && b.target === 'hall') return res.status(400).json({ error: 'In the final stage, adjust a finalist (the places are individual).' });
    const ko = f.rounds[roundIndex('knockout')];
    if (ko && ko.frozen && OPTIONAL.includes(RR.key)) return res.status(409).json({ error: 'The knockout has been approved, so the earlier rounds are locked.' });
    const a = { id: uid('adj_'), round, points, reason, by: J.id, byName: J.name, at: new Date().toISOString() };
    if (b.target === 'hall') { if (!HALLS.includes(b.hall)) return res.status(400).json({ error: 'Choose a hall.' }); a.target = 'hall'; a.hall = b.hall; }
    else {
      if (!f.players.some(p => p.id === b.playerId)) return res.status(400).json({ error: 'Choose a finalist.' });
      if (RR.key === 'final' && !(RR.players || []).includes(b.playerId)) return res.status(400).json({ error: 'That finalist is not in the final stage.' });
      a.target = 'player'; a.playerId = b.playerId;
    }
    f.adjustments.push(a);
    // Points changed: approvals already given for that round must be given again
    let cleared = false;
    if (Object.keys(RR.approvals || {}).length) { RR.approvals = {}; cleared = true; }
    if (RR.key === 'final' && Object.keys(RR.endApprovals || {}).length) { RR.endApprovals = {}; cleared = true; }
    if (ko && !ko.frozen && ko.status !== 'pending' && Object.keys(ko.approvals || {}).length) { ko.approvals = {}; cleared = true; }
    const who = a.target === 'hall' ? `${a.hall} Hall` : nameOf(a.playerId);
    log(`Judge ${J.name}`, `${points > 0 ? 'added' : 'removed'} ${Math.abs(points)} point${Math.abs(points) === 1 ? '' : 's'} ${points > 0 ? 'to' : 'from'} ${who} (${RR.name}): ${reason}${cleared ? ' [approvals reset]' : ''}`);
    f.run.seq++;
    saveDb(); res.json({ ok: true, approvalsCleared: cleared });
  });
  app.post('/api/judge/final/approve', auth('judge'), (req, res) => {
    const f = F(), J = req.judge, run = f.run, b = req.body || {}, R = curRound();
    if (f.status !== 'live' || !run || !R) return res.status(409).json({ error: 'There is nothing to approve right now.' });
    const mark = { name: J.name, at: new Date().toISOString() };
    if (b.stage === 'endquiz') {
      if (R.key !== 'final' || run.phase !== 'locked') return res.status(409).json({ error: R.key === 'final' && run.phase === 'running' ? 'Wait until all 4 finalists have answered their questions.' : 'The quiz can be ended in the final stage, once everyone has finished.' });
      R.endApprovals[J.id] = mark;
      const n = Object.keys(R.endApprovals).length;
      log(`Judge ${J.name}`, `pressed End quiz (${n}/${approvalsNeeded()}).`);
      if (n >= approvalsNeeded()) {
        R.revealed = true; R.status = 'done';
        const pc = placesCalc();
        f.result = { places: pc.places, halls: pc.halls, champion: pc.places[0] ? pc.places[0].hall : null };
        run.phase = 'ceremony'; run.revealed = 0; run.revealAt = null;
        log('System', 'The quiz has ended. The judges now reveal the places from the bottom.');
      }
    } else if (b.stage === 'reveal') {
      try { revealNext(`Judge ${J.name}`, b.next); } catch (e) { return res.status(e.code || 500).json({ error: e.message }); }
    } else {
      if (run.phase !== 'summary') return res.status(409).json({ error: 'Rounds can be approved when the quizmaster ends them.' });
      if (b.r !== undefined && parseInt(b.r, 10) !== run.r) return res.status(409).json({ error: 'That round is no longer the current one.' });
      R.approvals[J.id] = mark;
      log(`Judge ${J.name}`, `approved ${R.name} (${Object.keys(R.approvals).length}/${approvalsNeeded()}).`);
    }
    run.seq++;
    saveDb(); res.json({ ok: true });
  });

  /* ---- admins ---- */
  const hallAdminOnly = (req, res) => { if (!HALLS.includes(req.admin.hall)) { res.status(403).json({ error: 'Only the Angola and Mozambique hall admins can do this.' }); return false; } return true; };
  const setupOnly = res => { if (F().status !== 'setup') { res.status(409).json({ error: 'The Final has already started. This can no longer be changed.' }); return false; } return true; };
  app.get('/api/admin/final', auth('admin'), (req, res) => {
    res.set('Cache-Control', 'no-store');
    const A = req.admin, f = F(), occ = occMap();
    const nominees = {};
    for (const h of HALLS) {
      const n = f.nominees[h], rank = Object.fromEntries(hallRanking(h).map(r => [r.occupantId, r]));
      nominees[h] = n && n.ids.length ? { by: n.by, at: n.at, people: n.ids.map(id => { const o = occ.get(id), r = rank[id] || {}; return { id, name: o ? o.fullName : 'Removed occupant', matricNo: o ? o.matricNo : '', room: o ? o.room : '', rank: r.rank || null, score: r.score || 0, total: r.total || 0, quizzes: r.quizzes || 0 }; }) } : null;
    }
    const candidates = {};
    for (const h of (HALLS.includes(A.hall) ? [A.hall] : HALLS)) {
      const ranked = hallRanking(h), seen = new Set(ranked.map(r => r.occupantId));
      candidates[h] = ranked.map(r => { const o = occ.get(r.occupantId); return { occupantId: r.occupantId, name: r.name, matricNo: o ? o.matricNo : '', room: o ? o.room : '', rank: r.rank, score: r.score, total: r.total, quizzes: r.quizzes, pct: r.total ? Math.round((r.score / r.total) * 100) : 0 }; })
        .concat(db().occupants.filter(o => o.hall === h && !seen.has(o.id)).sort((x, y) => x.fullName.localeCompare(y.fullName))
          .map(o => ({ occupantId: o.id, name: o.fullName, matricNo: o.matricNo, room: o.room, rank: null, score: 0, total: 0, quizzes: 0, pct: 0 })));
    }
    const c = checks(), ps = poolStats();
    res.json({
      ...state({ role: 'admin', id: A.id }),
      myHall: A.hall, isSuper: A.hall === 'all', min: FINALISTS_MIN, max: FINALISTS_MAX, nominees, candidates, ready: f.ready,
      settings: f.settings, roundTypes: Object.fromEntries(ROUND_ORDER.map(k => [k, { name: ROUND_TYPES[k].name, desc: ROUND_TYPES[k].desc, kind: ROUND_TYPES[k].kind, optional: OPTIONAL.includes(k) }])), roundOrder: ROUND_ORDER,
      pool: { ...ps, mine: f.pool.filter(q => q.by === A.username).length, max: POOL_MAX, targetMin: POOL_TARGET_MIN }, need: needed(),
      suggestionsLeft: FINAL_SUGGESTIONS.filter(s => !f.pool.some(q => q.sourceId === s.id)).length,
      judgeList: db().judges.map(judgeFor(A)), test: testInfo(A),
      checks: c, canStart: c.every(x => x.ok),
    });
  });
  // Light version polled by the quizmaster control screen every second or so
  app.get('/api/admin/final/live', auth('admin'), (req, res) => {
    res.set('Cache-Control', 'no-store');
    const A = req.admin, f = F(), out = { ...state({ role: 'admin', id: A.id }), myHall: A.hall, isSuper: A.hall === 'all', ready: f.ready, test: testInfo(A) };
    if (f.status === 'setup') { out.checks = checks(); out.canStart = out.checks.every(x => x.ok); }
    res.json(out);
  });
  // On the day the JUDGES run the Final (any judge can press any button). The super admin can step in as a backup.
  const doControl = (req, res, who) => {
    const f = F(), b = req.body || {};
    if (f.run && b.seq !== undefined && b.seq !== null && parseInt(b.seq, 10) !== f.run.seq) return res.status(409).json({ error: 'Another judge has just pressed a button. Your screen has been updated, so check it and try again.', stale: true });
    try { control(String(b.action || ''), who, { force: !!b.force, n: b.n, next: b.next }); }
    catch (e) { return res.status(e.code || 500).json({ error: e.message }); }
    if (f.run) f.run.seq++;
    saveDb(); res.json({ ok: true, seq: f.run ? f.run.seq : null });
  };
  app.post('/api/judge/final/control', auth('judge'), (req, res) => doControl(req, res, { username: `Judge ${req.judge.name}`, hall: 'judge' }));
  app.post('/api/admin/final/control', auth('admin'), (req, res) => {
    if (req.admin.hall !== 'all') return res.status(403).json({ error: 'On the day the judges run the Final. Hall admins nominate the finalists, press Ready and confirm the result.' });
    return doControl(req, res, req.admin);
  });
  app.post('/api/admin/final/nominees', auth('admin'), (req, res) => {
    if (!hallAdminOnly(req, res) || !setupOnly(res)) return;
    const A = req.admin, f = F();
    const ids = [...new Set((Array.isArray(req.body?.occupantIds) ? req.body.occupantIds : []).map(String))];
    if (ids.length < FINALISTS_MIN || ids.length > FINALISTS_MAX) return res.status(400).json({ error: `Choose ${FINALISTS_MIN} or ${FINALISTS_MAX} finalists.` });
    const occ = occMap();
    if (!ids.every(id => occ.get(id) && occ.get(id).hall === A.hall)) return res.status(400).json({ error: `You can only nominate ${A.hall} Hall occupants.` });
    f.nominees[A.hall] = { ids, by: A.username, at: new Date().toISOString() };
    delete f.ready[A.hall];
    saveDb(); res.json({ ok: true });
  });
  app.get('/api/admin/final/questions', auth('admin'), (req, res) => {
    const f = F(), used = new Set(f.pool.map(q => q.sourceId).filter(Boolean)), texts = new Set(f.pool.map(q => normQ(q.text))), seen = seenTexts();
    res.json({ status: f.status, subjects: FINAL_SUBJECTS, max: POOL_MAX,
      pool: f.pool.map(q => ({ ...q, seen: seen.has(normQ(q.text)) })),
      suggestions: FINAL_SUGGESTIONS.filter(s => !used.has(s.id) && !texts.has(normQ(s.text))).map(s => ({ ...s, seen: seen.has(normQ(s.text)) })) });
  });
  function cleanFinalQuestion(q) {
    const text = clean(q && q.text, 600), options = (Array.isArray(q && q.options) ? q.options : []).map(o => clean(o, 300)).filter(Boolean).slice(0, 6);
    const answer = parseInt(q && q.answer, 10);
    if (!text || options.length < 2 || isNaN(answer) || answer < 0 || answer >= options.length) return null;
    return { text, options, answer, explanation: clean(q.explanation, 600), points: 1, subject: FINAL_SUBJECTS.includes(q.subject) ? q.subject : 'General' };
  }
  app.post('/api/admin/final/questions', auth('admin'), (req, res) => {
    if (!setupOnly(res)) return;
    const A = req.admin, f = F(), b = req.body || {}, texts = new Set(f.pool.map(q => normQ(q.text))), seen = seenTexts();
    let added = 0, skipped = 0, bad = 0, full = 0, seenCount = 0;
    const push = (q, extra) => {
      const c = cleanFinalQuestion(q); if (!c) { bad++; return; }
      if (texts.has(normQ(c.text))) { skipped++; return; }
      if (f.pool.length >= POOL_MAX) { full++; return; }
      if (seen.has(normQ(c.text))) seenCount++;
      texts.add(normQ(c.text));
      f.pool.push({ id: uid('fq_'), ...c, ...extra, by: A.username, hall: A.hall, addedAt: new Date().toISOString() }); added++;
    };
    for (const id of (Array.isArray(b.suggestionIds) ? b.suggestionIds : [])) { const s = FINAL_SUGGESTIONS.find(x => x.id === id); if (s) push(s, { sourceId: s.id, source: 'generated' }); }
    for (const id of (Array.isArray(b.bankIds) ? b.bankIds : [])) {
      const q = db().bank.find(x => x.id === id);
      if (!q || !bankVisible(A, q)) continue;
      const tags = (q.tags || []).map(t => String(t).toLowerCase());
      push({ ...q, subject: FINAL_SUBJECTS.find(s => tags.includes(s.toLowerCase())) || b.subject || 'General' }, { bankId: q.id, source: 'own' });
    }
    for (const q of (Array.isArray(b.questions) ? b.questions.slice(0, 200) : [])) push({ ...q, subject: q.subject || b.subject }, { source: 'own' });
    saveDb();
    res.json({ ok: true, added, skipped, bad, full, seen: seenCount, count: f.pool.length, max: POOL_MAX });
  });
  app.put('/api/admin/final/questions/:id', auth('admin'), (req, res) => {
    if (!setupOnly(res)) return;
    const q = F().pool.find(x => x.id === req.params.id);
    if (!q) return res.status(404).json({ error: 'Question not found.' });
    const c = cleanFinalQuestion(req.body);
    if (!c) return res.status(400).json({ error: 'Each question needs text, at least 2 options and a correct answer.' });
    Object.assign(q, c, { editedBy: req.admin.username }); saveDb(); res.json({ ok: true, question: q });
  });
  app.delete('/api/admin/final/questions/:id', auth('admin'), (req, res) => {
    if (!setupOnly(res)) return;
    const f = F(), n = f.pool.length; f.pool = f.pool.filter(q => q.id !== req.params.id);
    if (f.pool.length === n) return res.status(404).json({ error: 'Question not found.' });
    saveDb(); res.json({ ok: true });
  });
  // Remove all questions from the pool (or only the generated ones, or only mine)
  app.post('/api/admin/final/questions/clear', auth('admin'), (req, res) => {
    if (!setupOnly(res)) return;
    const f = F(), scope = req.body?.scope, n = f.pool.length;
    if (scope === 'generated') f.pool = f.pool.filter(q => q.source !== 'generated');
    else if (scope === 'own') f.pool = f.pool.filter(q => q.source === 'generated');
    else if (scope === 'seen') { const seen = seenTexts(); f.pool = f.pool.filter(q => !seen.has(normQ(q.text))); }
    else f.pool = [];
    saveDb(); res.json({ ok: true, removed: n - f.pool.length, count: f.pool.length });
  });
  app.put('/api/admin/final/settings', auth('admin'), (req, res) => {
    if (!setupOnly(res)) return;
    const f = F(), b = req.body || {}, old = JSON.stringify(f.settings);
    const title = clean(b.title, 100) || f.title;
    const rounds = {}, num = (v, lo, hi, d) => { const n = parseInt(v, 10); return isNaN(n) ? d : Math.min(hi, Math.max(lo, n)); };
    const src = k => (b.rounds && b.rounds[k]) || f.settings.rounds[k], cur = k => f.settings.rounds[k];
    for (const k of ['normal', 'team']) { const s = src(k), c = cur(k); rounds[k] = { on: !!s.on, board: num(s.board, 6, 40, c.board), turns: num(s.turns, 1, k === 'normal' ? 6 : 20, c.turns), seconds: num(s.seconds, 10, 180, c.seconds), points: num(s.points, 1, 10, c.points) }; }
    { const s = src('speed'), c = cur('speed'); rounds.speed = { on: !!s.on, count: num(s.count, 5, 40, c.count), total: num(s.total, 30, 600, c.total), points: num(s.points, 1, 10, c.points) }; }
    rounds.knockout = { on: true, keep: KEEP_PER_HALL };
    { const s = src('final'), c = cur('final'); rounds.final = { on: true, count: num(s.count, 3, 20, c.count), seconds: num(s.seconds, 10, 120, c.seconds), points: num(s.points, 1, 10, c.points) }; }
    if (!OPTIONAL.some(k => rounds[k].on)) return res.status(400).json({ error: 'Play at least one of the Normal, Team and Speed rounds (the Knockout and the Final stage are always played).' });
    f.title = title; f.settings = { rounds };
    const changed = old !== JSON.stringify(f.settings);
    if (changed) f.ready = {};
    saveDb(); res.json({ ok: true, readyCleared: changed, need: needed() });
  });
  app.post('/api/admin/final/ready', auth('admin'), (req, res) => {
    if (!hallAdminOnly(req, res) || !setupOnly(res)) return;
    const f = F();
    if (req.body?.ready) f.ready[req.admin.hall] = { by: req.admin.username, at: new Date().toISOString() }; else delete f.ready[req.admin.hall];
    saveDb(); res.json({ ok: true });
  });
  // Judge accounts (the super admin creates them; hall admins can see the list)
  app.get('/api/admin/final/judges', auth('admin'), (req, res) => res.json({ judges: db().judges.map(judgeFor(req.admin)), needed: JUDGES_NEEDED }));
  app.post('/api/admin/final/judges', auth('admin'), superOnly, (req, res) => {
    const D = db(), b = req.body || {};
    if (D.judges.length >= JUDGES_NEEDED) return res.status(400).json({ error: `There are already ${JUDGES_NEEDED} judges.` });
    const name = clean(b.name, 80), username = clean(b.username, 40), password = String(b.password || '');
    if (name.length < 2) return res.status(400).json({ error: 'Enter the judge\'s name.' });
    if (!/^[A-Za-z0-9._\/-]{3,40}$/.test(username)) return res.status(400).json({ error: 'Username: 3 to 40 letters, numbers, dots, dashes or slashes (no spaces).' });
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    const lower = username.toLowerCase();
    if (D.judges.some(j => j.username.toLowerCase() === lower) || D.admins.some(a => a.username.toLowerCase() === lower)) return res.status(409).json({ error: 'That username is already taken.' });
    const j = { id: uid('jdg_'), name, username, ...hashPassword(password), pwEnc: encPw(password), createdAt: new Date().toISOString(), createdBy: req.admin.username };
    D.judges.push(j); saveDb(); res.json({ ok: true, judge: publicJudge(j) });
  });
  app.put('/api/admin/final/judges/:id', auth('admin'), superOnly, (req, res) => {
    const j = db().judges.find(x => x.id === req.params.id);
    if (!j) return res.status(404).json({ error: 'Judge not found.' });
    const b = req.body || {};
    if (b.name !== undefined) { const n = clean(b.name, 80); if (n.length < 2) return res.status(400).json({ error: 'Enter the judge\'s name.' }); j.name = n; }
    if (b.password) { if (String(b.password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' }); Object.assign(j, hashPassword(String(b.password)), { pwEnc: encPw(String(b.password)) }); }
    saveDb(); res.json({ ok: true, judge: publicJudge(j) });
  });
  app.delete('/api/admin/final/judges/:id', auth('admin'), superOnly, (req, res) => {
    if (F().status === 'live') return res.status(409).json({ error: 'Judges cannot be removed while the Final is running.' });
    const D = db(), n = D.judges.length; D.judges = D.judges.filter(x => x.id !== req.params.id);
    if (D.judges.length === n) return res.status(404).json({ error: 'Judge not found.' });
    saveDb(); res.json({ ok: true });
  });
  // The exco (both hall admins) confirm the result after the reveal. Then it is official. The super admin can confirm for a hall as a backup.
  app.post('/api/admin/final/confirm', auth('admin'), (req, res) => {
    const f = F(), A = req.admin, hall = HALLS.includes(A.hall) ? A.hall : String(req.body?.hall || '');
    if (!HALLS.includes(hall)) return res.status(400).json({ error: 'Choose a hall.' });
    if (f.status !== 'ended') return res.status(409).json({ error: 'The result can be confirmed after the judges have revealed every place.' });
    if (req.body?.undo) { delete f.confirm[hall]; log(A.username, `withdrew the ${hall} Hall confirmation of the result.`); }
    else { f.confirm[hall] = { by: A.username + (A.hall === 'all' ? ' (super admin, for ' + hall + ')' : ''), at: new Date().toISOString() }; log(A.username, `confirmed the result for ${hall} Hall.`); }
    if (HALLS.every(h => f.confirm[h]) && !f.officialAt) { f.officialAt = new Date().toISOString(); log('System', 'Both halls have confirmed the result. It is now official.'); }
    if (!HALLS.every(h => f.confirm[h])) f.officialAt = null;
    saveDb(); res.json({ ok: true });
  });
  // Super admin only: put the Final back to setup (e.g. after a rehearsal). Finalists, settings, judges and the pool are kept.
  app.post('/api/admin/final/reset', auth('admin'), superOnly, (req, res) => {
    Object.assign(F(), { status: 'setup', players: [], rounds: [], run: null, adjustments: [], log: [], startedAt: null, endedAt: null, announcedAt: null, result: null, ready: {}, confirm: {}, officialAt: null });
    saveDb(); res.json({ ok: true });
  });

  /* ===================== TEST MODE (super admin) =====================
     A full rehearsal on the live site. Starting it saves the real Final (settings, finalists, question pool, results)
     and the real judges, then creates temporary test finalists (4 per hall) and 4 test judges. Some test finalists are
     played by the computer. Ending it deletes every test account and puts the saved Final and judges back exactly. */
  const TEST_FIN_PER_HALL = 4, TEST_FIN_PW = 'test1234', TEST_JUDGE_PW = 'judge1234';
  const SHORT_ROUNDS = { normal: { on: true, board: 30, turns: 1, seconds: 30, points: 1 }, team: { on: true, board: 30, turns: 2, seconds: 30, points: 2 },
    speed: { on: true, count: 10, total: 60, points: 1 }, knockout: { on: true, keep: KEEP_PER_HALL }, final: { on: true, count: 5, seconds: 30, points: 1 } };
  const code = h => (h === HALLS[0] ? 'ANG' : 'MOZ');
  function testInfo(A) {
    const T = db().finalTest; if (!T) return null;
    const occ = occMap(), sup = A && A.hall === 'all';
    return { startedAt: T.startedAt, by: T.by, short: T.short, approvalsNeeded: approvalsNeeded(),
      finalists: T.occupantIds.map(id => { const o = occ.get(id); return o ? { name: o.fullName, matricNo: o.matricNo, hall: o.hall, computer: T.botIds.includes(id), password: T.botIds.includes(id) ? null : T.finalistPassword } : null; }).filter(Boolean),
      judges: db().judges.filter(j => j.test).map(j => ({ name: j.name, username: j.username, loggedIn: !!j.loggedInAt, password: sup ? decPw(j.pwEnc) : undefined })) };
  }
  function testStart(A, b) {
    const D = db(), f = F();
    if (D.finalTest) fail('Test mode is already on.');
    if (f.status === 'live') fail('The real Final is running right now. Use test mode before or after it.');
    const humans = Math.max(1, Math.min(TEST_FIN_PER_HALL, parseInt(b.humans, 10) || 1)), short = b.short !== false, fill = !!b.computer;
    const perHall = fill ? TEST_FIN_PER_HALL : humans;
    const used = new Set(D.occupants.map(o => o.matricNo.toUpperCase().replace(/[^A-Z0-9]/g, '')));
    const snapshot = JSON.stringify({ final: f, judges: D.judges });
    const finPw = TEST_FIN_PW, at = new Date().toISOString();
    const occs = [], botIds = [], nominees = {};
    for (const h of HALLS) {
      nominees[h] = { ids: [], by: A.username + ' (test mode)', at };
      for (let i = 1; i <= perHall; i++) {
        let matricNo = `${code(h)}/TEST/${i}`;
        if (used.has(matricNo.replace(/[^A-Z0-9]/g, ''))) matricNo = `${code(h)}/TEST/${i}X`;
        const human = i <= humans;
        const o = { id: uid('occ_'), fullName: human ? `Test ${h} ${i}` : `Computer ${h} ${i}`, matricNo, hall: h, room: 'Test', phone: '', email: '', department: 'Test account',
          ...hashPassword(human ? finPw : crypto.randomBytes(12).toString('hex')), createdAt: at, test: true, tourSeen: '9.9' };
        occs.push(o); nominees[h].ids.push(o.id); if (!human) botIds.push(o.id);
      }
    }
    const judges = [1, 2, 3, 4].map(i => { const pw = TEST_JUDGE_PW; return { id: uid('jdg_'), name: `Test Judge ${i}`, username: `testjudge${i}`, ...hashPassword(pw), pwEnc: encPw(pw), createdAt: at, test: true }; });
    // The test Final: the real question pool and title, test finalists, and (optionally) shorter rounds
    const nf = Object.assign(blankFinal(), { title: 'TEST RUN: ' + (f.title || 'AngloMoz Grand Final'), pool: JSON.parse(JSON.stringify(f.pool || [])),
      settings: short ? { rounds: JSON.parse(JSON.stringify(SHORT_ROUNDS)) } : JSON.parse(JSON.stringify(f.settings)), nominees, ready: {} });
    D.final = nf; D.judges = judges; D.occupants.push(...occs);
    // If the pool is not full yet, borrow generated questions for the test only (the real pool comes back unchanged)
    const need = needed(), have = q => nf.pool.filter(x => (x.source === 'generated') === q).length;
    const spare = FINAL_SUGGESTIONS.filter(s => !nf.pool.some(q => q.sourceId === s.id || normQ(q.text) === normQ(s.text)));
    let k = 0;
    while (have(false) < need.own && k < spare.length) { const s = spare[k++]; nf.pool.push({ ...s, id: uid('fq_'), sourceId: s.id, source: 'own', by: 'test mode', testFill: true }); }
    while (have(true) < need.generated && k < spare.length) { const s = spare[k++]; nf.pool.push({ ...s, id: uid('fq_'), sourceId: s.id, source: 'generated', by: 'test mode', testFill: true }); }
    // Still short on one kind? In the test copy only, count spare questions of the other kind as that kind
    for (const [want, from] of [['own', 'generated'], ['generated', 'own']]) {
      const isW = q => (q.source === 'generated') === (want === 'generated'), short = (want === 'own' ? need.own : need.generated) - nf.pool.filter(isW).length;
      const surplus = nf.pool.filter(q => !isW(q)).length - (from === 'own' ? need.own : need.generated);
      nf.pool.filter(q => !isW(q)).slice(0, Math.max(0, Math.min(short, surplus))).forEach(q => { q.source = want; q.testFill = true; });
    }
    D.finalTest = { startedAt: at, by: A.username, short, humans, computer: fill, snapshot, occupantIds: occs.map(o => o.id), botIds, finalistPassword: finPw };
    botDue.clear();
    log(A.username, `started TEST MODE: ${humans} test finalist(s) per hall for people, ${perHall - humans} played by the computer, 4 test judges.`);
  }
  function testEnd(A) {
    const D = db(), T = D.finalTest;
    if (!T) fail('Test mode is not on.');
    const saved = JSON.parse(T.snapshot), ids = new Set(T.occupantIds);
    D.final = saved.final; D.judges = saved.judges;
    D.occupants = D.occupants.filter(o => !ids.has(o.id) && !o.test);
    D.attempts = D.attempts.filter(a => !ids.has(a.occupantId));
    D.finalTest = null; botDue.clear();
    console.log(`[test mode] ${A.username} ended test mode; the real Final and judges were restored.`);
  }
  app.get('/api/admin/final/test', auth('admin'), (req, res) => res.json({ test: testInfo(req.admin) }));
  app.post('/api/admin/final/test/start', auth('admin'), (req, res) => {
    try { testStart(req.admin, req.body || {}); } catch (e) { return res.status(e.code || 500).json({ error: e.message }); }
    saveDb(); res.json({ ok: true, test: testInfo(req.admin) });
  });
  app.post('/api/admin/final/test/end', auth('admin'), (req, res) => {
    try { testEnd(req.admin); } catch (e) { return res.status(e.code || 500).json({ error: e.message }); }
    saveDb(); res.json({ ok: true });
  });

  /* ---- computer-played test finalists (test mode only) ---- */
  const botDue = new Map();
  const isBot = id => { const T = db().finalTest; return !!T && T.botIds.includes(id); };
  const hrand = str => crypto.createHash('md5').update(String(str)).digest().readUInt32BE(0) / 0x100000000;
  function botChoice(pid, q) {
    const skill = 0.5 + 0.35 * hrand('skill' + pid);
    if (hrand('r' + pid + q.id) < skill) return q.answer;
    const others = q.options.map((_, i) => i).filter(i => i !== q.answer);
    return others[Math.floor(hrand('w' + pid + q.id) * others.length)];
  }
  function botTick() {
    const f = F(), run = f.run, R = curRound(); if (f.status !== 'live' || !run || !R) return false;
    const now = Date.now(), ts = new Date(now).toISOString(); let ch = false;
    if (R.kind === 'board' && run.phase === 'pick') {
      const ids = answerersOf(R, run.t), bots = ids.filter(isBot);
      if (bots.length) {
        const key = `pick:${f.startedAt}:${run.r}:${run.t}`;
        const wait = 2500 + hrand(key) * 3000;
        if (!botDue.has(key)) botDue.set(key, now + wait);
        else if (now >= botDue.get(key)) {
          const free = []; for (let n = 1; n <= R.board; n++) if (!R.picks[n]) free.push(n);
          if (free.length) { const by = bots[Math.floor(hrand(key + 'b') * bots.length)]; doPick(R, free[crypto.randomInt(free.length)], nameOf(by), by); ch = true; }
        }
      }
    }
    if (R.kind === 'board' && run.phase === 'open' && now <= run.endsAt) {
      const Q = boardQuestion(R, run.t), ans = R.answers[Q.id] || (R.answers[Q.id] = {});
      for (const pid of answerersOf(R, run.t).filter(isBot)) {
        if (ans[pid]) continue;
        if (now - run.openedAt >= 1500 + hrand('a' + pid + Q.id) * Math.min(12000, R.seconds * 600)) { ans[pid] = { o: botChoice(pid, Q), ms: now - run.openedAt, at: ts }; ch = true; }
      }
      if (ch) lockIfAllAnswered();
    }
    if (R.kind === 'self' && run.phase === 'running') {
      for (const pid of (R.players || []).filter(isBot)) {
        const P = R.prog[pid]; if (!P || P.done) continue;
        const q = selfCur(R, pid); if (!q) continue;
        if (R.key === 'speed' && (R.queue ? selfTurnError(R, pid, now) || !P.live : now > R.endsAt)) continue;
        const wait = R.key === 'speed' ? 2000 + hrand('s' + pid + q.id) * 3500 : 3000 + hrand('s' + pid + q.id) * Math.min(9000, R.seconds * 500);
        if (now - P.qStart < wait) continue;
        if (R.key === 'speed' && hrand('k' + pid + q.id) < 0.1) selfAdvance(R, pid, { o: null, skipped: true, ms: now - P.qStart, at: ts }, now);
        else selfAdvance(R, pid, { o: botChoice(pid, q), ms: now - P.qStart, at: ts }, now);
        ch = true;
      }
      if (ch) selfFinishIfDone(R);
    }
    if (ch) run.seq++;
    return ch;
  }

  return { sweep, finalistIds, isTest: () => !!db().finalTest };
}

module.exports = { mountFinal, blankFinal, migrateFinal, FINALISTS_MIN, FINALISTS_MAX };
