/* "What's new" tutorial: a popup that walks through each new feature one slide at a time. */
(function () {
  const VERSION = '2.1';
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
    design: `<div class="t-bank"><div class="t-row" style="justify-content:center;border-style:dashed"><b>[ Name goes here ]</b></div><div class="t-row" style="justify-content:center;border-style:dashed">[ 1st Place ]</div><div class="t-row" style="justify-content:space-between;border-style:dashed"><span>▦ QR</span><span>◉ Stamp</span><span>[ Date ]</span></div></div>`,
    lock: `<div class="t-done">🔒</div>`,
    podium: `<div class="t-podium"><div class="tp p2"><span>🥈</span><i>2</i></div><div class="tp p1"><span>🥇</span><i>1</i></div><div class="tp p3"><span>🥉</span><i>3</i></div></div><div class="t-mut" style="margin-top:8px">+ 4th and 5th · all quizzes combined</div>`,
    stamps: `<div class="t-stamps"><div class="t-stamp A">ANGOLA<b>APPROVED</b>HALL ADMIN</div><div class="t-plus">+</div><div class="t-stamp M">MOZAMBIQUE<b>APPROVED</b>HALL ADMIN</div></div>`,
    hallStamp: `<div class="t-stamps"><div class="t-cert-mini">📜<small>Participation</small></div><div class="t-plus">←</div><div class="t-stamp A">YOUR HALL<b>APPROVED</b>HALL ADMIN</div></div>`,
    print: `<div class="t-print"><div class="t-qr">${Array.from({ length: 49 }, (_, i) => `<i class="${[0, 1, 2, 5, 6, 7, 8, 12, 13, 14, 20, 24, 28, 31, 34, 35, 36, 40, 41, 42, 44, 46, 48, 3, 17, 22, 26, 30].includes(i) ? 'on' : ''}"></i>`).join('')}</div><div class="t-printer">🖨<small>one per A4 page</small></div></div>`,
    bulk: `<div class="t-bank"><div class="t-row">☑ Adaeze Okafor <span class="t-tag on">✓ Approved</span></div><div class="t-row">☑ Tolu Bello <span class="t-tag on">✓ Approved</span></div><div class="t-row">☐ Kemi Ade <span class="t-tag">⏳ Pending</span></div><div class="t-btn">✓ Approve all pending · 🖨 Print all</div></div>`,
  };
  const SLIDES = {
    occupant: [
      { art: art.welcome, title: 'Welcome to AngloMoz 2.1 🚀', text: 'Version 2 brings <b>certificates</b>, an official <b>certificate design</b> and an <b>overall ranking</b> for the whole competition. Tap <b>Next</b> to see what is new.' },
      { art: art.lock, title: '🔒 Approved certificates only', text: 'You can <b>download and print</b> your certificate only <b>after the admin approval</b>. Until then you see a preview with a <b>PREVIEW</b> mark and no print button.' },
      { art: art.podium, title: '🏆 Overall Top 5 winners', text: 'Your points from <b>all quizzes are added together</b> into one overall ranking for both halls. The <b>overall 1st to 5th</b> get a winner\u2019s <b>Certificate of Recognition</b>. See the race on <b>My Home → Leaderboard → 🌍 Overall Top 5</b>.' },
      { art: art.stamps, title: '✅ Winners approved by both halls', text: 'Winners\u2019 certificates are released only after <b>both the Angola and Mozambique hall admins</b> approve them. Each admin\u2019s official stamp is printed on the certificate.' },
      { art: art.hallStamp, title: '📜 Certificate of Participation', text: 'Take <b>at least one quiz</b> and your own hall gives you a <b>Certificate of Participation</b> listing the quizzes you took. Your <b>hall admin</b> approves it.' },
      { art: art.print, title: '🖨 Print it & verify it', text: 'Open <b>Profile → 🎓 My certificates</b> to view, download or <b>print</b> your certificate (A4, or save as PDF). Each one has a <b>QR code</b>: anyone can scan it to check it is genuine.' },
      { art: art.badges, title: '✨ Still here', text: 'Your profile, <b>11 badges</b>, hall ranking and different questions for everyone are all still here. Good luck!' },
      { art: art.done, title: "You're all set!", text: 'Watch this again any time from <b>Profile → ✨ What\u2019s new</b>.' },
    ],
    admin: [
      { art: art.welcome, title: 'AngloMoz 2.1 for admins 🚀', text: 'You can now use <b>your own certificate design</b>, and the certificate system covers the <b>whole competition</b>. Tap <b>Next</b> to see how it works.' },
      { art: art.design, title: '🎨 Your own certificate design', text: 'Open <b>🎓 Certificates → 🎨 Certificate design</b>. Upload your design as a <b>PNG or JPG</b> (with empty spaces for the details), then <b>drag the name, position, date, QR code and stamps</b> into place. The app fills in every occupant\u2019s details.' },
      { art: art.lock, title: '🔒 Print only after approval', text: 'Nobody can print or download a certificate (<b>not occupants, not admins</b>) until the required admin approval is given. Previews of pending certificates have a <b>PREVIEW</b> mark and no print button.' },
      { art: art.podium, title: '🏆 Overall Top 5', text: 'Winners are now the <b>overall 1st to 5th</b>, using everyone\u2019s combined points from every closed quiz that has <b>“🏆 Counts towards the Overall Top 5”</b> ticked (on by default for both-hall quizzes, off for hall-only ones).' },
      { art: art.stamps, title: '✅ Both halls approve the winners', text: 'Open <b>🎓 Certificates → Overall winners</b>. The <b>Angola admin and the Mozambique admin</b> both approve. If another counted quiz closes or scores change, the approvals reset automatically. Approve after the <b>last quiz</b> closes.' },
      { art: art.bulk, title: '📜 Participation: each hall approves its own', text: 'Everyone who took <b>at least one quiz</b> gets one Certificate of Participation from their hall. <b>Each hall admin approves only their own occupants</b>, one by one or with <b>Approve all pending</b>.' },
      { art: art.print, title: '🖨 Print them all', text: 'Print the winners or all approved participation certificates at once: <b>one certificate per A4 page</b>, choose a printer or <b>Save as PDF</b>. Big lists can be printed in groups of 50. Every certificate has a <b>QR code</b> and your <b>approval stamp</b>.' },
      { art: `<div class="t-done">🎊</div>`, title: '🎊 Official Champions', text: 'When both halls approve the Top 5, the <b>Official Overall Champions</b> podium appears on the home page and winners get a confetti celebration.' },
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
