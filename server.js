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
  }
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
const occupantCanSee = (o, q) => q.published && (q.audience === 'both' || q.audience === o.hall);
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
const publicAdmin = a => ({ id: a.id, username: a.username, hall: a.hall, createdAt: a.createdAt });

function scoreAttempt(attempt, quiz) {
  let score = 0, correct = 0;
  for (const q of quiz.questions) {
    const ans = attempt.answers[q.id];
    if (ans !== undefined && ans !== null && Number(ans) === Number(q.answer)) { score += Number(q.points) || 1; correct++; }
  }
  return { score, correct, total: totalPoints(quiz), questionCount: quiz.questions.length };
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
      ...(q.origin && typeof q.origin === 'object' ? { origin: { questionId: clean(q.origin.questionId, 40), quizId: clean(q.origin.quizId, 40), hall: clean(q.origin.hall, 20), title: clean(q.origin.title, 150) } } : {}),
    };
  });
  return {
    errors,
    data: {
      title, description: clean(body.description, 1000), timeLimit,
      startAt: startAt ? startAt.toISOString() : null,
      endAt: endAt ? endAt.toISOString() : null,
      audience, answerMode,
      shuffleQuestions: !!body.shuffleQuestions,
      strictMode: body.strictMode !== false,
      shareQuestions: body.shareQuestions !== false,
      showLeaderboard: body.showLeaderboard !== false,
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
// Overall hall standings across all published quizzes that count towards standings
function hallStandings() {
  const st = HALLS.map(h => ({ hall: h, occupants: db.occupants.filter(o => o.hall === h).length, points: 0, participants: 0, possible: 0 }));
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
  const restored = { secret: db.secret, admins: d.admins, occupants: d.occupants, quizzes: d.quizzes, attempts: d.attempts, removed: d.removed || [], dismissed: d.dismissed || {}, dictionary: d.dictionary || [] };
  migrate(restored);
  db = restored;
  saveDb();
  console.log(`[restore] ${req.admin.username} restored a backup: ${db.occupants.length} occupants, ${db.quizzes.length} quizzes, ${db.attempts.length} attempts`);
  res.json({ ok: true, counts: { occupants: db.occupants.length, quizzes: db.quizzes.length, attempts: db.attempts.length } });
});
app.use(express.json({ limit: '2mb', type: ['application/json', 'text/plain'] }));
// Simple request log (helps diagnose problems)
app.use((req, res, next) => {
  const t = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/img/') || req.path === '/healthz') return;
    console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - t}ms)${req.headers['x-auth-token'] ? ' [token]' : ''}`);
  });
  next();
});
app.use((req, res, next) => { if (req.path.startsWith('/api/')) sweepExpired(); next(); });

/* Public */
app.get('/api/public/overview', (req, res) => {
  const now = Date.now();
  // Only quizzes for BOTH halls are listed publicly; hall-only quizzes stay private to that hall
  const quizzes = db.quizzes
    .filter(q => q.published && q.audience === 'both' && quizStatus(q, now) !== 'closed')
    .sort((a, b) => new Date(a.startAt || 0) - new Date(b.startAt || 0))
    .slice(0, 5)
    .map(q => ({ title: q.title, status: quizStatus(q, now), startAt: q.startAt, endAt: q.endAt, timeLimit: q.timeLimit }));
  res.json({ halls: hallStandings(), quizzes, serverNow: now });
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
      questionCount: q.questions.length, totalPoints: totalPoints(q),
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
  const countedIds = new Set(counted.map(q => q.id));
  const totals = {};
  for (const a of db.attempts) {
    if (!a.submittedAt || !countedIds.has(a.quizId)) continue;
    const o = db.occupants.find(x => x.id === a.occupantId);
    if (!o || o.hall !== me.hall) continue;
    const t = totals[o.id] || (totals[o.id] = { occupantId: o.id, name: o.fullName, hall: o.hall, score: 0, total: 0, quizzes: 0, timeTakenSec: 0 });
    t.score += a.score; t.total += a.total; t.quizzes++; t.timeTakenSec += a.timeTakenSec || 0;
  }
  const ranking = rankRows(Object.values(totals)).map(r => ({ ...r, me: r.occupantId === me.id }));
  const mine = ranking.find(r => r.me) || null;
  res.json({
    standings: hallStandings(),
    hallRanking: ranking.slice(0, 50),
    myRank: mine ? { rank: mine.rank, score: mine.score, total: mine.total, quizzes: mine.quizzes, of: ranking.length } : null,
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
    const ids = quiz.questions.map(q => q.id);
    attempt = {
      id: uid('att_'), quizId: quiz.id, occupantId: req.occupant.id,
      startedAt: new Date(now).toISOString(), endsAt, order: quiz.shuffleQuestions ? shuffle(ids) : ids,
      answers: {}, tabSwitches: 0, submittedAt: null,
    };
    db.attempts.push(attempt);
    saveDb();
  }
  const byId = Object.fromEntries(quiz.questions.map(q => [q.id, q]));
  const ids = attempt.order.filter(id => byId[id]).concat(quiz.questions.map(q => q.id).filter(id => !attempt.order.includes(id)));
  res.json({
    attemptId: attempt.id,
    quiz: { id: quiz.id, title: quiz.title, description: quiz.description, timeLimit: quiz.timeLimit, strictMode: quiz.strictMode },
    questions: ids.map(id => ({ id, text: byId[id].text, options: byId[id].options, points: byId[id].points })),
    answers: attempt.answers, endsAt: attempt.endsAt, serverNow: now,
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
  if (!q) return res.status(400).json({ error: 'Invalid question.' });
  const idx = req.body.optionIndex;
  if (idx === null) delete a.answers[q.id];
  else {
    const n = parseInt(idx, 10);
    if (isNaN(n) || n < 0 || n >= q.options.length) return res.status(400).json({ error: 'Invalid option.' });
    a.answers[q.id] = n;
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
    out.review = a.order.filter(id => byId[id]).map(id => ({
      text: byId[id].text, options: byId[id].options, answer: byId[id].answer, explanation: byId[id].explanation || '',
      chosen: a.answers[id] ?? null, points: byId[id].points,
    }));
  }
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
  const occupants = db.occupants.filter(o => adminCanSeeOccupant(A, o));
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
      answered: Object.keys(a.answers).length, timeTakenSec: a.timeTakenSec ?? null,
      tabSwitches: a.tabSwitches || 0, submitReason: a.submitReason || (a.submittedAt ? (a.autoSubmitted ? 'time_up' : 'submitted') : null),
      startedAt: a.startedAt, submittedAt: a.submittedAt,
    };
  }).sort((x, y) => (x.rank ?? 1e9) - (y.rank ?? 1e9));
  res.json({ quiz: { id: quiz.id, title: quiz.title, audience: quiz.audience, totalPoints: totalPoints(quiz), questionCount: quiz.questions.length }, halls: lb.halls, attempts });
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
    occupants: db.occupants.filter(o => adminCanSeeOccupant(req.admin, o)).map(o => {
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

/* Static + pages */
// Single-page app: these paths all serve the same page.
// Asset URLs get a version stamp so browsers never mix old cached files with new ones.
const BUILD = Date.now().toString(36);
function sendIndex(req, res) {
  const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8')
    .replace(/(src|href)="(\/(?:js|css)\/[^"?]+)"/g, `$1="$2?v=${BUILD}"`);
  res.set('Cache-Control', 'no-store');
  res.type('html').send(html);
}
app.get(['/', '/index.html', '/occupant', '/occupant/*', '/admin', '/admin/*', '/occupant.html', '/admin.html'], sendIndex);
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
  res.status(err.status || 500).json({ error: err.type === 'entity.parse.failed' ? 'Invalid request.' : 'Something went wrong on the server.' });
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
