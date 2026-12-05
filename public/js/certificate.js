/* AngloMoz certificates (v2.0)
   - Winner's Certificate of Recognition (overall 1st–5th): stamped by BOTH hall admins
   - Certificate of Participation: issued by the occupant's own hall, stamped by that hall's admin
   Drawn on a canvas so they can be downloaded as an image or printed (one certificate per A4 page).
   Every certificate carries a QR code that opens the "Verify a certificate" check on the website. */
(function () {
  const HALL_INK = { Angola: '#C8102E', Mozambique: '#00785A' };
  const KIND = {
    first: { title: 'Certificate of Recognition', place: '1st', medal: '1st', color: '#C9A227', label: '🥇 Winner · 1st place' },
    second: { title: 'Certificate of Recognition', place: '2nd', medal: '2nd', color: '#8E99A4', label: '🥈 Winner · 2nd place' },
    third: { title: 'Certificate of Recognition', place: '3rd', medal: '3rd', color: '#B0703A', label: '🥉 Winner · 3rd place' },
    fourth: { title: 'Certificate of Recognition', place: '4th', medal: '4th', color: '#1F6FB5', label: '🎖 Winner · 4th place' },
    fifth: { title: 'Certificate of Recognition', place: '5th', medal: '5th', color: '#7B4FB5', label: '🎖 Winner · 5th place' },
    participation: { title: 'Certificate of Participation', medal: '★', color: '#007a5e', label: '📜 Participation' },
  };
  const imgCache = {};
  const loadImg = src => imgCache[src] || (imgCache[src] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }));
  const fmt = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = d => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const SERIF = 'Georgia, "Times New Roman", serif';
  const SANS = 'Arial, Helvetica, sans-serif';
  const verifyUrl = code => `${location.origin}/?verify=${encodeURIComponent(code)}`;

  function fitText(ctx, text, maxW, size, font) {
    let s = size;
    do { ctx.font = font.replace('{s}', s); s -= 2; } while (ctx.measureText(text).width > maxW && s > 12);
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
  // Text written along a circle (top: left→right over the top; bottom: left→right under the bottom)
  function arcText(ctx, text, R, center, bottom) {
    const chars = [...text], widths = chars.map(ch => ctx.measureText(ch).width + 1.2);
    const angTotal = widths.reduce((a, b) => a + b, 0) / R;
    let a = bottom ? center + angTotal / 2 : center - angTotal / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    chars.forEach((ch, i) => {
      const w = widths[i] / R, mid = bottom ? a - w / 2 : a + w / 2;
      ctx.save(); ctx.translate(Math.cos(mid) * R, Math.sin(mid) * R); ctx.rotate(bottom ? mid - Math.PI / 2 : mid + Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore();
      a = bottom ? a - w : a + w;
    });
  }
  // Round rubber-stamp "APPROVED" seal of a hall admin
  function hallStamp(ctx, x, y, r, hall, approval, rot) {
    const pending = !approval;
    const color = pending ? '#9a927e' : HALL_INK[hall] || '#333';
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.strokeStyle = color; ctx.fillStyle = color;
    if (pending) ctx.setLineDash([9, 7]);
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r - 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r - 33, 0, Math.PI * 2); ctx.stroke();
    ctx.font = `bold 13px ${SANS}`;
    arcText(ctx, `${hall.toUpperCase()} HALL`, r - 21, -Math.PI / 2, false);
    arcText(ctx, 'HALL ADMIN', r - 21, Math.PI / 2, true);
    star(ctx, -(r - 21), 0, 6); ctx.fill(); star(ctx, r - 21, 0, 6); ctx.fill();
    // band across the middle
    ctx.fillRect(-r + 6, -13, (r - 6) * 2, 26);
    ctx.fillStyle = '#fffaf0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${pending ? 13 : 16}px ${SANS}`; ctx.fillText(pending ? 'AWAITING' : 'APPROVED', 0, 1);
    ctx.fillStyle = color; ctx.font = `bold 10px ${SANS}`;
    ctx.fillText(pending ? 'APPROVAL' : fmtShort(approval.at), 0, 23);
    ctx.font = `bold 13px ${SANS}`; ctx.fillText(pending ? '…' : '✓', 0, -23);
    ctx.restore();
  }
  function drawQR(ctx, text, x, y, size) {
    if (typeof qrcode !== 'function') return false;
    try {
      const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
      const n = qr.getModuleCount(), cell = size / (n + 2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, size, size);
      ctx.fillStyle = '#111111';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(x + (c + 1) * cell, y + (r + 1) * cell, cell + 0.6, cell + 0.6);
      return true;
    } catch { return false; }
  }

  /* ---------------- v2.0: uploaded designs (templates) ---------------- */
  const FONT_CSS = { serif: SERIF, sans: SANS, script: '"Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive', mono: 'ui-monospace, Consolas, monospace' };
  const PLACE_LONG = { first: '1st Place', second: '2nd Place', third: '3rd Place', fourth: '4th Place', fifth: '5th Place' };
  // Details that can be placed on a design. types: which certificates have this detail
  const FIELDS = {
    name: { label: 'Full name', types: 'both' },
    hall: { label: 'Hall (e.g. Angola Hall of Residence)', types: 'both' },
    hallShort: { label: 'Hall name only (Angola)', types: 'both' },
    matric: { label: 'Matric number', types: 'both' },
    place: { label: 'Position (1st)', types: 'award' },
    placeText: { label: 'Position text (1st Place Overall)', types: 'award' },
    score: { label: 'Score (87/100 (87%))', types: 'both' },
    points: { label: 'Total points (87)', types: 'both' },
    position: { label: 'Position of all (Position 1 of 120)', types: 'award' },
    quizCount: { label: 'Number of quizzes (5 quizzes)', types: 'both' },
    quizList: { label: 'List of quizzes taken', types: 'participation' },
    date: { label: 'Date of issue', types: 'both' },
    year: { label: 'Year (2026)', types: 'both' },
    code: { label: 'Certificate ID', types: 'both' },
    qr: { label: 'QR code (scan to verify)', types: 'both', box: 'square' },
    stampAngola: { label: 'Angola admin approval stamp', types: 'award', box: 'square' },
    stampMozambique: { label: 'Mozambique admin approval stamp', types: 'award', box: 'square' },
    stampIssuer: { label: 'Hall admin approval stamp', types: 'participation', box: 'square' },
    approverAngola: { label: 'Angola admin username', types: 'award' },
    approverMozambique: { label: 'Mozambique admin username', types: 'award' },
    approverIssuer: { label: 'Hall admin username', types: 'participation' },
    custom: { label: 'Your own text', types: 'both' },
  };
  function fieldValue(c, f) {
    const award = c.type === 'award';
    const apOf = h => (c.approvals || []).find(a => a.hall === h);
    const issuer = c.issuer || c.hall;
    const v = {
      name: c.name, hall: `${c.hall} Hall of Residence`, hallShort: c.hall, matric: c.matricNo || '',
      place: award ? (KIND[c.kind] || {}).place : '', placeText: award ? `${PLACE_LONG[c.kind] || ''} Overall` : '',
      score: c.total !== undefined ? `${c.score}/${c.total} (${c.pct}%)` : (c.possible !== undefined ? `${c.points}/${c.possible} (${c.pct}%)` : ''),
      points: String(award ? c.score : c.points), position: award && c.rank ? `Position ${c.rank} of ${c.participants}` : '',
      quizCount: `${c.quizCount} quiz${c.quizCount === 1 ? '' : 'zes'}`, quizList: (c.quizTitles || []).join('  ·  '),
      date: fmt(c.date || Date.now()), year: String(c.year || new Date().getFullYear()), code: c.code,
      approverAngola: (apOf('Angola') || {}).by || '', approverMozambique: (apOf('Mozambique') || {}).by || '', approverIssuer: (apOf(issuer) || {}).by || '',
      custom: f.text || '',
    }[f.key];
    return v === undefined ? null : v;
  }
  function drawField(ctx, c, f, W, H) {
    const x = f.x * W, y = f.y * H, w = f.w * W, h = f.h * H;
    const award = c.type === 'award', issuer = c.issuer || c.hall;
    if (f.key === 'qr') { const s = Math.min(w, h); drawQR(ctx, verifyUrl(c.code), x + (w - s) / 2, y + (h - s) / 2, s); return; }
    if (f.key.startsWith('stamp')) {
      const hall = f.key === 'stampIssuer' ? issuer : f.key === 'stampAngola' ? 'Angola' : 'Mozambique';
      if (!award && f.key !== 'stampIssuer' && hall !== issuer) return;
      const ap = (c.approvals || []).find(a => a.hall === hall) || null;
      const r = Math.min(w, h) / 2, k = r / 78;
      ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(k, k);
      hallStamp(ctx, 0, 0, 74, hall, ap, hall === 'Mozambique' ? 0.1 : -0.12);
      ctx.restore(); return;
    }
    let text = fieldValue(c, f);
    if (!text) return;
    if (f.upper) text = text.toUpperCase();
    const font = s => `${f.italic ? 'italic ' : ''}${f.bold ? 'bold ' : ''}${Math.max(6, Math.round(s))}px ${FONT_CSS[f.font] || SERIF}`;
    ctx.save(); ctx.fillStyle = f.color || '#111'; ctx.textBaseline = 'middle'; ctx.textAlign = f.align || 'center';
    const ax = f.align === 'left' ? x : f.align === 'right' ? x + w : x + w / 2;
    if (f.key === 'quizList' || f.key === 'custom') {
      // may wrap onto several lines inside its box
      let s = h * 0.8, lines;
      for (; s > 6; s -= 1) { ctx.font = font(s); lines = wrap(ctx, text, w); if (lines.length * s * 1.25 <= h && lines.every(l => ctx.measureText(l).width <= w)) break; }
      const lh = s * 1.25, top = y + h / 2 - (lines.length * lh) / 2 + lh / 2;
      lines.forEach((l, i) => ctx.fillText(l, ax, top + i * lh));
    } else {
      let s = h * 0.82; ctx.font = font(s);
      while (ctx.measureText(text).width > w && s > 6) { s -= 1; ctx.font = font(s); }
      ctx.fillText(text, ax, y + h / 2);
    }
    ctx.restore();
  }
  async function drawTemplate(c, t) {
    const img = await loadImg(`/api/public/cert-template/${t.slot}?v=${t.version}`);
    if (!img) throw new Error('Could not load the certificate design image.');
    const W = img.naturalWidth || t.width, H = img.naturalHeight || t.height;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H);
    for (const f of t.fields || []) { try { drawField(ctx, c, f, W, H); } catch (e) { console.error(e); } }
    if (c.status && c.status !== 'approved') watermark(ctx, W, H, c.type === 'award');
    return cv;
  }
  function watermark(ctx, W, H, award) {
    const k = W / 1600;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-Math.atan2(H, W) * 0.7); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(210,16,52,0.18)'; ctx.font = `bold ${Math.round(120 * k)}px ${SERIF}`; ctx.fillText('PREVIEW', 0, -20 * k);
    ctx.font = `bold ${Math.round(42 * k)}px ${SERIF}`; ctx.fillText(award ? 'NOT YET APPROVED BY BOTH HALLS' : 'NOT YET APPROVED BY THE HALL ADMIN', 0, 50 * k);
    ctx.restore();
  }

  async function draw(c) {
    if (c.template && c.template.slot) return drawTemplate(c, c.template);
    const W = 1600, H = 1131;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const award = c.type === 'award' || (c.kind && c.kind !== 'participation');
    const k = { ...(KIND[c.kind] || KIND.participation) };
    if (!award && c.issuer && HALL_INK[c.issuer]) k.color = HALL_INK[c.issuer];
    const [emb, moz] = await Promise.all([loadImg('/img/angola-emblem.png'), loadImg('/img/mozambique.jpg')]);
    const year = c.year || new Date(c.date || Date.now()).getFullYear();

    // paper
    const g = ctx.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 950);
    g.addColorStop(0, '#fffdf6'); g.addColorStop(1, '#f3ead2');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // faint watermark stars
    ctx.globalAlpha = 0.05; ctx.fillStyle = '#C9A227';
    for (let i = 0; i < 18; i++) { star(ctx, 120 + ((i * 397) % 1360), 140 + ((i * 263) % 850), 22 + (i % 4) * 8); ctx.fill(); }
    ctx.globalAlpha = 1;
    // borders: Angola red on the left, Mozambique green on the right
    const band = (inset, w, colorL, colorR) => {
      const gr = ctx.createLinearGradient(0, 0, W, 0);
      gr.addColorStop(0, colorL); gr.addColorStop(0.45, colorL); gr.addColorStop(0.55, colorR); gr.addColorStop(1, colorR);
      ctx.strokeStyle = gr; ctx.lineWidth = w; ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    };
    band(26, 18, '#D21034', '#007a5e');
    band(44, 4, '#111111', '#111111');
    ctx.strokeStyle = '#C9A227'; ctx.lineWidth = 2; ctx.strokeRect(58, 58, W - 116, H - 116);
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
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    // header
    ctx.fillStyle = '#7a6a3c'; ctx.font = `600 22px ${SERIF}`;
    ctx.fillText('OBAFEMI AWOLOWO UNIVERSITY, ILE-IFE', W / 2, 130);
    ctx.fillStyle = '#111'; ctx.font = `bold 50px ${SERIF}`;
    ctx.fillText('AngloMoz Quiz Competition', W / 2, 192);
    ctx.fillStyle = '#5b5446'; ctx.font = `20px ${SERIF}`;
    ctx.fillText(award ? 'Angola Hall  ⚔  Mozambique Hall' : `Issued by ${c.issuer || c.hall} Hall of Residence`, W / 2, 228);
    // ribbon for winners
    if (award) {
      const rw = 360, rx = W / 2 - rw / 2, ry = 246;
      ctx.fillStyle = k.color; ctx.beginPath();
      ctx.moveTo(rx - 22, ry); ctx.lineTo(rx + rw + 22, ry); ctx.lineTo(rx + rw + 8, ry + 17); ctx.lineTo(rx + rw + 22, ry + 34); ctx.lineTo(rx - 22, ry + 34); ctx.lineTo(rx - 8, ry + 17); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `bold 19px ${SANS}`; ctx.fillText(`★  OVERALL ${k.place.toUpperCase()} PLACE  ★`, W / 2, ry + 24);
    }
    // title
    ctx.fillStyle = k.color; fitText(ctx, k.title.toUpperCase(), 820, 58, `bold {s}px ${SERIF}`);
    ctx.fillText(k.title.toUpperCase(), W / 2, 336);
    ctx.strokeStyle = '#C9A227'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 2 - 300, 360); ctx.lineTo(W / 2 + 300, 360); ctx.stroke();
    // body
    ctx.fillStyle = '#4a4436'; ctx.font = `italic 26px ${SERIF}`;
    ctx.fillText(award ? 'This certificate is proudly presented to' : `${c.issuer || c.hall} Hall of Residence proudly presents this certificate to`, W / 2, 414);
    ctx.fillStyle = '#111'; fitText(ctx, c.name, 1100, 76, `bold italic {s}px ${SERIF}`);
    ctx.fillText(c.name, W / 2, 500);
    ctx.strokeStyle = '#aa9a6a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(W / 2 - 420, 522); ctx.lineTo(W / 2 + 420, 522); ctx.stroke();
    if (award) {
      ctx.fillStyle = '#4a4436'; ctx.font = `24px ${SERIF}`;
      ctx.fillText(`of ${c.hall} Hall of Residence`, W / 2, 560);
      ctx.font = `26px ${SERIF}`;
      ctx.fillText(`for finishing in ${k.place} PLACE OVERALL in the`, W / 2, 610);
      ctx.fillStyle = '#111'; ctx.font = `bold 38px ${SERIF}`;
      ctx.fillText(`AngloMoz Quiz Competition ${year}`, W / 2, 660);
      ctx.fillStyle = '#4a4436'; ctx.font = `22px ${SERIF}`;
      const parts = [`Total score: ${c.score}/${c.total} (${c.pct}%)`, `${c.quizCount} quiz${c.quizCount === 1 ? '' : 'zes'}`];
      if (c.rank && c.participants) parts.push(`Position ${c.rank} of ${c.participants}`);
      ctx.fillText(parts.join('   •   '), W / 2, 706);
    } else {
      ctx.fillStyle = '#4a4436'; ctx.font = `26px ${SERIF}`;
      ctx.fillText('for taking part in the', W / 2, 564);
      ctx.fillStyle = '#111'; ctx.font = `bold 38px ${SERIF}`;
      ctx.fillText(`AngloMoz Quiz Competition ${year}`, W / 2, 612);
      ctx.fillStyle = '#4a4436'; ctx.font = `italic 22px ${SERIF}`;
      ctx.fillText(`having completed ${c.quizCount} quiz${c.quizCount === 1 ? '' : 'zes'} with ${c.points} point${c.points === 1 ? '' : 's'}:`, W / 2, 654);
      ctx.fillStyle = '#2a2620'; ctx.font = `bold 22px ${SERIF}`;
      const titles = (c.quizTitles || []).map(t => `“${t}”`);
      let shown = titles.length, lines;
      while (true) {
        const extra = titles.length - shown;
        lines = wrap(ctx, titles.slice(0, shown).join('  ·  ') + (extra ? `  and ${extra} more` : ''), 1080);
        if (lines.length <= 2 || shown <= 1) break;
        shown--;
      }
      lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, W / 2, 690 + i * 30));
    }

    // centre seal
    const sx = W / 2, sy = 862, R = 78;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 10;
    ctx.fillStyle = k.color; ctx.beginPath();
    for (let i = 0; i < 48; i++) { const a = (Math.PI * 2 / 48) * i, r = i % 2 ? R : R - 9; ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, R - 20, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `bold ${k.medal.length > 3 ? 26 : 38}px ${SERIF}`; ctx.fillText(k.medal, sx, sy + 12);
    ctx.font = `bold 13px ${SERIF}`; ctx.fillText('ANGLOMOZ', sx, sy + 34); ctx.fillText(String(year), sx, sy - 26);

    // approval stamps + signature lines
    const sig = (x, top, label) => {
      ctx.strokeStyle = '#555'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 160, 985); ctx.lineTo(x + 160, 985); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#111'; ctx.font = `italic 22px ${SERIF}`; if (top) ctx.fillText(top, x, 976);
      ctx.fillStyle = '#5b5446'; ctx.font = `16px ${SERIF}`; ctx.fillText(label, x, 1008);
    };
    const apOf = h => (c.approvals || []).find(a => a.hall === h) || null;
    const stampRow = (x, hall, rot) => {
      const ap = apOf(hall);
      hallStamp(ctx, x, 868, 74, hall, ap, rot);
      sig(x, ap ? ap.by : '', `${hall} Hall Admin${ap ? ' · ' + fmt(ap.at) : ''}`);
    };
    if (award) { stampRow(420, 'Angola', -0.12); stampRow(W - 420, 'Mozambique', 0.1); }
    else {
      stampRow(420, c.issuer || c.hall, -0.12);
      sig(W - 420, fmt(c.date || Date.now()), 'Date of issue');
    }
    // QR code (scan to verify)
    const qrOk = drawQR(ctx, verifyUrl(c.code), 100, 914, 120);
    if (qrOk) { ctx.fillStyle = '#5b5446'; ctx.font = `bold 12px ${SANS}`; ctx.textAlign = 'center'; ctx.fillText('SCAN TO VERIFY', 160, 1050); }
    // footer code
    ctx.fillStyle = '#8a7f63'; ctx.textAlign = 'center';
    fitText(ctx, `Certificate ID: ${c.code}  ·  Verify at ${location.host} → “Verify a certificate”${qrOk ? ' or scan the QR code' : ''}`, 1000, 15, '{s}px ui-monospace, Consolas, monospace');
    ctx.fillText(`Certificate ID: ${c.code}  ·  Verify at ${location.host} → “Verify a certificate”${qrOk ? ' or scan the QR code' : ''}`, W / 2, H - 80);
    // Previews of certificates that are not approved yet get a watermark
    if (c.status && c.status !== 'approved') watermark(ctx, W, H, award);
    return cv;
  }

  /* ----------------------------- printing ----------------------------- */
  let printUrls = [];
  function printArea() {
    let p = document.getElementById('certPrintArea');
    if (!p) { p = document.createElement('div'); p.id = 'certPrintArea'; document.body.appendChild(p); }
    return p;
  }
  function clearPrintArea() { printUrls.forEach(u => URL.revokeObjectURL(u)); printUrls = []; printArea().innerHTML = ''; }
  function doPrint() {
    // A portrait design prints on A4 portrait pages, a landscape one on A4 landscape
    const pages = [...printArea().querySelectorAll('.pg')], portrait = pages.filter(p => p.classList.contains('portrait')).length > pages.length / 2;
    let st = document.getElementById('certPageSize');
    if (!st) { st = document.createElement('style'); st.id = 'certPageSize'; document.head.appendChild(st); }
    st.textContent = portrait ? '@media print{@page{size:A4 portrait;margin:0}body.print-cert #certPrintArea .pg{width:210mm!important;height:296mm!important}}' : '';
    document.body.classList.add('print-cert');
    const done = () => { document.body.classList.remove('print-cert'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    try { window.print(); } catch { done(); toast('Printing is blocked here. Use “Download image” and print that instead.', 'error', 6000); }
  }
  const toBlob = (cv, type, q) => new Promise(r => cv.toBlob(r, type, q));
  async function addPage(cv) {
    const blob = await toBlob(cv, 'image/jpeg', 0.93);
    const url = URL.createObjectURL(blob); printUrls.push(url);
    const pg = document.createElement('div'); pg.className = 'pg' + (cv.height > cv.width ? ' portrait' : '');
    const img = new Image(); img.src = url; img.alt = '';
    pg.appendChild(img); printArea().appendChild(pg);
    try { await img.decode(); } catch {}
  }
  // Print many certificates: one per A4 landscape page
  async function printMany(list, { title = 'certificates' } = {}) {
    list = (list || []).filter(c => c.status === 'approved'); // only approved certificates can ever be printed
    if (!list.length) { toast('There are no approved certificates to print.', 'error'); return; }
    let cancelled = false;
    const m = modal(`<h3>🖨 Preparing ${list.length} ${esc(title)}</h3>
      <p class="muted small" style="margin:0 0 12px">Each certificate goes on its own A4 page. In the print window, choose your printer or <b>Save as PDF</b>.</p>
      <div class="pbar"><div id="pmBar" style="width:0"></div></div>
      <p class="small muted" id="pmTxt" style="margin:8px 0 0">0 of ${list.length} ready</p>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" id="pmCancel">Cancel</button><button class="btn primary" id="pmGo" disabled>🖨 Print now</button></div>`, { onClose: () => { cancelled = true; } });
    m.el.querySelector('#pmCancel').onclick = () => { cancelled = true; m.el.remove(); clearPrintArea(); };
    clearPrintArea();
    for (let i = 0; i < list.length; i++) {
      if (cancelled) return;
      try { await addPage(await draw(list[i])); } catch (e) { console.error(e); }
      const bar = m.el.querySelector('#pmBar'); if (bar) bar.style.width = `${Math.round(((i + 1) / list.length) * 100)}%`;
      const txt = m.el.querySelector('#pmTxt'); if (txt) txt.textContent = `${i + 1} of ${list.length} ready`;
      await new Promise(r => setTimeout(r, 0));
    }
    if (cancelled) return;
    m.el.querySelector('#pmTxt').innerHTML = `<b style="color:#3fe0b5">✓ All ${list.length} certificate${list.length === 1 ? '' : 's'} are ready.</b>`;
    const go = m.el.querySelector('#pmGo'); go.disabled = false; go.focus();
    go.onclick = () => { m.el.remove(); doPrint(); };
  }

  async function open(c, { celebrate: party = false } = {}) {
    const k = KIND[c.kind] || KIND.participation;
    const approved = c.status === 'approved';
    const pendingNote = c.status && c.status !== 'approved'
      ? ` · <span class="gold">Preview only: ${c.type === 'award' || c.kind !== 'participation' ? 'occupants can download it after both hall admins approve' : 'the occupant can download it after the hall admin approves'}</span>` : '';
    const m = modal(`<h3>🎓 ${esc(k.title)}</h3>
      <p class="muted small" style="margin:0 0 10px">${esc(c.name)} · ${c.type === 'award' || c.kind !== 'participation' ? `Overall ${esc(k.place || '')} place` : `Issued by ${esc(c.issuer || c.hall)} Hall`}${pendingNote}</p>
      <div class="cert-wrap" id="certBox"><div class="loading"><span class="spinner"></span></div></div>
      <div class="cert-tools">${approved ? '' : '<span class="small muted" style="margin-right:auto;align-self:center">🔒 Printing and downloading unlock after approval.</span>'}<button class="btn ghost" data-close>Close</button>${approved ? '<button class="btn" id="certPrint">🖨 Print / Save as PDF</button><button class="btn primary" id="certDl">⬇ Download image</button>' : ''}</div>`, { wide: true });
    m.el.querySelector('.modal').style.maxWidth = '980px';
    let cv;
    try { cv = await draw(c); } catch (e) { $('#certBox').innerHTML = `<div class="error-box">Could not draw the certificate: ${esc(e.message)}</div>`; return; }
    const url = cv.toDataURL('image/png');
    $('#certBox').innerHTML = `<img src="${url}" alt="Certificate" style="width:100%;display:block;border-radius:6px;box-shadow:0 6px 30px #000">`;
    const fname = `AngloMoz-${c.type === 'award' ? 'winner-' + (k.place || '') : 'participation'}-${c.name.replace(/[^a-z0-9]+/gi, '-')}.png`.slice(0, 120);
    if (!approved) { if (party) celebrate(); return; }
    $('#certDl').onclick = () => cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fname; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Certificate downloaded.', 'success'); }, 'image/png');
    $('#certPrint').onclick = async () => { clearPrintArea(); await addPage(cv); doPrint(); };
    if (party) celebrate();
  }

  /* ----------------------------- confetti ----------------------------- */
  function celebrate(ms = 3800) {
    const cv = document.createElement('canvas');
    cv.className = 'confetti';
    cv.width = innerWidth; cv.height = innerHeight;
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d');
    const colors = ['#D21034', '#007a5e', '#FCD116', '#ffffff', '#3b8fdb', '#111111'];
    const parts = Array.from({ length: Math.min(220, Math.round(innerWidth / 5)) }, () => ({
      x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.6, w: 6 + Math.random() * 7, h: 8 + Math.random() * 10,
      vy: 2.2 + Math.random() * 3.2, vx: -1.5 + Math.random() * 3, r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4, c: colors[(Math.random() * colors.length) | 0],
    }));
    const t0 = performance.now();
    const tick = t => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (const p of parts) {
        p.x += p.vx + Math.sin((t + p.r * 300) / 400); p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r))); ctx.restore();
      }
      if (t - t0 < ms) requestAnimationFrame(tick); else cv.remove();
    };
    requestAnimationFrame(tick);
  }

  window.Certificates = { open, draw, printMany, celebrate, KIND, verifyUrl, FIELDS, FONT_CSS, fieldValue };
})();
