/* "What's new" tutorial: a popup that walks through each new feature one slide at a time. */
(function () {
  const VERSION = '1.5';
  const phone = (title, rows) => `<div class="t-phone"><div class="t-phone-h">${title}</div>${rows.map(r => `<div class="t-row">${r}</div>`).join('')}</div>`;
  const art = {
    welcome: `<div class="t-logos"><img src="/img/angola-emblem.png" alt=""><span>⚔</span><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"></div><div class="t-version">Version ${VERSION}</div>`,
    profile: `<div class="t-card"><div class="t-avatar">AO</div><div style="flex:1"><b>Your name</b><div class="t-mut">#3 in your hall · 4/11 badges</div><div class="t-stats"><span><b>6</b>quizzes</span><span><b>82%</b>average</span><span><b>1</b>win</span></div></div></div>`,
    badges: `<div class="t-badges">${['🎯', '🧠', '💯', '⚡', '🔥', '🏆', '🥇', '👑'].map((b, i) => `<span class="${i > 4 ? 'off' : ''}" style="animation-delay:${i * 0.08}s">${b}</span>`).join('')}</div>`,
    certificate: `<div class="t-cert"><div class="t-cert-in"><div class="t-cert-logos"><img src="/img/angola-emblem.png" alt=""><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"></div><div class="t-cert-t">CERTIFICATE OF RECOGNITION</div><div class="t-cert-n">Your Name</div><div class="t-mut">for finishing in 1st PLACE</div><div class="t-seal">1st</div></div></div>`,
    approval: `<div class="t-approve"><div class="t-hallbox A"><img src="/img/angola-emblem.png" alt=""><b>Angola admin</b><span class="ok">✓ Approved</span></div><div class="t-plus">+</div><div class="t-hallbox M"><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"><b>Mozambique admin</b><span class="ok">✓ Approved</span></div><div class="t-eq">= 🎓 Certificates released</div></div>`,
    shuffle: `<div class="t-phones">${phone('You', ['<b>1.</b> Capital of Ghana?', '<b>2.</b> Who wrote…', '<b>3.</b> 7 × 8 = ?'])}${phone('Your roommate', ['<b>1.</b> Largest ocean?', '<b>2.</b> 7 × 8 = ?', '<b>3.</b> Year Nigeria…'])}</div><div class="t-mut" style="margin-top:8px">Different questions, different order, different A–D letters</div>`,
    perOccupant: `<div class="t-pool"><div class="t-poolbox">60<small>questions in the pool</small></div><div class="t-arrow">➜</div><div class="t-people">${[0, 1, 2].map(() => `<div class="t-person">👤<small>20 different</small></div>`).join('')}</div></div>`,
    bank: `<div class="t-bank"><div class="t-row">Who won AFCON 2023? <span class="t-tag">Sports</span></div><div class="t-row">Year of Nigeria's independence? <span class="t-tag">History</span></div><div class="t-row">H₂O is…? <span class="t-tag">Science</span></div><div class="t-btn">🎲 Build a random quiz</div></div>`,
    stats: `<div class="t-statgrid"><div><b>3–4</b><small>times each question was given</small></div><div><b>0</b><small>same number for roommates</small></div><div><b>0</b><small>same answer letter for roommates</small></div></div>`,
    done: `<div class="t-done">🎉</div>`,
  };
  const SLIDES = {
    occupant: [
      { art: art.welcome, title: "What's new in AngloMoz", text: "We've added some exciting things. Tap <b>Next</b> to see them one by one. It takes less than a minute." },
      { art: art.profile, title: '👤 Your profile', text: 'Tap <b>Profile</b> at the top to see your stats: quizzes taken, total points, average, accuracy, best position and your rank in your hall. You can also update your room, phone and password there.' },
      { art: art.badges, title: '🏅 Earn badges', text: 'Unlock <b>11 badges</b>, such as First Steps, Perfect Score, Speedster, On Fire and Hall Hero. New badges pop up on your result page as soon as you earn them.' },
      { art: art.certificate, title: '🎓 Certificates', text: 'The <b>top 5</b> in a quiz get a <b>Certificate of Recognition</b> with both hall logos. Everyone else gets a <b>Certificate of Participation</b>. Download it as an image or print it.' },
      { art: art.approval, title: '✅ Approved by both halls', text: 'Certificates are released after the quiz closes <b>and</b> both the Angola and Mozambique hall admins approve them, so every certificate is official. Each one has an ID anyone can verify on the home page.' },
      { art: art.shuffle, title: '🔀 Everyone gets a different quiz', text: 'Each person gets their own set of questions, in their own order, with the answers on different letters. Roommates and people sitting together get the most different quizzes, so copying won\u2019t help. Just do your best!' },
      { art: art.done, title: "You're all set!", text: 'Good luck in the competition. You can watch this again any time from <b>Profile → ✨ What\u2019s new</b>.' },
    ],
    admin: [
      { art: art.welcome, title: "What's new for admins", text: 'Version 1.5 brings new tools for quiz creators. Tap <b>Next</b> to see each one.' },
      { art: art.perOccupant, title: '🎲 Questions per occupant', text: 'In <b>Upload Quiz</b>, choose how many questions each person gets: <b>All, 10, 20, 30</b> or any number. Upload a big pool (3× is ideal) and everyone gets a different random set.' },
      { art: art.shuffle, title: '🔀 Hard shuffle', text: 'Questions, their order and the A–D letters are shuffled differently for everyone. Roommates, people who start at the same time and classmates get the most different quizzes. "None of the above" stays last, and questions like "Both A and B" are never shuffled.' },
      { art: art.bank, title: '🏦 Question bank & tags', text: 'Save questions once in the <b>Question Bank</b> and tag them (Sports, History…). Import CSV or text, filter by tag, and use <b>Add from question bank</b> or <b>Save these questions to bank</b> in the quiz editor.' },
      { art: `<div class="t-bank"><div class="t-row"><span class="t-tag on">Sports</span> <span class="t-tag on">History</span> <span class="t-tag">Science</span></div><div class="t-row">Questions in pool: <b>30</b> · per occupant: <b>20</b></div><div class="t-btn">Create quiz ➜</div></div>`, title: '⚡ Random quiz in seconds', text: 'Click <b>🎲 Build a random quiz</b>, pick tags and how many questions. The least-used questions are picked first, so quizzes stay fresh.' },
      { art: art.approval, title: '🎓 Certificates need both halls', text: 'When a quiz closes, open <b>🎓 Certificates</b> in the sidebar. The <b>Angola admin and the Mozambique admin</b> must both approve before occupants can download. The top 5 get Recognition and everyone else gets Participation. You can withhold a certificate, and if results change after approval, it must be approved again.' },
      { art: art.stats, title: '📊 Question variety report', text: 'Each quiz\u2019s <b>Results</b> page shows how evenly questions were given out and how much roommates overlapped. Use the 🎓 button on any row to preview a certificate.' },
      { art: art.done, title: "That's everything!", text: 'Replay this tour any time from <b>✨ What\u2019s new</b> in the sidebar.' },
    ],
  };

  function show(kind, { onDone } = {}) {
    const slides = SLIDES[kind];
    let i = 0, finished = false;
    const m = modal(`<div class="tour">
      <button class="tour-skip" id="tSkip">Skip</button>
      <div class="tour-stage" id="tStage"></div>
      <div class="tour-dots" id="tDots">${slides.map((_, k) => `<button data-dot="${k}" aria-label="Step ${k + 1}"></button>`).join('')}</div>
      <div class="tour-nav"><button class="btn ghost" id="tBack">← Back</button><span class="muted small" id="tCount"></span><button class="btn primary" id="tNext">Next →</button></div>
    </div>`, { onClose: () => finish() });
    m.el.classList.add('tour-bg');
    const finish = () => { if (finished) return; finished = true; document.removeEventListener('keydown', key); onDone && onDone(); };
    const close = () => { m.el.remove(); finish(); };
    const draw = dir => {
      const s = slides[i];
      const st = m.el.querySelector('#tStage');
      st.innerHTML = `<div class="tour-slide ${dir || ''}"><div class="tour-art">${s.art}</div><h2>${s.title}</h2><p>${s.text}</p></div>`;
      m.el.querySelectorAll('[data-dot]').forEach((d, k) => d.classList.toggle('on', k === i));
      m.el.querySelector('#tCount').textContent = `${i + 1} of ${slides.length}`;
      m.el.querySelector('#tBack').style.visibility = i ? 'visible' : 'hidden';
      m.el.querySelector('#tNext').textContent = i === slides.length - 1 ? "Let's go! 🚀" : 'Next →';
      m.el.querySelector('#tSkip').style.visibility = i === slides.length - 1 ? 'hidden' : 'visible';
    };
    const go = k => { if (k < 0) return; if (k >= slides.length) return close(); const dir = k > i ? 'fwd' : 'back'; i = k; draw(dir); };
    const key = e => { if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); else if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    m.el.querySelector('#tNext').onclick = () => go(i + 1);
    m.el.querySelector('#tBack').onclick = () => go(i - 1);
    m.el.querySelector('#tSkip').onclick = close;
    m.el.querySelectorAll('[data-dot]').forEach(d => d.onclick = () => go(+d.dataset.dot));
    // swipe on phones
    let sx = null;
    const stage = m.el.querySelector('#tStage');
    stage.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1)); sx = null; });
    draw();
  }
  window.Tour = { show, VERSION };
})();
