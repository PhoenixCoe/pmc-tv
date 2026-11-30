/* PMC TV first-time setup: Hello, the TV link, your profile, your apps.
   One wide card over the waves. Works with the TV remote, a keyboard, a controller or a mouse. */
const PMCSetup = (() => {
  const S = window.PMCSYS;
  const el = document.getElementById('setup'), wide = el.querySelector('.wide');
  const txt = el.querySelector('.say .txt'), acts = el.querySelector('.say .acts'), noteEl = el.querySelector('.say .note');
  const stepsEl = el.querySelector('.steps'), doEl = el.querySelector('.do');
  let STEPS = ['hello', 'link', 'profile', 'apps'];
  const COLOURS = ['#337957', '#B49A57', '#B4503F', '#E58B7A', '#4E9A6E', '#5B7DB1', '#8A6BB1'];

  const ICON = {
    wifi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M3 9a13 13 0 0 1 18 0M6.5 12.5a8 8 0 0 1 11 0M10 16a3 3 0 0 1 4 0"/><rect x="11" y="18.5" width="2" height="2" fill="currentColor" stroke="none"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="currentColor" style="width:2.2vh;height:2.2vh;opacity:.6"><path d="M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>',
    tick: '<svg viewBox="0 0 24 24" fill="none" stroke="#171717" stroke-width="3.6" stroke-linecap="square"><path d="M5 12l5 5 9-10"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="#FAFAF7"><path d="M8 5v14l11-7z"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" style="width:2.8vh;height:2.8vh"><path d="M9 5h12v14H9l-6-7z"/><path d="M12 9l6 6M18 9l-6 6"/></svg>',
  };

  let st, grid = [], fr = 0, fc = 0, mode = null, typing = null, pin = null, hintTimer = null, adding = false;
  const APPS = PMCApps.CATALOGUE, START_APPS = ['youtube', 'netflix', 'iplayer', 'itvx', 'channel4', 'disney', 'prime', 'spotify'];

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
    },

    // can PMC TV reach the Pi bridge, and can the Pi reach the TV?
    async link(instant) {
      const B = HardwareBridge, s = B.state;
      const ok = s.online && s.tv;
      const lead = ok ? 'PMC TV is linked to your TV.' : !s.online ? 'PMC TV can’t find the Pi bridge.' : 'The Pi is there, but your TV isn’t answering it.';
      const nextBtn = btn(ok ? 'Next' : 'Skip for now', next, !ok);
      const again = btn('Try again', () => { note('Looking', true); B.connect(true); setTimeout(() => RENDER.link(true), 2500); });
      await frame('Your TV', lead, ok ? [nextBtn] : [again, nextBtn], instant);
      doEl.innerHTML = '';
      const row = (k, v, good) => h('div', 'su-row', `<span class="lab">${k}</span><span class="end"><span class="dot${good ? ' ok' : ''}"></span>${v}</span>`);
      const wrap = h('div', 'rows');
      wrap.append(row('Pi bridge', s.online ? 'Linked' : 'Not found', s.online), row('TV', s.tv ? 'Answering' : 'Not answering', s.tv));
      doEl.appendChild(wrap);
      setGrid([ok ? [nextBtn] : [again, nextBtn]]);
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

    async apps(instant) {
      await frame('Your apps', 'These go on your home screen.', [], instant);
      const nextBtn = btn('Next', saveApps); acts.appendChild(nextBtn);
      doEl.innerHTML = '';
      const wrap = h('div', 'rows'), rows = [];
      APPS.forEach(a => {
        const r = focusable(h('div', 'su-row', `<span class="ic app-ic" style="--a:${a.bg};--fg2:${a.fg}">${PMCApps.logo(a, '62%')}</span>${a.name}<span class="end"><span class="tick"></span></span>`), () => {
          st.apps.has(a.id) ? st.apps.delete(a.id) : st.apps.add(a.id); PMCSound.play('digit'); paintTick(r, a);
        });
        paintTick(r, a); wrap.appendChild(r);
        if (rows.length && rows[rows.length - 1].length < 2) rows[rows.length - 1].push(r); else rows.push([r]);   // two columns
      });
      wrap.classList.add('two');
      doEl.appendChild(wrap);
      setGrid([...rows, [nextBtn]]);
    },
  };

  function paintPfp(el, name) { S.paint(el, { colour: st.profile.colour, name: (name || '?').trim() || '?' }); }
  function paintTick(r, a) { const t = r.querySelector('.tick'), on = st.apps.has(a.id); t.classList.toggle('on', on); t.innerHTML = on ? ICON.tick : ''; }

  // ---- actions ----------------------------------------------------------------------------
  async function saveProfile() {
    const p = st.profile;
    if (!p.name) { PMCSound.play('wrong'); note('Your profile needs a name.'); return; }
    const r = await S.api('/profiles/create', { name: p.name, colour: p.colour, pin: p.pin });
    if (!r) { PMCSound.play('wrong'); note('That didn’t save. Try again.'); return; }
    if (!r.ok) { PMCSound.play('wrong'); note(r.error === 'taken' ? 'Someone already has that name.' : 'That name can only use letters, numbers and spaces.'); return; }
    st.profileId = r.id;
    if (adding) { adding = false; return S.added(r.id); }
    next();
  }
  async function saveApps() {
    const dock = ['livetv', ...APPS.map(a => a.id).filter(id => st.apps.has(id))];
    if (st.profileId) await S.api('/profiles/apps', { id: st.profileId, apps: dock });
    try { localStorage.setItem('pmc-tv-dock-' + st.profileId, JSON.stringify(dock)); } catch (e) {}
    await S.api('/system', { setupDone: true });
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
    STEPS = ['hello', 'link', 'profile', 'apps']; adding = false;
    st = { step: 0, profile: { name: '', colour: COLOURS[0], pin: null }, apps: new Set(START_APPS), profileId: null };
    S.tint(COLOURS[0]);
    go(0, true);
  }

  // adding someone later, from Settings: only the profile step
  function addPerson() {
    STEPS = ['profile']; adding = true;
    st = { step: 0, profile: { name: '', colour: COLOURS[1], pin: null }, apps: new Set(START_APPS), profileId: null };
    S.tint(COLOURS[1]); go(0, true);
  }

  // for previews: show a step straight away, optionally mid-typing
  async function show(step, opts = {}) {
    if (!st) start();
    Object.assign(st.profile, opts.profile || {});
    await go(STEPS.indexOf(step), true);
    if (opts.type && step === 'profile') { grid[0][0]._act(); typing.value = opts.type; typing.paint(); }
    if (opts.pin && step === 'profile') { fr = 2; fc = 0; grid[2][0]._act(); '12'.split('').forEach(pinKey); }
    if (opts.focus != null) { fr = opts.focus; fc = 0; paint(); }
  }

  return { start, key, show, addPerson, get adding() { return adding; }, APPS };
})();
