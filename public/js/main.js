/* Main router.
   Navigation happens entirely in memory: the page URL is never changed, so embedded
   previews (which can reload the page on any URL change) can't bounce users back home.
   Links written as href="#/admin/..." are intercepted and handled here. */
(function () {
  const ROUTE_KEY = 'anglomoz_route';
  const session = {
    get() { try { return sessionStorage.getItem(ROUTE_KEY); } catch { return null; } },
    set(v) { try { sessionStorage.setItem(ROUTE_KEY, v); } catch {} },
  };

  // Work out the starting view: /admin or /occupant paths, a #/... hash, ?portal=admin, or the last view in this tab
  function initialRoute() {
    const p = location.pathname.replace(/\/+$/, '').replace(/\.html$/, '');
    const q = new URLSearchParams(location.search);
    if (location.hash.startsWith('#/') && location.hash.length > 2) return location.hash;
    if (p === '/admin' || q.get('portal') === 'admin') return '#/admin';
    if (p === '/judge' || q.get('portal') === 'judge') return '#/judge';
    if (p === '/final' || q.get('screen') === 'final') return '#/final';
    if (p === '/occupant' || q.get('portal') === 'occupant') return q.get('mode') === 'signup' ? '#/occupant/signup' : '#/occupant';
    if (q.get('mode') === 'signup') return '#/occupant/signup';
    return session.get() || '#/';
  }

  const sections = { home: window.HomePage, occupant: window.OccupantPortal, admin: window.AdminPortal, judge: window.JudgePortal };
  const sectionOf = h => { const s = String(h).replace(/^#\/?/, '').split('/')[0]; return s === 'admin' || s === 'occupant' || s === 'judge' ? s : 'home'; };
  let currentSection = null;
  let busy = false;

  const Router = window.Router = {
    current: initialRoute(),
    async go(target) {
      target = target && target !== '#' ? target : '#/';
      if (busy) return;
      const guard = currentSection && sections[currentSection].leaveGuard && sections[currentSection].leaveGuard(target);
      if (guard) {
        busy = true;
        const ok = await confirmBox(guard.title, guard.message, { okText: guard.okText, danger: guard.danger });
        busy = false;
        if (!ok) return;
        guard.onConfirm && guard.onConfirm();
      }
      Router.current = target;
      dispatch();
    },
  };

  function dispatch() {
    const sec = sectionOf(Router.current);
    if (currentSection !== sec) {
      if (currentSection && sections[currentSection].unmount) sections[currentSection].unmount();
      window.scrollTo(0, 0);
    }
    currentSection = sec;
    session.set(Router.current);
    document.body.dataset.section = sec;
    const sub = document.getElementById('brandSub');
    if (sub) sub.textContent = sections[sec].title;
    document.title = sec === 'home' ? (Router.current === '#/final' ? 'The Final (live) — AngloMoz Quiz' : 'AngloMoz Quiz Competition — Angola × Mozambique Hall') : sections[sec].title + ' — AngloMoz Quiz';
    sections[sec].route();
  }

  // Intercept in-app links so the browser never navigates
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href^="#/"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    Router.go(a.getAttribute('href'));
  });

  dispatch();
})();
