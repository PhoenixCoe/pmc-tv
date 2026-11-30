/* PMC TV first-time setup: Welcome, Your TV, You, Apps, Done.
   A progress rail on the left, one job per page on the right. Works with the TV remote, a keyboard, a phone remote or a mouse. */
const PMCSetup = (() => {
  const S = window.PMCSYS;
  const el = document.getElementById('setup'), panel = el.querySelector('.panel'), rail = el.querySelector('.rail');
  const h1 = el.querySelector('.say h1'), leadEl = el.querySelector('.say .lead'), doEl = el.querySelector('.do');
  const acts = el.querySelector('.foot .acts'), noteEl = el.querySelector('.foot .note');
  const ALL_STEPS = [['hello', 'Welcome'], ['link', 'Your TV'], ['profile', 'You'], ['apps', 'Apps'], ['done', 'Done']];
  let STEPS = ALL_STEPS.slice();
  const COLOURS = ['#2FA36B', '#3E7BFA', '#9B5DE5', '#E85AA3', '#FF7A45', '#F2B600', '#12B5CB', '#E5484D'];
  const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="square"><path d="M5 12l5 5 9-10"/></svg>';
  const APPS = PMCApps.CATALOGUE, START_APPS = ['youtube', 'netflix', 'iplayer', 'itvx', 'channel4', 'disney', 'prime', 'spotify'];

  let st, grid = [], fr = 0, fc = 0, mode = null, kb = null, typing = null, pin = null, adding = false;
  const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const note = text => { noteEl.textContent = text || ''; };
  const press = e => { e.classList.add('press'); setTimeout(() => e.classList.remove('press'), 140); };

  // ---- focus: a grid of things, moved with the D-pad, the mouse or a phone remote ----------
  function focusable(e, act, lr) {
    e._act = act; e._lr = lr;
    e.addEventListener('mouseenter', () => { if (mode) return; for (let r = 0; r < grid.length; r++) { const c = grid[r].indexOf(e); if (c >= 0 && (r !== fr || c !== fc)) { fr = r; fc = c; PMCSound.play('move'); paint(); } } });
    e.addEventListener('click', () => { if (mode === 'type') return; for (let r = 0; r < grid.length; r++) { const c = grid[r].indexOf(e); if (c >= 0) { fr = r; fc = c; paint(); } } activate(); });
    return e;
  }
  const btn = (label, act, alt) => focusable(h('button', 'su-btn' + (alt ? ' alt' : ''), label), act);
  function setGrid(rows, r = 0, c = 0) { grid = rows.filter(x => x && x.length); fr = Math.max(0, Math.min(r, grid.length - 1)); fc = Math.min(c, (grid[fr] || []).length - 1); paint(); }
  function paint() { el.querySelectorAll('.f').forEach(x => x.classList.remove('f')); const e = grid[fr] && grid[fr][fc]; if (e) e.classList.add('f'); }
  function move(dr, dc) {
    const cur = grid[fr] && grid[fr][fc];
    if (dc && cur && cur._lr) return cur._lr(dc);
    if (dc) { const n = fc + dc; if (n < 0 || n >= grid[fr].length) return; fc = n; }
    else { const n = fr + dr; if (n < 0 || n >= grid.length) return; fr = n; fc = Math.min(fc, grid[fr].length - 1); }
    PMCSound.play('move'); paint();
  }
  function activate() { const e = grid[fr] && grid[fr][fc]; if (!e) return; press(e); if (e._act) e._act(); }

  // ---- the frame of every step --------------------------------------------------------------
  function paintRail() {
    rail.innerHTML = STEPS.map(([id, name], i) => `<div class="rl ${i < st.step ? 'done' : i === st.step ? 'on' : ''}"><i>${i < st.step ? TICK.replace('<svg', '<svg width="16" height="16"') : i + 1}</i><b>${name}</b></div>`).join('');
    panel.classList.toggle('single', STEPS.length === 1);
  }
  function frame(title, lead, buttons, instant) {
    const build = () => {
      h1.textContent = title; leadEl.textContent = lead || '';
      acts.innerHTML = ''; (buttons || []).forEach(b => acts.appendChild(b));
      paintRail(); note('');
    };
    return new Promise(res => {
      if (instant) { build(); return res(); }
      panel.classList.add('swap');
      setTimeout(() => { build(); res(); requestAnimationFrame(() => panel.classList.remove('swap')); }, 200);
    });
  }
  async function go(i, instant) { st.step = i; mode = null; kb = null; typing = null; pin = null; await RENDER[STEPS[i][0]](instant); }
  function next() { PMCSound.play('select'); if (st.step < STEPS.length - 1) go(st.step + 1); }
  function back() { if (st.step > 0) { PMCSound.play('back'); go(st.step - 1); } }

  // ---- typing a name ------------------------------------------------------------------------
  function typeChar(ch) {
    if (!typing || typing.value.length >= typing.max) return;
    if (typing.allow && !typing.allow.test(ch)) return;
    const first = !typing.value || typing.value.endsWith(' ');          // names: a capital at the start of each word, the rest lower case
    typing.value += first ? ch.toUpperCase() : ch.toLowerCase(); typing.paint();
  }
  function delChar() { if (!typing || !typing.value) return; typing.value = typing.value.slice(0, -1); PMCSound.play('digit'); typing.paint(); }
  function exitSub(keep = true) { PMCSound.play('back'); mode = null; kb = null; typing = null; pin = null; RENDER[STEPS[st.step][0]](true, keep); }

  // ---- PIN (twice, to make sure) ------------------------------------------------------------
  function startPin(done) {
    st.returnRow = fr; mode = 'pin'; pin = { first: null, digits: '', done };
    const host = st.pfr; host.innerHTML = '';
    const title = h('div', 'su-pint', 'New PIN'), boxes = h('div', 'su-pin', '<i></i><i></i><i></i><i></i>'), rows = [];
    const pad = h('div', 'pk pk-ip');
    [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', 'del']].forEach(line => {
      const r = h('div', 'pr'), row = [];
      line.forEach(k => {
        if (!k) { const g = h('span', 'k'); g.style.visibility = 'hidden'; r.appendChild(g); return; }
        const b = focusable(h('button', 'k' + (k === 'del' ? ' t t-del' : ''), k === 'del' ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><path d="M9 5h12v14H9l-6-7z"/><path d="M12 9l6 6M18 9l-6 6"/></svg>' : k), () => pinKey(k)); r.appendChild(b); row.push(b);
      });
      pad.appendChild(r); rows.push(row);
    });
    host.append(title, boxes, pad);
    pin.title = title; pin.boxes = boxes;
    setGrid(rows);
  }
  function pinKey(k) {
    if (k === 'del') { if (!pin.digits) return exitSub(); pin.digits = pin.digits.slice(0, -1); paintPin(); return; }
    if (pin.digits.length >= 4) return;
    pin.digits += k; PMCSound.play('digit'); paintPin();
    if (pin.digits.length < 4) return;
    setTimeout(() => {
      if (!pin.first) { pin.first = pin.digits; pin.digits = ''; pin.title.textContent = 'Once more'; paintPin(); return; }
      if (pin.first === pin.digits) { const d = pin.done, v = pin.digits; d(v); return; }
      PMCSound.play('wrong'); pin.boxes.classList.remove('bad'); void pin.boxes.offsetWidth; pin.boxes.classList.add('bad');
      note('Those didn’t match. Try again.');
      pin.first = null; pin.digits = ''; pin.title.textContent = 'New PIN'; setTimeout(paintPin, 360);
    }, 180);
  }
  function paintPin() { [...pin.boxes.children].forEach((b, i) => b.classList.toggle('on', i < pin.digits.length)); }

  // ---- the steps ----------------------------------------------------------------------------
  const RENDER = {
    async hello(instant) {
      await frame('Welcome', 'Let’s set up your TV. It takes about a minute.', [], instant);
      doEl.innerHTML = '';
      const ok = focusable(h('div', 'su-ok', 'Start'), next); ok.style.fontSize = '6.4vh';
      doEl.appendChild(ok); setGrid([[ok]]);
    },

    // can PMC TV reach the Pi, and can the Pi reach the TV?
    async link(instant) {
      const B = HardwareBridge, s = B.state, ok = s.online && s.tv;
      const lead = ok ? 'PMC TV is linked to your TV.' : !s.online ? 'PMC TV can’t find the Pi bridge yet.' : 'The Pi is there, but your TV isn’t answering it.';
      const nextBtn = btn(ok ? 'Next' : 'Skip for now', next, !ok);
      const again = btn('Try again', () => { note('Looking'); B.connect(true); setTimeout(() => RENDER.link(true), 2500); });
      await frame('Your TV', lead, ok ? [nextBtn] : [again, nextBtn], instant);
      doEl.innerHTML = '';
      const row = (k, v, good) => h('div', 'su-row', `<span class="lab">${k}</span><span class="end"><span class="dot${good ? ' ok' : ''}"></span>${v}</span>`);
      const guide = s.channels.some(x => x.now);
      const wrap = h('div', 'rows');
      wrap.append(row('Pi bridge', s.online ? 'Linked' : 'Not found', s.online), row('TV', s.tv ? 'Answering' : 'Not answering', s.tv), row('TV guide', guide ? 'Loaded' : 'Not loaded', guide));
      doEl.appendChild(wrap);
      setGrid([ok ? [nextBtn] : [again, nextBtn]]);
    },

    async profile(instant, keep) {
      const p = st.profile;
      if (!keep) await frame(adding ? 'New person' : 'You', adding ? 'They’ll find themselves on the picker.' : 'This is how PMC TV will know you.', [], instant);
      acts.innerHTML = ''; const nextBtn = btn(adding ? 'Add' : 'Next', saveProfile); acts.appendChild(nextBtn);
      doEl.innerHTML = '';
      const wrap = h('div', 'pf'), pv = h('div', 'pv', '<span class="pfp"></span><b></b>'), pfr = h('div', 'pfr');
      wrap.append(pv, pfr); doEl.appendChild(wrap); st.pfr = pfr;
      const pic = pv.querySelector('.pfp'), nm = pv.querySelector('b');
      const showPic = name => { S.paint(pic, { colour: p.colour, name: (name || '?').trim() || '?' }); pic.style.setProperty('--sh', S.shade(p.colour, -.62)); nm.textContent = name || ''; };
      showPic(p.name);
      const nameRow = focusable(h('div', 'su-row name', `<span class="lab">Name</span><span class="val">${p.name ? esc(p.name) : '<span class="ph">Type your name</span>'}<i class="caret"></i></span>`), () => startName());
      const setName = v => { nameRow.querySelector('.val').innerHTML = `${v ? esc(v) : '<span class="ph">Type your name</span>'}<i class="caret"></i>`; showPic(v); };
      function startName() {
        st.returnRow = fr; mode = 'type'; typing = { value: p.name, max: 16, allow: /[A-Za-z0-9 '\-]/, paint() { setName(this.value); } };
        nameRow.classList.add('typing');
        kb = PMCKB.make({ type: 'name', getValue: () => typing.value, onType: typeChar, onDel: delChar, onDone: () => { p.name = typing.value.trim(); exitSub(); }, doneLabel: 'Done' });
        pfr.innerHTML = ''; pfr.append(nameRow, kb.el); kb.focusFirst(); kb.setActive(true); grid = [[nameRow]]; fr = 0; fc = 0; paint();
        nameRow.classList.add('f');
      }
      const colourRow = focusable(h('div', 'su-row', `<span class="lab">Colour</span><span class="sw">${COLOURS.map(c => `<i style="--c:${c}" data-c="${c}"></i>`).join('')}</span>`), () => move(0, 1), dc => {
        const i = Math.max(0, Math.min(COLOURS.length - 1, COLOURS.indexOf(p.colour) + dc));
        if (COLOURS[i] === p.colour) return;
        setColour(COLOURS[i]); PMCSound.play('move');
      });
      const setColour = c => { p.colour = c; [...colourRow.querySelectorAll('.sw i')].forEach(s => s.classList.toggle('on', s.dataset.c === c)); S.tint(c); showPic(p.name); };
      colourRow.querySelectorAll('.sw i').forEach(i => i.addEventListener('click', e => { e.stopPropagation(); setColour(i.dataset.c); PMCSound.play('select'); }));
      const pinRow = focusable(h('div', 'su-row', `<span class="lab">PIN</span><span class="end">${p.pin ? 'On' : 'Off'}</span>`), () => {
        if (p.pin) { p.pin = null; PMCSound.play('back'); pinRow.querySelector('.end').textContent = 'Off'; return; }
        startPin(v => { p.pin = v; PMCSound.play('select'); exitSub(); });
      });
      const rows = h('div', 'rows'); rows.append(nameRow, colourRow, pinRow); pfr.appendChild(rows);
      setColour(p.colour);
      setGrid([[nameRow], [colourRow], [pinRow], [nextBtn]], keep ? st.returnRow : 0);         // back to the row you came from
    },

    async apps(instant) {
      await frame('Your apps', 'These go on your home screen. You can change them later.', [], instant);
      const nextBtn = btn('Next', saveApps); acts.appendChild(nextBtn);
      doEl.innerHTML = '';
      const gridEl = h('div', 'agrid'), rows = [];
      APPS.forEach(a => {
        const t = focusable(h('button', 'apt', `<span class="face" style="--a:${a.bg};--fg2:${a.fg}">${PMCApps.logo(a, '54%')}<span class="tk">${TICK}</span></span><span class="nm">${esc(a.short || a.name)}</span>`), () => {
          st.apps.has(a.id) ? st.apps.delete(a.id) : st.apps.add(a.id); PMCSound.play('digit'); t.classList.toggle('on', st.apps.has(a.id));
        });
        t.classList.toggle('on', st.apps.has(a.id)); gridEl.appendChild(t);
        if (rows.length && rows[rows.length - 1].length < 7) rows[rows.length - 1].push(t); else rows.push([t]);
      });
      doEl.appendChild(gridEl);
      setGrid([...rows, [nextBtn]]);
    },

    async done(instant) {
      const name = st.profile.name || 'you';
      await frame('All set', `Welcome, ${name}.`, [btn('Open home', finish)], instant);
      doEl.innerHTML = '';
      const url = S.ON_PI ? `${location.origin}/remote/` : '';
      const fin = h('div', 'fin');
      if (url) {
        let svg = ''; try { const q = qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); } catch (e) {}
        fin.innerHTML = `<div class="qr">${svg}</div><div><h2>Your phone is a remote</h2><p>Scan this with your phone’s camera to control the volume, inputs and apps, and to type on the TV.</p><p class="url">${esc(url.replace(/^https?:\/\//, ''))}</p></div>`;
      } else fin.style.gridTemplateColumns = '1fr', fin.innerHTML = `<div><h2>Ready</h2><p>Your home screen has ${[...st.apps].length} apps. Switch person any time from your picture.</p></div>`;
      doEl.appendChild(fin);
      setGrid([[acts.firstChild]]);
    },
  };

  // ---- actions ------------------------------------------------------------------------------
  async function saveProfile() {
    const p = st.profile;
    if (!p.name) { PMCSound.play('wrong'); note('Your profile needs a name.'); return; }
    const r = await S.api('/profiles/create', { name: p.name, colour: p.colour, pin: p.pin });
    if (!r) { PMCSound.play('wrong'); note('That didn’t save. Try again.'); return; }
    if (!r.ok) { PMCSound.play('wrong'); note(r.error === 'taken' ? 'Someone already has that name.' : 'A name can use letters, numbers and spaces.'); return; }
    st.profileId = r.id;
    if (adding) { adding = false; return S.added(r.id); }
    next();
  }
  async function saveApps() {
    st.dock = ['livetv', ...APPS.map(a => a.id).filter(id => st.apps.has(id)), 'browser'];
    if (st.profileId) await S.api('/profiles/apps', { id: st.profileId, apps: st.dock });
    try { localStorage.setItem('pmc-tv-dock-' + st.profileId, JSON.stringify(st.dock)); } catch (e) {}
    await S.api('/system', { setupDone: true });
    next();
  }
  function finish() { PMCSound.play('select'); S.finish(st.profileId); }

  // ---- input --------------------------------------------------------------------------------
  function key(e, num) {
    const k = e.key, BACK = ['Escape', 'BrowserBack', 'GoBack'];
    if (mode === 'type') {
      if (k.startsWith('Arrow')) typing.physical = false;
      if (k === 'Enter' && typing.physical) { st.profile.name = typing.value.trim(); return exitSub(); }   // typed on a real keyboard: Enter means done
      if (kb && kb.key(e, k)) return;
      if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') return;
      if (k === 'Enter') { if (typing.physical) { st.profile.name = typing.value.trim(); return exitSub(); } return; }
      if (k === 'Backspace') return delChar();
      if (BACK.includes(k)) return exitSub();
      if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { typing.physical = true; return typeChar(k); }
      return;
    }
    if (k === 'ArrowUp') return move(-1, 0);
    if (k === 'ArrowDown') return move(1, 0);
    if (k === 'ArrowLeft') return move(0, -1);
    if (k === 'ArrowRight') return move(0, 1);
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
  // text typed on a phone remote goes into the name
  function phoneText(v, submit) {
    if (mode !== 'type' || !typing) return;
    typing.value = ''; [...v].forEach(c => typeChar(c)); typing.physical = true;
    if (submit) { st.profile.name = typing.value.trim(); exitSub(); }
  }

  function start() {
    STEPS = ALL_STEPS.slice(); adding = false;
    st = { step: 0, profile: { name: '', colour: COLOURS[0], pin: null }, apps: new Set(START_APPS), profileId: null };
    S.tint(COLOURS[0]);
    go(0, true);
  }
  // adding someone later: only the profile step
  function addPerson() {
    STEPS = [['profile', 'New person']]; adding = true;
    st = { step: 0, profile: { name: '', colour: COLOURS[1], pin: null }, apps: new Set(START_APPS), profileId: null };
    S.tint(COLOURS[1]); go(0, true);
  }

  // for previews: show a step straight away, optionally mid-typing
  async function show(step, opts = {}) {
    if (!st) start();
    Object.assign(st.profile, opts.profile || {});
    if (opts.profileId) st.profileId = opts.profileId;
    await go(STEPS.findIndex(x => x[0] === step), true);
    if (opts.type && step === 'profile') { grid[0][0]._act(); typing.value = opts.type; typing.paint(); }
    if (opts.pin && step === 'profile') { fr = 2; fc = 0; grid[2][0]._act(); '12'.split('').forEach(pinKey); }
    if (opts.focus != null) { fr = opts.focus; fc = opts.col || 0; paint(); }
  }

  return { start, key, show, addPerson, phoneText, get adding() { return adding; }, APPS };
})();
