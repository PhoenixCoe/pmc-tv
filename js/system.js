/* PMC TV system layer: boot, profiles, power menu, rest (screensaver), wake, restart, shut down.
   On the Pi the page is served by the PMC TV service (pmc-tv-service.py), which also keeps the profiles,
   checks PINs, powers the Pi off and talks to the TV over HDMI-CEC. Anywhere else it keeps people in the browser. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const home = $('#home'), saver = $('#saver'), clock = $('#saver .clock'), power = $('#power'), login = $('#login'), setupEl = $('#setup');
  const items = [...power.querySelectorAll('button')];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const sm = v => (v = clamp(v), v * v * v * (v * (v * 6 - 15) + 10));
  const outCubic = v => 1 - Math.pow(1 - clamp(v), 3);
  const outExpo = v => (v = clamp(v), v === 1 ? 1 : 1 - Math.pow(2, -10 * v));
  const G = HT.G;
  const shown = new Map();
  const show = (el, v) => {                                   // only touch the page when something actually changes
    v = Math.round(v * 1000) / 1000;
    if (shown.get(el) === v) return; shown.set(el, v);
    el.style.opacity = v; el.style.visibility = v > 0.001 ? 'visible' : 'hidden';
  };

  // ---- the PMC TV service (only there when running on the Pi) -----------------------------
  // served by the PMC TV service on the Pi (the TV loads it from http://<pi>:7171), not the public demo site
  const ON_PI = location.protocol.startsWith('http') && !!location.hostname && !/(^|\.)pmcstudios\.uk$|github\.io$/.test(location.hostname);
  const api = (path, body) => ON_PI
    ? fetch('/api' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body) }).then(r => r.json()).catch(() => null)
    : PMCStore.api(path, body);                                // not loaded from the Pi: people are kept in this browser

  // ---- profiles ---------------------------------------------------------------------------
  let profiles = [], lastId = null, current = null, setupDone = true;
  async function loadProfiles() {
    const sys = await api('/system');
    setupDone = !!(sys && sys.setupDone);
    const r = await api('/profiles');
    if (r && Array.isArray(r.profiles)) { profiles = r.profiles; lastId = r.last; }
    else profiles = [];
    if (current) current = profiles.find(x => x.id === current.id) || current;   // keep the signed-in person's colour and name up to date
    buildList();
  }
  async function checkPin(p, pin) {
    const r = await api('/profiles/unlock', { id: p.id, pin });
    return !!(r && r.ok);
  }
  // the guest leaves nothing behind: its home, history, bookmarks and settings are cleared when anyone else signs in
  function wipeGuest() { try { Object.keys(localStorage).filter(k => k.startsWith('pmc-tv-') && /-guest(-|$)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
  function remember(p) { if (current && current.id === 'guest' && p.id !== 'guest') wipeGuest(); current = p; api('/profiles/last', { id: p.id }); try { localStorage.setItem('pmc-tv-last', p.id); } catch (e) {} }
  const needsPicker = () => profiles.length > 0;      // who's watching shows every time the TV starts, even with one account

  // picture colours: dots a darker shade on light colours, a lighter shade on dark ones
  function shade(hex, k) { const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255];
    return '#' + c.map(v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0')).join(''); }
  function paint(el, p) {
    const n = parseInt(p.colour.slice(1), 16), lum = (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255;
    el.style.setProperty('--c', p.colour); el.style.setProperty('--dot', shade(p.colour, lum > .55 ? -.16 : .14));
    el.style.setProperty('--fg', lum > .62 ? '#171717' : '#FAFAF7'); el.textContent = p.name[0];
    el.style.setProperty('--shd', shade(p.colour, -.62));        // resting shadow: a dark shade of the picture's colour
  }

  // ---- profile picker: everyone in one row; a PIN card opens over it ----------------------
  const people = $('.people', login), pwrBtn = $('.pwr', login), pinOv = $('.pinov', login), pinCard = $('.pincard', login);
  const boxes = [...login.querySelectorAll('.boxes i')], boxRow = $('.boxes', login), pad = $('.pad', login), pinMsg = $('.pinmsg', login);
  const LOCK = '<span class="lock"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg></span>';
  const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><path d="M12 4v16M4 12h16"/></svg>';
  const KEYS = ['1','2','3','4','5','6','7','8','9','','0','del'];
  KEYS.forEach(k => { const b = document.createElement('button');
    if (!k) b.className = 'gap'; else if (k === 'del') { b.dataset.k = k; b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><path d="M9 5h12v14H9l-6-7z"/><path d="M12 9l6 6M18 9l-6 6"/></svg>'; }
    else { b.dataset.k = k; b.textContent = k; }
    pad.appendChild(b); });
  const padKeys = [...pad.querySelectorAll('button')];
  let pf = 0, mode = 'list', padF = 0, digits = '', busy = false, onPower = false;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tiles = () => [...people.children];
  function buildList() {
    people.innerHTML = '';
    profiles.forEach((p, i) => {
      const b = document.createElement('button'); b.className = 'pp'; b.style.setProperty('--c', p.colour);
      b.innerHTML = `<span class="pic pfp"></span><span class="nm">${esc(p.name)}</span>`;
      paint(b.firstElementChild, p); if (p.hasPin) b.firstElementChild.insertAdjacentHTML('beforeend', LOCK);
      b.addEventListener('mouseenter', () => { if (mode === 'list') focusRow(i); });
      b.addEventListener('click', () => { focusRow(i); pick(); });
      people.appendChild(b);
    });
    const add = document.createElement('button'); add.className = 'pp add';
    add.innerHTML = `<span class="pic">${PLUS}</span><span class="nm">Add</span>`;
    add.addEventListener('mouseenter', () => { if (mode === 'list') focusRow(profiles.length); });
    add.addEventListener('click', () => { focusRow(profiles.length); pick(); });
    if (profiles.length) people.appendChild(add);
    people.classList.toggle('many', profiles.length > 4);
    if (!profiles.length) return;                               // brand-new TV: nobody to list yet, setup comes first
    const last = profiles.findIndex(p => p.id === lastId);
    onPower = false; focusRow(last < 0 ? 0 : last, true);
  }
  pwrBtn.addEventListener('mouseenter', () => { if (mode === 'list' && !onPower) { onPower = true; PMCSound.play('move'); paintFocus(); } });
  pwrBtn.addEventListener('click', () => { onPower = true; paintFocus(); pick(); });
  function paintFocus() {
    tiles().forEach((t, k) => t.classList.toggle('f', !onPower && k === pf));
    pwrBtn.classList.toggle('f', onPower);
  }
  function focusRow(i, instant) {
    const to = clamp(i, 0, tiles().length - 1);
    if (!instant && to === pf && !onPower && tiles()[pf]?.classList.contains('f')) return;    // at the end of the row: stay put
    if (!instant) PMCSound.play('move');
    pf = to; onPower = false; paintFocus();
    if (profiles[pf]) {
      tintTo = toLab(rgb(profiles[pf].colour));                        // the waves behind take on the chosen person's colour
      if (instant) tintNow = tintTo.slice();
    }
    clearPin();
  }
  function setMode(m) {
    if (m === 'pad' && profiles[pf]) pinCard.style.setProperty('--c', profiles[pf].colour);
    mode = m; pinOv.classList.toggle('on', m === 'pad'); login.classList.toggle('pinning', m === 'pad');
    padKeys.forEach((b, k) => b.classList.toggle('f', m === 'pad' && k === padF));
  }
  function clearPin() { digits = ''; boxes.forEach(b => b.classList.remove('on')); pinMsg.textContent = ''; }
  function press(el) { if (!el) return; el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 140); }
  function pick() {
    if (onPower) { press(pwrBtn); return openPower(); }
    if (pf === profiles.length) { press(tiles()[pf]); PMCSound.play('select'); return setTimeout(() => window.PMCSYS.addPerson(), 160); }
    const p = profiles[pf]; press(tiles()[pf]);
    if (p.hasPin) {
      PMCSound.play('select'); padF = 0; clearPin();
      $('.pinwho .pfp', login).replaceWith(Object.assign(document.createElement('span'), { className: 'pfp' }));
      paint($('.pinwho .pfp', login), p); $('.pinwho b', login).textContent = p.name;
      return setMode('pad');
    }
    enter(p);
  }
  async function typeKey(k) {
    if (busy) return;
    if (k === 'del') { if (!digits) { PMCSound.play('back'); clearPin(); return setMode('list'); } digits = digits.slice(0, -1); boxes[digits.length].classList.remove('on'); return; }
    if (digits.length >= 4) return;
    PMCSound.play('digit'); pinMsg.textContent = ''; boxes[digits.length].classList.add('on'); digits += k;
    if (digits.length === 4) {
      busy = true;
      const r = await api('/profiles/unlock', { id: profiles[pf].id, pin: digits });
      if (r && r.ok) { busy = false; setMode('list'); return enter(profiles[pf]); }
      PMCSound.play('wrong'); boxRow.classList.remove('bad'); void boxRow.offsetWidth; boxRow.classList.add('bad');
      pinMsg.textContent = r && r.wait ? `Too many tries. Wait ${r.wait} seconds.` : 'That PIN isn’t right.';
      setTimeout(() => { clearPin(); if (r && r.wait) pinMsg.textContent = `Too many tries. Wait ${r.wait} seconds.`; busy = false; }, 520);
    }
  }
  function enter(p) { remember(p); setTimeout(() => go('signin'), 150); }
  padKeys.forEach((b, k) => { if (!b.dataset.k) return;
    b.addEventListener('mouseenter', () => { if (mode === 'pad' && padF !== k) { padF = k; PMCSound.play('move'); setMode('pad'); } });
    b.addEventListener('click', () => { padF = k; setMode('pad'); press(b); typeKey(b.dataset.k); }); });
  pinOv.addEventListener('click', e => { if (e.target === pinOv) { PMCSound.play('back'); clearPin(); setMode('list'); } });
  function movePad(dx, dy) {
    let c = padF % 3, r = Math.floor(padF / 3);
    const nc = c + dx, nr = r + dy;
    if (nc < 0 || nc > 2 || nr < 0 || nr > 3 || !KEYS[nr * 3 + nc]) return;   // edges and the empty corner: stay put
    padF = nr * 3 + nc; PMCSound.play('move'); setMode('pad');
  }

  // ---- timelines --------------------------------------------------------------------------
  // a full start (power at the wall, or a restart): the mark and a ripple, then ripples only while the system loads (the mark answers
  // each one and never leaves), and only once everything is ready does the last ring let go.
  const B = { inStart: .4, pulse: 2.2, minHold: 3.6, outLen: 1.6, tail: .3, maxWait: 25 };
  let bootReady = null, bootK = -1, bootOutAt = null;
  const bootLoaded = t => document.readyState === 'complete' && (!ON_PI || HardwareBridge.online || t > 9) && t >= B.minHold;
  function bootTimeline(t) {
    if (bootReady === null && (bootLoaded(t) || t > B.maxWait)) bootReady = t;
    if (bootReady !== null && bootOutAt === null) {                          // let the ring in flight finish, then go
      bootOutAt = B.inStart + Math.ceil((bootReady - B.inStart) / B.pulse) * B.pulse; scene.len = bootOutAt + B.outLen + B.tail;
    }
    const since = Math.max(0, t - B.inStart), k = Math.floor(since / B.pulse), out = bootOutAt !== null && t >= bootOutAt;
    const pIn = out ? 1 : (since - k * B.pulse) / B.pulse, pOut = out ? (t - bootOutAt) / B.outLen : 0;
    if (out && bootK !== -2) { bootK = -2; PMCSound.play('bootend'); }
    const up = 1;   // the mark never changes size
    return {
      started: t >= B.inStart, out, rIn: outCubic(pIn) * G.reach, rLogo: k === 0 && !out ? outCubic(pIn) * G.reach : G.reach * 3, rOut: sm(pOut) * G.reach,
      ampIn: sm(pIn / .12) * (1 - sm((pIn - .6) / .4)) * (k === 0 ? 1 : .8), ampOut: sm(pOut / .15) * (1 - sm((pOut - .65) / .35)),
      zoom: up,
    };
  }
  // a quick turn-on from standby: one ring
  const Q = { inStart: .12, pulse: 1.05, hold: 1.55, outEnd: 2.45, end: 2.7 };
  function bootParams(t, T = Q) {
    const pIn = (t - T.inStart) / T.pulse, pOut = (t - T.hold) / (T.outEnd - T.hold);
    return {
      started: t >= T.inStart, out: t >= T.hold,
      rIn: outCubic(pIn) * G.reach, rOut: sm(pOut) * G.reach,
      ampIn: sm(pIn / .12) * (1 - sm((pIn - .6) / .4)), ampOut: sm(pOut / .15) * (1 - sm((pOut - .65) / .35)),
      zoom: 1,
    };
  }
  const D = { logoIn: .5, out: 1.5, outEnd: 3.0, end: 3.4 };
  function shutParams(t) {
    const pOut = (t - D.out) / (D.outEnd - D.out);
    return {
      started: true, out: t >= D.out, rIn: G.reach * 2, rOut: sm(pOut) * G.reach,
      ampOut: sm(pOut / .15) * (1 - sm((pOut - .65) / .35)),
      logo: sm((t - D.logoIn) / .55), zoom: 1.02 - .02 * sm((t - D.logoIn) / 1.1) - .03 * sm((t - D.out) / 1.9),
    };
  }
  const afterStart = () => !setupDone || !profiles.length ? 'setup' : needsPicker() ? 'login' : 'home';

  // ---- the waves: one running world shared by rest, wake and the picker ---------------------
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  // colours blend in OKLab (how the eye sees colour), so green to red never passes through brown
  const lin = v => v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4), gam = v => v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055;
  function toLab([r, g, b]) { r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b),
          s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; }
  function toRgb([L, A, B]) { const l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(v => clamp(gam(clamp(v)))); }
  let smoothPreview = false;
  let tintTo = toLab([.2, .475, .341]), tintNow = tintTo.slice(), lastNow = 0, previewT = null;
  const waveTime = () => previewT ?? performance.now() / 1000 + 20;
  function waves(ambient) {
    lastAmb = ambient;
    const now = performance.now(), dt = Math.min(.1, (now - lastNow) / 1000); lastNow = now;
    const k = previewT != null && !smoothPreview ? 1 : 1 - Math.exp(-dt * 3.2);   // about half a second to settle
    // blend lightness and strength straight, and turn the hue the short way round, so the colour stays vivid
    const [L1, a1, b1] = tintNow, [L2, a2, b2] = tintTo, C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
    let h1 = Math.atan2(b1, a1), h2 = Math.atan2(b2, a2), dh = h2 - h1;
    if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI;
    const L = L1 + (L2 - L1) * k, C = C1 + (C2 - C1) * k, h = h1 + dh * k;
    tintNow = [L, C * Math.cos(h), C * Math.sin(h)];
    HT.draw({ mode: 1, time: waveTime(), ambient, tint: toRgb(tintNow) });
  }
  const tintMoving = () => Math.hypot(tintNow[0] - tintTo[0], tintNow[1] - tintTo[1], tintNow[2] - tintTo[2]) > .004;
  const LOGIN_WAVES = .85, HOME_WAVES = .8;
  let IDLE_MS = 10 * 60 * 1000, OFF_MS = 15 * 60 * 1000;      // from Settings › Screensaver (0 = never)
  let homeFrame = 0, idleAt = Date.now(), addingPerson = false;
  let wavesUp = false;    // true when the picker arrives over waves that are already running (waking from rest)

  // ---- scenes -----------------------------------------------------------------------------
  let restFrom = 0, signFrom = 0, downFrom = 0, lastAmb = 0;
  function powerDown(t) {
    fadeOutAll(t); show(saver, Math.min(+saver.style.opacity || 0, 1 - sm(t / .35)));
    if (downFrom > 0 && t < D.logoIn) waves(downFrom * (1 - sm(t / D.logoIn)));
    else { lastAmb = 0; HT.draw(shutParams(t)); }
  }
  let restAsked = false, expectBoot = false;
  const onTV = () => HardwareBridge.online && HardwareBridge.state.tv;
  let restClock = 0, wakeFrom = 1, wakeTo = 'home', homeIn = 0, standbyTimer = null;
  const fadeOutAll = (t, d = .45) => { const v = 1 - sm(t / d); show(home, Math.min(+home.style.opacity || 0, v)); show(login, Math.min(+login.style.opacity || 0, v)); };
  const SCENES = {
    boot:     { next: afterStart, enter() { bootReady = null; bootK = -1; bootOutAt = null; this.len = 0; PMCSound.play('boot', B.inStart); },
                draw(t) { lastAmb = 0; show(home, 0); show(login, 0); show(saver, 0); HT.draw(bootTimeline(t)); } },
    // the TV waking from standby: the same mark and one ring
    turnon:   { len: Q.end, next: afterStart, enter() { PMCSound.play('wake'); },
                draw(t) { lastAmb = 0; show(home, 0); show(login, 0); show(saver, 0); HT.draw(bootParams(t)); } },
    login:    { enter() { setMode('list'); clearPin(); onPower = false; if (profiles.length) focusRow(pf, true); },
                draw(t) { show(home, 0); show(saver, 0); show(login, wavesUp ? 1 : sm(t / .6));
                          waves(LOGIN_WAVES * (wavesUp ? 1 : sm((t - .2) / 1.4))); },
                leave() { wavesUp = false; } },
    setup:    { enter() { if (addingPerson) { addingPerson = false; PMCSetup.addPerson(); } else PMCSetup.start(); },
                draw(t) { show(home, 0); show(login, 0); show(saver, 0); show(setupEl, sm(t / .6)); waves(LOGIN_WAVES * sm((t - .2) / 1.4)); } },
    setupDone:{ len: .9, next: 'home', enter() { PMCSound.play('select'); signFrom = lastAmb; PMCHome.enter(); },
                draw(t) { show(setupEl, 1 - sm(t / .4)); waves(signFrom + (HOME_WAVES - signFrom) * sm(t / .8)); show(home, sm((t - .3) / .6)); },
                leave() { homeIn = 1; } },
    signin:   { len: .9, next: 'home', enter() { PMCSound.play('select'); signFrom = lastAmb; PMCHome.enter(); },
                draw(t) { show(login, 1 - sm(t / .4)); waves(signFrom + (HOME_WAVES - signFrom) * sm(t / .8)); show(home, sm((t - .3) / .6)); },
                leave() { homeIn = 1; } },
    home:     { enter() { if (!homeIn) PMCHome.enter(); idleAt = Date.now(); },
                draw(t) { show(saver, 0); show(login, 0); show(home, Math.max(homeIn, sm(t / .6)));
                          // the waves behind: 30 frames a second when moving, drawn once when still, none when plain
                          const target = PMCHome.plain ? 0 : HOME_WAVES * (homeIn ? 1 : sm(t / .8));
                          const settling = Math.abs(lastAmb - target) > .002 || t < 1.2 || tintMoving();
                          if (!PMCHome.busy && (window.__pmcStill || settling || (PMCHome.moving && (homeFrame++ & 1) === 0))) waves(target);
                          if (IDLE_MS && Date.now() - idleAt > IDLE_MS && !PMCHome.busy) go('rest'); },
                leave() { homeIn = 0; } },
    shutdown: { len: D.end, next: 'off', enter() { closePower(); PMCSound.play('shutdown', .2); downFrom = lastAmb; },
                draw: t => powerDown(t), leave() { if (onTV()) { expectBoot = true; HardwareBridge.standby(); } else api('/power/off', {}); } },
    restart:  { len: D.end, next: 'boot', enter() { closePower(); PMCSound.play('shutdown', .2); downFrom = lastAmb; },
                draw: t => powerDown(t), leave() { if (!onTV()) api('/power/restart', {}); } },
    off:      { draw() { HT.clear(); show(home, 0); show(login, 0); show(saver, 0); } },
    rest:     { enter() { closePower(); PMCSound.play('rest'); placeClock(); restFrom = lastAmb;
                          // chosen from the power menu with the TV linked: Fast Boot standby once the waves are up.
                          // Reached by sitting idle: the screensaver runs, and the TV goes to standby after 15 minutes.
                          const toStandby = () => { if (onTV()) { expectBoot = true; HardwareBridge.standby(); } else api('/tv/standby', {}); };
                          if (restAsked && onTV()) standbyTimer = setTimeout(toStandby, 2200);
                          else if (OFF_MS) standbyTimer = setTimeout(toStandby, OFF_MS);
                          restAsked = false; },
                draw(t) { restClock = t; fadeOutAll(t, .6); tintTo = toLab([.2, .475, .341]);
                          { const k = sm((t - (restFrom ? 0 : .3)) / 1.6); waves((restFrom + (1 - restFrom) * k) * (1 - .4 * k)); } show(saver, sm((t - .9) / 1)); },
                leave() { clearTimeout(standbyTimer); } },
    wake:     { len: 1.1, next: () => wakeTo,
                enter() { api('/tv/on', {}); PMCSound.play('wake'); if (!needsPicker()) PMCHome.enter(); wakeFrom = sm((restClock - .3) / 1.6); wakeTo = needsPicker() ? 'login' : 'home'; },
                draw(t) {
                  // to the picker: the waves carry on and the picker slides in over them. To home: they fade away.
                  if (wakeTo === 'login') { waves(wakeFrom + (LOGIN_WAVES - wakeFrom) * sm(t / .8)); show(login, sm((t - .3) / .6)); }
                  else { waves(wakeFrom + (HOME_WAVES - wakeFrom) * sm(t / .8)); show(home, sm((t - .4) / .6)); }
                  show(saver, (1 - sm(t / .4)) * Math.min(1, wakeFrom * 2)); },
                leave() { if (wakeTo === 'home') homeIn = 1; else wavesUp = true; } },
  };
  SCENES.login.leave = () => {};

  let scene = null, name = '', t0 = 0, frozen = false;
  function go(n, lead = 0) {   // lead: wait for the speakers so picture and sound line up
    scene?.leave?.(); name = n; scene = SCENES[n]; t0 = performance.now() + lead * 1000; document.body.dataset.scene = n; scene.enter?.();
    if (n === 'login' && homeIn) homeIn = 0;
  }
  function tick(now) {
    if (frozen) return;
    const t = (now - t0) / 1000;
    scene.draw(t);
    if (scene.len && t >= scene.len) go(typeof scene.next === 'function' ? scene.next() : scene.next);
    requestAnimationFrame(tick);
  }

  // ---- clocks: the rest clock moves every minute so nothing burns into the panel ----------
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  function setTime(d = new Date()) {
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const date = `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]}`;
    $('.date', login).textContent = date;
    $('.time', clock).textContent = hm; $('.time', login).textContent = hm; $('.time', setupEl).textContent = hm;
    $('.date', clock).textContent = date;
  }
  let lastMove = 0;
  function placeClock() {
    clock.style.transition = 'none'; moveClock(true); void clock.offsetWidth; clock.style.transition = '';
  }
  function moveClock(now) {
    if (!now && Date.now() - lastMove < 60000) return;
    lastMove = Date.now();
    clock.style.left = `${12 + Math.random() * 56}%`; clock.style.top = `${16 + Math.random() * 52}%`;
  }
  setInterval(() => { setTime(); if (name === 'rest') moveClock(false); }, 1000); setTime();

  // ---- power menu -------------------------------------------------------------------------
  let focus = 0;
  function setFocus(i, quiet) { const to = clamp(i, 0, items.length - 1);
    if (!quiet && to !== focus) PMCSound.play('move');
    focus = to; items.forEach((b, k) => b.classList.toggle('f', k === focus)); }
  function openPower() { PMCSound.play('select'); power.hidden = false; setFocus(0, true); requestAnimationFrame(() => power.classList.add('on')); }
  function closePower() { if (power.hidden) return; power.classList.remove('on'); setTimeout(() => { if (!power.classList.contains('on')) power.hidden = true; }, 260); }
  function choose(i) { const b = items[i]; press(b); if (b.dataset.act === 'rest') restAsked = true; setTimeout(() => go(b.dataset.act), 160); }
  items.forEach((b, i) => { b.addEventListener('mouseenter', () => setFocus(i)); b.addEventListener('click', () => choose(i)); });

  // ---- input: TV remote (HDMI-CEC arrives as normal keys), keyboard, controller, mouse -----
  const POWER_KEYS = ['p', 'P', 'Power', 'PowerOff', 'Standby', 'ContextMenu'];
  const BACK = ['Escape', 'Backspace', 'BrowserBack', 'GoBack'];
  addEventListener('keydown', e => {
    const num = /^Numpad[0-9]$/.test(e.code) ? e.code.slice(-1) : (/^[0-9]$/.test(e.key) ? e.key : null);   // top row or number pad
    const k = num ?? (e.code === 'NumpadEnter' ? 'Enter' : e.key);
    if (['boot', 'turnon', 'shutdown', 'restart', 'wake', 'signin', 'setupDone'].includes(name)) return e.preventDefault();   // no skipping
    if (name === 'setup') {
      e.preventDefault();
      if (PMCSetup.adding && BACK.includes(k) && !document.querySelector('#setup .pk, #setup .su-pin')) return go('setupDone');
      return PMCSetup.key(e, num);
    }
    if (name === 'rest') return go('wake');
    if (name === 'off') return PMCSound.prime().then(lat => go('boot', lat));                     // only reachable when testing off the Pi
    if (!power.hidden && power.classList.contains('on')) {
      if (k === 'ArrowRight' || k === 'ArrowDown') setFocus(focus + 1);
      else if (k === 'ArrowLeft' || k === 'ArrowUp') setFocus(focus - 1);
      else if (num && +num >= 1 && +num <= items.length) { setFocus(+num - 1, true); choose(+num - 1); }
      else if (k === 'Enter' || k === ' ') choose(focus);
      else if (BACK.includes(k) || POWER_KEYS.includes(k)) { PMCSound.play('back'); closePower(); }
      return e.preventDefault();
    }
    if (name === 'login') {
      e.preventDefault();
      if (POWER_KEYS.includes(k) && k !== 'p' && k !== 'P') return openPower();
      if (mode === 'list') {
        if (onPower) {
          if (k === 'ArrowUp') { onPower = false; PMCSound.play('move'); paintFocus(); }
          else if (k === 'Enter' || k === ' ') pick();
          return;
        }
        if (k === 'ArrowRight') focusRow(pf + 1); else if (k === 'ArrowLeft') focusRow(pf - 1);
        else if (k === 'ArrowDown') { onPower = true; PMCSound.play('move'); paintFocus(); }
        else if (k === 'Enter' || k === ' ') pick();
        else if (num && +num >= 1 && +num <= profiles.length) focusRow(+num - 1);       // 1, 2, 3... jump to that person
        else if (k === 'p' || k === 'P') openPower();
      } else {
        if (/^[0-9]$/.test(k)) typeKey(k);
        else if (k === 'ArrowRight') movePad(1, 0); else if (k === 'ArrowLeft') movePad(-1, 0);
        else if (k === 'ArrowDown') movePad(0, 1); else if (k === 'ArrowUp') movePad(0, -1);
        else if (k === 'Enter' || k === ' ') { press(padKeys[padF]); typeKey(KEYS[padF]); }
        else if (k === 'Backspace') typeKey('del');
        else if (BACK.includes(k)) { PMCSound.play('back'); clearPin(); setMode('list'); }
      }
      return;
    }
    if (name === 'home') {
      e.preventDefault(); idleAt = Date.now();
      if (POWER_KEYS.includes(k) && k !== 'p' && k !== 'P') return openPower();      // letters are for typing here
      return PMCHome.key(e, k, num);
    }
    if (BACK.includes(k)) e.preventDefault();
  });
  // VIDAA closes a web app when Back has nowhere to go: keep a page of history to swallow it
  try { history.pushState({ pmc: 1 }, ''); addEventListener('popstate', () => history.pushState({ pmc: 1 }, '')); } catch (e) {}

  // back from an app, or the TV waking from Fast Boot standby
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    keepAwake();
    if (expectBoot || name === 'off' || (HardwareBridge.state.power === 'standby')) {
      expectBoot = false; HardwareBridge.state.power = 'on';
      return PMCSound.prime().then(lat => go('turnon', lat));   // the quick turn-on animation
    }
    if (name === 'rest') return;
    if (name === 'home') { document.getElementById('home').classList.remove('leaving'); PMCHome.enter(); HardwareBridge.ready('home'); }
  });
  HardwareBridge.on('type', m => { if (name === 'setup') PMCSetup.phoneText(m.value, m.submit); else if (name === 'home') PMCHome.phoneText(m.value, m.submit); });
  HardwareBridge.on('nav', m => { if (name === 'home') PMCHome.navTo(m.to); else if (name === 'rest') go('wake'); });
  HardwareBridge.on('power', s => { if (s.power === 'standby' && name !== 'off') { expectBoot = true; } });

  // keep-alive: VIDAA dims or suspends a page that looks idle, which would stop the screensaver
  const keep = document.createElement('video');
  Object.assign(keep, { muted: true, loop: true, playsInline: true, src: 'img/keepalive.mp4' });
  keep.setAttribute('muted', ''); keep.setAttribute('playsinline', '');
  keep.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
  document.body.appendChild(keep);
  let lock = null;
  function keepAwake() {
    if (window.__pmcStill) return;
    keep.play().catch(() => {});
    if (navigator.wakeLock && !lock) navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => lock = null); }).catch(() => {});
  }
  addEventListener('pointerdown', keepAwake, { once: true }); addEventListener('keydown', keepAwake, { once: true });
  addEventListener('pointerdown', () => { idleAt = Date.now(); if (name === 'rest') go('wake'); });
  // a mouse or a pointer remote shows its pointer while it moves, and hides it again after a few seconds
  let mouseT = null;
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; document.body.classList.add('mouse'); idleAt = Date.now(); clearTimeout(mouseT); mouseT = setTimeout(() => document.body.classList.remove('mouse'), 3500); });
  addEventListener('keydown', () => document.body.classList.remove('mouse'), true);

  // ---- what setup needs from the system ---------------------------------------------------
  window.PMCSYS = {
    api, ON_PI, go, shade, paint, wipeGuest, ensure() { if (!current) current = profiles.find(x => x.id === lastId) || profiles[0] || null; return current; }, current: () => current, profiles: () => profiles,
    tint(hex) { tintTo = toLab(rgb(hex)); document.documentElement.style.setProperty('--ec', hex); },
    addPerson() { addingPerson = true; go('setup'); },
    reload: () => loadProfiles(),
    after(pid) { if (!profiles.length) { setupDone = false; go('setup'); } else if (current && current.id === pid) go('login'); },
    rest() { restAsked = true; go('rest'); },
    setPower(p) { IDLE_MS = (p.saver || 0) * 60000; OFF_MS = (p.off || 0) * 60000; },
    async added(profileId) { await loadProfiles(); signFrom = lastAmb; go('setupDone'); setTimeout(() => PMCHome.toast('Added. Switch to them from your picture.'), 900); },
    async finish(profileId) {
      await loadProfiles(); setupDone = true;
      const p = profiles.find(x => x.id === profileId); if (p) remember(p);
      go('setupDone');
    },
  };

  // ---- for previews -----------------------------------------------------------------------
  window.PMC = {
    render(n, t, extra = {}) { frozen = true; name = n; scene = SCENES[n]; document.body.dataset.scene = n; window.__pmcStill = true; previewT = 40 + (extra.base || 0) + t; if (extra.wavesUp) wavesUp = true;
      if (extra.readyAt != null) { bootReady = extra.readyAt; bootOutAt = null; }
      if (extra.restClock != null) restClock = extra.restClock; if (n === 'wake') { wakeFrom = sm((restClock - .3) / 1.6); wakeTo = needsPicker() ? 'login' : 'home'; }
      scene.draw(t); },
    home: (pg, fn) => { homeIn = 1; current = current || profiles.find(x => x.id === lastId) || profiles[0]; PMCHome.enter(); if (pg) PMCHome.show(pg); if (fn) fn(); },
    openPower, setFocus, smooth: v => { smoothPreview = v; }, focusRow: i => focusRow(i, true), pad: (f, d) => { padF = f; pick(); for (const c of d) typeKey(c); },
    lengths: { turnon: Q.end, shutdown: D.end },
  };

  // ---- start ------------------------------------------------------------------------------
  fetch('VERSION').then(r => r.ok ? r.text() : '').then(v => { window.PMC_VERSION = (v || '').trim(); }).catch(() => {});
  const mark = new Image(); mark.src = 'logos/pmc-mark-white.svg';
  Promise.all([document.fonts.load('100px "PMC Header"'), document.fonts.load('20px "PMC Font"'), document.fonts.load('100px "PMC Symbols L2"', '?'), document.fonts.load('italic 20px "PMC Font"'), mark.decode(), loadProfiles()]).then(() => {
    HT.setup($('#gl'), mark);
    window.ready = true;
    if (new URLSearchParams(location.search).has('still')) return;
    keepAwake();
    PMCSound.prime().then(lat => { go('boot', lat); requestAnimationFrame(tick); HardwareBridge.ready('boot'); });
  });
})();
