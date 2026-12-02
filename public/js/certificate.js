/* AngloMoz certificates (v1.5) — drawn on a canvas so they can be downloaded as an image or printed. */
(function () {
  const KIND = {
    first: { title: 'Certificate of Recognition', line: 'for finishing in 1st PLACE', medal: '1st', color: '#C9A227' },
    second: { title: 'Certificate of Recognition', line: 'for finishing in 2nd PLACE', medal: '2nd', color: '#8E99A4' },
    third: { title: 'Certificate of Recognition', line: 'for finishing in 3rd PLACE', medal: '3rd', color: '#B0703A' },
    fourth: { title: 'Certificate of Recognition', line: 'for finishing in 4th PLACE', medal: '4th', color: '#1F6FB5' },
    fifth: { title: 'Certificate of Recognition', line: 'for finishing in 5th PLACE', medal: '5th', color: '#7B4FB5' },
    participation: { title: 'Certificate of Participation', line: 'for taking part', medal: '★', color: '#007a5e' },
    merit: { title: 'Certificate of Participation', line: 'for taking part', medal: '★', color: '#007a5e' }, // old name, kept for safety
  };
  const imgCache = {};
  const loadImg = src => imgCache[src] || (imgCache[src] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }));
  const fmt = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  function fitText(ctx, text, maxW, size, font) {
    let s = size;
    do { ctx.font = font.replace('{s}', s); s -= 2; } while (ctx.measureText(text).width > maxW && s > 14);
  }
  function wrap(ctx, text, maxW) {
    const words = String(text).split(/\s+/), lines = [];
    let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines;
  }
  function star(ctx, x, y, r, n = 5) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = (Math.PI / n) * i - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath();
  }

  async function draw(c) {
    const W = 1600, H = 1131;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const k = KIND[c.kind] || KIND.participation;
    const [emb, moz] = await Promise.all([loadImg('/img/angola-emblem.png'), loadImg('/img/mozambique.jpg')]);
    const SERIF = 'Georgia, "Times New Roman", serif';

    // paper
    const g = ctx.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 950);
    g.addColorStop(0, '#fffdf6'); g.addColorStop(1, '#f3ead2');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // faint watermark stars
    ctx.globalAlpha = 0.05; ctx.fillStyle = '#C9A227';
    for (let i = 0; i < 18; i++) { star(ctx, 120 + ((i * 397) % 1360), 140 + ((i * 263) % 850), 22 + (i % 4) * 8); ctx.fill(); }
    ctx.globalAlpha = 1;
    // borders: Angola red/black on the left half, Mozambique green/black on the right half (gold in between)
    const band = (inset, w, colorL, colorR) => {
      const gr = ctx.createLinearGradient(0, 0, W, 0);
      gr.addColorStop(0, colorL); gr.addColorStop(0.45, colorL); gr.addColorStop(0.55, colorR); gr.addColorStop(1, colorR);
      ctx.strokeStyle = gr; ctx.lineWidth = w; ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    };
    band(26, 18, '#D21034', '#007a5e');
    band(44, 4, '#111111', '#111111');
    ctx.strokeStyle = '#C9A227'; ctx.lineWidth = 2; ctx.strokeRect(58, 58, W - 116, H - 116);
    // corner ornaments
    ctx.fillStyle = '#C9A227';
    [[78, 78], [W - 78, 78], [78, H - 78], [W - 78, H - 78]].forEach(([x, y]) => { star(ctx, x, y, 14); ctx.fill(); });

    // logos
    if (emb) ctx.drawImage(emb, 110, 92, 190, 190);
    if (moz) {
      const w = 230, h = w * moz.height / moz.width, x = W - 110 - w, y = 120;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 12; ctx.drawImage(moz, x, y, w, h); ctx.restore();
      ctx.fillStyle = '#5b5446'; ctx.font = `italic 17px ${SERIF}`; ctx.textAlign = 'center';
      ctx.fillText('“Cradles of Great Ife Queens”', x + w / 2, y + h + 26);
    }
    ctx.textAlign = 'center';
    // header
    ctx.fillStyle = '#7a6a3c'; ctx.font = `600 22px ${SERIF}`;
    ctx.fillText('OBAFEMI AWOLOWO UNIVERSITY, ILE-IFE', W / 2, 130);
    ctx.fillStyle = '#111'; ctx.font = `bold 50px ${SERIF}`;
    ctx.fillText('AngloMoz Quiz Competition', W / 2, 192);
    ctx.fillStyle = '#5b5446'; ctx.font = `20px ${SERIF}`;
    ctx.fillText('Angola Hall  ⚔  Mozambique Hall', W / 2, 228);
    // title
    ctx.fillStyle = k.color; fitText(ctx, k.title.toUpperCase(), 820, 58, `bold {s}px ${SERIF}`);
    ctx.fillText(k.title.toUpperCase(), W / 2, 330);
    ctx.strokeStyle = '#C9A227'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 2 - 300, 356); ctx.lineTo(W / 2 + 300, 356); ctx.stroke();
    // body
    ctx.fillStyle = '#4a4436'; ctx.font = `italic 26px ${SERIF}`;
    ctx.fillText('This certificate is proudly presented to', W / 2, 412);
    ctx.fillStyle = '#111'; fitText(ctx, c.name, 1100, 76, `bold italic {s}px ${SERIF}`);
    ctx.fillText(c.name, W / 2, 500);
    ctx.strokeStyle = '#aa9a6a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(W / 2 - 420, 522); ctx.lineTo(W / 2 + 420, 522); ctx.stroke();
    ctx.fillStyle = '#4a4436'; ctx.font = `24px ${SERIF}`;
    ctx.fillText(`of ${c.hall} Hall of Residence`, W / 2, 562);
    ctx.font = `26px ${SERIF}`;
    const line2 = `${k.line} in`;
    ctx.fillText(line2, W / 2, 616);
    ctx.fillStyle = '#111'; ctx.font = `bold 34px ${SERIF}`;
    const tl = wrap(ctx, `“${c.quizTitle}”`, 1000).slice(0, 2);
    tl.forEach((l, i) => ctx.fillText(l, W / 2, 664 + i * 42));
    let y = 664 + tl.length * 42 + 10;
    ctx.fillStyle = '#4a4436'; ctx.font = `22px ${SERIF}`;
    const parts = [`Score: ${c.score}/${c.total} (${c.pct}%)`, `${c.correct} of ${c.questionCount} correct`];
    if (c.rank && c.participants) parts.push(`Position: ${c.rank} of ${c.participants}`);
    ctx.fillText(parts.join('   •   '), W / 2, y);

    // seal
    const sx = W / 2, sy = 912, R = 82;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 10;
    ctx.fillStyle = k.color; ctx.beginPath();
    for (let i = 0; i < 48; i++) { const a = (Math.PI * 2 / 48) * i, r = i % 2 ? R : R - 9; ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, R - 20, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${k.medal.length > 3 ? 26 : 38}px ${SERIF}`; ctx.fillText(k.medal, sx, sy + 6);
    ctx.font = `bold 13px ${SERIF}`; ctx.fillText('ANGLOMOZ', sx, sy + 32); ctx.fillText(String(new Date(c.date).getFullYear()), sx, sy - 28);

    // signature lines
    const sig = (x, label, value) => {
      ctx.strokeStyle = '#555'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 170, 930); ctx.lineTo(x + 170, 930); ctx.stroke();
      ctx.fillStyle = '#111'; ctx.font = `italic 26px ${SERIF}`; if (value) ctx.fillText(value, x, 918);
      ctx.fillStyle = '#5b5446'; ctx.font = `18px ${SERIF}`; ctx.fillText(label, x, 958);
    };
    sig(370, 'Date', fmt(c.date));
    sig(W - 370, 'Quiz Committee', 'AngloMoz');
    // footer code
    ctx.fillStyle = '#8a7f63'; ctx.font = `15px ui-monospace, Consolas, monospace`;
    ctx.fillText(`Certificate ID: ${c.code}  ·  Verify on the AngloMoz website (home page → Verify a certificate)`, W / 2, H - 82);
    // Admin previews of certificates that are not approved yet get a watermark
    if (c.status && c.status !== 'approved') {
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-0.42);
      ctx.fillStyle = 'rgba(210,16,52,0.16)'; ctx.font = `bold 120px ${SERIF}`; ctx.fillText('PREVIEW', 0, -20);
      ctx.font = `bold 44px ${SERIF}`; ctx.fillText('NOT YET APPROVED BY BOTH HALLS', 0, 50);
      ctx.restore();
    }
    return cv;
  }

  async function open(c) {
    const m = modal(`<h3>🎓 ${esc((KIND[c.kind] || KIND.participation).title)}</h3>
      <p class="muted small" style="margin:0 0 10px">${esc(c.quizTitle)}${c.status && c.status !== 'approved' ? ' · <span class="gold">Preview only: occupants can download it after both hall admins approve</span>' : ''}</p>
      <div class="cert-wrap" id="certBox"><div class="loading"><span class="spinner"></span></div></div>
      <div class="cert-tools"><button class="btn ghost" data-close>Close</button><button class="btn" id="certPrint">🖨 Print / Save as PDF</button><button class="btn primary" id="certDl">⬇ Download image</button></div>`, { wide: true });
    m.el.querySelector('.modal').style.maxWidth = '980px';
    let cv;
    try { cv = await draw(c); } catch (e) { $('#certBox').innerHTML = `<div class="error-box">Could not draw the certificate: ${esc(e.message)}</div>`; return; }
    const url = cv.toDataURL('image/png');
    $('#certBox').innerHTML = `<img src="${url}" alt="Certificate" style="width:100%;display:block;border-radius:6px;box-shadow:0 6px 30px rgba(0,0,0,.4)">`;
    const fname = `AngloMoz-certificate-${c.name.replace(/[^a-z0-9]+/gi, '-')}-${c.quizTitle.replace(/[^a-z0-9]+/gi, '-')}.png`.slice(0, 120);
    $('#certDl').onclick = () => cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fname; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Certificate downloaded.', 'success'); }, 'image/png');
    $('#certPrint').onclick = () => {
      let p = document.getElementById('certPrintArea');
      if (!p) { p = document.createElement('div'); p.id = 'certPrintArea'; document.body.appendChild(p); }
      p.innerHTML = `<img src="${url}" alt="">`;
      document.body.classList.add('print-cert');
      const done = () => { document.body.classList.remove('print-cert'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      try { window.print(); } catch { toast('Printing is blocked here. Use “Download image” and print that instead.', 'error', 6000); }
      setTimeout(done, 1500);
    };
  }
  window.Certificates = { open, draw, KIND };
})();
