/* PMC TV first-time setup: Hello, Wi-Fi, your profile, PMC ID, your apps, your TV.
   One wide card over the waves. Works with the TV remote, a keyboard, a controller or a mouse. */
const PMCSetup = (() => {
  const S = window.PMCSYS;
  const el = document.getElementById('setup'), wide = el.querySelector('.wide');
  const txt = el.querySelector('.say .txt'), acts = el.querySelector('.say .acts'), noteEl = el.querySelector('.say .note');
  const stepsEl = el.querySelector('.steps'), doEl = el.querySelector('.do');
  const STEPS = ['hello', 'wifi', 'profile', 'pmcid', 'apps', 'tv'];
  const COLOURS = ['#337957', '#B49A57', '#B4503F', '#E58B7A', '#4E9A6E', '#5B7DB1', '#8A6BB1'];
  const APPS = [
    { id: 'youtube', name: 'YouTube', colour: '#B4503F', on: true },
    { id: 'netflix', name: 'Netflix', colour: '#8E2F2A', note: '720p' },
    { id: 'iplayer', name: 'BBC iPlayer', colour: '#E58B7A', on: true },
    { id: 'itvx', name: 'ITVX', colour: '#5B7DB1', note: 'May not play' },
    { id: 'spotify', name: 'Spotify', colour: '#4E9A6E', on: true },
    { id: 'applemusic', name: 'Apple Music', colour: '#8A6BB1' },
    { id: 'photos', name: 'Photos', colour: '#B49A57', on: true },
    { id: 'browser', name: 'Browser', colour: '#3a3a3a', on: true },
  ];
  const DEMO_NETS = [{ ssid: 'Coe House', signal: 82, secure: true }, { ssid: 'BT-Hub-7731', signal: 61, secure: true }, { ssid: 'Guest', signal: 40, secure: false }];

  const ICON = {
    wifi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M3 9a13 13 0 0 1 18 0M6.5 12.5a8 8 0 0 1 11 0M10 16a3 3 0 0 1 4 0"/><rect x="11" y="18.5" width="2" height="2" fill="currentColor" stroke="none"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="currentColor" style="width:2.2vh;height:2.2vh;opacity:.6"><path d="M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>',
    tick: '<svg viewBox="0 0 24 24" fill="none" stroke="#171717" stroke-width="3.6" stroke-linecap="square"><path d="M5 12l5 5 9-10"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="#FAFAF7"><path d="M8 5v14l11-7z"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" style="width:2.8vh;height:2.8vh"><path d="M9 5h12v14H9l-6-7z"/><path d="M12 9l6 6M18 9l-6 6"/></svg>',
  };

  let st, grid = [], fr = 0, fc = 0, mode = null, typing = null, pin = null, hintTimer = null, nets = [], netState = null;

  // ---- small helpers ----------------------------------------------------------------------
  const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function note(text, hint) { noteEl.textContent = text || ''; noteEl.style.color = hint ? 'rgba(250,250,247,.7)' : ''; }
  function press(e) { e.classList.add('press'); setTimeout(() => e.classList.remove('press'), 140); }
  function focusable(e, act, lr) {
    e._act = act; e._lr = lr;
    e.addEventListener('mouseenter', () => { for (let r = 0; r < grid.length; r++) { const c = grid[r].indexOf(e); if (c >= 0 && (r !== fr || c !== fc)) { fr = r; fc = c; PMCSound.play('move'); paint(); } } });
    e.addEventListener('click', () => { for (let r = 0; r < grid.length; r++) { const c = grid[r].indexOf(e); if (c >= 0) { fr = r; fc = c; paint(); } } activate(); });
    return e;
  }
  const btn = (label, act, alt) => focusable(h('button', 'su-btn' + (alt ? ' alt' : ''), label), act);
  function setGrid(rows, r = 0, c = 0) { grid = rows.filter(x => x && x.length); fr = Math.min(r, grid.length - 1); fc = c; paint(); }
  function paint() { el.querySelectorAll('.f').forEach(x => x.classList.remove('f')); const e = grid[fr] && grid[fr][fc]; if (e) e.classList.add('f'); }
  function move(dr, dc) {
    const cur = grid[fr] && grid[fr][fc];
    if (dc && cur && cur._lr) return cur._lr(dc);
    if (dc) { const n = fc + dc; if (n < 0 || n >= grid[fr].length) return; fc = n; }
    else { const n = fr + dr; if (n < 0 || n >= grid.length) return; fr = n; fc = Math.min(fc, grid[fr].length - 1); }
    PMCSound.play('move'); paint();
  }
  function activate() { const e = grid[fr] && grid[fr][fc]; if (!e) return; press(e); if (e._act) e._act(); }

  // ---- step frame -------------------------------------------------------------------------
  function frame(title, lead, buttons, instant) {
    const build = () => {
      txt.innerHTML = `<h1>${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}`;
      acts.innerHTML = ''; (buttons || []).forEach(b => acts.appendChild(b));
      stepsEl.innerHTML = STEPS.map((_, i) => `<i class="${i < st.step ? 'done' : i === st.step ? 'on' : ''}"></i>`).join('');
      note('');
    };
    return new Promise(res => {
      if (instant) { build(); return res(); }
      wide.classList.add('swap');
      setTimeout(() => { build(); res(); requestAnimationFrame(() => wide.classList.remove('swap')); }, 200);
    });
  }
  async function go(i, instant) { st.step = i; mode = null; typing = null; pin = null; await RENDER[STEPS[i]](instant); }
  function next() { PMCSound.play('select'); if (st.step < STEPS.length - 1) go(st.step + 1); }
  function back() { if (st.step > 0) { PMCSound.play('back'); go(st.step - 1); } }

  // ---- on-screen keyboard -----------------------------------------------------------------
  function keyboard(kind) {
    const wrap = h('div', 'su-kb' + (kind === 'name' ? '' : ' su-kb-pass')), rows = [];   // passwords: real lower case, so PMC Font
    const sets = {
      upper: ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'],
      lower: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
      sym: ['1234567890', '-_.@#!?&*', "/:;()$+='"],
    };
    const set = kind === 'name' ? 'upper' : typing.set || 'lower';
    sets[set].forEach(line => {
      const r = h('div', 'r'), row = [];
      [...line].forEach(ch => { const k = focusable(h('button', 'su-key', esc(ch)), () => typeChar(ch)); r.appendChild(k); row.push(k); });
      wrap.appendChild(r); rows.push(row);
    });
    const r = h('div', 'r'), row = [];
    const add = (label, act) => { const k = focusable(h('button', 'su-key w', label), act); r.appendChild(k); row.push(k); };
    if (kind !== 'name') {
      add(set === 'upper' ? 'abc' : 'ABC', () => { typing.set = set === 'upper' ? 'lower' : 'upper'; showTyping(rows.length - 1); });
      add(set === 'sym' ? 'abc' : '123', () => { typing.set = set === 'sym' ? 'lower' : 'sym'; showTyping(rows.length - 1); });
    }
    add('Space', () => typeChar(' ')); add(ICON.del, delChar); add('Done', () => typing.done());
    wrap.appendChild(r); rows.push(row);
    return { wrap, rows };
  }
  function typeChar(ch) {
    if (typing.value.length >= typing.max) return;
    if (typing.allow && !typing.allow.test(ch)) return;
    if (typing.kind === 'name') {                        // names: a capital at the start of each word, the rest lower case
      const first = !typing.value || typing.value.endsWith(' ');
      ch = first ? ch.toUpperCase() : ch.toLowerCase();
    }
    typing.value += ch; PMCSound.play('digit'); typing.paint();
  }
  function delChar() { if (!typing.value) return; typing.value = typing.value.slice(0, -1); PMCSound.play('digit'); typing.paint(); }
  function showTyping(keepRow) {
    doEl.innerHTML = '';
    doEl.appendChild(typing.field);
    const kb = keyboard(typing.kind);
    doEl.appendChild(kb.wrap);
    const r = keepRow != null ? keepRow : 0;
    setGrid(kb.rows, r, keepRow != null ? kb.rows[r].length - 1 : 0);
    typing.field.classList.add('typing');
  }
  function startTyping(opts) { st.returnRow = fr; mode = 'type'; typing = { value: '', max: 16, ...opts }; typing.paint(); showTyping(); }

  // ---- PIN entry (twice, to make sure) ----------------------------------------------------
  function startPin(done) {
    st.returnRow = fr; mode = 'pin'; pin = { first: null, digits: '', done };
    doEl.innerHTML = '';
    const title = h('div', 'su-row', '<span class="lab" style="min-width:0">New PIN</span>'); title.style.cssText = 'background:none;border:none;box-shadow:none;justify-content:center;opacity:1';
    const boxes = h('div', 'su-pin', '<i></i><i></i><i></i><i></i>');
    const pad = h('div', 'su-kb'), rows = [];
    [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', 'del']].forEach(line => {
      const r = h('div', 'r'), row = [];
      line.forEach(k => {
        if (!k) { const g = h('span', 'su-key'); g.style.visibility = 'hidden'; r.appendChild(g); return; }
        const b = focusable(h('button', 'su-key', k === 'del' ? ICON.del : k), () => pinKey(k)); r.appendChild(b); row.push(b);
      });
      pad.appendChild(r); rows.push(row);
    });
    doEl.append(title, boxes, pad);
    pin.title = title.firstChild; pin.boxes = boxes;
    setGrid(rows);
  }
  function pinKey(k) {
    if (k === 'del') { if (!pin.digits) return exitSub(); pin.digits = pin.digits.slice(0, -1); paintPin(); return; }
    if (pin.digits.length >= 4) return;
    pin.digits += k; PMCSound.play('digit'); paintPin();
    if (pin.digits.length < 4) return;
    setTimeout(() => {
      if (!pin.first) { pin.first = pin.digits; pin.digits = ''; pin.title.textContent = 'Again'; paintPin(); return; }
      if (pin.first === pin.digits) { const d = pin.done; const v = pin.digits; d(v); return; }
      PMCSound.play('wrong'); pin.boxes.classList.remove('bad'); void pin.boxes.offsetWidth; pin.boxes.classList.add('bad');
      note('Those didn’t match. Try again.');
      pin.first = null; pin.digits = ''; pin.title.textContent = 'New PIN'; setTimeout(paintPin, 360);
    }, 180);
  }
  function paintPin() { [...pin.boxes.children].forEach((b, i) => b.classList.toggle('on', i < pin.digits.length)); }
  function exitSub() { PMCSound.play('back'); mode = null; typing = null; pin = null; RENDER[STEPS[st.step]](true, true); }

  // ---- the steps --------------------------------------------------------------------------
  const RENDER = {
    async hello(instant) {
      await frame('Hello', 'Press OK on your TV remote to start.', [], instant);
      doEl.innerHTML = '';
      const ok = focusable(h('div', 'su-ok', 'OK'), next);
      doEl.appendChild(ok); setGrid([[ok]]);
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => { if (st.step === 0) note('No remote working? Plug a USB keyboard into the Pi and press Enter.', true); }, 30000);
    },

    async wifi(instant, keep) {
      clearTimeout(hintTimer);
      const skip = btn('Skip for now', next, true);
      if (!keep) {
        await frame('Wi-Fi', 'Looking for networks', [], instant);
        doEl.innerHTML = '';
        netState = await S.api('/net');
        if (netState && netState.online) {
          await frame('Wi-Fi', netState.ethernet ? 'You’re connected by cable.' : 'You’re already online.', [btn('Next', next)], true);
          doEl.innerHTML = ''; return setGrid([[acts.firstChild]]);
        }
        const list = netState && netState.managed ? await S.api('/wifi') : null;
        nets = list && list.networks && list.networks.length ? list.networks : DEMO_NETS;
      }
      await frame('Wi-Fi', 'Pick your network.', [skip], true);
      doEl.innerHTML = '';
      const wrap = h('div', 'rows'), rows = [];
      nets.forEach(n => {
        const r = focusable(h('div', 'su-row', `${ICON.wifi}${esc(n.ssid)}<span class="end">${n.secure ? ICON.lock : ''}</span>`), () => pickNet(n));
        wrap.appendChild(r); rows.push([r]);
      });
      doEl.appendChild(wrap);
      setGrid([...rows, [skip]], keep ? st.returnRow : 0);
    },

    async profile(instant, keep) {
      const p = st.profile;
      if (!keep) await frame('Your profile', 'This is how PMC TV will know you.', [], instant);
      acts.innerHTML = '';
      const nextBtn = btn('Next', saveProfile); acts.appendChild(nextBtn);
      doEl.innerHTML = '';
      const wrap = h('div', 'rows');
      const nameRow = focusable(h('div', 'su-row', `<span class="pfp"></span><span class="val">${p.name ? esc(p.name) : '<span class="ph">Name</span>'}<i class="caret"></i></span>`), () => {
        startTyping({ kind: 'name', value: p.name, max: 16, allow: /[A-Za-z0-9 '\-]/, field: nameRow,
          paint() { nameRow.querySelector('.val').innerHTML = `${typing.value ? esc(typing.value) : '<span class="ph">Name</span>'}<i class="caret"></i>`;
                    paintPfp(nameRow.querySelector('.pfp'), typing.value); },
          done() { p.name = typing.value.trim(); exitSub(); } });
        typing.value = p.name; typing.paint();
      });
      paintPfp(nameRow.querySelector('.pfp'), p.name);
      const colourRow = focusable(h('div', 'su-row', `<span class="lab">Colour</span><span class="sw">${COLOURS.map(c => `<i style="--c:${c}"></i>`).join('')}</span>`), () => move(1, 0), dc => {
        const i = Math.max(0, Math.min(COLOURS.length - 1, COLOURS.indexOf(p.colour) + dc));
        if (COLOURS[i] === p.colour) return;
        p.colour = COLOURS[i]; PMCSound.play('move'); paintColours(); paintPfp(nameRow.querySelector('.pfp'), p.name);
      });
      const paintColours = () => { [...colourRow.querySelectorAll('.sw i')].forEach(s => s.classList.toggle('on', s.style.getPropertyValue('--c') === p.colour)); S.tint(p.colour); };
      paintColours();
      const pinRow = focusable(h('div', 'su-row', `<span class="lab">PIN</span><span class="end">${p.pin ? 'On' : 'Off'}</span>`), () => {
        if (p.pin) { p.pin = null; PMCSound.play('back'); pinRow.querySelector('.end').textContent = 'Off'; return; }
        startPin(v => { p.pin = v; PMCSound.play('select'); exitSub(); });
      });
      wrap.append(nameRow, colourRow, pinRow); doEl.appendChild(wrap);
      setGrid([[nameRow], [colourRow], [pinRow], [nextBtn]], keep ? st.returnRow : 0);         // back to the row you came from
    },

    async pmcid(instant) {
      await frame('PMC ID', 'Scan with your phone to link your PMC ID. You can do this later too.', [btn('Skip', next, true)], instant);
      doEl.innerHTML = '';
      const r = await S.api('/pmcid/code');
      const code = (r && r.code) || Math.random().toString(36).slice(2, 8).toUpperCase();
      const qr = qrcode(0, 'M'); qr.addData(`https://id.pmcstudios.uk/tv?code=${code}`); qr.make();
      const box = h('div', 'su-qr', qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }));
      doEl.append(box, h('div', 'su-code', code));
      setGrid([[acts.firstChild]]);
    },

    async apps(instant) {
      await frame('Your apps', 'These go on your home screen.', [], instant);
      const nextBtn = btn('Next', saveApps); acts.appendChild(nextBtn);
      doEl.innerHTML = '';
      const wrap = h('div', 'rows'), rows = [];
      APPS.forEach(a => {
        const r = focusable(h('div', 'su-row', `<span class="ic" style="--a:${a.colour}">${ICON.play}</span>${a.name}<span class="end">${a.note ? `<span class="small">${a.note}</span>` : ''}<span class="tick"></span></span>`), () => {
          st.apps.has(a.id) ? st.apps.delete(a.id) : st.apps.add(a.id); PMCSound.play('digit'); paintTick(r, a);
        });
        r.style.minHeight = '5.8vh'; paintTick(r, a); wrap.appendChild(r); rows.push([r]);
      });
      doEl.appendChild(wrap);
      setGrid([...rows, [nextBtn]]);
    },

    async tv(instant) {
      await frame('Your TV', 'Last thing.', [], instant);
      const done = btn('Done', finish); acts.appendChild(done);
      doEl.innerHTML = '';
      const wrap = h('div', 'rows');
      const power = focusable(h('div', 'su-row', `On and off with PMC TV<span class="end"><span class="toggle"></span></span>`), () => {
        st.cecPower = !st.cecPower; PMCSound.play('digit'); paintPower(); S.api('/system', { cecPower: st.cecPower });
      });
      const paintPower = () => power.querySelector('.toggle').classList.toggle('on', st.cecPower);
      const vol = focusable(h('div', 'su-row', `Volume<span class="end"><span class="slider"><i></i></span></span>`), () => PMCSound.play('wake'), dc => {
        const v = Math.max(0, Math.min(100, st.volume + dc * 5)); if (v === st.volume) return;
        st.volume = v; paintVol(); S.api('/volume', { level: v }).then(() => PMCSound.play('move'));
        if (!S.ON_PI) PMCSound.play('move');
      });
      const paintVol = () => { vol.querySelector('.slider i').style.width = st.volume + '%'; };
      paintPower(); paintVol();
      wrap.append(power, vol); doEl.appendChild(wrap);
      setGrid([[power], [vol], [done]]);
    },
  };

  function paintPfp(el, name) { S.paint(el, { colour: st.profile.colour, name: (name || '?').trim() || '?' }); }
  function paintTick(r, a) { const t = r.querySelector('.tick'), on = st.apps.has(a.id); t.classList.toggle('on', on); t.innerHTML = on ? ICON.tick : ''; }

  // ---- actions ----------------------------------------------------------------------------
  function pickNet(n) {
    if (!n.secure) return connect(n, '');
    startTyping({ kind: 'password', max: 63, value: '',
      field: h('div', 'su-row', `${ICON.wifi}<span class="val"></span><i class="caret"></i>`),
      paint() { typing.field.querySelector('.val').textContent = typing.value ? '•'.repeat(typing.value.length) : esc(n.ssid); },
      done() { connect(n, typing.value); } });
  }
  async function connect(n, password) {
    note('Connecting', true);
    const managed = netState && netState.managed;
    const r = managed ? await S.api('/wifi/connect', { ssid: n.ssid, password }) : { ok: !n.secure || password.length >= 8 };
    if (r && r.ok) { note(''); next(); return; }
    PMCSound.play('wrong'); note('That password didn’t work. Try again.');
    if (typing) { typing.value = ''; typing.paint(); }
  }
  async function saveProfile() {
    const p = st.profile;
    if (!p.name) { PMCSound.play('wrong'); note('Your profile needs a name.'); return; }
    const r = await S.api('/profiles/create', { name: p.name, colour: p.colour, pin: p.pin });
    if (r && !r.ok) { PMCSound.play('wrong'); note(r.error === 'taken' ? 'Someone already has that name.' : 'That name can only use letters, numbers and spaces.'); return; }
    st.profileId = r ? r.id : 'demo-' + p.name.toLowerCase();
    next();
  }
  async function saveApps() { if (st.profileId) await S.api('/profiles/apps', { id: st.profileId, apps: [...st.apps] }); next(); }
  async function finish() {
    await S.api('/system', { setupDone: true, cecPower: st.cecPower });
    S.finish(st.profileId);
  }

  // ---- input ------------------------------------------------------------------------------
  function key(e, num) {
    clearTimeout(hintTimer);
    const k = e.key, BACK = ['Escape', 'BrowserBack', 'GoBack'];
    if (typing && k.startsWith('Arrow')) typing.physical = false;
    if (k === 'ArrowUp') return move(-1, 0);
    if (k === 'ArrowDown') return move(1, 0);
    if (k === 'ArrowLeft') return move(0, -1);
    if (k === 'ArrowRight') return move(0, 1);
    if (mode === 'type') {
      // after typing on a real keyboard, Enter means "done"; from the remote, OK presses the highlighted key
      if (k === 'Enter') return typing.physical ? typing.done() : activate();
      if (k === 'Backspace') return delChar();
      if (BACK.includes(k)) return exitSub();
      if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { typing.physical = true; return typeChar(k); }
      return;
    }
    if (mode === 'pin') {
      if (num != null) return pinKey(num);
      if (k === 'Enter' || k === ' ') return activate();
      if (k === 'Backspace') return pinKey('del');
      if (BACK.includes(k)) return exitSub();
      return;
    }
    if (k === 'Enter' || k === ' ') return activate();
    if (BACK.includes(k) || k === 'Backspace') return back();
  }

  function start() {
    st = { step: 0, profile: { name: '', colour: COLOURS[0], pin: null }, apps: new Set(APPS.filter(a => a.on).map(a => a.id)), cecPower: true, volume: 45, profileId: null };
    S.tint(COLOURS[0]);
    go(0, true);
  }

  // for previews: show a step straight away, optionally mid-typing
  async function show(step, opts = {}) {
    if (!st) start();
    Object.assign(st.profile, opts.profile || {});
    await go(STEPS.indexOf(step), true);
    if (opts.type && step === 'wifi') { pickNet(nets[0]); typing.value = opts.type; typing.paint(); }
    if (opts.type && step === 'profile') { grid[0][0]._act(); typing.value = opts.type; typing.paint(); }
    if (opts.pin && step === 'profile') { fr = 2; fc = 0; grid[2][0]._act(); '12'.split('').forEach(pinKey); }
    if (opts.focus != null) { fr = opts.focus; fc = 0; paint(); }
  }

  return { start, key, show, APPS };
})();
