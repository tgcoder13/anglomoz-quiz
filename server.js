/**
 * AngloMoz Quiz Competition — Angola Hall × Mozambique Hall
 * Backend: Express + JSON file storage (no database server needed)
 *
 * Key rules
 *  - Every quiz has an audience: "both", "Angola" or "Mozambique".
 *    Occupants can only see / take quizzes for their own hall (or both).
 *  - Admins have a hall scope: "all" (super admin), "Angola" or "Mozambique".
 *    Hall-scoped admins only see their own hall's quizzes, results and occupants.
 *  - One attempt per occupant per quiz. Strict mode auto-submits when the page is left.
 *  - Corrections can be released immediately, after the quiz closes, or never.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const compression = require('compression');
const { createStore } = require('./storage');
const { mountFinal, blankFinal, migrateFinal } = require('./final');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const HALLS = ['Angola', 'Mozambique'];
const AUDIENCES = ['both', ...HALLS];
const ANSWER_MODES = ['immediate', 'after_close', 'hidden'];
const GRACE_MS = 5000; // network grace period after timer ends
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

/* ----------------------------- Storage ----------------------------- */
function uid(prefix = '') {
  return prefix + crypto.randomBytes(8).toString('hex');
}
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, salt, hash) {
  const test = crypto.scryptSync(String(password), salt, 64);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

/* Default admin accounts (passwords stored only as scrypt hashes) */
const DEFAULT_ADMINS = [
  {
    "username": "ANG/26/27/002",
    "salt": "357842f533e23756252ee16be16771da",
    "hash": "c926e124e7d74f55e63566608edf4c571b994dc37de632b20cc87ee5fcdabe416d7273a3aaa193201b492d84f977890566abf8f35a833527db410f35f220470a",
    "hall": "Angola"
  },
  {
    "username": "MOZ/20/27/002",
    "salt": "a9a9f57e6cb95400d2de10b1bd9c819e",
    "hash": "597bf1e418915cd0da8a75fa7b84a2bfd396884ab2e0ace2437c9367adf0be273a83df542f7775db3dd92373bc2c541aab9be0893641f8e12947c236b9f08ccc",
    "hall": "Mozambique"
  },
  {
    "username": "Twingod",
    "salt": "e5540ad1d1437fab32f9dcce9f1832f1",
    "hash": "45ef4668b90e430a315df53311735a543e07d5f3216fbef5971c2089eb1dc17dda451b9438327c1795c74fad250399984727ef9cec5b720e04a64a6aa3730be0",
    "hall": "all"
  }
];

const store = createStore({ dataFile: DB_FILE });
function freshDb() {
  const now = new Date().toISOString();
  let admins = DEFAULT_ADMINS.map(a => ({ id: uid('adm_'), ...a, createdAt: now }));
  if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
    admins = [{ id: uid('adm_'), username: process.env.ADMIN_USERNAME, hall: 'all', ...hashPassword(process.env.ADMIN_PASSWORD), createdAt: now }];
  }
  console.log(`\n  Created new database with admin accounts: ${admins.map(a => `${a.username} (${a.hall})`).join(', ')}\n`);
  return { secret: crypto.randomBytes(32).toString('hex'), admins, occupants: [], quizzes: [], attempts: [] };
}
function saveDb() { store.save(db); }
// Upgrade older databases to the current shape
function migrate(d) {
  let changed = false;
  for (const a of d.admins) {
    if (!a.hall) { a.hall = /^ANG\//i.test(a.username) ? 'Angola' : /^MOZ\//i.test(a.username) ? 'Mozambique' : 'all'; changed = true; }
  }
  if (!d.admins.some(a => a.hall === 'all') && d.admins[0]) { d.admins[0].hall = 'all'; changed = true; }
  for (const q of d.quizzes) {
    if (!q.audience) { q.audience = 'both'; changed = true; }
    if (!q.answerMode) { q.answerMode = q.showAnswers === false ? 'hidden' : 'after_close'; delete q.showAnswers; changed = true; }
    if (q.strictMode === undefined) { q.strictMode = true; changed = true; }
    if (q.shareQuestions === undefined) { q.shareQuestions = true; changed = true; }
    if (q.questionsPerAttempt === undefined) { q.questionsPerAttempt = 0; changed = true; }   // 0 = everyone gets every question
    if (q.shuffleOptions === undefined) { q.shuffleOptions = false; changed = true; }
    if (q.countsOverall === undefined) { q.countsOverall = q.audience === 'both'; changed = true; } // v2.0
  }
  // v2.0 competition certificates
  if (!d.certs || typeof d.certs !== 'object') { d.certs = {}; changed = true; }
  if (!d.certs.awardApprovals) { d.certs.awardApprovals = {}; changed = true; }
  if (!Array.isArray(d.certs.awardWithheld)) { d.certs.awardWithheld = []; changed = true; }
  if (!d.certs.participation) { d.certs.participation = {}; changed = true; }
  if (!Array.isArray(d.certTemplates)) { d.certTemplates = []; changed = true; } // v2.0 uploaded certificate designs
  if (migrateFinal(d)) changed = true;     // v2.3 the multi-round Grand Final (+ db.judges)
  if (!Array.isArray(d.bank)) { d.bank = []; changed = true; }                // question bank
  if (!Array.isArray(d.removed)) { d.removed = []; changed = true; }          // deleted occupants (blocked from signing up again)
  if (!d.dismissed || typeof d.dismissed !== 'object') { d.dismissed = {}; changed = true; } // dismissed suggestions per hall
  if (!Array.isArray(d.dictionary)) { d.dictionary = []; changed = true; }    // words the English checker should accept
  return changed;
}
let db = null; // loaded in start() below

/* ------------------------------ Tokens ----------------------------- */
function signToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + TOKEN_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', db.secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}
function readToken(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', db.secret).update(body).digest('base64url');
  if (!sig || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}
function auth(role) {
  return (req, res, next) => {
    const raw = req.headers['x-auth-token'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || (req.body && req.body._token);
    if (!raw) return res.status(401).json({ error: 'You are not logged in.', code: 'NO_TOKEN' });
    const data = readToken(raw);
    if (!data || data.role !== role) return res.status(401).json({ error: 'Your session has expired. Please log in again.', code: 'BAD_TOKEN' });
    if (role === 'admin') {
      req.admin = db.admins.find(a => a.id === data.id);
      if (!req.admin) return res.status(401).json({ error: 'Admin account not found.' });
    } else if (role === 'judge') {
      req.judge = (db.judges || []).find(j => j.id === data.id);
      if (!req.judge) return res.status(401).json({ error: 'This judge account has been removed.', code: 'ACCOUNT_REMOVED' });
    } else {
      req.occupant = db.occupants.find(o => o.id === data.id);
      if (!req.occupant) return res.status(401).json({ error: 'This account has been removed by the hall admin.', code: 'ACCOUNT_REMOVED' });
    }
    next();
  };
}
const superOnly = (req, res, next) => req.admin.hall === 'all' ? next() : res.status(403).json({ error: 'Only the super admin can do this.' });

/* ----------------------------- Helpers ----------------------------- */
const clean = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const normMatric = v => clean(v, 40).toUpperCase().replace(/\s+/g, '');
const normPhone = v => String(v || '').replace(/\D/g, '').replace(/^234/, '0');
const normName = v => String(v || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').sort().join(' ');
const REMOVED_MSG = 'This account was removed by the hall admin and can no longer be used. If this is a mistake, contact your hall admin.';
const matricKey = m => String(m || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); // 'ANG/26/002' == 'ang 26 002' == 'ANG-26-002'
const isRemoved = m => db.removed.some(r => matricKey(r.matricNo) === matricKey(m));
const otherHall = h => h === 'Angola' ? 'Mozambique' : 'Angola';

function quizStatus(q, now = Date.now()) {
  if (!q.published) return 'draft';
  if (q.startAt && now < new Date(q.startAt).getTime()) return 'upcoming';
  if (q.endAt && now > new Date(q.endAt).getTime()) return 'closed';
  return 'open';
}
const totalPoints = q => q.questions.reduce((s, x) => s + (Number(x.points) || 1), 0);
const normText = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const normRoom = r => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// How many questions each person gets (a random draw from the pool when the admin set a limit)
const perPerson = q => (q.questionsPerAttempt > 0 && q.questionsPerAttempt < q.questions.length ? q.questionsPerAttempt : q.questions.length);
const estPoints = q => (perPerson(q) === q.questions.length ? totalPoints(q) : Math.round((totalPoints(q) / q.questions.length) * perPerson(q)));
// The questions that belong to an attempt, in the order the occupant sees them
function attemptQuestionIds(a, quiz) {
  const exists = new Set(quiz.questions.map(q => q.id));
  const base = (a.order || []).filter(id => exists.has(id));
  if (a.subset) return base;
  const inBase = new Set(base);
  return base.concat(quiz.questions.map(q => q.id).filter(id => !inBase.has(id)));
}
// Option order shown to this occupant (array of original option indexes)
function optionPerm(a, q) {
  const p = a.optionOrders && a.optionOrders[q.id];
  if (Array.isArray(p) && p.length === q.options.length && new Set(p).size === p.length && p.every(i => i >= 0 && i < q.options.length)) return p;
  return q.options.map((_, i) => i);
}
/* ===================== HARD SHUFFLE (v1.5.1) =====================
   Every occupant gets a different quiz. For each new attempt we look at everyone who already
   started this quiz and weigh how "close" they are to the new person:
     roommates (same hall + room)  -> 10   (they sit together)
     started within 20 minutes     ->  5   (likely taking it side by side right now)
     same department, same hall    ->  3   (classmates who study / sit together)
     anyone else                   ->  1
   Then:
     1. WHICH questions  - least overlap with close people (roommates first), not seen in earlier quizzes,
                           and every question used about equally.
     2. ORDER            - a question shared with someone close is moved to a different position
                           (no "we both had it as number 5").
     3. OPTIONS          - the correct answer is moved to the letter (A/B/C/D) used least for that question
                           by close people, and the letters of correct answers are balanced inside each
                           quiz (no "all C"). "All/None of the above" stays last; questions whose options
                           mention letters ("Both A and B") are never shuffled, so they stay correct.
   All randomness uses crypto.randomInt (cryptographically secure Fisher–Yates). */
const rnd = () => crypto.randomInt(1 << 30) / (1 << 30);
const PIN_OPT_RE = /^\s*(all|none|any|both|neither)\s+(of\s+)?(the\s+)?(above|below|these|options|answers)\b/i;
const LETTER_REF_RE = /\b(?:options?\s+)?[A-F]\s*(?:,|and|&|or)\s*(?:options?\s+)?[A-F]\b|\b(?:only|options?)\s+[A-F]\b/;
function optionRules(q) {
  if (q.options.some(o => LETTER_REF_RE.test(o))) return { fixed: true, pinned: [] };
  return { fixed: false, pinned: q.options.map((o, i) => (PIN_OPT_RE.test(o) ? i : -1)).filter(i => i >= 0) };
}
function closeness(me, other, otherStarted, nowMs) {
  if (!other) return { room: false, w: 1 };
  const room = !!(normRoom(me.room) && other.hall === me.hall && normRoom(other.room) === normRoom(me.room));
  let w = 1;
  if (room) w = 10;
  else if (Math.abs(nowMs - new Date(otherStarted).getTime()) < 20 * 60 * 1000) w = 5;
  else if (me.department && other.department && other.hall === me.hall && normText(other.department) === normText(me.department)) w = 3;
  return { room, w };
}
function drawQuestions(quiz, occupant) {
  const nowMs = Date.now();
  const ids = quiz.questions.map(q => q.id);
  const qById = Object.fromEntries(quiz.questions.map(q => [q.id, q]));
  const n = perPerson(quiz);
  const subset = n < ids.length;

  // Everyone who already started this quiz, with how close they are to this occupant
  const others = [];
  for (const a of db.attempts) {
    if (a.quizId !== quiz.id || a.occupantId === occupant.id) continue;
    const o = db.occupants.find(x => x.id === a.occupantId);
    const c = closeness(occupant, o, a.startedAt, nowMs);
    const list = attemptQuestionIds(a, quiz);
    others.push({ a, ...c, list, set: new Set(list), shared: 0 });
  }

  // ---------- 1. WHICH questions ----------
  let picked;
  if (!subset) picked = ids.slice();
  else {
    const keyOf = q => q.bankId || normText(q.text);
    const seen = new Set();
    for (const a of db.attempts) {
      if (a.occupantId !== occupant.id || a.quizId === quiz.id) continue;
      const q2 = db.quizzes.find(x => x.id === a.quizId); if (!q2) continue;
      const byId = Object.fromEntries(q2.questions.map(x => [x.id, x]));
      for (const id of attemptQuestionIds(a, q2)) if (byId[id]) seen.add(keyOf(byId[id]));
    }
    const served = {};
    others.forEach(x => x.list.forEach(id => { served[id] = (served[id] || 0) + 1; }));
    const holders = {}; // question id -> attempts (others) that contain it
    others.forEach(x => x.list.forEach(id => (holders[id] || (holders[id] = [])).push(x)));
    const pool = quiz.questions.map(q => ({ id: q.id, seen: seen.has(keyOf(q)) ? 1 : 0, served: served[q.id] || 0, r: rnd() }));
    picked = [];
    while (picked.length < n && pool.length) {
      let best = -1, bc = null;
      for (let k = 0; k < pool.length; k++) {
        const c = pool[k];
        let room = 0, near = 0;
        for (const h of holders[c.id] || []) { const sq = (h.shared + 1) * (h.shared + 1); if (h.room) room += sq; else near += h.w * sq; }
        const cost = [room, c.seen, near, c.served, c.r];
        if (!bc || lexLess(cost, bc)) { best = k; bc = cost; }
      }
      const c = pool.splice(best, 1)[0];
      for (const h of holders[c.id] || []) h.shared++;
      picked.push(c.id);
    }
  }

  // ---------- 2. ORDER ----------
  let order;
  if (!quiz.shuffleQuestions) order = ids.filter(id => picked.includes(id));
  else {
    const posCost = {}; // qid -> {position: weight}
    others.forEach(x => x.list.forEach((id, pos) => { const m = posCost[id] || (posCost[id] = {}); m[pos] = (m[pos] || 0) + x.w * x.w; }));
    const pc = (id, pos) => (posCost[id] && posCost[id][pos]) || 0;
    order = shuffle(picked);
    const L = order.length, tries = Math.min(20000, L * L * 8);
    for (let t = 0; t < tries && L > 1; t++) {
      const i = crypto.randomInt(L), j = crypto.randomInt(L);
      if (i === j) continue;
      const d = pc(order[i], j) + pc(order[j], i) - pc(order[i], i) - pc(order[j], j);
      if (d < 0 || (d === 0 && rnd() < 0.5)) [order[i], order[j]] = [order[j], order[i]];
    }
  }

  // ---------- 3. OPTIONS ----------
  let optionOrders;
  if (quiz.shuffleOptions) {
    optionOrders = {};
    const letterUse = {}; // correct-answer positions used so far in THIS attempt
    for (const id of order) {
      const q = qById[id], k = q.options.length;
      const rules = optionRules(q);
      if (rules.fixed) { optionOrders[id] = q.options.map((_, i) => i); continue; }
      const pinned = new Set(rules.pinned);
      const freePos = [...Array(k).keys()].filter(p => !pinned.has(p));
      const freeOpts = freePos.slice(); // same index set: pinned options keep their own position
      // How close people saw this question's options
      const theirPerms = [];
      const ansPosCost = Array(k).fill(0);
      for (const x of others) {
        if (!x.set.has(id)) continue;
        const p = optionPerm(x.a, q);
        theirPerms.push({ p, w: x.w });
        ansPosCost[p.indexOf(q.answer)] += x.w * x.w;
      }
      const build = ansPos => {
        const perm = Array(k);
        pinned.forEach(p => { perm[p] = p; });
        let restPos = freePos, restOpts = freeOpts;
        if (ansPos !== null) { perm[ansPos] = q.answer; restPos = freePos.filter(p => p !== ansPos); restOpts = freeOpts.filter(o => o !== q.answer); }
        const sh = shuffle(restOpts);
        restPos.forEach((p, i) => { perm[p] = sh[i]; });
        return perm;
      };
      let ansPos = null;
      if (!pinned.has(q.answer) && freePos.length > 1) {
        let bc = null;
        for (const p of freePos) {
          const cost = [ansPosCost[p] + (letterUse[p] || 0) * 2, rnd()];
          if (!bc || lexLess(cost, bc)) { bc = cost; ansPos = p; }
        }
      }
      // try several random fillings, keep the one least similar to close people's
      let best = null, bestCost = Infinity;
      for (let t = 0; t < 8; t++) {
        const perm = build(ansPos);
        let cost = 0;
        for (const tp of theirPerms) { let same = 0; for (let i = 0; i < k; i++) if (tp.p[i] === perm[i]) same++; cost += tp.w * same; }
        if (cost < bestCost) { best = perm; bestCost = cost; }
      }
      optionOrders[id] = best;
      const shown = best.indexOf(q.answer);
      letterUse[shown] = (letterUse[shown] || 0) + 1;
    }
  }
  return { order, subset, optionOrders };
}
function lexLess(a, b) { for (let i = 0; i < a.length; i++) { if (a[i] < b[i]) return true; if (a[i] > b[i]) return false; } return false; }
const occupantCanSee = (o, q) => !o.test && q.published && (q.audience === 'both' || q.audience === o.hall); // test-mode accounts never see real quizzes
const adminCanSeeQuiz = (a, q) => a.hall === 'all' || q.audience === a.hall;
const adminCanSeeOccupant = (a, o) => a.hall === 'all' || o.hall === a.hall;
function correctionsAvailable(q, now = Date.now()) {
  if (q.answerMode === 'immediate') return true;
  if (q.answerMode === 'after_close') return quizStatus(q, now) === 'closed';
  return false;
}
function publicOccupant(o) {
  const { salt, hash, ...rest } = o;
  return rest;
}
const publicAdmin = a => ({ id: a.id, username: a.username, hall: a.hall, createdAt: a.createdAt, tourSeen: a.tourSeen || null });

function scoreAttempt(attempt, quiz) {
  const byId = Object.fromEntries(quiz.questions.map(q => [q.id, q]));
  const ids = attemptQuestionIds(attempt, quiz);
  let score = 0, correct = 0, total = 0;
  for (const id of ids) {
    const q = byId[id], pts = Number(q.points) || 1, ans = attempt.answers[id];
    total += pts;
    if (ans !== undefined && ans !== null && Number(ans) === Number(q.answer)) { score += pts; correct++; }
  }
  return { score, correct, total, questionCount: ids.length };
}
function finalize(attempt, quiz, now = Date.now(), reason = 'submitted') {
  if (attempt.submittedAt) return attempt;
  const end = Math.min(now, attempt.endsAt);
  Object.assign(attempt, scoreAttempt(attempt, quiz), {
    submittedAt: new Date(end).toISOString(),
    timeTakenSec: Math.max(0, Math.round((end - new Date(attempt.startedAt).getTime()) / 1000)),
    submitReason: reason,
    autoSubmitted: reason !== 'submitted',
  });
  return attempt;
}
// Auto-finalise any attempts whose timer has run out (e.g. student closed the browser)
function sweepExpired() {
  const now = Date.now();
  let changed = false;
  for (const a of db.attempts) {
    if (!a.submittedAt && now > a.endsAt + GRACE_MS) {
      const quiz = db.quizzes.find(q => q.id === a.quizId);
      if (quiz) { finalize(a, quiz, now, 'time_up'); changed = true; }
    }
  }
  if (changed) saveDb();
}
function sanitizeQuizInput(body, admin) {
  const errors = [];
  const title = clean(body.title, 150);
  if (!title) errors.push('Quiz title is required.');
  const timeLimit = Math.max(1, Math.min(600, parseInt(body.timeLimit, 10) || 10));
  const startAt = body.startAt ? new Date(body.startAt) : null;
  const endAt = body.endAt ? new Date(body.endAt) : null;
  if (startAt && isNaN(startAt)) errors.push('Invalid start date.');
  if (endAt && isNaN(endAt)) errors.push('Invalid end date.');
  if (startAt && endAt && endAt <= startAt) errors.push('End date must be after start date.');
  let audience = AUDIENCES.includes(body.audience) ? body.audience : 'both';
  if (admin.hall !== 'all') audience = admin.hall; // hall admins can only set quizzes for their own hall
  const answerMode = ANSWER_MODES.includes(body.answerMode) ? body.answerMode : 'after_close';
  const qs = Array.isArray(body.questions) ? body.questions : [];
  if (!qs.length) errors.push('Add at least one question.');
  const questions = qs.map((q, i) => {
    const options = (Array.isArray(q.options) ? q.options : []).map(o => clean(o, 500)).filter(Boolean);
    const text = clean(q.text, 2000);
    const answer = parseInt(q.answer, 10);
    if (!text) errors.push(`Question ${i + 1} has no text.`);
    if (options.length < 2) errors.push(`Question ${i + 1} needs at least 2 options.`);
    if (isNaN(answer) || answer < 0 || answer >= options.length) errors.push(`Question ${i + 1} has no valid correct answer selected.`);
    return {
      id: q.id && /^q_[a-f0-9]+$/.test(q.id) ? q.id : uid('q_'),
      text, options, answer,
      explanation: clean(q.explanation, 1000),
      points: Math.max(1, Math.min(100, parseInt(q.points, 10) || 1)),
      ...(q.bankId && /^bq_[a-f0-9]+$/.test(q.bankId) ? { bankId: q.bankId } : {}),
      ...(q.origin && typeof q.origin === 'object' ? { origin: { questionId: clean(q.origin.questionId, 40), quizId: clean(q.origin.quizId, 40), hall: clean(q.origin.hall, 20), title: clean(q.origin.title, 150) } } : {}),
    };
  });
  let questionsPerAttempt = Math.max(0, parseInt(body.questionsPerAttempt, 10) || 0);
  if (questionsPerAttempt > questions.length && questions.length) errors.push(`You set ${questionsPerAttempt} questions per person, but the quiz only has ${questions.length}. Add more questions or lower the number.`);
  if (questionsPerAttempt >= questions.length) questionsPerAttempt = 0;
  return {
    errors,
    data: {
      title, description: clean(body.description, 1000), timeLimit,
      questionsPerAttempt, shuffleOptions: body.shuffleOptions !== false,
      startAt: startAt ? startAt.toISOString() : null,
      endAt: endAt ? endAt.toISOString() : null,
      audience, answerMode,
      shuffleQuestions: body.shuffleQuestions !== false,
      strictMode: body.strictMode !== false,
      shareQuestions: body.shareQuestions !== false,
      showLeaderboard: body.showLeaderboard !== false,
      countsOverall: body.countsOverall !== undefined ? !!body.countsOverall : audience === 'both',
      questions,
    },
  };
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function rankRows(rows) {
  rows.sort((x, y) => y.score - x.score || (x.timeTakenSec ?? 0) - (y.timeTakenSec ?? 0));
  let rank = 0, prev = null;
  rows.forEach((r, i) => { const key = `${r.score}|${r.timeTakenSec}`; if (key !== prev) rank = i + 1; r.rank = rank; prev = key; });
  return rows;
}
function leaderboardFor(quiz) {
  const rows = rankRows(db.attempts.filter(a => a.quizId === quiz.id && a.submittedAt).map(a => {
    const o = db.occupants.find(x => x.id === a.occupantId);
    return { attemptId: a.id, occupantId: a.occupantId, name: o ? o.fullName : 'Removed occupant', hall: o ? o.hall : '-', score: a.score, total: a.total, timeTakenSec: a.timeTakenSec };
  }));
  const halls = HALLS.map(h => {
    const hr = rows.filter(r => r.hall === h);
    const pts = hr.reduce((s, r) => s + r.score, 0);
    const possible = hr.reduce((s, r) => s + r.total, 0);
    return { hall: h, participants: hr.length, points: pts, average: possible ? Math.round((pts / possible) * 1000) / 10 : 0 };
  });
  return { rows, halls };
}
// Overall ranking of the occupants of one hall (all quizzes that hall can see and that count)
function hallRanking(hall) {
  const countedIds = new Set(db.quizzes.filter(q => q.published && q.showLeaderboard && (q.audience === 'both' || q.audience === hall)).map(q => q.id));
  const totals = {};
  for (const a of db.attempts) {
    if (!a.submittedAt || !countedIds.has(a.quizId)) continue;
    const o = db.occupants.find(x => x.id === a.occupantId);
    if (!o || o.hall !== hall) continue;
    const t = totals[o.id] || (totals[o.id] = { occupantId: o.id, name: o.fullName, hall: o.hall, score: 0, total: 0, quizzes: 0, timeTakenSec: 0 });
    t.score += a.score; t.total += a.total; t.quizzes++; t.timeTakenSec += a.timeTakenSec || 0;
  }
  return rankRows(Object.values(totals));
}
// Overall hall standings across all published quizzes that count towards standings
function hallStandings() {
  const st = HALLS.map(h => ({ hall: h, occupants: db.occupants.filter(o => o.hall === h && !o.test).length, points: 0, participants: 0, possible: 0 }));
  for (const q of db.quizzes.filter(q => q.published && q.showLeaderboard)) {
    for (const a of db.attempts.filter(a => a.quizId === q.id && a.submittedAt)) {
      const o = db.occupants.find(x => x.id === a.occupantId);
      const s = o && st.find(x => x.hall === o.hall);
      if (s) { s.points += a.score; s.participants++; s.possible += a.total; }
    }
  }
  st.forEach(s => { s.average = s.possible ? Math.round((s.points / s.possible) * 1000) / 10 : 0; delete s.possible; });
  return st;
}

/* ------------------------------- App ------------------------------- */
const app = express();
app.set('trust proxy', 1);
app.use(compression());
// Tiny endpoint for uptime pingers (cron-job.org / UptimeRobot) so the free server doesn't fall asleep
app.get('/healthz', (req, res) => { res.set('Cache-Control', 'no-store'); res.type('text').send(db ? 'ok' : 'starting'); });
// Super admin: restore a backup (bigger size limit than normal requests)
app.post('/api/admin/restore', express.json({ limit: '60mb' }), (req, res, next) => auth('admin')(req, res, next), (req, res) => {
  if (req.admin.hall !== 'all') return res.status(403).json({ error: 'Only the super admin can do this.' });
  const d = req.body && req.body.data;
  if (!d || !['admins', 'occupants', 'quizzes', 'attempts'].every(k => Array.isArray(d[k])) || !d.admins.length)
    return res.status(400).json({ error: 'This is not a valid AngloMoz backup file.' });
  if (!d.admins.every(a => a && a.id && a.username && a.salt && a.hash)) return res.status(400).json({ error: 'The backup file is damaged (admin accounts are incomplete).' });
  const restored = { secret: db.secret, admins: d.admins, occupants: d.occupants, quizzes: d.quizzes, attempts: d.attempts, removed: d.removed || [], dismissed: d.dismissed || {}, dictionary: d.dictionary || [], bank: Array.isArray(d.bank) ? d.bank : [], certs: d.certs, certTemplates: Array.isArray(d.certTemplates) ? d.certTemplates : [], final: d.final && typeof d.final === 'object' ? d.final : undefined, judges: Array.isArray(d.judges) ? d.judges : [] };
  migrate(restored);
  db = restored;
  saveDb();
  console.log(`[restore] ${req.admin.username} restored a backup: ${db.occupants.length} occupants, ${db.quizzes.length} quizzes, ${db.attempts.length} attempts`);
  res.json({ ok: true, counts: { occupants: db.occupants.length, quizzes: db.quizzes.length, attempts: db.attempts.length } });
});
const jsonSmall = express.json({ limit: '2mb', type: ['application/json', 'text/plain'] });
// Certificate design uploads carry an image, so they get their own bigger limit (see cert-templates below)
app.use((req, res, next) => (req.method === 'PUT' && req.path.startsWith('/api/admin/cert-templates/') ? next() : jsonSmall(req, res, next)));
// Simple request log (helps diagnose problems)
app.use((req, res, next) => {
  const t = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/img/') || req.path === '/healthz') return;
    console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - t}ms)${req.headers['x-auth-token'] ? ' [token]' : ''}`);
  });
  next();
});
app.use((req, res, next) => { if (req.path.startsWith('/api/')) { sweepExpired(); sweepFinal(); } next(); });

/* Public */
app.get('/api/public/overview', (req, res) => {
  const now = Date.now();
  // Only quizzes for BOTH halls are listed publicly; hall-only quizzes stay private to that hall
  const quizzes = db.quizzes
    .filter(q => q.published && q.audience === 'both' && quizStatus(q, now) !== 'closed')
    .sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0))
    .slice(0, 5)
    .map(q => ({ title: q.title, status: quizStatus(q, now), startAt: q.startAt, endAt: q.endAt, timeLimit: q.timeLimit }));
  res.json({ halls: hallStandings(), quizzes, champions: officialChampions(), serverNow: now });
});

/* Occupant auth */
app.post('/api/occupant/signup', (req, res) => {
  const b = req.body || {};
  const fullName = clean(b.fullName, 100);
  const matricNo = normMatric(b.matricNo);
  const hall = HALLS.find(h => h.toLowerCase() === clean(b.hall).toLowerCase());
  const room = clean(b.room, 30);
  const phone = clean(b.phone, 20);
  const email = clean(b.email, 120).toLowerCase();
  const department = clean(b.department, 100);
  const password = String(b.password || '');
  if (!fullName || fullName.length < 3) return res.status(400).json({ error: 'Please enter your full name.' });
  if (!matricNo || matricNo.length < 4) return res.status(400).json({ error: 'Please enter a valid matric / registration number.' });
  if (!hall) return res.status(400).json({ error: 'Please select your hall (Angola or Mozambique).' });
  if (!room) return res.status(400).json({ error: 'Please enter your room number / block.' });
  if (phone && !/^[+0-9\s-]{7,20}$/.test(phone)) return res.status(400).json({ error: 'Phone number looks invalid.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Email address looks invalid.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (isRemoved(matricNo)) return res.status(403).json({ error: REMOVED_MSG, code: 'ACCOUNT_REMOVED' });
  if (db.occupants.some(o => matricKey(o.matricNo) === matricKey(matricNo))) return res.status(409).json({ error: 'This matric number is already registered. Please log in.' });
  if (email && db.occupants.some(o => o.email && o.email === email)) return res.status(409).json({ error: 'This email is already used by another account. Please log in instead.' });
  if (phone && db.occupants.some(o => o.phone && normPhone(o.phone) === normPhone(phone))) return res.status(409).json({ error: 'This phone number is already used by another account. Please log in instead.' });
  const occupant = { id: uid('occ_'), fullName, matricNo, hall, room, phone, email, department, ...hashPassword(password), createdAt: new Date().toISOString() };
  db.occupants.push(occupant);
  saveDb();
  res.json({ token: signToken({ role: 'occupant', id: occupant.id }), occupant: publicOccupant(occupant) });
});
app.post('/api/occupant/login', (req, res) => {
  const m = normMatric(req.body?.matricNo);
  const o = db.occupants.find(x => x.matricNo === m) || db.occupants.find(x => matricKey(x.matricNo) === matricKey(m));
  if (!o && isRemoved(m)) return res.status(403).json({ error: REMOVED_MSG, code: 'ACCOUNT_REMOVED' });
  if (!o || !verifyPassword(req.body?.password || '', o.salt, o.hash)) return res.status(401).json({ error: 'Incorrect matric number or password.' });
  res.json({ token: signToken({ role: 'occupant', id: o.id }), occupant: publicOccupant(o) });
});
app.get('/api/occupant/me', auth('occupant'), (req, res) => res.json({ occupant: publicOccupant(req.occupant) }));

app.get('/api/occupant/quizzes', auth('occupant'), (req, res) => {
  const now = Date.now();
  const order = { open: 0, upcoming: 1, closed: 2 };
  const list = db.quizzes.filter(q => occupantCanSee(req.occupant, q)).map(q => {
    const a = db.attempts.find(x => x.quizId === q.id && x.occupantId === req.occupant.id);
    return {
      id: q.id, title: q.title, description: q.description, timeLimit: q.timeLimit,
      startAt: q.startAt, endAt: q.endAt, status: quizStatus(q, now), audience: q.audience,
      questionCount: perPerson(q), poolSize: q.questions.length, totalPoints: estPoints(q),
      showLeaderboard: q.showLeaderboard, strictMode: q.strictMode, answerMode: q.answerMode,
      correctionsAvailable: correctionsAvailable(q, now),
      attempt: a ? { id: a.id, submitted: !!a.submittedAt, score: a.score, total: a.total, endsAt: a.endsAt, submitReason: a.submitReason } : null,
    };
  }).sort((a, b) => order[a.status] - order[b.status] || new Date(b.startAt || 0) - new Date(a.startAt || 0));
  res.json({ quizzes: list, serverNow: now });
});

// Data for the occupant home screen: hall standings, my hall's ranking, my stats, leaderboards available
app.get('/api/occupant/home', auth('occupant'), (req, res) => {
  const me = req.occupant;
  const counted = db.quizzes.filter(q => occupantCanSee(me, q) && q.showLeaderboard);
  const ranking = hallRanking(me.hall).map(r => ({ ...r, me: r.occupantId === me.id }));
  const badges = computeBadges(me);
  const mine = ranking.find(r => r.me) || null;
  res.json({
    standings: hallStandings(),
    hallRanking: ranking.slice(0, 50),
    myRank: mine ? { rank: mine.rank, score: mine.score, total: mine.total, quizzes: mine.quizzes, of: ranking.length } : null,
    overall: (() => { const st = awardState(); const meRow = st.rows.find(r => r.occupantId === me.id);
      return { approved: st.approved, closedQuizzes: st.quizzes.length, stillOpen: st.notClosed.length, topAwards: TOP_AWARDS, of: st.participants,
        rows: st.rows.slice(0, 10).map(r => ({ rank: r.rank, name: r.name, hall: r.hall, score: r.score, total: r.total, quizzes: r.quizzes, me: r.occupantId === me.id })),
        me: meRow ? { rank: meRow.rank, score: meRow.score, total: meRow.total, quizzes: meRow.quizzes, me: true, name: meRow.name, hall: meRow.hall } : null }; })(),
    badges: { earned: badges.filter(b => b.earned).map(b => ({ id: b.id, icon: b.icon, name: b.name })), total: badges.length },
    boards: counted
      .filter(q => quizStatus(q) !== 'upcoming')
      .sort((a, b) => new Date(b.startAt || b.createdAt) - new Date(a.startAt || a.createdAt))
      .map(q => ({ id: q.id, title: q.title, audience: q.audience, status: quizStatus(q) })),
  });
});

app.post('/api/occupant/quizzes/:id/start', auth('occupant'), (req, res) => {
  const quiz = db.quizzes.find(q => q.id === req.params.id);
  if (!quiz || !occupantCanSee(req.occupant, quiz)) return res.status(404).json({ error: 'Quiz not found.' });
  const now = Date.now();
  let attempt = db.attempts.find(a => a.quizId === quiz.id && a.occupantId === req.occupant.id);
  if (attempt && attempt.submittedAt) return res.status(409).json({ error: 'You have already taken this quiz. Each quiz can only be taken once.', attemptId: attempt.id });
  if (!attempt) {
    const status = quizStatus(quiz, now);
    if (status === 'upcoming') return res.status(403).json({ error: 'This quiz has not started yet.' });
    if (status === 'closed') return res.status(403).json({ error: 'This quiz is closed.' });
    let endsAt = now + quiz.timeLimit * 60000;
    if (quiz.endAt) endsAt = Math.min(endsAt, new Date(quiz.endAt).getTime());
    const drawn = drawQuestions(quiz, req.occupant);
    attempt = {
      id: uid('att_'), quizId: quiz.id, occupantId: req.occupant.id,
      startedAt: new Date(now).toISOString(), endsAt, order: drawn.order, subset: drawn.subset,
      ...(drawn.optionOrders ? { optionOrders: drawn.optionOrders } : {}),
      answers: {}, tabSwitches: 0, submittedAt: null,
    };
    db.attempts.push(attempt);
    saveDb();
  }
  const byId = Object.fromEntries(quiz.questions.map(q => [q.id, q]));
  const ids = attemptQuestionIds(attempt, quiz);
  const answers = {};
  for (const [id, v] of Object.entries(attempt.answers)) if (byId[id]) answers[id] = optionPerm(attempt, byId[id]).indexOf(v);
  res.json({
    attemptId: attempt.id,
    quiz: { id: quiz.id, title: quiz.title, description: quiz.description, timeLimit: quiz.timeLimit, strictMode: quiz.strictMode },
    questions: ids.map(id => { const q = byId[id], p = optionPerm(attempt, q); return { id, text: q.text, options: p.map(i => q.options[i]), points: q.points }; }),
    answers, endsAt: attempt.endsAt, serverNow: now,
  });
});

function ownAttempt(req, res) {
  const a = db.attempts.find(x => x.id === req.params.id && x.occupantId === req.occupant.id);
  if (!a) { res.status(404).json({ error: 'Attempt not found.' }); return null; }
  return a;
}
app.put('/api/occupant/attempts/:id/answer', auth('occupant'), (req, res) => {
  const a = ownAttempt(req, res); if (!a) return;
  if (a.submittedAt) return res.status(409).json({ error: 'This quiz has already been submitted.' });
  if (Date.now() > a.endsAt + GRACE_MS) return res.status(403).json({ error: 'Time is up.' });
  const quiz = db.quizzes.find(q => q.id === a.quizId);
  const q = quiz && quiz.questions.find(x => x.id === req.body?.questionId);
  if (!q || !attemptQuestionIds(a, quiz).includes(q.id)) return res.status(400).json({ error: 'Invalid question.' });
  const idx = req.body.optionIndex;
  if (idx === null) delete a.answers[q.id];
  else {
    const n = parseInt(idx, 10);
    if (isNaN(n) || n < 0 || n >= q.options.length) return res.status(400).json({ error: 'Invalid option.' });
    a.answers[q.id] = optionPerm(a, q)[n];
  }
  saveDb();
  res.json({ ok: true });
});
// Called when the occupant leaves the quiz page (tab switch, app switch, refresh, close).
// In strict mode the attempt is submitted immediately.
app.post('/api/occupant/attempts/:id/leave', auth('occupant'), (req, res) => {
  const a = ownAttempt(req, res); if (!a) return;
  const quiz = db.quizzes.find(q => q.id === a.quizId);
  if (!a.submittedAt) {
    a.tabSwitches = (a.tabSwitches || 0) + 1;
    if (quiz && quiz.strictMode) finalize(a, quiz, Date.now(), 'left_page');
    saveDb();
  }
  res.json({ ok: true, submitted: !!a.submittedAt });
});
app.post('/api/occupant/attempts/:id/submit', auth('occupant'), (req, res) => {
  const a = ownAttempt(req, res); if (!a) return;
  const quiz = db.quizzes.find(q => q.id === a.quizId);
  if (!quiz) return res.status(404).json({ error: 'Quiz no longer exists.' });
  if (!a.submittedAt) { finalize(a, quiz, Date.now(), req.body?.auto ? 'time_up' : 'submitted'); saveDb(); }
  res.json({ ok: true });
});
app.get('/api/occupant/attempts/:id/result', auth('occupant'), (req, res) => {
  const a = ownAttempt(req, res); if (!a) return;
  if (!a.submittedAt) return res.status(409).json({ error: 'Quiz not yet submitted.' });
  const quiz = db.quizzes.find(q => q.id === a.quizId);
  if (!quiz) return res.status(404).json({ error: 'Quiz no longer exists.' });
  let rank = null, participants = 0;
  if (quiz.showLeaderboard) {
    const lb = leaderboardFor(quiz);
    participants = lb.rows.length;
    rank = (lb.rows.find(r => r.attemptId === a.id) || {}).rank || null;
  }
  const available = correctionsAvailable(quiz);
  const out = {
    quiz: { id: quiz.id, title: quiz.title, answerMode: quiz.answerMode, endAt: quiz.endAt, showLeaderboard: quiz.showLeaderboard, audience: quiz.audience },
    score: a.score, total: a.total, correct: a.correct, questionCount: a.questionCount,
    answered: Object.keys(a.answers).length,
    timeTakenSec: a.timeTakenSec, submitReason: a.submitReason || (a.autoSubmitted ? 'time_up' : 'submitted'),
    rank, participants, correctionsAvailable: available,
  };
  if (available) {
    const byId = Object.fromEntries(quiz.questions.map(q => [q.id, q]));
    out.review = attemptQuestionIds(a, quiz).map(id => {
      const q = byId[id], p = optionPerm(a, q), ch = a.answers[id];
      return { text: q.text, options: p.map(i => q.options[i]), answer: p.indexOf(q.answer), explanation: q.explanation || '', chosen: ch === undefined || ch === null ? null : p.indexOf(ch), points: q.points };
    });
  }
  // Badges unlocked by this quiz
  const before = new Set(computeBadges(req.occupant, a.id).filter(b => b.earned).map(b => b.id));
  out.newBadges = computeBadges(req.occupant).filter(b => b.earned && !before.has(b.id) && b.id !== 'hero').map(b => ({ id: b.id, icon: b.icon, name: b.name, desc: b.desc }));
  const pc = db.certs.participation[req.occupant.id];
  out.certNote = pc ? 'Your Certificate of Participation is ready on your Profile page.' : `Your Certificate of Participation will be on your Profile page once the ${req.occupant.hall} Hall admin approves it.`;
  res.json(out);
});
app.get('/api/occupant/leaderboard/:quizId', auth('occupant'), (req, res) => {
  const quiz = db.quizzes.find(q => q.id === req.params.quizId);
  if (!quiz || !occupantCanSee(req.occupant, quiz)) return res.status(404).json({ error: 'Quiz not found.' });
  if (!quiz.showLeaderboard) return res.status(403).json({ error: 'The leaderboard for this quiz is hidden by the admin.' });
  const lb = leaderboardFor(quiz);
  res.json({
    quiz: { id: quiz.id, title: quiz.title, audience: quiz.audience, status: quizStatus(quiz) },
    halls: lb.halls,
    rows: lb.rows.slice(0, 100).map(({ attemptId, ...r }) => ({ ...r, me: r.occupantId === req.occupant.id })),
  });
});

/* Admin */
app.post('/api/admin/login', (req, res) => {
  const username = clean(req.body?.username, 60).toLowerCase();
  const a = db.admins.find(x => x.username.toLowerCase() === username);
  if (!a || !verifyPassword(req.body?.password || '', a.salt, a.hash)) return res.status(401).json({ error: 'Incorrect username or password.' });
  res.json({ token: signToken({ role: 'admin', id: a.id }), admin: publicAdmin(a) });
});
app.get('/api/admin/me', auth('admin'), (req, res) => res.json({ admin: publicAdmin(req.admin) }));
app.post('/api/admin/password', auth('admin'), (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!verifyPassword(currentPassword || '', req.admin.salt, req.admin.hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  if (String(newPassword || '').length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  Object.assign(req.admin, hashPassword(newPassword));
  saveDb();
  res.json({ ok: true });
});
app.get('/api/admin/admins', auth('admin'), (req, res) => {
  res.json({ admins: (req.admin.hall === 'all' ? db.admins : [req.admin]).map(publicAdmin) });
});
app.post('/api/admin/admins', auth('admin'), superOnly, (req, res) => {
  const username = clean(req.body?.username, 60);
  const password = String(req.body?.password || '');
  const hall = ['all', ...HALLS].includes(req.body?.hall) ? req.body.hall : 'all';
  if (!/^[a-zA-Z0-9_.@\/-]{3,60}$/.test(username)) return res.status(400).json({ error: 'Username must be 3+ characters (letters, numbers, / _ . @ -).' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (db.admins.some(a => a.username.toLowerCase() === username.toLowerCase())) return res.status(409).json({ error: 'That username already exists.' });
  db.admins.push({ id: uid('adm_'), username, hall, ...hashPassword(password), createdAt: new Date().toISOString() });
  saveDb();
  res.json({ ok: true });
});
app.patch('/api/admin/admins/:id', auth('admin'), superOnly, (req, res) => {
  const a = db.admins.find(x => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: 'Admin not found.' });
  const hall = req.body?.hall;
  if (!['all', ...HALLS].includes(hall)) return res.status(400).json({ error: 'Invalid hall.' });
  if (a.hall === 'all' && hall !== 'all' && db.admins.filter(x => x.hall === 'all').length <= 1) return res.status(400).json({ error: 'There must be at least one super admin.' });
  a.hall = hall;
  if (req.body?.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    Object.assign(a, hashPassword(req.body.password));
  }
  saveDb();
  res.json({ ok: true });
});
app.get('/api/admin/backup', auth('admin'), superOnly, (req, res) => {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  res.set('Content-Disposition', `attachment; filename="anglomoz-backup-${stamp}.json"`);
  res.json({ app: 'anglomoz', version: 1, exportedAt: new Date().toISOString(), data: { ...db, secret: undefined } });
});
app.delete('/api/admin/admins/:id', auth('admin'), superOnly, (req, res) => {
  if (req.params.id === req.admin.id) return res.status(400).json({ error: "You can't delete your own account." });
  const a = db.admins.find(x => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: 'Admin not found.' });
  db.admins = db.admins.filter(x => x.id !== a.id);
  saveDb();
  res.json({ ok: true });
});

app.get('/api/admin/stats', auth('admin'), (req, res) => {
  const now = Date.now();
  const A = req.admin;
  const quizzes = db.quizzes.filter(q => adminCanSeeQuiz(A, q));
  const qids = new Set(quizzes.map(q => q.id));
  const occupants = db.occupants.filter(o => !o.test && adminCanSeeOccupant(A, o));
  const attempts = db.attempts.filter(a => qids.has(a.quizId));
  res.json({
    suggestions: suggestionsFor(A).fresh, removedCount: db.removed.filter(r => A.hall === 'all' || r.hall === A.hall).length,
    scope: A.hall,
    occupants: occupants.length,
    byHall: HALLS.filter(h => A.hall === 'all' || h === A.hall).map(h => ({ hall: h, count: occupants.filter(o => o.hall === h).length })),
    quizzes: quizzes.length,
    openQuizzes: quizzes.filter(q => quizStatus(q, now) === 'open').length,
    submissions: attempts.filter(a => a.submittedAt).length,
    inProgress: attempts.filter(a => !a.submittedAt).length,
    standings: hallStandings(),
    recent: attempts.filter(a => a.submittedAt).sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt)).slice(0, 8).map(a => {
      const o = db.occupants.find(x => x.id === a.occupantId); const q = db.quizzes.find(x => x.id === a.quizId);
      return { name: o?.fullName || 'Removed', hall: o?.hall || '-', quiz: q?.title || 'Deleted quiz', score: a.score, total: a.total, submittedAt: a.submittedAt, submitReason: a.submitReason };
    }),
  });
});

function findQuizForAdmin(req, res) {
  const q = db.quizzes.find(x => x.id === req.params.id);
  if (!q || !adminCanSeeQuiz(req.admin, q)) { res.status(404).json({ error: 'Quiz not found.' }); return null; }
  return q;
}
app.get('/api/admin/quizzes', auth('admin'), (req, res) => {
  const now = Date.now();
  res.json({
    quizzes: db.quizzes.filter(q => adminCanSeeQuiz(req.admin, q)).map(q => ({
      id: q.id, title: q.title, description: q.description, timeLimit: q.timeLimit, startAt: q.startAt, endAt: q.endAt,
      audience: q.audience, answerMode: q.answerMode, strictMode: q.strictMode,
      published: q.published, status: quizStatus(q, now), questionCount: q.questions.length, totalPoints: totalPoints(q),
      perPerson: perPerson(q), shuffleOptions: !!q.shuffleOptions,
      submissions: db.attempts.filter(a => a.quizId === q.id && a.submittedAt).length,
      inProgress: db.attempts.filter(a => a.quizId === q.id && !a.submittedAt).length,
      createdBy: q.createdBy, createdAt: q.createdAt, updatedAt: q.updatedAt,
    })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
  });
});
app.get('/api/admin/quizzes/:id', auth('admin'), (req, res) => {
  const q = findQuizForAdmin(req, res); if (!q) return;
  res.json({ quiz: q, attempts: db.attempts.filter(a => a.quizId === q.id).length });
});
app.post('/api/admin/quizzes', auth('admin'), (req, res) => {
  const { errors, data } = sanitizeQuizInput(req.body || {}, req.admin);
  if (errors.length) return res.status(400).json({ error: errors[0], errors });
  const now = new Date().toISOString();
  const quiz = { id: uid('quiz_'), ...data, published: !!req.body.published, createdBy: req.admin.username, createdAt: now, updatedAt: now };
  db.quizzes.push(quiz);
  saveDb();
  res.json({ quiz });
});
app.put('/api/admin/quizzes/:id', auth('admin'), (req, res) => {
  const q = findQuizForAdmin(req, res); if (!q) return;
  const { errors, data } = sanitizeQuizInput(req.body || {}, req.admin);
  if (errors.length) return res.status(400).json({ error: errors[0], errors });
  Object.assign(q, data, { published: req.body.published !== undefined ? !!req.body.published : q.published, updatedAt: new Date().toISOString() });
  // Re-score submitted attempts in case answers were corrected
  db.attempts.filter(a => a.quizId === q.id && a.submittedAt).forEach(a => Object.assign(a, scoreAttempt(a, q)));
  saveDb();
  res.json({ quiz: q });
});
app.patch('/api/admin/quizzes/:id/publish', auth('admin'), (req, res) => {
  const q = findQuizForAdmin(req, res); if (!q) return;
  q.published = !!req.body?.published;
  q.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ ok: true, published: q.published });
});
// Close a quiz right now: no new attempts, in-progress attempts are submitted, "after close" corrections unlock
app.post('/api/admin/quizzes/:id/close', auth('admin'), (req, res) => {
  const q = findQuizForAdmin(req, res); if (!q) return;
  const now = Date.now();
  q.endAt = new Date(now - 1000).toISOString();
  if (q.startAt && new Date(q.startAt).getTime() > now) q.startAt = new Date(now - 2000).toISOString();
  db.attempts.filter(a => a.quizId === q.id && !a.submittedAt).forEach(a => finalize(a, q, now, 'quiz_closed'));
  q.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ ok: true });
});
app.post('/api/admin/quizzes/:id/duplicate', auth('admin'), (req, res) => {
  const q = findQuizForAdmin(req, res); if (!q) return;
  const copy = JSON.parse(JSON.stringify(q));
  const now = new Date().toISOString();
  Object.assign(copy, { id: uid('quiz_'), title: q.title + ' (copy)', published: false, createdBy: req.admin.username, createdAt: now, updatedAt: now });
  if (req.admin.hall !== 'all') copy.audience = req.admin.hall;
  delete copy.certApprovals; delete copy.certWithheld; // (old v1.5.1 fields)
  copy.questions.forEach(x => { x.id = uid('q_'); });
  db.quizzes.push(copy);
  saveDb();
  res.json({ quiz: copy });
});
app.delete('/api/admin/quizzes/:id', auth('admin'), (req, res) => {
  const q = findQuizForAdmin(req, res); if (!q) return;
  db.quizzes = db.quizzes.filter(x => x.id !== q.id);
  db.attempts = db.attempts.filter(a => a.quizId !== q.id);
  saveDb();
  res.json({ ok: true });
});
app.get('/api/admin/quizzes/:id/results', auth('admin'), (req, res) => {
  const quiz = findQuizForAdmin(req, res); if (!quiz) return;
  const lb = leaderboardFor(quiz);
  const rankMap = Object.fromEntries(lb.rows.map(r => [r.attemptId, r.rank]));
  const attempts = db.attempts.filter(a => a.quizId === quiz.id).map(a => {
    const o = db.occupants.find(x => x.id === a.occupantId) || {};
    return {
      id: a.id, rank: rankMap[a.id] || null, name: o.fullName || 'Removed occupant', matricNo: o.matricNo || '-',
      hall: o.hall || '-', room: o.room || '-', phone: o.phone || '', department: o.department || '',
      score: a.score ?? null, total: a.total ?? totalPoints(quiz), correct: a.correct ?? null,
      answered: Object.keys(a.answers).length, questionCount: a.questionCount ?? attemptQuestionIds(a, quiz).length, timeTakenSec: a.timeTakenSec ?? null,
      tabSwitches: a.tabSwitches || 0, submitReason: a.submitReason || (a.submittedAt ? (a.autoSubmitted ? 'time_up' : 'submitted') : null),
      startedAt: a.startedAt, submittedAt: a.submittedAt,
    };
  }).sort((x, y) => (x.rank ?? 1e9) - (y.rank ?? 1e9));
  let distribution = null;
  if (perPerson(quiz) < quiz.questions.length) {
    const subs = db.attempts.filter(a => a.quizId === quiz.id && a.subset);
    const served = Object.fromEntries(quiz.questions.map(q => [q.id, 0]));
    subs.forEach(a => a.order.forEach(id => { if (id in served) served[id]++; }));
    const vals = Object.values(served);
    const groups = {};
    subs.forEach(a => { const o = db.occupants.find(x => x.id === a.occupantId); if (!o || !normRoom(o.room)) return; const k = o.hall + '|' + normRoom(o.room); (groups[k] || (groups[k] = [])).push(new Set(a.order)); });
    let pairs = 0, shared = 0, maxShared = 0;
    Object.values(groups).forEach(g => { for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { let c = 0; g[i].forEach(id => { if (g[j].has(id)) c++; }); pairs++; shared += c; maxShared = Math.max(maxShared, c); } });
    distribution = { pool: quiz.questions.length, perPerson: perPerson(quiz), attempts: subs.length, minServed: vals.length ? Math.min(...vals) : 0, maxServed: vals.length ? Math.max(...vals) : 0, roommatePairs: pairs, avgShared: pairs ? Math.round((shared / pairs) * 10) / 10 : 0, maxShared };
  }
  res.json({ quiz: { id: quiz.id, title: quiz.title, audience: quiz.audience, totalPoints: estPoints(quiz), questionCount: perPerson(quiz), poolSize: quiz.questions.length, shuffleOptions: !!quiz.shuffleOptions }, halls: lb.halls, attempts, distribution });
});
app.delete('/api/admin/attempts/:id', auth('admin'), (req, res) => {
  const a = db.attempts.find(x => x.id === req.params.id);
  const q = a && db.quizzes.find(x => x.id === a.quizId);
  if (!a || (q && !adminCanSeeQuiz(req.admin, q))) return res.status(404).json({ error: 'Attempt not found.' });
  db.attempts = db.attempts.filter(x => x.id !== a.id);
  saveDb();
  res.json({ ok: true });
});

app.get('/api/admin/occupants', auth('admin'), (req, res) => {
  res.json({
    occupants: db.occupants.filter(o => !o.test && adminCanSeeOccupant(req.admin, o)).map(o => {
      const done = db.attempts.filter(a => a.occupantId === o.id && a.submittedAt);
      const dup = db.occupants.filter(x => x.id !== o.id && (
        normName(x.fullName) === normName(o.fullName) ||
        (o.phone && x.phone && normPhone(x.phone) === normPhone(o.phone)) ||
        (o.email && x.email && x.email === o.email)));
      return { ...publicOccupant(o), quizzesTaken: done.length, totalScore: done.reduce((s, a) => s + (a.score || 0), 0),
        duplicates: dup.map(x => ({ id: x.id, fullName: x.fullName, matricNo: x.matricNo, hall: x.hall })) };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
  });
});
function findOccupantForAdmin(req, res) {
  const o = db.occupants.find(x => x.id === req.params.id);
  if (!o || !adminCanSeeOccupant(req.admin, o)) { res.status(404).json({ error: 'Occupant not found.' }); return null; }
  return o;
}
app.post('/api/admin/occupants/:id/reset-password', auth('admin'), (req, res) => {
  const o = findOccupantForAdmin(req, res); if (!o) return;
  const pw = String(req.body?.password || '');
  if (pw.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  Object.assign(o, hashPassword(pw));
  saveDb();
  res.json({ ok: true });
});
app.delete('/api/admin/occupants/:id', auth('admin'), (req, res) => {
  const o = findOccupantForAdmin(req, res); if (!o) return;
  db.occupants = db.occupants.filter(x => x.id !== o.id);
  db.attempts = db.attempts.filter(a => a.occupantId !== o.id);
  const fn = db.final && db.final.nominees[o.hall]; // v2.2: a deleted occupant can't stay a finalist
  if (fn && fn.ids.includes(o.id) && db.final.status === 'setup') { fn.ids = fn.ids.filter(id => id !== o.id); delete db.final.ready[o.hall]; }
  // Remember the matric number so the same person can't just sign up again
  if (!isRemoved(o.matricNo)) db.removed.push({ matricNo: o.matricNo, fullName: o.fullName, hall: o.hall, removedAt: new Date().toISOString(), removedBy: req.admin.username });
  saveDb();
  res.json({ ok: true });
});
app.get('/api/admin/removed', auth('admin'), (req, res) => {
  res.json({ removed: db.removed.filter(r => req.admin.hall === 'all' || r.hall === req.admin.hall).slice().reverse() });
});
// Allow a removed matric number to sign up again
app.post('/api/admin/removed/allow', auth('admin'), (req, res) => {
  const m = normMatric(req.body?.matricNo);
  const r = db.removed.find(x => matricKey(x.matricNo) === matricKey(m) && (req.admin.hall === 'all' || x.hall === req.admin.hall));
  if (!r) return res.status(404).json({ error: 'Not found.' });
  db.removed = db.removed.filter(x => x !== r);
  saveDb();
  res.json({ ok: true });
});

/* ---------------- Question sharing between halls (suggestions) ---------------- */
const dismissKey = a => a.hall;
function suggestionsFor(A, includeDismissed) {
  const mine = db.quizzes.filter(q => adminCanSeeQuiz(A, q));
  const used = new Set(mine.flatMap(q => q.questions.map(x => x.origin?.questionId).filter(Boolean)));
  const dismissed = new Set(db.dismissed[dismissKey(A)] || []);
  const sources = db.quizzes.filter(q => q.audience !== 'both' && q.shareQuestions !== false && q.questions.length &&
    (A.hall === 'all' || q.audience === otherHall(A.hall)));
  let fresh = 0;
  const quizzes = sources.map(q => {
    const questions = q.questions.filter(x => A.hall === 'all' || x.origin?.hall !== A.hall).map(x => {
      const st = { used: used.has(x.id), dismissed: dismissed.has(x.id) };
      if (!st.used && !st.dismissed) fresh++;
      return { id: x.id, text: x.text, options: x.options, answer: x.answer, points: x.points, explanation: x.explanation || '', ...st };
    }).filter(x => includeDismissed || !x.dismissed);
    return { id: q.id, title: q.title, hall: q.audience, status: quizStatus(q), createdBy: q.createdBy, updatedAt: q.updatedAt, questions };
  }).filter(q => q.questions.length).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  return { quizzes, fresh };
}
app.get('/api/admin/suggestions', auth('admin'), (req, res) => {
  const r = suggestionsFor(req.admin, req.query.dismissed === '1');
  if (req.query.count === '1') return res.json({ fresh: r.fresh });
  res.json(r);
});
app.post('/api/admin/suggestions/dismiss', auth('admin'), (req, res) => {
  const ids = (Array.isArray(req.body?.questionIds) ? req.body.questionIds : []).map(x => clean(x, 40)).filter(Boolean);
  const k = dismissKey(req.admin);
  const set = new Set(db.dismissed[k] || []);
  ids.forEach(id => req.body.restore ? set.delete(id) : set.add(id));
  db.dismissed[k] = [...set];
  saveDb();
  res.json({ ok: true });
});
// Copy shared questions into one of my quizzes
app.post('/api/admin/quizzes/:id/add-questions', auth('admin'), (req, res) => {
  const q = findQuizForAdmin(req, res); if (!q) return;
  const ids = new Set(Array.isArray(req.body?.questionIds) ? req.body.questionIds : []);
  const pool = suggestionsFor(req.admin, true).quizzes;
  let added = 0;
  for (const src of pool) for (const x of src.questions) {
    if (!ids.has(x.id)) continue;
    q.questions.push({ id: uid('q_'), text: x.text, options: x.options.slice(), answer: x.answer, points: x.points, explanation: x.explanation,
      origin: { questionId: x.id, quizId: src.id, hall: src.hall, title: src.title } });
    added++;
  }
  if (!added) return res.status(400).json({ error: 'No questions selected.' });
  q.updatedAt = new Date().toISOString();
  db.attempts.filter(a => a.quizId === q.id && a.submittedAt).forEach(a => Object.assign(a, scoreAttempt(a, q)));
  saveDb();
  res.json({ ok: true, added });
});

/* ---------------- English check (spelling & grammar) ---------------- */
const BUILTIN_WORDS = ['anglomoz', 'ife', 'oau', 'awolowo', 'obafemi', 'ooni', 'oduduwa', 'osun', 'ile-ife', 'yoruba', 'igbo', 'hausa', 'naira', 'kobo', 'abuja', 'ibadan', 'mozambique', 'angola', 'luanda', 'maputo', 'twingod', 'jollof', 'agbada', 'asoebi', 'aso-ebi', 'danfo', 'okada', 'suya', 'garri', 'eba', 'amala', 'fufu', 'egusi', 'nysc', 'jamb', 'waec', 'neco', 'utme', 'sug', 'hall-sec'];
const MISSPELL = { recieve: 'receive', recieved: 'received', seperate: 'separate', occured: 'occurred', occurence: 'occurrence', definately: 'definitely', wich: 'which', teh: 'the', untill: 'until', goverment: 'government', enviroment: 'environment', accomodation: 'accommodation', begining: 'beginning', beleive: 'believe', wierd: 'weird', alot: 'a lot', acheive: 'achieve', adress: 'address', arguement: 'argument', calender: 'calendar', comittee: 'committee', concious: 'conscious', embarass: 'embarrass', existance: 'existence', foriegn: 'foreign', freind: 'friend', grammer: 'grammar', independant: 'independent', knowlege: 'knowledge', libary: 'library', neccessary: 'necessary', noticable: 'noticeable', ocassion: 'occasion', persistant: 'persistent', posession: 'possession', prefered: 'preferred', priviledge: 'privilege', publically: 'publicly', reccomend: 'recommend', refered: 'referred', relevent: 'relevant', religous: 'religious', remeber: 'remember', sentance: 'sentence', succesful: 'successful', suprise: 'surprise', tommorow: 'tomorrow', tounge: 'tongue', truely: 'truly', wether: 'whether', writting: 'writing', capitol: 'capital', presidnet: 'president', chairmain: 'chairman', cheirman: 'chairman', univeristy: 'university', universty: 'university', countires: 'countries', countrys: 'countries', whos: "who's", thier: 'their', becuase: 'because', beacuse: 'because', wat: 'what', wen: 'when', hw: 'how', d: 'the', dey: 'they', dat: 'that', wit: 'with' };
const QWORDS = /^(who|whom|whose|what|which|when|where|why|how|is|are|was|were|do|does|did|can|could|will|would|should|has|have|had|name|list)\b/i;
function localCheck(text, kind) {
  const out = [];
  const add = (offset, length, message, replacements, rule) => out.push({ offset, length, message, replacements, rule, source: 'basic' });
  let m;
  const dbl = /\S( {2,})\S/g; while ((m = dbl.exec(text))) add(m.index + 1, m[1].length, 'Extra spaces.', [' '], 'SPACES');
  const sp = / +([,.;:?!])/g; while ((m = sp.exec(text))) add(m.index, m[0].length, `Don't put a space before "${m[1]}".`, [m[1]], 'SPACE_BEFORE_PUNCT');
  const nsp = /([a-z]),([A-Za-z])/g; while ((m = nsp.exec(text))) add(m.index + 1, 2, 'Add a space after the comma.', [', ' + m[2]], 'SPACE_AFTER_COMMA');
  const rep = /\b(\w+)\s+\1\b/gi; while ((m = rep.exec(text))) if (!/^\d+$/.test(m[1])) add(m.index, m[0].length, 'Repeated word.', [m[1]], 'REPEAT');
  const ii = /(^|\s)(i)(?=[\s',.?!]|$)/g; while ((m = ii.exec(text))) add(m.index + m[1].length, 1, '"I" should be a capital letter.', ['I'], 'I_LOWER');
  const w = /\b[a-zA-Z]+\b/g; while ((m = w.exec(text))) { const fix = MISSPELL[m[0].toLowerCase()]; if (fix && !(m[0].length === 1 && kind === 'option')) add(m.index, m[0].length, 'Possible spelling mistake.', [m[0][0] === m[0][0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix], 'SPELLING'); }
  if (kind !== 'option' && /^[a-z]/.test(text)) add(0, 1, 'Start with a capital letter.', [text[0].toUpperCase()], 'CAPITAL_START');
  return out;
}
function questionMarkCheck(text, kind) {
  const t = text.trimEnd();
  if (kind === 'question' && QWORDS.test(t.trim()) && !/[?:._…]$/.test(t) && !/_{2,}|\.\.\./.test(t))
    return [{ offset: t.length, length: 0, message: 'This looks like a question. Add a question mark at the end.', replacements: ['?'], rule: 'QUESTION_MARK', source: 'basic' }];
  return [];
}
async function languageTool(segments) {
  // One request per ~15k characters; segments joined by blank lines so offsets can be mapped back.
  const out = segments.map(() => []);
  let i = 0;
  while (i < segments.length) {
    let text = '', starts = [], idx = [];
    while (i < segments.length && (text.length + segments[i].text.length < 15000 || !idx.length)) {
      starts.push(text.length); idx.push(i); text += segments[i].text + '\n\n'; i++;
    }
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
    try {
      const r = await fetch('https://api.languagetool.org/v2/check', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ text, language: 'en-GB', disabledRules: 'WHITESPACE_RULE,EN_QUOTES,DASH_RULE,PUNCTUATION_PARAGRAPH_END' }),
      });
      if (!r.ok) throw new Error('LanguageTool ' + r.status);
      const d = await r.json();
      for (const mt of d.matches || []) {
        let k = starts.length - 1; while (k > 0 && starts[k] > mt.offset) k--;
        const seg = idx[k], off = mt.offset - starts[k];
        if (off + mt.length > segments[seg].text.length) continue;
        out[seg].push({ offset: off, length: mt.length, message: mt.message, replacements: (mt.replacements || []).slice(0, 4).map(x => x.value), rule: mt.rule?.id || '', category: mt.rule?.category?.id || '', source: 'languagetool' });
      }
    } finally { clearTimeout(t); }
  }
  return out;
}
app.post('/api/admin/check-english', auth('admin'), async (req, res) => {
  const segments = (Array.isArray(req.body?.segments) ? req.body.segments : []).slice(0, 2000)
    .map(x => ({ key: clean(x.key, 40), kind: clean(x.kind, 20), text: String(x.text ?? '').slice(0, 2000) })).filter(x => x.text.trim());
  const dict = new Set([...BUILTIN_WORDS, ...db.dictionary].map(w => w.toLowerCase()));
  let results, engine = 'languagetool';
  try { results = await languageTool(segments); }
  catch (e) { engine = 'basic'; results = segments.map(sg => localCheck(sg.text, sg.kind)); }
  const issues = [];
  segments.forEach((sg, i) => {
    let list = results[i].concat(questionMarkCheck(sg.text, sg.kind));
    if (engine === 'languagetool') list = list.concat(localCheck(sg.text, sg.kind).filter(x => x.rule === 'SPELLING'));
    list = list.filter(x => {
      const word = sg.text.substr(x.offset, x.length);
      if (/MORFOLOGIK|SPELL/i.test(x.rule) && dict.has(word.toLowerCase())) return false;
      if (sg.kind === 'option' && /UPPERCASE_SENTENCE_START|CAPITAL_START|SENTENCE_FRAGMENT/i.test(x.rule)) return false;
      return true;
    });
    // drop overlapping duplicates
    list.sort((a, b) => a.offset - b.offset || (a.source === 'languagetool' ? -1 : 1));
    let end = -1;
    for (const x of list) {
      if (x.length && x.offset < end) continue;
      end = x.offset + x.length;
      issues.push({ key: sg.key, ...x, original: sg.text.substr(x.offset, x.length), context: sg.text });
    }
  });
  res.json({ engine, issues });
});
app.post('/api/admin/dictionary', auth('admin'), (req, res) => {
  const w = clean(req.body?.word, 60).toLowerCase();
  if (!w) return res.status(400).json({ error: 'No word.' });
  if (!db.dictionary.includes(w)) { db.dictionary.push(w); saveDb(); }
  res.json({ ok: true });
});


/* ======================= v1.5: badges, profile, certificates ======================= */
const BADGES = [
  { id: 'first', icon: '1st', name: 'First Steps', desc: 'Complete your first quiz' },
  { id: 'sharp', icon: '80%', name: 'Sharp Mind', desc: 'Score 80% or more in a quiz' },
  { id: 'perfect', icon: '100', name: 'Perfect Score', desc: 'Score 100% in a quiz' },
  { id: 'speed', icon: 'FAST', name: 'Speedster', desc: 'Score 80%+ using less than half the time' },
  { id: 'fire', icon: '3x', name: 'On Fire', desc: 'Score 70%+ in 3 quizzes in a row' },
  { id: 'podium', icon: 'TOP3', name: 'Podium Finish', desc: 'Finish in the top 3 of a quiz (after it closes)' },
  { id: 'champion', icon: '#1', name: 'Champion', desc: 'Finish 1st in a quiz (after it closes)' },
  { id: 'regular', icon: '5Q', name: 'Regular', desc: 'Take 5 quizzes' },
  { id: 'veteran', icon: '10Q', name: 'Veteran', desc: 'Take 10 quizzes' },
  { id: 'fair', icon: 'FAIR', name: 'Fair Play', desc: 'Finish 5 quizzes without leaving the quiz page' },
  { id: 'hero', icon: 'HERO', name: 'Hall Hero', desc: "Be #1 in your hall's overall ranking" },
];
const lbCached = (q, ctx) => (ctx.lb[q.id] || (ctx.lb[q.id] = leaderboardFor(q)));
function myAttempts(o, exclude) {
  return db.attempts
    .filter(a => a.occupantId === o.id && a.submittedAt && a.id !== exclude)
    .map(a => ({ a, q: db.quizzes.find(x => x.id === a.quizId) }))
    .filter(x => x.q)
    .sort((x, y) => new Date(x.a.submittedAt) - new Date(y.a.submittedAt));
}
const pctOf = a => (a.total ? Math.round((a.score / a.total) * 1000) / 10 : 0);
function computeBadges(o, exclude, ctx = { lb: {} }) {
  const list = myAttempts(o, exclude);
  const earned = {};
  const mark = (id, when) => { if (!earned[id]) earned[id] = when; };
  let streak = 0, clean = 0;
  for (const { a, q } of list) {
    const p = pctOf(a), when = a.submittedAt;
    mark('first', when);
    if (p >= 80) mark('sharp', when);
    if (p >= 100) mark('perfect', when);
    if (p >= 80 && a.timeTakenSec != null && a.timeTakenSec <= q.timeLimit * 30) mark('speed', when);
    streak = p >= 70 ? streak + 1 : 0;
    if (streak >= 3) mark('fire', when);
    if (a.submitReason !== 'left_page' && !(a.tabSwitches > 0)) { clean++; if (clean >= 5) mark('fair', when); }
    if (q.showLeaderboard && quizStatus(q) === 'closed') {
      const r = (lbCached(q, ctx).rows.find(x => x.attemptId === a.id) || {}).rank;
      if (r && r <= 3) mark('podium', q.endAt || when);
      if (r === 1) mark('champion', q.endAt || when);
    }
  }
  if (list.length >= 5) mark('regular', list[4].a.submittedAt);
  if (list.length >= 10) mark('veteran', list[9].a.submittedAt);
  if (!exclude) {
    const top = hallRanking(o.hall)[0];
    if (top && top.occupantId === o.id && top.score > 0) mark('hero', new Date().toISOString());
  }
  const progress = { regular: `${Math.min(list.length, 5)}/5`, veteran: `${Math.min(list.length, 10)}/10`, fair: `${Math.min(clean, 5)}/5`, fire: `${Math.min(streak, 3)}/3` };
  return BADGES.map(b => ({ ...b, earned: !!earned[b.id], earnedAt: earned[b.id] || null, progress: earned[b.id] ? null : (progress[b.id] || null) }));
}
app.get('/api/occupant/profile', auth('occupant'), (req, res) => {
  const o = req.occupant, ctx = { lb: {} };
  const list = myAttempts(o);
  const history = list.slice().reverse().map(({ a, q }) => {
    let rank = null, participants = 0;
    if (q.showLeaderboard) { const lb = lbCached(q, ctx); participants = lb.rows.length; rank = (lb.rows.find(r => r.attemptId === a.id) || {}).rank || null; }
    return {
      attemptId: a.id, quizId: q.id, title: q.title, audience: q.audience,
      score: a.score, total: a.total, pct: pctOf(a), correct: a.correct, questionCount: a.questionCount,
      timeTakenSec: a.timeTakenSec, submittedAt: a.submittedAt, submitReason: a.submitReason,
      rank, participants, final: quizStatus(q) === 'closed',
    };
  });
  const points = list.reduce((s, x) => s + (x.a.score || 0), 0);
  const possible = list.reduce((s, x) => s + (x.a.total || 0), 0);
  const correct = list.reduce((s, x) => s + (x.a.correct || 0), 0);
  const questions = list.reduce((s, x) => s + (x.a.questionCount || 0), 0);
  const finals = history.filter(h => h.final && h.rank);
  const ranking = hallRanking(o.hall);
  const mine = ranking.find(r => r.occupantId === o.id);
  res.json({
    occupant: publicOccupant(o),
    stats: {
      quizzes: list.length, points, possible, avgPct: possible ? Math.round((points / possible) * 1000) / 10 : 0,
      correct, questions, accuracy: questions ? Math.round((correct / questions) * 100) : 0,
      bestRank: finals.length ? Math.min(...finals.map(h => h.rank)) : null,
      wins: finals.filter(h => h.rank === 1).length, podiums: finals.filter(h => h.rank <= 3).length,
      hallRank: mine ? mine.rank : null, hallSize: ranking.length,
    },
    badges: computeBadges(o, null, ctx),
    history,
  });
});
app.patch('/api/occupant/profile', auth('occupant'), (req, res) => {
  const o = req.occupant, b = req.body || {};
  const room = clean(b.room ?? o.room, 30);
  const phone = clean(b.phone ?? o.phone, 20);
  const email = clean(b.email ?? o.email, 120).toLowerCase();
  const department = clean(b.department ?? o.department, 100);
  if (!room) return res.status(400).json({ error: 'Please enter your room number / block.' });
  if (phone && !/^[+0-9\s-]{7,20}$/.test(phone)) return res.status(400).json({ error: 'Phone number looks invalid.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Email address looks invalid.' });
  if (email && db.occupants.some(x => x.id !== o.id && x.email && x.email === email)) return res.status(409).json({ error: 'This email is already used by another account.' });
  if (phone && db.occupants.some(x => x.id !== o.id && x.phone && normPhone(x.phone) === normPhone(phone))) return res.status(409).json({ error: 'This phone number is already used by another account.' });
  Object.assign(o, { room, phone, email, department, updatedAt: new Date().toISOString() });
  saveDb();
  res.json({ occupant: publicOccupant(o) });
});
app.post('/api/occupant/password', auth('occupant'), (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!verifyPassword(String(currentPassword || ''), req.occupant.salt, req.occupant.hash)) return res.status(400).json({ error: 'Your current password is incorrect.' });
  if (String(newPassword || '').length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  Object.assign(req.occupant, hashPassword(String(newPassword)));
  saveDb();
  res.json({ ok: true });
});
/* ============================ v1.5: question bank ============================ */
function normTags(tags) {
  const arr = (Array.isArray(tags) ? tags : String(tags || '').split(/[,;|]/)).map(t => clean(t, 30).replace(/\s+/g, ' ')).filter(Boolean);
  const existing = new Map();
  db.bank.forEach(b => (b.tags || []).forEach(t => { if (!existing.has(t.toLowerCase())) existing.set(t.toLowerCase(), t); }));
  const out = [], seen = new Set();
  for (const t of arr) {
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(existing.get(k) || (t[0].toUpperCase() + t.slice(1)));
  }
  return out.slice(0, 8);
}
const bankVisible = (A, b) => A.hall === 'all' || b.hall === A.hall || b.hall === 'both';
const bankEditable = (A, b) => A.hall === 'all' || b.hall === A.hall;
function sanitizeBankQuestion(x, A) {
  const options = (Array.isArray(x.options) ? x.options : []).map(o => clean(o, 500)).filter(Boolean).slice(0, 6);
  const text = clean(x.text, 2000);
  const answer = parseInt(x.answer, 10);
  let error = null;
  if (!text) error = 'Question text is empty.';
  else if (options.length < 2) error = 'Needs at least 2 options.';
  else if (isNaN(answer) || answer < 0 || answer >= options.length) error = 'No valid correct answer selected.';
  return {
    error,
    data: {
      text, options, answer,
      explanation: clean(x.explanation, 1000),
      points: Math.max(1, Math.min(100, parseInt(x.points, 10) || 1)),
      tags: normTags(x.tags),
      hall: A.hall === 'all' ? (AUDIENCES.includes(x.hall) ? x.hall : 'both') : A.hall,
    },
  };
}
function bankUsage() {
  const usedIn = {}, served = {};
  for (const q of db.quizzes) {
    const byId = {};
    for (const x of q.questions) {
      byId[x.id] = x;
      if (x.bankId) (usedIn[x.bankId] || (usedIn[x.bankId] = [])).push({ id: q.id, title: q.title });
    }
    for (const a of db.attempts) {
      if (a.quizId !== q.id) continue;
      for (const id of attemptQuestionIds(a, q)) { const b = byId[id] && byId[id].bankId; if (b) served[b] = (served[b] || 0) + 1; }
    }
  }
  return { usedIn, served };
}
app.get('/api/admin/bank', auth('admin'), (req, res) => {
  const A = req.admin;
  const { usedIn, served } = bankUsage();
  const visible = db.bank.filter(b => bankVisible(A, b));
  const tagCount = {};
  visible.forEach(b => (b.tags || []).forEach(t => { tagCount[t] = (tagCount[t] || 0) + 1; }));
  res.json({
    questions: visible.map(b => ({ ...b, usedIn: usedIn[b.id] || [], served: served[b.id] || 0, canEdit: bankEditable(A, b) }))
      .sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt)),
    tags: Object.entries(tagCount).map(([tag, count]) => ({ tag, count })).sort((x, y) => y.count - x.count || x.tag.localeCompare(y.tag)),
  });
});
// Add one or many questions. Duplicates (same wording) are skipped and the existing bank id is returned.
app.post('/api/admin/bank', auth('admin'), (req, res) => {
  const A = req.admin;
  const items = Array.isArray(req.body?.questions) ? req.body.questions.slice(0, 1000) : [];
  const extraTags = req.body?.tags || [];
  const added = [], skipped = [];
  const now = new Date().toISOString();
  const index = new Map(db.bank.filter(b => bankVisible(A, b)).map(b => [normText(b.text), b]));
  items.forEach((x, i) => {
    const { error, data } = sanitizeBankQuestion({ ...x, tags: [...(Array.isArray(x.tags) ? x.tags : normTags(x.tags)), ...(Array.isArray(extraTags) ? extraTags : normTags(extraTags))], hall: x.hall || req.body?.hall }, A);
    if (error) return skipped.push({ index: i, reason: error });
    const dup = index.get(normText(data.text));
    if (dup) {
      // merge new tags into the existing question if we may edit it
      if (bankEditable(A, dup)) { const merged = normTags([...(dup.tags || []), ...data.tags]); if (merged.length !== (dup.tags || []).length) { dup.tags = merged; dup.updatedAt = now; } }
      return skipped.push({ index: i, reason: 'Already in the bank', id: dup.id });
    }
    const b = { id: uid('bq_'), ...data, createdBy: A.username, createdAt: now, updatedAt: now };
    db.bank.push(b);
    index.set(normText(b.text), b);
    added.push({ index: i, id: b.id });
  });
  saveDb();
  res.json({ added, skipped });
});
function findBankForAdmin(req, res) {
  const b = db.bank.find(x => x.id === req.params.id);
  if (!b || !bankVisible(req.admin, b)) { res.status(404).json({ error: 'Question not found.' }); return null; }
  if (!bankEditable(req.admin, b)) { res.status(403).json({ error: 'Only the super admin can change questions shared with both halls.' }); return null; }
  return b;
}
app.put('/api/admin/bank/:id', auth('admin'), (req, res) => {
  const b = findBankForAdmin(req, res); if (!b) return;
  const { error, data } = sanitizeBankQuestion(req.body || {}, req.admin);
  if (error) return res.status(400).json({ error });
  Object.assign(b, data, { updatedAt: new Date().toISOString() });
  saveDb();
  res.json({ question: b });
});
app.delete('/api/admin/bank/:id', auth('admin'), (req, res) => {
  const b = findBankForAdmin(req, res); if (!b) return;
  db.bank = db.bank.filter(x => x !== b);
  saveDb();
  res.json({ ok: true });
});
app.post('/api/admin/bank/bulk', auth('admin'), (req, res) => {
  const A = req.admin;
  const ids = new Set(Array.isArray(req.body?.ids) ? req.body.ids : []);
  const action = req.body?.action;
  const targets = db.bank.filter(b => ids.has(b.id) && bankEditable(A, b));
  if (!targets.length) return res.status(400).json({ error: 'Nothing selected that you can change.' });
  if (action === 'delete') db.bank = db.bank.filter(b => !targets.includes(b));
  else if (action === 'addTags') { const t = normTags(req.body.tags); targets.forEach(b => { b.tags = normTags([...(b.tags || []), ...t]); }); }
  else if (action === 'removeTag') { const t = String(req.body.tag || '').toLowerCase(); targets.forEach(b => { b.tags = (b.tags || []).filter(x => x.toLowerCase() !== t); }); }
  else return res.status(400).json({ error: 'Unknown action.' });
  saveDb();
  res.json({ ok: true, changed: targets.length });
});


/* ===================== v2.0: COMPETITION CERTIFICATES =====================
   1. WINNERS (Certificate of Recognition, 1st–5th): one OVERALL ranking for the whole competition,
      using everyone's combined scores from every closed quiz that "counts towards the Overall Top 5".
      Released only when BOTH the Angola admin and the Mozambique admin approve the Top 5 list.
      Approvals are tied to a fingerprint of the list: if another counted quiz closes or scores change,
      the approvals no longer match and both admins must approve again.
   2. PARTICIPATION (one per occupant): every occupant who has submitted at least one quiz gets a
      Certificate of Participation from THEIR OWN hall. Only their own hall admin approves it.
   Super admin (Twingod) can see everything, withhold awards and remove approvals, but cannot approve. */
const TOP_AWARDS = 5;
const AWARD_KINDS = ['first', 'second', 'third', 'fourth', 'fifth'];
const countsOverall = q => (q.countsOverall !== undefined ? !!q.countsOverall : q.audience === 'both');
const occMap = () => new Map(db.occupants.map(o => [o.id, o]));
function certCode(type, occupantId) {
  return 'AMZ-' + crypto.createHash('sha256').update(type + '|' + occupantId + '|' + db.secret).digest('hex').slice(0, 8).toUpperCase();
}
function overallRanking() {
  const counted = db.quizzes.filter(q => q.published && countsOverall(q));
  const closed = counted.filter(q => quizStatus(q) === 'closed');
  const ids = new Set(closed.map(q => q.id));
  const occ = occMap(), totals = {};
  for (const a of db.attempts) {
    if (!a.submittedAt || !ids.has(a.quizId)) continue;
    const o = occ.get(a.occupantId); if (!o) continue;
    const t = totals[o.id] || (totals[o.id] = { occupantId: o.id, name: o.fullName, matricNo: o.matricNo, hall: o.hall, score: 0, total: 0, quizzes: 0, timeTakenSec: 0 });
    t.score += a.score || 0; t.total += a.total || 0; t.quizzes++; t.timeTakenSec += a.timeTakenSec || 0;
  }
  const rows = rankRows(Object.values(totals));
  rows.forEach(r => { r.pct = r.total ? Math.round((r.score / r.total) * 1000) / 10 : 0; });
  return {
    rows,
    quizzes: closed.sort((x, y) => new Date(x.endAt || 0) - new Date(y.endAt || 0)).map(q => ({ id: q.id, title: q.title, audience: q.audience, endAt: q.endAt })),
    notClosed: counted.filter(q => quizStatus(q) !== 'closed').map(q => ({ id: q.id, title: q.title, audience: q.audience, status: quizStatus(q), endAt: q.endAt })),
  };
}
function awardState() {
  const ov = overallRanking();
  const withheld = new Set(db.certs.awardWithheld);
  const top = ov.rows.filter(r => r.rank <= TOP_AWARDS).map(r => ({ ...r, kind: AWARD_KINDS[r.rank - 1], withheld: withheld.has(r.occupantId) }));
  const hash = crypto.createHash('sha256').update(JSON.stringify([top.map(r => [r.occupantId, r.rank, r.score, r.total, r.quizzes, r.withheld]), ov.quizzes.map(q => q.id)])).digest('hex').slice(0, 16);
  const ap = db.certs.awardApprovals || {};
  const valid = Object.fromEntries(HALLS.map(h => [h, !!(top.length && ap[h] && ap[h].hash === hash)]));
  const approvals = Object.fromEntries(HALLS.map(h => [h, ap[h] ? { by: ap[h].by, at: ap[h].at, valid: valid[h] } : null]));
  const approved = top.length > 0 && HALLS.every(h => valid[h]);
  const releasedAt = approved ? HALLS.map(h => ap[h].at).sort().pop() : null;
  return { ...ov, top, hash, approvals, valid, approved, releasedAt, participants: ov.rows.length };
}
function attemptsByOccupant() {
  const qs = new Map(db.quizzes.map(q => [q.id, q])), by = {};
  for (const a of db.attempts) {
    if (!a.submittedAt) continue;
    const q = qs.get(a.quizId); if (!q) continue;
    (by[a.occupantId] || (by[a.occupantId] = [])).push({ a, q });
  }
  Object.values(by).forEach(l => l.sort((x, y) => new Date(x.a.submittedAt) - new Date(y.a.submittedAt)));
  return by;
}
function participationRow(o, list) {
  const ap = db.certs.participation[o.id] || null;
  const points = list.reduce((s, x) => s + (x.a.score || 0), 0), possible = list.reduce((s, x) => s + (x.a.total || 0), 0);
  return {
    occupantId: o.id, name: o.fullName, matricNo: o.matricNo, hall: o.hall, room: o.room, department: o.department || '',
    quizzes: list.length, points, possible, pct: possible ? Math.round((points / possible) * 1000) / 10 : 0,
    lastAt: list.length ? list[list.length - 1].a.submittedAt : null,
    approval: ap ? { by: ap.by, at: ap.at } : null,
  };
}
function participationRows(hall) {
  const by = attemptsByOccupant();
  return db.occupants.filter(o => (hall === 'all' || o.hall === hall) && (by[o.id] || []).length)
    .map(o => participationRow(o, by[o.id]))
    .sort((x, y) => (!!x.approval - !!y.approval) || x.name.localeCompare(y.name));
}
const fmtYear = d => new Date(d || Date.now()).getFullYear();
// Data the browser needs to draw a certificate
function participationCert(o, by = attemptsByOccupant()) {
  const list = by[o.id] || [];
  if (!list.length) return null;
  const row = participationRow(o, list), ap = row.approval;
  return {
    type: 'participation', kind: 'participation', code: certCode('P', o.id), status: ap ? 'approved' : 'pending',
    name: o.fullName, matricNo: o.matricNo, hall: o.hall, issuer: o.hall,
    quizTitles: list.map(x => x.q.title), quizCount: list.length, points: row.points, possible: row.possible, pct: row.pct,
    approvals: ap ? [{ hall: o.hall, by: ap.by, at: ap.at }] : [], needs: [o.hall],
    date: ap ? ap.at : new Date().toISOString(), year: fmtYear(list[0].a.submittedAt),
    template: tplMeta(templateFor('participation', o.hall)),
  };
}
function awardCert(o, st = awardState()) {
  const r = st.top.find(x => x.occupantId === o.id);
  if (!r) return null;
  return {
    type: 'award', kind: r.kind, code: certCode('A', o.id), status: st.approved && !r.withheld ? 'approved' : r.withheld ? 'withheld' : 'pending',
    name: o.fullName, matricNo: o.matricNo, hall: o.hall, rank: r.rank, participants: st.participants,
    score: r.score, total: r.total, pct: r.pct, quizCount: r.quizzes, competitionQuizzes: st.quizzes.length,
    approvals: HALLS.filter(h => st.valid[h]).map(h => ({ hall: h, by: st.approvals[h].by, at: st.approvals[h].at })), needs: HALLS.slice(),
    date: st.releasedAt || new Date().toISOString(), year: fmtYear(st.quizzes.length ? st.quizzes[st.quizzes.length - 1].endAt : null),
    template: tplMeta(templateFor('award')),
  };
}
const PLACE = ['1st', '2nd', '3rd', '4th', '5th'];
// What an occupant sees about their own certificates
function myCertificates(o) {
  const by = attemptsByOccupant(), st = awardState();
  const p = participationCert(o, by);
  const participation = !p
    ? { status: 'none', message: 'Take at least one quiz to earn your Certificate of Participation from ' + o.hall + ' Hall.' }
    : p.status === 'approved'
      ? { status: 'approved', message: `Approved by the ${o.hall} Hall admin.`, certificate: p }
      : { status: 'pending', message: `Waiting for the ${o.hall} Hall admin to approve it.` };
  const mine = st.rows.find(r => r.occupantId === o.id);
  const a = awardCert(o, st);
  let award;
  if (!a) award = { status: 'none', message: mine ? `You are #${mine.rank} of ${st.participants} in the overall ranking. The overall Top ${TOP_AWARDS} get a winner's Certificate of Recognition.` : `The overall Top ${TOP_AWARDS} of the whole competition get a winner's Certificate of Recognition.` };
  else if (a.status === 'approved') award = { status: 'approved', message: `${PLACE[a.rank - 1]} place overall. Approved by both hall admins.`, certificate: a };
  else if (a.status === 'withheld') award = { status: 'withheld', message: 'The organisers did not issue a winner\u2019s certificate for this position.' };
  else award = { status: 'pending', message: `You are ${PLACE[a.rank - 1]} overall! Your winner's certificate is waiting for approval by both the Angola and Mozambique hall admins.${st.notClosed.length ? ' The ranking can still change while counted quizzes are open.' : ''}` };
  return { participation, award, overall: mine ? { rank: mine.rank, of: st.participants, score: mine.score, total: mine.total, quizzes: mine.quizzes } : null, topAwards: TOP_AWARDS, stillOpen: st.notClosed.length };
}
app.get('/api/occupant/certificates', auth('occupant'), (req, res) => res.json(myCertificates(req.occupant)));

/* ----- admin ----- */
function certSummary(A) {
  const st = awardState();
  const rows = participationRows(HALLS.includes(A.hall) ? A.hall : 'all');
  const pending = rows.filter(r => !r.approval).length;
  const awardsNeedMe = HALLS.includes(A.hall) && st.top.length > 0 && !st.valid[A.hall];
  return {
    myHall: A.hall, topAwards: TOP_AWARDS,
    awards: { count: st.top.filter(r => !r.withheld).length, approved: st.approved, needsMe: awardsNeedMe, approvals: st.approvals, closedQuizzes: st.quizzes.length, notClosed: st.notClosed.length },
    participation: { eligible: rows.length, approved: rows.length - pending, pending },
    pendingForMe: HALLS.includes(A.hall) ? pending + (awardsNeedMe ? 1 : 0) : 0,
  };
}
app.get('/api/admin/certificates', auth('admin'), (req, res) => res.json(certSummary(req.admin)));
app.get('/api/admin/certificates/awards', auth('admin'), (req, res) => {
  const st = awardState();
  res.json({
    myHall: req.admin.hall, topAwards: TOP_AWARDS, hash: st.hash, approved: st.approved, releasedAt: st.releasedAt, approvals: st.approvals,
    top: st.top, next: st.rows.filter(r => r.rank > TOP_AWARDS).slice(0, 5), participants: st.participants,
    quizzes: st.quizzes, notClosed: st.notClosed,
  });
});
app.post('/api/admin/certificates/awards/approve', auth('admin'), (req, res) => {
  const A = req.admin;
  if (!HALLS.includes(A.hall)) return res.status(403).json({ error: 'Only the Angola and Mozambique hall admins can approve the winners.' });
  const st = awardState();
  if (!st.top.length) return res.status(400).json({ error: 'There is no overall ranking yet. Winners appear after at least one counted quiz has closed.' });
  if (req.body?.hash !== st.hash) return res.status(409).json({ error: 'The overall ranking changed while you were looking. Please check the list again.', code: 'STALE' });
  db.certs.awardApprovals[A.hall] = { by: A.username, at: new Date().toISOString(), hash: st.hash };
  saveDb();
  console.log(`[certificates] ${A.username} approved the overall Top ${TOP_AWARDS} (${A.hall})`);
  res.json({ ok: true, approved: awardState().approved });
});
app.post('/api/admin/certificates/awards/unapprove', auth('admin'), (req, res) => {
  const hall = HALLS.includes(req.admin.hall) ? req.admin.hall : req.body?.hall;
  if (!HALLS.includes(hall)) return res.status(400).json({ error: 'Choose which hall approval to remove.' });
  delete db.certs.awardApprovals[hall];
  saveDb();
  res.json({ ok: true });
});
app.post('/api/admin/certificates/awards/withhold', auth('admin'), (req, res) => {
  const id = req.body?.occupantId;
  if (!db.occupants.some(o => o.id === id)) return res.status(404).json({ error: 'Occupant not found.' });
  const set = new Set(db.certs.awardWithheld);
  if (req.body.withheld) set.add(id); else set.delete(id);
  db.certs.awardWithheld = [...set];
  saveDb();
  res.json({ ok: true });
});
app.get('/api/admin/certificates/participation', auth('admin'), (req, res) => {
  const A = req.admin;
  const hall = HALLS.includes(A.hall) ? A.hall : (HALLS.includes(req.query.hall) ? req.query.hall : 'all');
  res.json({ myHall: A.hall, hall, rows: participationRows(hall) });
});
function editParticipation(req, res, approve) {
  const A = req.admin;
  if (approve && !HALLS.includes(A.hall)) return res.status(403).json({ error: 'Only the hall admins can approve Certificates of Participation. Each hall approves its own occupants.' });
  const ids = Array.isArray(req.body?.occupantIds) ? req.body.occupantIds.slice(0, 5000) : [];
  const by = attemptsByOccupant(), now = new Date().toISOString();
  let changed = 0, skipped = 0;
  for (const id of ids) {
    const o = db.occupants.find(x => x.id === id);
    if (!o || !adminCanSeeOccupant(A, o)) { skipped++; continue; }
    if (approve) {
      if (o.hall !== A.hall || !(by[o.id] || []).length) { skipped++; continue; }
      if (!db.certs.participation[o.id]) { db.certs.participation[o.id] = { by: A.username, at: now }; changed++; }
    } else if (db.certs.participation[o.id]) { delete db.certs.participation[o.id]; changed++; }
  }
  if (changed) saveDb();
  if (changed) console.log(`[certificates] ${A.username} ${approve ? 'approved' : 'removed approval of'} ${changed} participation certificate(s)`);
  res.json({ ok: true, changed, skipped });
}
app.post('/api/admin/certificates/participation/approve', auth('admin'), (req, res) => editParticipation(req, res, true));
app.post('/api/admin/certificates/participation/unapprove', auth('admin'), (req, res) => editParticipation(req, res, false));
// Certificate data for previewing / printing. Only approved certificates unless preview is true.
app.post('/api/admin/certificates/render', auth('admin'), (req, res) => {
  const A = req.admin, type = req.body?.type, preview = !!req.body?.preview;
  const ids = Array.isArray(req.body?.occupantIds) ? req.body.occupantIds.slice(0, 2000) : [];
  const occ = occMap(), out = [];
  if (type === 'award') {
    const st = awardState();
    for (const r of st.top) {
      if (ids.length && !ids.includes(r.occupantId)) continue;
      const c = awardCert(occ.get(r.occupantId), st);
      if (c && (preview || c.status === 'approved')) out.push(c);
    }
  } else if (type === 'participation') {
    const by = attemptsByOccupant();
    for (const id of ids) {
      const o = occ.get(id);
      if (!o || !adminCanSeeOccupant(A, o)) continue;
      const c = participationCert(o, by);
      if (c && (preview || c.status === 'approved')) out.push(c);
    }
  } else return res.status(400).json({ error: 'Unknown certificate type.' });
  res.json({ certificates: out });
});
app.get('/api/public/verify/:code', (req, res) => {
  const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  let c = null;
  for (const o of db.occupants) {
    if (certCode('P', o.id) === code) { c = participationCert(o); break; }
    if (certCode('A', o.id) === code) { c = awardCert(o); break; }
  }
  if (!c || c.status !== 'approved') return res.status(404).json({ error: 'No approved certificate was found with this code.' });
  const { matricNo, template, ...pub } = c;
  res.json({ valid: true, certificate: pub });
});
// Official champions for the public home page (only after BOTH halls approved the Top 5)
function officialChampions() {
  const st = awardState();
  if (!st.approved) return null;
  return { releasedAt: st.releasedAt, year: fmtYear(st.quizzes.length ? st.quizzes[st.quizzes.length - 1].endAt : null), rows: st.top.filter(r => !r.withheld).map(r => ({ rank: r.rank, name: r.name, hall: r.hall, score: r.score, total: r.total, quizzes: r.quizzes })) };
}

/* ===================== v2.0: UPLOADED CERTIFICATE DESIGNS =====================
   Admins upload their own certificate design (a PNG/JPG made in Canva, Photoshop, Word…) with empty
   spaces, then place the details (name, position, date, QR code, approval stamps…) on it.
   The app fills the details in for every occupant. Designs (slots):
     award                     - winners' certificate (overall 1st–5th)
     participation             - participation certificate for both halls
     participation_Angola      - Angola Hall's own participation design (overrides the one above)
     participation_Mozambique  - Mozambique Hall's own participation design (overrides the one above)
   With no design (or a design switched off) the built-in certificate is used. */
const TEMPLATE_SLOTS = {
  award: "Winners' certificate (overall 1st–5th)",
  participation: 'Participation: both halls',
  participation_Angola: 'Participation: Angola Hall only',
  participation_Mozambique: 'Participation: Mozambique Hall only',
};
const FIELD_KEYS = ['name', 'hall', 'hallShort', 'matric', 'place', 'placeText', 'score', 'points', 'position', 'quizCount', 'quizList', 'date', 'year', 'code', 'qr', 'stampAngola', 'stampMozambique', 'stampIssuer', 'approverAngola', 'approverMozambique', 'approverIssuer', 'custom'];
const FONTS = ['serif', 'sans', 'script', 'mono'];
const ALIGNS = ['left', 'center', 'right'];
const canEditTemplate = (A, slot) => A.hall === 'all' || !slot.startsWith('participation_') || slot === 'participation_' + A.hall;
function templateFor(type, hall) {
  const t = slot => db.certTemplates.find(x => x.id === slot && x.active !== false && x.image);
  return type === 'award' ? t('award') : (t('participation_' + hall) || t('participation'));
}
const tplMeta = t => (t ? { slot: t.id, version: t.version, width: t.width, height: t.height, fields: t.fields } : null);
const num01 = (v, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; };
function cleanFields(list) {
  const box = f => { // keep every box fully inside the design
    const w = Math.max(0.01, num01(f.w, 0.3)), h = Math.max(0.005, num01(f.h, 0.05));
    return { x: Math.min(num01(f.x, 0.1), 1 - w), y: Math.min(num01(f.y, 0.1), 1 - h), w, h };
  };
  return (Array.isArray(list) ? list : []).slice(0, 40).filter(f => f && FIELD_KEYS.includes(f.key)).map(f => ({
    id: clean(f.id, 20) || uid('f').slice(0, 10), key: f.key, ...box(f),
    color: /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#111111',
    align: ALIGNS.includes(f.align) ? f.align : 'center', font: FONTS.includes(f.font) ? f.font : 'serif',
    bold: !!f.bold, italic: !!f.italic, upper: !!f.upper,
    ...(f.key === 'custom' ? { text: clean(f.text, 200) } : {}),
  }));
}
app.get('/api/admin/cert-templates', auth('admin'), (req, res) => {
  const A = req.admin;
  res.json({
    myHall: A.hall,
    slots: Object.entries(TEMPLATE_SLOTS).map(([slot, label]) => {
      const t = db.certTemplates.find(x => x.id === slot);
      return { slot, label, canEdit: canEditTemplate(A, slot), template: t ? { ...tplMeta(t), active: t.active !== false, updatedAt: t.updatedAt, by: t.by, sizeKb: Math.round(t.image.length * 0.75 / 1024) } : null };
    }),
  });
});
app.put('/api/admin/cert-templates/:slot', express.json({ limit: '12mb' }), (req, res, next) => auth('admin')(req, res, next), (req, res) => {
  const A = req.admin, slot = req.params.slot, b = req.body || {};
  if (!TEMPLATE_SLOTS[slot]) return res.status(404).json({ error: 'Unknown certificate design.' });
  if (!canEditTemplate(A, slot)) return res.status(403).json({ error: "You can only change your own hall's participation design." });
  let t = db.certTemplates.find(x => x.id === slot);
  if (b.image !== undefined) {
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(b.image))) return res.status(400).json({ error: 'The design must be a PNG or JPG image.' });
    if (b.image.length > 11 * 1024 * 1024) return res.status(413).json({ error: 'The design image is too big. Please use an image under 8 MB.' });
    const width = parseInt(b.width, 10), height = parseInt(b.height, 10);
    if (!(width >= 400 && height >= 300 && width <= 5000 && height <= 5000)) return res.status(400).json({ error: 'The design image should be at least 400 × 300 pixels.' });
    if (!t) { t = { id: slot, fields: [] }; db.certTemplates.push(t); }
    Object.assign(t, { image: b.image, width, height });
  }
  if (!t || !t.image) return res.status(400).json({ error: 'Upload a design image first.' });
  if (b.fields !== undefined) t.fields = cleanFields(b.fields);
  if (b.active !== undefined) t.active = !!b.active;
  Object.assign(t, { version: Date.now().toString(36), updatedAt: new Date().toISOString(), by: A.username });
  saveDb();
  console.log(`[certificates] ${A.username} saved the "${slot}" certificate design`);
  res.json({ ok: true, template: { ...tplMeta(t), active: t.active !== false } });
});
app.delete('/api/admin/cert-templates/:slot', auth('admin'), (req, res) => {
  const slot = req.params.slot;
  if (!TEMPLATE_SLOTS[slot]) return res.status(404).json({ error: 'Unknown certificate design.' });
  if (!canEditTemplate(req.admin, slot)) return res.status(403).json({ error: "You can only change your own hall's participation design." });
  db.certTemplates = db.certTemplates.filter(x => x.id !== slot);
  saveDb();
  res.json({ ok: true });
});
// The design image itself (public, so occupants' browsers can draw their certificates)
app.get('/api/public/cert-template/:slot', (req, res) => {
  const t = db.certTemplates.find(x => x.id === req.params.slot && x.image);
  if (!t) return res.status(404).json({ error: 'Not found' });
  const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(t.image);
  res.set('Cache-Control', req.query.v === t.version ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.type(m[1]).send(Buffer.from(m[2], 'base64'));
});

/* ===================== v2.3 THE GRAND FINAL (see final.js) ===================== */
const FINAL = mountFinal({ app, getDb: () => db, saveDb, auth, superOnly, clean, uid, shuffle, hashPassword, verifyPassword, signToken, HALLS, occMap, hallRanking, bankVisible, attemptQuestionIds });
function sweepFinal() { FINAL.sweep(); }

/* ============================ v1.5.1: "What's new" tour ============================ */
app.post('/api/occupant/tour-seen', auth('occupant'), (req, res) => {
  req.occupant.tourSeen = clean(req.body?.version, 20); saveDb(); res.json({ ok: true });
});
app.post('/api/admin/tour-seen', auth('admin'), (req, res) => {
  req.admin.tourSeen = clean(req.body?.version, 20); saveDb(); res.json({ ok: true });
});

/* Static + pages */
// Single-page app: these paths all serve the same page.
// Asset URLs get a version stamp so browsers never mix old cached files with new ones.
const BUILD = Date.now().toString(36);
function sendIndex(req, res) {
  const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8')
    .replace(/(src|href)="(\/(?:js|css)\/[^"?]+)"/g, `$1="$2?v=${BUILD}"`)
    // Optional banner (used only for the practice copy): SITE_BANNER="PRACTICE SITE ..." node server.js
    .replace('<body>', process.env.SITE_BANNER ? `<body><div style="position:relative;z-index:50;background:#FCD116;color:#111;font:700 14px/1.3 system-ui,sans-serif;text-align:center;padding:8px 12px">${String(process.env.SITE_BANNER).replace(/[<>&"]/g, '')}</div>` : '<body>');
  res.set('Cache-Control', 'no-store');
  res.type('html').send(html);
}
app.get(['/', '/index.html', '/occupant', '/occupant/*', '/admin', '/admin/*', '/occupant.html', '/admin.html', '/judge', '/final'], sendIndex);
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, file) => {
    const versioned = /[?&]v=/.test(res.req.originalUrl);
    if (/\.(js|css)$/.test(file)) res.set('Cache-Control', versioned ? 'public, max-age=31536000, immutable' : 'no-cache');
    else if (/\.(png|jpe?g|webp|svg|ico)$/.test(file)) res.set('Cache-Control', 'public, max-age=604800'); // 7 days
    else res.set('Cache-Control', 'no-cache');
  },
}));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.type === 'entity.parse.failed' ? 'Invalid request.' : err.type === 'entity.too.large' ? 'That is too big to upload. Please use a smaller file.' : 'Something went wrong on the server.' });
});

async function start() {
  console.log(`Storage: ${store.kind === 'mongodb' ? 'MongoDB (' + (process.env.MONGODB_DB || 'anglomoz') + ')' : 'file ' + DB_FILE}`);
  let data;
  try { data = await store.load(); }
  catch (e) { console.error('\n  Could not connect to the database:', e.message, '\n  Check MONGODB_URI and that MongoDB Atlas Network Access allows 0.0.0.0/0.\n'); process.exit(1); }
  if (!data) data = freshDb();
  db = data;
  migrate(db);
  saveDb();
  await store.flush();
  app.listen(PORT, HOST, () => console.log(`AngloMoz Quiz running on http://${HOST}:${PORT}`));
}
// Make sure the last changes are written before the host stops the server
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => {
  if (stopping) return; stopping = true;
  try { await store.flush(); } catch {}
  process.exit(0);
});
start();
