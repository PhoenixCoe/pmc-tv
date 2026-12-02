/* PMC TV shell: starting up, screens and their web addresses (real paths, no #), who is signed in, rest, power.
   Screens are made by PMC.scene(id, (params, el) => { …build into el…; return { key, back, edge, destroy } }). */
(() => {
  'use strict';
  const { h, $ } = PMC;
  const SCENES = {};
  PMC.scene = (id, f) => { SCENES[id] = f; };

  const ROUTES = [
    [/^\/?$|^\/home\/?$/, 'home', () => ({})],
    [/^\/who\/?$/, 'who', () => ({})],
    [/^\/setup\/?$/, 'setup', () => ({})],
    [/^\/tv\/(picture|sound)\/?$/, 'tvset', m => ({ kind: m[1] })],
    [/^\/settings(?:\/([\w-]+))?\/?$/, 'settings', m => ({ cat: m[1] })],
    [/^\/apps\/([\w-]+)\/?$/, 'app', m => ({ app: m[1] })],
    [/^\/games(?:\/([\w-]+))?\/?$/, 'games', m => ({ game: m[1] })],
    [/^\/manage\/?$/, 'manage', () => ({})],
    [/^\/search\/?$/, 'search', () => ({})],
  ];
  const resolve = path => { for (const r of ROUTES) { const m = r[0].exec(path); if (m) return { id: r[1], params: r[2](m) }; } return null; };

  let cur = null, curId = '', main = null, os = null;
  PMC.path = '/';
  PMC.scene.id = () => curId;
  PMC.profiles = []; PMC.system = { setupDone: false }; PMC.pending = null; PMC.keepAwake = 0;

  // ---- going to a screen ---------------------------------------------------------------------------------------------
  PMC.go = (path, o) => {
    o = o || {};
    const r = resolve(path.split('?')[0]); if (!r) return false;
    if (!PMC.me.id && r.id !== 'who' && r.id !== 'setup') { PMC.pending = path; return PMC.go('/who', { replace: true }); }
    show(r.id, r.params, path, o);
    return true;
  };
  // ---- the waves take the colour of what you are on: a person's picture, an app, a game; otherwise the TV's own colour ------------------
  let sceneTint = null;
  const tintOfEl = el => { try { if (!el) return null; if (el.dataset && el.dataset.tint) return el.dataset.tint; const t = el.querySelector && el.querySelector('[data-tint]'); return t ? t.dataset.tint : null; } catch (e) { return null; } };
  PMC.retint = el => { PMC.stage.tint(tintOfEl(el) || sceneTint || PMC.accent().tint); };
  PMC.on('focus', el => { if (!PMC.resting && !PMC.booting) PMC.retint(el); });

  const PLATE = ['settings', 'search', 'manage', 'tvset', 'games'], PLATE_APPS = ['live', 'clock', 'radio'];
  function show(id, params, path, o) {
    const f = SCENES[id]; if (!f) return;
    const old = cur, el = h('div.scene.s-' + id);
    PMC.layers.clearAbove();
    PMC.path = path;
    let inst;
    try { inst = f(params || {}, el) || {}; } catch (e) { console.error('scene ' + id, e); inst = {}; el.appendChild(h('div.crash', { text: 'Something went wrong opening this. Press Back.' })); }
    inst.el = inst.el || el; inst.id = id;
    if (PLATE.indexOf(id) >= 0 || (id === 'app' && PLATE_APPS.indexOf((params || {}).app) >= 0)) inst.el.insertBefore(h('div.hbg.dim'), inst.el.firstChild);
    if (!inst.last && PMC.focus.cur && inst.el.contains(PMC.focus.cur)) inst.last = PMC.focus.cur;     // a screen that picked its own first focus keeps it
    main.appendChild(inst.el);
    if (!o.pop) { try { (o.replace ? history.replaceState : history.pushState).call(history, { p: path }, '', path); } catch (e) {} }
    PMC.path = path;
    PMC.layers.setBase(inst);
    if (old) { old.el.classList.add('out'); setTimeout(() => { try { old.destroy && old.destroy(); } catch (e) {} if (old.el.parentNode) old.el.parentNode.removeChild(old.el); }, 220); }
    requestAnimationFrame(() => requestAnimationFrame(() => inst.el.classList.add('in')));
    cur = inst; curId = id;
    document.body.dataset.scene = id;
    sceneTint = null;
    if (id === 'app') { const a = PMC.apps.BUILTIN.find(b => b.route === '/apps/' + params.app); sceneTint = PMC.apps.tintOf(a); }
    else if (id === 'games' && params.game) sceneTint = PMC.apps.tintOf((PMC.games.DEFS || []).find(d => d.id === params.game));
    if (!PMC.resting && !PMC.booting) PMC.retint(PMC.focus.cur && inst.el.contains(PMC.focus.cur) ? PMC.focus.cur : null);
    if (!PMC.resting && !PMC.booting && !PMC.asleep) PMC.stage.waves(PMC.dev.get('bg') === 'waves', id === 'who' || id === 'setup' ? .8 : id === 'home' ? .6 : .4);
    PMC.emit('scene', { id, path });
  }
  PMC.refocus = () => { if (cur) { PMC.focus.cur = null; PMC.focus.enter(cur); } };
  addEventListener('popstate', () => { const r = resolve(location.pathname); if (r && PMC.me.id) show(r.id, r.params, location.pathname, { pop: true }); });

  // ---- keys every screen shares ----------------------------------------------------------------------------------------------
  PMC.sceneId = () => curId;
  const quiet = () => curId === 'setup' || curId === 'who' || PMC.asleep || PMC.resting || PMC.booting;
  PMC.globalKey = k => {
    if (quiet() && !(k === 'power' && curId === 'who')) return false;
    switch (k) {
      case 'home': if (curId !== 'home') { PMC.snd('back'); PMC.go('/home'); } return true;
      case 'quick': PMC.overlays.quick(); return true;
      case 'options': PMC.overlays.quick(); return true;
      case 'power': PMC.overlays.power(); return true;
      case 'volup': case 'voldown': PMC.overlays.volume(k === 'volup' ? 1 : -1); return true;
      case 'mute': PMC.overlays.mute(); return true;
    }
    return false;
  };
  // the default for Back on a screen that has no business of its own: go home
  PMC.backDefault = () => { if (curId !== 'home') { PMC.snd('back'); PMC.go('/home'); return true; } return false; };
  PMC.on('remote-nav', m => { if (quiet()) return; const p = { home: '/home', search: '/search', apps: '/manage', settings: '/settings', livetv: '/apps/live', photos: '/apps/photos', weather: '/apps/weather', radio: '/apps/radio', clock: '/apps/clock', games: '/games', browser: '/apps/browser' }[m.to]; if (p) { PMC.layers.clearAbove(); PMC.go(p); } });

  // ---- the clock ---------------------------------------------------------------------------------------------------------------
  PMC.now = () => { const d = new Date(), h24 = PMC.dev.get('clock24'); return { d, time: PMC.fmtTime(d, h24), ap: h24 ? '' : PMC.ampm(d),
    date: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) }; };

  // ---- rest (the screensaver) ------------------------------------------------------------------------------------------------------
  let restLayer = null, standbyT = null, saver = null, stopSaver = null;
  PMC.rest = () => {
    if (PMC.resting || PMC.asleep || PMC.booting) return;
    PMC.layers.clearAbove();
    PMC.resting = true; PMC.snd('rest');
    saver = saver || $('#saver');
    stopSaver = PMC.saver.start(saver);
    os.classList.add('away'); saver.classList.add('on');
    restLayer = { el: saver, noFirst: true, key() { PMC.wake(); return true; }, close() {} };
    PMC.layers.push(restLayer);
    const mins = +PMC.dev.get('standby');
    if (mins) standbyT = setTimeout(() => { if (PMC.resting && PMC.bridge.standby()) { /* the TV goes to standby */ } else if (PMC.resting) PMC.api('/tv/standby', {}); }, mins * 60000);
  };
  PMC.wake = () => {
    if (!PMC.resting) return;
    PMC.resting = false; clearTimeout(standbyT);
    PMC.layers.pop(restLayer); restLayer = null;
    PMC.snd('wake'); saver.classList.remove('on'); os.classList.remove('away'); PMC.retint(PMC.focus.cur);
    const put = stopSaver; stopSaver = null; setTimeout(put, 1300);   // once it has faded out
    PMC.stage.waves(PMC.dev.get('bg') === 'waves', .8);
    PMC.lastInput = Date.now();
  };
  setInterval(() => {
    const m = +PMC.dev.get('rest');
    if (!m || PMC.resting || PMC.asleep || PMC.booting || PMC.keepAwake > 0 || curId === 'setup') return;
    if (Date.now() - PMC.lastInput > m * 60000) PMC.rest();
  }, 5000);
  // OLED care: the whole screen moves a few pixels every couple of minutes, so no edge stays lit in one place
  setInterval(() => {
    if (!PMC.dev.get('shift')) { os.style.transform = ''; return; }
    os.style.transform = 'translate(' + (Math.round(Math.random() * 8 - 4)) + 'px,' + (Math.round(Math.random() * 8 - 4)) + 'px)';
  }, 120000);

  // ---- shutting down and restarting ------------------------------------------------------------------------------------------------
  PMC.shutdown = async restart => {
    if (PMC.asleep || PMC.stage.busy()) return;
    PMC.layers.clearAbove(); PMC.booting = true;
    os.classList.add('away');
    if (!restart) { if (!PMC.bridge.standby()) PMC.api('/tv/standby', {}); }
    await PMC.stage.shutdown();
    if (restart) return location.reload();
    PMC.asleep = true; PMC.booting = false;
    const offLayer = { el: document.body, noFirst: true, key: async () => {
      PMC.layers.pop(offLayer); PMC.asleep = false; PMC.booting = true; PMC.api('/tv/on', {});
      await PMC.stage.turnOn(); PMC.booting = false; os.classList.remove('away'); next();
      return true; } };
    PMC.layers.push(offLayer);
  };

  // ---- people ------------------------------------------------------------------------------------------------------------------------------
  PMC.loadPeople = async () => {
    const [sys, pr] = await Promise.all([PMC.api('/system'), PMC.api('/profiles')]);
    PMC.system = sys || { setupDone: false };
    if (pr && Array.isArray(pr.profiles)) { PMC.profiles = pr.profiles; PMC.lastId = pr.last; }
    return PMC.profiles;
  };
  PMC.signIn = async (p, quiet) => {
    await PMC.me.use(p.id); PMC.person = p;
    PMC.api('/profiles/last', { id: p.id });
    if (!quiet) PMC.snd('select');
    const to = PMC.pending || '/home'; PMC.pending = null;
    PMC.go(to);
    PMC.emit('signin', p);
  };
  const next = () => {
    const wanted = location.pathname;
    if (!PMC.system.setupV || PMC.system.setupV < 2 || !PMC.profiles.length) { PMC.go('/setup', { replace: true }); return; }
    if (resolve(wanted) && wanted !== '/' && wanted !== '/who' && wanted !== '/setup') PMC.pending = wanted;
    // one person on this TV, and no PIN: no need to ask who is watching. Their picture (rail, top left) still leads to Who’s watching, where more people can be added
    if (PMC.profiles.length === 1 && !PMC.profiles[0].pin) { PMC.signIn(PMC.profiles[0], true); return; }
    PMC.go('/who', { replace: true });
  };

  // ---- start ---------------------------------------------------------------------------------------------------------------------------------
  PMC.start = async () => {
    main = $('#main'); os = $('#os');
    PMC.booting = true;
    await PMC.scope('dev').sync();
    PMC.applyLook();
    const loaded = Promise.all([
      PMC.loadPeople(),
      document.fonts && document.fonts.load ? Promise.all([document.fonts.load('100px "PMC Header"'), document.fonts.load('20px "PMC Font"')]).catch(() => {}) : null,
    ]);
    let ok = false; loaded.then(() => { ok = true; });
    const glOK = await PMC.stage.init($('#gl'));
    PMC.stage.tint(PMC.accent().tint);
    if (/[?&]still\b/.test(location.search) || window.__pmcSkipIntro) { window.__pmcStill = true; await loaded; }
    else await PMC.stage.intro(t => ok && document.readyState === 'complete' && (!PMC.onPi || PMC.bridge.state.online || t > 9)).catch(() => {});
    await loaded;
    PMC.booting = false;
    PMC.stage.waves(PMC.dev.get('bg') === 'waves', .8);
    PMC.bridge.ready('boot');
    next();
    document.body.classList.add('up');
    window.__pmcReady = true;
  };
  PMC.signOut = () => { PMC.me.use(null); PMC.person = null; PMC.go('/who', { replace: true }); };

  // keep the TV's screen from sleeping on its own: a silent looping video (what a media player does)
  const keep = h('video', { muted: true, loop: true, playsinline: true, src: '/img/keepalive.mp4', style: 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none' });
  keep.muted = true;
  const wakeKeep = () => { try { document.body.appendChild(keep); const p = keep.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} };
  addEventListener('keydown', wakeKeep, { once: true }); addEventListener('pointerdown', wakeKeep, { once: true });

  // reload by itself when a newer PMC TV is published, so the TV never shows a stale page
  const mine = (document.querySelector('script[src*="core.js"]') || {}).src; const mv = (/v=([\w.]+)/.exec(mine || '') || [])[1];
  setInterval(() => {
    fetch('/index.html?t=' + Date.now(), { cache: 'no-store' }).then(r => r.text()).then(t => {
      const live = (/core\.js\?v=([\w.]+)/.exec(t) || [])[1];
      if (live && mv && live !== mv && !/__V__/.test(live) && curId !== 'setup') location.reload();
    }).catch(() => {});
  }, 5 * 60000);
})();
