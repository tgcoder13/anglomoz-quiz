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

/* v2.2.2 — "Show password" button on every password box (login, sign-up, change password).
   Works automatically for any password input added to the page later. */
(function () {
  const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 5C6.5 5 2.2 8.6 1 12c1.2 3.4 5.5 7 11 7s9.8-3.6 11-7c-1.2-3.4-5.5-7-11-7Zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9Zm0-2.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3.3 2 2 3.3l3.1 3.1C3.2 7.8 1.7 9.8 1 12c1.2 3.4 5.5 7 11 7 2 0 3.8-.5 5.4-1.3l3.3 3.3 1.3-1.3L3.3 2ZM12 16.5A4.5 4.5 0 0 1 7.5 12c0-.8.2-1.5.5-2.1l1.6 1.6a2.5 2.5 0 0 0 2.9 2.9l1.6 1.6c-.6.3-1.3.5-2.1.5ZM12 5c5.5 0 9.8 3.6 11 7-.6 1.7-1.9 3.5-3.6 4.8l-2.6-2.6c.4-.7.7-1.4.7-2.2A4.5 4.5 0 0 0 12 7.5c-.8 0-1.6.2-2.2.6L7.6 5.9C9 5.3 10.4 5 12 5Z"/></svg>';
  function setState(input, btn, show) {
    input.type = show ? 'text' : 'password';
    btn.innerHTML = (show ? EYE_OFF : EYE) + `<span>${show ? 'Hide' : 'Show'}</span>`;
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.title = show ? 'Hide password' : 'Show password';
  }
  function enhance(input) {
    if (input.dataset.pwEye) return;
    input.dataset.pwEye = '1';
    const wrap = document.createElement('span');
    wrap.className = 'pw-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-eye';
    btn.tabIndex = 0;
    wrap.appendChild(btn);
    setState(input, btn, false);
    btn.addEventListener('mousedown', e => e.preventDefault()); // keep the cursor in the box
    btn.addEventListener('click', () => {
      const pos = input.selectionStart;
      setState(input, btn, input.type === 'password');
      input.focus();
      try { if (pos != null) input.setSelectionRange(pos, pos); } catch (e) {}
    });
    // Hide it again when the form is sent, so the password is never left on screen.
    if (input.form) input.form.addEventListener('submit', () => setState(input, btn, false));
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches('input[type=password]')) enhance(root);
    root.querySelectorAll('input[type=password]:not([data-pw-eye])').forEach(enhance);
  }
  function start() {
    scan(document.body);
    new MutationObserver(list => { for (const m of list) m.addedNodes.forEach(n => n.nodeType === 1 && scan(n)); })
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
