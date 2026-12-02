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
    <div id="quizzesBox" style="margin-top:22px"></div>
  </div>
</section>

<section class="section">
  <div class="container">
    <h2>Choose your portal</h2>
    <p class="sub">There are two portals: one for hall occupants and one for the quiz organisers.</p>
    <div class="grid g2">
      <div class="card portal-card occ">
        <div class="ico">🎓</div>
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
        <div class="ico" style="background:rgba(59,143,219,.15)">🛡️</div>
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
    <span><a href="javascript:void 0" id="verifyLink">🎓 Verify a certificate</a> · <a href="#/occupant">Occupants</a> · <a href="#/admin">Admin</a></span>
  </div>
</footer>
`;
async function route() {
  const nav = $('#nav');
  nav.innerHTML = `<a class="btn ghost sm" href="#/occupant">Occupant Portal</a><a class="btn sm" href="#/admin">Admin</a>`;
  const app = $('#app');
  app.innerHTML = LANDING;
  $('#verifyLink').onclick = () => {
    const m = modal(`<h3>🎓 Verify a certificate</h3><p class="muted small">Enter the Certificate ID printed at the bottom of an AngloMoz certificate.</p>
      <div class="row" style="flex-wrap:nowrap"><input id="vCode" placeholder="AMZ-XXXXXXXX" style="flex:1;text-transform:uppercase"><button class="btn primary" id="vGo">Check</button></div><div id="vOut" style="margin-top:14px"></div>`);
    setTimeout(() => $('#vCode').focus(), 30);
    const go = async () => {
      const code = $('#vCode').value.trim(); if (!code) return;
      try {
        const { certificate: c } = await api('GET', '/api/public/verify/' + encodeURIComponent(code));
        $('#vOut').innerHTML = `<div class="card tight" style="border-color:rgba(63,224,181,.5)"><b style="color:#3fe0b5">✅ Genuine certificate</b><div style="margin-top:8px"><b>${esc(c.name)}</b> · ${hallTag(c.hall)}</div><div class="muted small" style="margin-top:4px">${esc(Certificates.KIND[c.kind]?.title || '')} — “${esc(c.quizTitle)}”<br>Score ${c.score}/${c.total} (${c.pct}%)${c.rank ? ` · Position ${c.rank} of ${c.participants}` : ''} · ${fmtDate(c.date)}</div></div>`;
      } catch (e) { $('#vOut').innerHTML = `<div class="error-box">❌ ${esc(e.message)}</div>`; }
    };
    $('#vGo').onclick = go; $('#vCode').onkeydown = e => { if (e.key === 'Enter') go(); };
  };
  try {
    const d = await api('GET', '/api/public/overview');
    if (!document.getElementById('scoreboard')) return; // navigated away
    const [A, M] = d.halls;
    const lead = A.points === M.points ? '' : (A.points > M.points ? 'Angola' : 'Mozambique');
    document.getElementById('scoreboard').innerHTML = `
      <div class="hall-score Angola">
        <img src="/img/angola.jpg" alt="">
        <div><div class="muted small">ANGOLA HALL ${lead === 'Angola' ? '👑' : ''}</div><div class="pts">${A.points}</div><div class="dim small">${A.participants} entries · ${A.occupants} registered</div></div>
      </div>
      <div class="mid">VS</div>
      <div class="hall-score Mozambique">
        <img src="/img/mozambique.jpg" alt="" style="object-fit:cover">
        <div><div class="muted small">${lead === 'Mozambique' ? '👑' : ''} MOZAMBIQUE HALL</div><div class="pts">${M.points}</div><div class="dim small">${M.participants} entries · ${M.occupants} registered</div></div>
      </div>`;
    document.getElementById('regCount').textContent = `${A.occupants + M.occupants} occupants registered`;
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
window.HomePage = { route, title: 'Angola × Mozambique' };
})();
