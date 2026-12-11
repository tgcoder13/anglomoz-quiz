/* Home / landing page */
(function () {
const LANDING = `
<section class="hero">
  <div class="container inner">
    <div class="emblem">
      <img src="/img/angola-emblem.png" alt="Angola Hall of Residence emblem">
      <span>Angola Hall</span>
    </div>
    <div class="center-col">
      <div class="vs">×</div>
      <h1><span class="a">Anglo</span><span class="m">Moz</span> Quiz Competition</h1>
      <p class="lead">Two great halls, one battle of brains. Sign up as an occupant, take the quizzes, and win points for your hall.</p>
      <div class="cta">
        <a class="btn primary lg" href="#/occupant/signup">Sign up &amp; compete</a>
        <a class="btn lg" href="#/occupant">Log in</a>
      </div>
    </div>
    <div class="emblem moz">
      <img src="/img/mozambique.jpg" alt="Mozambique Hall of Residence flag">
      <span>Mozambique Hall</span>
      <span class="tagline" style="letter-spacing:0;text-transform:none;font-size:.95rem">Cradles of Great Ife Queens</span>
    </div>
  </div>
</section>

<section class="section" style="padding-top:20px">
  <div class="container">
    <div class="spread" style="margin-bottom:16px">
      <div>
        <h2>Hall Standings</h2>
        <p class="sub" style="margin:0">Total points from all published quizzes.</p>
      </div>
      <span class="muted small" id="regCount"></span>
    </div>
    <div class="score-board" id="scoreboard">
      <div class="loading"><span class="spinner"></span></div>
    </div>
    <div id="finalBox"></div>
    <div id="champBox"></div>
    <div id="quizzesBox" style="margin-top:22px"></div>
  </div>
</section>

<section class="section">
  <div class="container">
    <h2>Choose your portal</h2>
    <p class="sub">There are two portals: one for hall occupants and one for the quiz organisers.</p>
    <div class="grid g2">
      <div class="card portal-card occ">
        <div class="ico">O</div>
        <h3>Occupant Portal</h3>
        <ul>
          <li>Sign up with your matric number &amp; hall</li>
          <li>Take timed quizzes when they go live</li>
          <li>See your score, the right answers &amp; your rank</li>
          <li>Win points for Angola or Mozambique</li>
        </ul>
        <a class="btn primary" href="#/occupant">Enter Occupant Portal →</a>
      </div>
      <div class="card portal-card adm">
        <div class="ico" style="background:#3b8fdb">A</div>
        <h3>Admin Portal</h3>
        <ul>
          <li>Upload quizzes: build them, upload a CSV, or paste questions</li>
          <li>Schedule start/end times &amp; set time limits</li>
          <li>Publish, monitor live submissions &amp; export results</li>
          <li>Manage registered occupants</li>
        </ul>
        <a class="btn" href="#/admin">Enter Admin Portal →</a>
      </div>
    </div>
  </div>
</section>

<section class="section">
  <div class="container">
    <h2>How it works</h2>
    <p class="sub">Four steps from sign-up to the leaderboard.</p>
    <div class="grid g4">
      <div class="card step"><div class="n">1</div><div><h3>Sign up</h3><p class="muted small">Register with your name, matric number, hall and room.</p></div></div>
      <div class="card step"><div class="n">2</div><div><h3>Wait for go-live</h3><p class="muted small">Quizzes open at the time the organisers set. Check your dashboard.</p></div></div>
      <div class="card step"><div class="n">3</div><div><h3>Answer fast</h3><p class="muted small">Each quiz has a timer. Answers save as you go, and you get one attempt.</p></div></div>
      <div class="card step"><div class="n">4</div><div><h3>Climb the board</h3><p class="muted small">Ties are broken by the fastest time. Every point counts for your hall.</p></div></div>
    </div>
  </div>
</section>

<footer>
  <div class="container spread">
    <span>© ${new Date().getFullYear()} AngloMoz Quiz Competition · Angola Hall &amp; Mozambique Hall of Residence</span>
    <span><a href="javascript:void 0" id="verifyLink">Verify a certificate</a> · <a href="#/occupant">Occupants</a> · <a href="#/admin">Admin</a></span>
  </div>
</footer>
`;
async function route() {
  stopHome();
  const nav = $('#nav');
  nav.innerHTML = `<a class="btn ghost sm" href="#/occupant">Occupant Portal</a><a class="btn sm" href="#/admin">Admin</a>`;
  const app = $('#app');
  app.innerHTML = LANDING;
  const openVerify = auto => {
    const m = modal(`<h3>Verify a certificate</h3><p class="muted small">Enter the Certificate ID printed at the bottom of an AngloMoz certificate, or scan its QR code.</p>
      <div class="row" style="flex-wrap:nowrap"><input id="vCode" placeholder="AMZ-XXXXXXXX" style="flex:1;text-transform:uppercase"><button class="btn primary" id="vGo">Check</button></div><div id="vOut" style="margin-top:14px"></div>`);
    setTimeout(() => $('#vCode') && $('#vCode').focus(), 30);
    const go = async () => {
      const code = $('#vCode').value.trim(); if (!code) return;
      $('#vOut').innerHTML = '<div class="loading" style="padding:10px"><span class="spinner"></span></div>';
      try {
        const { certificate: c } = await api('GET', '/api/public/verify/' + encodeURIComponent(code));
        const K = Certificates.KIND[c.kind] || Certificates.KIND.participation;
        const award = c.type === 'award';
        $('#vOut').innerHTML = `<div class="card tight" style="border-color:#3fe0b5"><b style="color:#3fe0b5">Genuine certificate</b>
          <div style="margin-top:8px;font-size:1.1rem"><b>${esc(c.name)}</b> · ${hallTag(c.hall)}</div>
          <div style="margin-top:6px"><b>${award ? `${esc(K.title)}: Overall ${esc(K.place)} place` : `${esc(K.title)}`}</b></div>
          <div class="muted small" style="margin-top:4px">AngloMoz Quiz Competition ${esc(c.year)} · ${award ? `Total ${c.score}/${c.total} (${c.pct}%) · ${c.quizCount} quiz${c.quizCount === 1 ? '' : 'zes'} · Position ${c.rank} of ${c.participants}` : `Issued by ${esc(c.issuer)} Hall · ${c.quizCount} quiz${c.quizCount === 1 ? '' : 'zes'} taken`}</div>
          <div class="small" style="margin-top:8px">${(c.approvals || []).map(a => `<span class="chip ok" style="margin:2px 4px 2px 0">✓ ${esc(a.hall)} admin · ${esc(fmtDate(a.at).split(',')[0])}</span>`).join('')}</div>
          <div class="dim small mono" style="margin-top:6px">${esc(c.code)}</div></div>`;
      } catch (e) { $('#vOut').innerHTML = `<div class="error-box">${esc(e.message)}</div>`; }
    };
    $('#vGo').onclick = go; $('#vCode').onkeydown = e => { if (e.key === 'Enter') go(); };
    if (auto) { $('#vCode').value = auto; go(); }
  };
  $('#verifyLink').onclick = () => openVerify();
  // Opened from a certificate's QR code: /?verify=AMZ-XXXXXXXX
  const qv = new URLSearchParams(location.search).get('verify');
  if (qv && !window.__verifiedOnce) { window.__verifiedOnce = true; setTimeout(() => openVerify(qv), 50); }
  loadFinalBox();
  try {
    const d = await api('GET', '/api/public/overview');
    if (!document.getElementById('scoreboard')) return; // navigated away
    const [A, M] = d.halls;
    const lead = A.points === M.points ? '' : (A.points > M.points ? 'Angola' : 'Mozambique');
    document.getElementById('scoreboard').innerHTML = `
      <div class="hall-score Angola">
        <img src="/img/angola.jpg" alt="">
        <div><div class="muted small">ANGOLA HALL ${lead === 'Angola' ? '<span class="chip ok">LEADING</span>' : ''}</div><div class="pts">${A.points}</div><div class="dim small">${A.participants} entries · ${A.occupants} registered</div></div>
      </div>
      <div class="mid">VS</div>
      <div class="hall-score Mozambique">
        <img src="/img/mozambique.jpg" alt="" style="object-fit:cover">
        <div><div class="muted small">MOZAMBIQUE HALL ${lead === 'Mozambique' ? '<span class="chip ok">LEADING</span>' : ''}</div><div class="pts">${M.points}</div><div class="dim small">${M.participants} entries · ${M.occupants} registered</div></div>
      </div>`;
    document.getElementById('regCount').textContent = `${A.occupants + M.occupants} occupants registered`;
    if (d.champions && d.champions.rows.length) {
      const ch = d.champions;
      const pod = slot => { const x = ch.rows[slot - 1]; return x ? `<div class="pod p${slot}"><div class="pod-medal">${['1st', '2nd', '3rd', '4th', '5th'][x.rank - 1] || x.rank + 'th'}</div><b>${esc(x.name)}</b><div>${hallTag(x.hall)}</div><div class="gold" style="font-weight:800">${x.score} pts</div><div class="pod-step">${x.rank}</div></div>` : `<div class="pod p${slot} empty"><div class="pod-step">–</div></div>`; };
      document.getElementById('champBox').innerHTML = `<div class="card champs" style="margin-top:22px">
        <div class="spread"><div><h3 style="margin:0">Official Overall Champions ${esc(ch.year)}</h3><p class="muted small" style="margin:4px 0 0">Approved by both the Angola and Mozambique hall admins.</p></div><span class="chip ok">✓ Official</span></div>
        <div class="podium">${pod(2)}${pod(1)}${pod(3)}</div>
        ${ch.rows.slice(3).map(x => `<div class="spread" style="padding:8px 0;border-top:1px solid var(--border)"><span><b>${['1st', '2nd', '3rd', '4th', '5th'][x.rank - 1] || x.rank + 'th'}</b> · ${esc(x.name)} ${hallTag(x.hall)}</span><b class="gold">${x.score} pts</b></div>`).join('')}
      </div>`;
    }
    if (d.quizzes.length) {
      document.getElementById('quizzesBox').innerHTML = `
        <div class="card"><h3 style="margin-bottom:12px">Live &amp; upcoming quizzes</h3>
        ${d.quizzes.map(q => `<div class="spread" style="padding:10px 0;border-top:1px solid var(--border)">
          <div><b>${esc(q.title)}</b> <span class="dim small">· ${q.timeLimit} min</span></div>
          <div class="row">${statusBadge(q.status)}<span class="muted small">${q.status === 'upcoming' && q.startAt ? 'Starts ' + relTime(q.startAt, d.serverNow) : q.endAt ? 'Ends ' + relTime(q.endAt, d.serverNow) : 'Open now'}</span></div>
        </div>`).join('')}
        <div style="margin-top:12px"><a class="btn primary sm" href="#/occupant">Go to my dashboard →</a></div></div>`;
    }
  } catch (e) {
    const sb = document.getElementById('scoreboard');
    if (sb) sb.innerHTML = `<div class="card muted">Couldn't load standings.</div>`;
  }
}
// v2.3: the Grand Final on the home page (anyone can watch, no login needed)
let homeMount = null;
const stopHome = () => { if (homeMount) homeMount.stop(); homeMount = null; document.body.classList.remove('screen-mode'); };
async function loadFinalBox() {
  stopHome();
  const box = document.getElementById('finalBox'); if (!box) return;
  box.innerHTML = '<div id="homeFinal"></div>';
  homeMount = FinalStage.mount({
    el: document.getElementById('homeFinal'), interval: 2500,
    fetch: () => api('GET', '/api/public/final'),
    render: st => {
      const announced = st.finalists && (st.finalists.Angola || st.finalists.Mozambique);
      if (st.test || (st.status === 'setup' && !announced)) return ''; // rehearsals are not shown on the public home page
      const live = st.status === 'live';
      return `<div class="card final-hero ${st.status}" style="margin-top:22px;text-align:left">
        <div class="spread"><h3 style="margin:0">${esc(st.title)}</h3><div class="row" style="gap:8px"><span class="badge ${live ? 'open' : st.status === 'ended' ? 'closed' : 'upcoming'}">${live ? 'LIVE NOW' : st.status === 'ended' ? 'Finished' : 'Finalists announced'}</span><a class="btn sm" href="#/final">${live ? 'Watch live' : 'Open the Final page'}</a></div></div>
        <div style="margin-top:12px">${FinalStage.html(st, { compact: true })}</div></div>`;
    },
  });
}
// The big screen for a projector: #/final (no login)
function renderScreen() {
  stopHome();
  $('#nav').innerHTML = `<a class="btn ghost sm" href="#/">Home</a><button class="btn sm" id="fsBtn">Full screen</button>`;
  $('#fsBtn').onclick = () => { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el); };
  document.body.classList.add('screen-mode');
  $('#app').innerHTML = `<div class="container fs-page screen"><div class="spread" style="margin:14px 0 10px"><h1 style="margin:0" id="scTitle">The Final</h1><div class="dim small">Live: updates by itself</div></div><div id="scStage"><div class="loading"><span class="spinner"></span></div></div></div>`;
  homeMount = FinalStage.mount({
    el: $('#scStage'), interval: 1000,
    fetch: () => api('GET', '/api/public/final'),
    render: st => FinalStage.html(st, { big: true }),
    after: (st, changed) => { if (changed) $('#scTitle').textContent = st.title; },
  });
}
window.HomePage = { route: () => (Router.current === '#/final' ? renderScreen() : route()), unmount: stopHome, title: 'Angola × Mozambique' };
})();
