/* Shared helpers for AngloMoz Quiz */
const HALL_LOGO = { Angola: '/img/angola.jpg', Mozambique: '/img/mozambique.jpg' };

/* Token storage: localStorage when available, with an in-memory fallback
   (some embedded previews / private modes block localStorage). */
const Store = (() => {
  const mem = {};
  return {
    get(k) { try { const v = localStorage.getItem(k); if (v != null) return v; } catch {} return mem[k] ?? null; },
    set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch {} },
    del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch {} },
  };
})();

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

async function api(method, url, body, tokenKey) {
  const headers = { 'Content-Type': 'application/json' };
  const token = tokenKey && Store.get(tokenKey);
  // Custom header (not "Authorization") so hosting proxies don't strip or replace it
  if (token) headers['X-Auth-Token'] = token;
  let res;
  try {
    res = await fetch(url, { method, headers, cache: 'no-store', credentials: 'same-origin', body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw Object.assign(new Error('Network error — check your connection and try again.'), { network: true });
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status; err.data = data;
    throw err;
  }
  return data;
}

function toast(msg, type = 'info', ms = 3500) {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = '.3s'; setTimeout(() => t.remove(), 300); }, ms);
}

function modal(html, { wide = false, onClose } = {}) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}">${html}</div>`;
  const onKey = e => { if (e.key === 'Escape' && [...document.querySelectorAll('.modal-bg')].pop() === bg) close(); };
  const close = () => { document.removeEventListener('keydown', onKey); if (!bg.isConnected) return; bg.remove(); onClose && onClose(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  bg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  document.body.appendChild(bg);
  return { el: bg, close };
}

function confirmBox(title, message, { okText = 'Confirm', danger = false } = {}) {
  return new Promise(resolve => {
    const m = modal(`
      <h3>${esc(title)}</h3>
      <p class="muted">${message}</p>
      <div class="row" style="justify-content:flex-end;margin-top:18px">
        <button class="btn ghost" data-act="no">Cancel</button>
        <button class="btn ${danger ? 'red' : 'primary'}" data-act="yes">${esc(okText)}</button>
      </div>`, { onClose: () => resolve(false) });
    m.el.querySelector('[data-act=no]').onclick = () => { m.el.remove(); resolve(false); };
    m.el.querySelector('[data-act=yes]').onclick = () => { m.el.remove(); resolve(true); };
  });
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function fmtDuration(sec) {
  if (sec == null) return '—';
  const m = Math.floor(sec / 60), s = sec % 60;
  return m ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}
function relTime(iso, now = Date.now()) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const units = [['day', 864e5], ['hour', 36e5], ['minute', 6e4]];
  for (const [u, ms] of units) {
    if (abs >= ms) { const n = Math.round(abs / ms); return diff > 0 ? `in ${n} ${u}${n > 1 ? 's' : ''}` : `${n} ${u}${n > 1 ? 's' : ''} ago`; }
  }
  return diff > 0 ? 'in a moment' : 'just now';
}
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}
function hallTag(h) {
  return `<span class="hall-tag ${esc(h)}"><span class="dot" style="background:currentColor"></span>${esc(h)}</span>`;
}
function statusBadge(s) {
  const label = { open: 'Live', upcoming: 'Upcoming', closed: 'Closed', draft: 'Draft' }[s] || s;
  return `<span class="badge ${s}">${s === 'open' ? '● ' : ''}${label}</span>`;
}
function letter(i) { return String.fromCharCode(65 + i); }
function downloadFile(name, content, type = 'text/csv') {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function toCSV(rows) {
  return rows.map(r => r.map(v => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
}
function setBusy(btn, busy, text) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> ${text || 'Please wait…'}`; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}
