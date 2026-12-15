/* "What's new" tutorial: a popup that walks through each new feature one slide at a time. */
(function () {
  const VERSION = '2.9', OCC_VERSION = '2.4'; // occupants have nothing new in 2.5, so their tour is not shown again
  const phone = (title, rows) => `<div class="t-phone"><div class="t-phone-h">${title}</div>${rows.map(r => `<div class="t-row">${r}</div>`).join('')}</div>`;
  const cells = picked => `<div class="t-board">${Array.from({ length: 15 }, (_, i) => `<span class="${picked[i + 1] || ''}">${i + 1}</span>`).join('')}</div>`;
  const art = {
    welcome: `<div class="t-logos"><img src="/img/angola-emblem.png" alt=""><span class="t-x">VS</span><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"></div><div class="t-version">Version ${VERSION}</div>`,
    welcomeOcc: `<div class="t-logos"><img src="/img/angola-emblem.png" alt=""><span class="t-x">VS</span><img src="/img/mozambique.jpg" alt="" style="object-fit:cover"></div><div class="t-version">Version ${OCC_VERSION}</div>`,
    judges: `<div class="t-stamps"><div class="t-stamp A">JUDGE 1<b>APPROVED</b>ROUND 2</div><div class="t-stamp M">JUDGE 2<b>APPROVED</b>ROUND 2</div><div class="t-stamp A">JUDGE 3<b>APPROVED</b>ROUND 2</div></div><div class="t-mut" style="margin-top:8px">3 of 4 judges approve each round and the winner</div>`,
    adjust: `<div class="t-bank"><div class="t-row"><b style="color:#3fe0b5">+1</b> Kemi (Angola) <span class="t-tag">Oral answer accepted</span></div><div class="t-row"><b style="color:#ff8095">-0.5</b> Mozambique Hall <span class="t-tag">Talking during question</span></div></div>`,
    pool: `<div class="t-pool"><div class="t-poolbox">150<small>questions in the pool</small></div><div class="t-arrow">&rarr;</div><div class="t-people"><div class="t-person"><b>60%</b><small>your own</small></div><div class="t-person"><b>40%</b><small>generated</small></div><div class="t-person"><b>0</b><small>seen before</small></div></div></div>`,
    pages: `<div class="t-bank"><div class="t-row">1. Which river is the longest in Nigeria? <span class="t-tag">Own</span></div><div class="t-row">2. Who chairs INEC? <span class="t-tag">Generated</span></div><div class="t-row" style="justify-content:center">&larr; Prev &nbsp; <b>1</b> &nbsp; 2 &nbsp; 3 &nbsp; &hellip; &nbsp; 8 &nbsp; Next &rarr;</div></div>`,
    done: `<div class="t-done-txt">Good luck!</div>`,
    rounds: `<div class="t-bank">${['Normal round: pick a number', 'Team round: each member in turn', 'Speed round: keep going', 'Knockout: top 2 per hall', 'Final stage: 10 questions'].map((r, i) => `<div class="t-row"><b>${i + 1}.</b> ${r}</div>`).join('')}</div>`,
    board: `${cells({ 3: 'A', 7: 'M', 12: 'A', 9: 'cur' })}<div class="t-mut" style="margin-top:8px">Your turn: tap a free number. Only you answer it.</div>`,
    team: `<div class="t-phones">${phone('Angola: Ada picks 9', ['Ada answers alone', 'next Angola turn: Tobi', '<b>Points go to Ada</b>'])}${phone('Mozambique', ['Watching', 'Your turn is next', '&nbsp;'])}</div>`,
    speed: `<div class="t-phones">${phone('Speed round', ['<b>1:12</b> left &middot; 7 of 20', 'Which state is Ife in?', 'A &nbsp; B &nbsp; C &nbsp; D &nbsp; <b>Skip</b>'])}</div><div class="t-mut" style="margin-top:8px">Answer or skip: the next question comes straight away</div>`,
    knockout: `<div class="t-bank"><div class="t-row"><b>Angola:</b>&nbsp;Kemi, Tunde</div><div class="t-row"><b>Mozambique:</b>&nbsp;Ada, Tolu</div><div class="t-row" style="justify-content:center">Names only. The scores stay secret.</div></div>`,
    reveal: `<div class="t-bank"><div class="t-row"><b>5th</b>&nbsp;&middot;&nbsp;?</div><div class="t-row"><b>4th</b>&nbsp;&middot;&nbsp;?</div><div class="t-row"><b>3rd</b>&nbsp;&middot;&nbsp;?</div><div class="t-row"><b>2nd</b>&nbsp;&middot;&nbsp;?</div><div class="t-row" style="justify-content:center"><b class="t-num">1st: the champion</b></div></div>`,
    testmode: `<div class="t-bank"><div class="t-row"><b>TEST MODE</b>&nbsp;is on</div><div class="t-row">ANG/TEST/1 &middot; MOZ/TEST/1 &middot; password test1234</div><div class="t-row"><b>End test</b>&nbsp;&rarr; the real Final comes back</div></div>`,
    judgepw: `<div class="t-bank"><div class="t-row">judge1 &middot; Password: <b>&bull;&bull;&bull;&bull;&bull;&bull;</b> <span class="t-tag">Show</span></div><div class="t-row" style="justify-content:center">Only Twingod can see this</div></div>`,
    control: `<div class="t-bank"><div class="t-row"><b>Next turn:</b>&nbsp;Kemi (Angola)</div><div class="t-row">Waiting for a number &middot; <b>Random</b></div><div class="t-row"><b>Start timer</b> &rarr; <b>Reveal answer</b></div></div>`,
  };
  const SLIDES = {
    occupant: [
      { art: art.welcomeOcc, title: 'Welcome to AngloMoz 2.4', text: 'The <b>Grand Final</b> rounds have changed. Tap <b>Next</b> to see how each round works now.' },
      { art: art.rounds, title: 'The new rounds', text: 'Normal round, Team round, Speed round, then the <b>Knockout</b> and the <b>Final stage</b>. Each hall admin picks <b>4 or 5 finalists</b>; the <b>Final</b> card on <b>My Quizzes</b> tells you if you qualified.' },
      { art: art.board, title: 'Normal round: pick a number', text: 'A board of numbers from <b>1 to 30</b>. Finalists take turns, <b>Angola then Mozambique</b>. When it is your turn, <b>tap a number on your phone</b>. Only you answer that question, and everyone sees which number you picked.' },
      { art: art.team, title: 'Team round', text: 'The same board, and the <b>halls</b> take turns. Each turn goes to the <b>next member</b> of the hall, so everyone gets a question. You pick and answer alone, and the points go to your own score.' },
      { art: art.speed, title: 'Speed round', text: '<b>One player at a time</b>, Angola and Mozambique alternating. The questions just keep coming. You cannot choose them, but you can <b>skip</b>. Answer as many as you can before your time runs out (<b>20 questions in 1 minute 30 seconds</b>).' },
      { art: art.knockout, title: 'Knockout', text: 'No questions. All the scores so far are added up and the <b>top 2 of each hall</b> go through. Only the <b>names</b> are shown, not the scores.' },
      { art: art.reveal, title: 'Final stage and the reveal', text: 'The final 4 each answer <b>10 questions</b>. Then the judges press <b>End quiz</b> and reveal the places one by one, from <b>5th to 1st</b>. The champion\u2019s hall wins the Final.' },
      { art: art.done, title: "You're all set!", text: 'Watch this again any time from <b>Profile &rarr; What\u2019s new</b>.' },
    ],
    admin: [
      { art: art.welcome, title: 'AngloMoz 2.9: Final day', text: 'A simple way to run the Final: the judges pick questions and show them on every screen. <b>No timer, no scoring</b>, and the finalists do not need their phones.' },
      { art: art.control, title: 'Show a question', text: 'Judges: the <b>Show a question</b> box is at the top of the judges\u2019 page (super admins: <b>Final &rarr; Live</b>). Search or page through every question (Final questions, question bank, past quizzes) and press <b>Show</b>. Then press <b>Reveal the answer</b>, show the next one, or <b>Clear the screen</b>.' },
      { art: art.done, title: "That's everything!", text: 'Open <b>/final</b> on the projector. It follows the judges by itself.' },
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
      m.el.querySelector('#tNext').textContent = i === slides.length - 1 ? "Let's go!" : 'Next →';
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
  window.Tour = { show, VERSION, OCC_VERSION };
})();
