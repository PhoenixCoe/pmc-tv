/* PMC TV home, laid out like Roku TV: a menu on the left (you, Home, Live TV, Search, Apps, Coe, Settings),
   and on the right a grid of tiles for Live TV, the TV's inputs and your apps. Live TV is a channel guide,
   Settings is a two-level menu, and Coe and the Browser open on top. Everything works with the D-pad,
   number keys and a keyboard. Focus never wraps round or jumps; everything that moves is transform or opacity. */
const PMCHome = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const B = HardwareBridge, A = PMCApps, I = PMCIcons;
  const root = $('#home');
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const snd = k => PMCSound.play(k);
  const press = el => { if (!el) return; el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 150); };
  const pad2 = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t * 1000); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
  const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
  const BACKS = ['Escape', 'Backspace', 'BrowserBack', 'GoBack'];
  function byRows(els) {                     // rows as they really wrap on screen
    const o = []; let top = null;
    els.forEach(e => { const t = Math.round(e.offsetTop); if (t !== top) { o.push([]); top = t; } o[o.length - 1].push(e); });
    return o;
  }

  root.innerHTML = `
    <div class="bgdim"></div>
    <aside class="menu">
      <img class="mk" src="logos/pmc-mark-white.svg" alt="PMC">
      <button class="mi me" data-go="profile"><span class="pfp"></span><span class="t who"></span></button>
      <button class="mi" data-go="home">${I('home')}<span class="t">Home</span></button>
      <button class="mi" data-go="livetv">${I('video')}<span class="t">Live TV</span></button>
      <button class="mi" data-go="search">${I('search')}<span class="t">Search</span></button>
      <button class="mi" data-go="apps">${I('apps')}<span class="t">Apps</span></button>
      <button class="mi coe" data-go="coe"><img src="logos/coe-star.svg" alt=""><span class="t">Coe</span></button>
      <button class="mi" data-go="settings">${I('gear')}<span class="t">Settings</span></button>
    </aside>
    <div class="top"><span class="link"></span><span class="vol"></span><span class="clock"></span></div>

    <section class="page p-home" data-p="home"><div class="tw"><div class="tiles"></div></div></section>
    <section class="page p-livetv" data-p="livetv">
      <h1>Live TV</h1>
      <div class="guide"><div class="chs"><div class="list"></div></div><div class="info"></div></div>
      <div class="empty"></div>
    </section>
    <section class="page p-search" data-p="search">
      <h1>Search</h1>
      <div class="sbody"><div><div class="q"></div><div class="keys"></div></div><div class="results"></div></div>
    </section>
    <section class="page p-apps" data-p="apps">
      <h1>Apps</h1><button class="btn edit">${I('pen')}<span>Edit home</span></button>
      <div class="aw"><div class="abody"><div class="lab">On your home</div><div class="grid dockg"></div><div class="lab more">More apps</div><div class="grid allg"></div></div></div>
    </section>
    <section class="page p-settings" data-p="settings">
      <h1>Settings</h1>
      <div class="sbox"><div class="cats"></div><div class="optw"><div class="opts"></div></div></div>
    </section>

    <div class="zap"></div><div class="volhud"><span class="num"></span><div class="bar"><i></i></div><span class="ic"></span></div><div class="toast"></div>
    <div class="player"><video playsinline></video><div class="tag"></div></div>
    <div class="coe-ov"><div class="coe-say"><div class="you"></div><div class="ans"></div></div><canvas class="ripple"></canvas></div>
    <div class="browser"><div class="bbar"><button class="addr"></button><span class="btitle"></span></div><div class="bview"><div class="bpage"></div></div></div>
    <div class="osk"><div class="ofield"></div><div class="okeys"></div></div>`;

  const menu = $$('.menu .mi', root);
  let page = null, zone = 'menu', menuF = 1, rows = [], row = 0, col = 0, memory = {};

  // ================================================================ looks: themes, per person
  const THEMES = { Green: '#337957', Gold: '#B49A57', Red: '#B4503F', Blue: '#3F6FB4', Purple: '#6B4FB4', Grey: '#7A7A7A' };
  const BGS = ['Moving waves', 'Still waves', 'Plain'];
  const SOUNDS = { Off: 0, Low: .45, Medium: 1, High: 1.6 };
  const SAVER = [5, 10, 15, 30, 0], OFF = [15, 30, 60, 0];
  const lkey = () => 'pmc-tv-look-' + (PMCSYS.current()?.id || 'all');
  function look() { let l = {}; try { l = JSON.parse(localStorage.getItem(lkey())) || {}; } catch (e) {} return { theme: 'Green', bg: 'Moving waves', sounds: 'Medium', saver: 10, off: 15, ...l }; }
  function setLook(k, v) { const l = look(); l[k] = v; try { localStorage.setItem(lkey(), JSON.stringify(l)); } catch (e) {} applyLook(); }
  function applyLook() {
    const l = look(), c = THEMES[l.theme] || THEMES.Green;
    document.documentElement.style.setProperty('--acc', c);
    root.dataset.bg = l.bg === 'Plain' ? 'plain' : 'waves';
    PMCSYS.tint(c);
    PMCSound.setLevel(B.state.mute ? 0 : SOUNDS[l.sounds] ?? 1);
    PMCSYS.setPower({ saver: l.saver, off: l.off });
  }
  const moving = () => look().bg === 'Moving waves';
  const plain = () => look().bg === 'Plain';

  // ================================================================ focus
  function setRows(r) { rows = r.filter(x => x && x.length); row = Math.max(0, Math.min(row, rows.length - 1)); col = Math.max(0, Math.min(col, (rows[row] || []).length - 1)); }
  const current = () => zone === 'menu' ? menu[menuF] : rows[row]?.[col];
  function paint() {
    $$('.f', root).forEach(e => { if (!e.closest('.osk') && !e.closest('.browser')) e.classList.remove('f'); });
    menu.forEach(m => m.classList.toggle('on', m.dataset.go === page));
    root.classList.toggle('inmenu', zone === 'menu');
    const el = current(); if (el) el.classList.add('f');
    if (zone === 'page') follow(el);
    if (page === 'livetv') guideInfo();
  }
  const rectX = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
  function move(dx, dy) {
    if (zone === 'menu') {
      if (dx > 0) { if (!rows.length) return; zone = 'page'; snd('move'); return paint(); }
      if (dy) { const to = Math.max(0, Math.min(menu.length - 1, menuF + dy)); if (to !== menuF) { menuF = to; snd('move'); paint(); } }
      return;
    }
    if (grabbing && dx) return moveGrab(dx);
    if (grabbing && dy > 0) return dropGrab();
    if (dx) {
      const to = col + dx;
      if (to < 0) { zone = 'menu'; menuF = Math.max(0, menu.findIndex(m => m.dataset.go === page)); snd('move'); return paint(); }
      if (to >= rows[row].length) return;
      col = to; snd('move'); return paint();
    }
    if (dy) {
      const to = row + dy; if (to < 0 || to >= rows.length) return;
      const x = rectX(rows[row][col]); let best = 0, bd = 1e9;
      rows[to].forEach((e, i) => { const d = Math.abs(rectX(e) - x); if (d < bd) { bd = d; best = i; } });
      row = to; col = best; snd('move'); paint();
    }
  }
  // long lists slide so the focused thing stays on screen (transform only)
  function follow(el) {
    if (!el) return;
    const strip = el.closest('.tiles, .list, .abody, .opts');
    if (!strip) return;
    const view = strip.parentElement.clientHeight, top = el.offsetTop, h = el.offsetHeight;
    let y = strip._y || 0;
    if (top - y + h > view * .9) y = top + h - view * .9;
    if (top - y < view * .06) y = Math.max(0, top - view * .06);
    strip._y = y; strip.style.transform = `translateY(${-y}px)`;
  }

  // ================================================================ pages
  function show(p, opts = {}) {
    if (page && zone === 'page') memory[page] = [row, col];
    page = p; root.dataset.page = p;
    $$('.page', root).forEach(s => s.classList.toggle('on', s.dataset.p === p));
    if (opts.fresh || !memory[p]) { row = 0; col = 0; } else [row, col] = memory[p];
    BUILD[p]();
    zone = opts.menu ? 'menu' : rows.length ? 'page' : 'menu';
    if (zone === 'menu') menuF = Math.max(0, menu.findIndex(m => m.dataset.go === p));
    paint();
  }
  const BUILD = {
    home() {
      const dock = A.dock().map(A.byId).filter(Boolean);
      const live = dock.filter(a => a.id === 'livetv'), rest = dock.filter(a => a.id !== 'livetv');
      const inputs = B.state.tv ? B.state.sources.filter(s => s.name !== 'TV') : [];
      $('.tiles', root).innerHTML =
        live.map(tile).join('') +
        inputs.map(s => `<button class="tile inp${String(s.id) === String(B.state.source) ? ' now' : ''}" data-src="${esc(s.id)}">
            <span class="lg ic">${I('device', '26%', 2.2)}</span><b>${esc(s.name)}</b><small>${esc(s.label || (s.signal === false ? 'No signal' : ''))}</small></button>`).join('') +
        rest.map(tile).join('') +
        `<button class="tile add" data-go="apps"><span class="lg ic">${I('plus', '26%', 2.4)}</span><b>Add apps</b></button>`;
      setRows(byRows($$('.tiles .tile', root)));
    },
    livetv() { buildGuide(); },
    search() { buildKeys(); runSearch(); },
    apps() {
      const d = A.dock();
      $('.dockg', root).innerHTML = d.map(A.byId).filter(Boolean).map(tile).join('');
      const more = A.ALL.filter(a => !d.includes(a.id));                 // only what isn't on your home already
      $('.allg', root).innerHTML = more.map(tile).join('');
      $('.p-apps .more', root).style.display = more.length ? '' : 'none';
      $('.p-apps', root).classList.toggle('editing', editing);
      $('.p-apps .edit span', root).textContent = editing ? 'Done' : 'Edit home';
      setRows([[$('.p-apps .edit', root)], ...byRows($$('.dockg .tile', root)), ...byRows($$('.allg .tile', root))]);
    },
    settings() { buildSettings(); },
  };
  function tile(a) {
    const word = a.system ? ' sys' : !a.logo && !a.icon && !B.iconFor(a) ? ' word' : '';
    return `<button class="tile${word}" data-id="${a.id}" style="--a:${a.bg};--fg2:${a.fg}">${A.logo(a, '34%')}<b>${esc(a.name)}</b><span class="pin">${I('check')}</span></button>`;
  }

  // ================================================================ Live TV: the guide
  function buildGuide() {
    const ch = B.state.channels, st = B.state.streams, ok = B.state.tv;
    $('.p-livetv .guide', root).style.display = ok && ch.length ? '' : 'none';
    $('.p-livetv .empty', root).textContent = ok ? (ch.length ? '' : 'Getting the channels') : 'Live TV needs your TV linked. See Settings › TV link.';
    if (!ok || !ch.length) return setRows([]);
    const now = Date.now() / 1000;
    $('.p-livetv .list', root).innerHTML = ch.map(c => {
      const n = c.now, p = n ? Math.max(0, Math.min(1, (now - n.start) / (n.end - n.start))) : 0;
      return `<button class="chrow" data-n="${c.number}"><span class="num">${c.number}</span><span class="nm">${esc(c.name)}</span>
        <span class="pg">${n ? esc(n.title) : ''}</span>${n ? `<i class="pr" style="--p:${p}"></i>` : ''}</button>`;
    }).join('') + st.map(s => `<button class="chrow" data-s="${esc(s.id)}"><span class="num">${I('play', '2.6vh')}</span><span class="nm">${esc(s.name)}</span><span class="pg">Stream</span></button>`).join('');
    setRows($$('.p-livetv .chrow', root).map(e => [e]));
  }
  let infoKey = '';
  function guideInfo() {
    const el = rows[row]?.[0]; const box = $('.p-livetv .info', root); if (!el || !box) return;
    if (el.dataset.s) { const s = B.state.streams.find(x => x.id === el.dataset.s); infoKey = ''; box.innerHTML = s ? `<div class="pic"><span class="cn">Stream</span></div><h2>${esc(s.name)}</h2>` : ''; return; }
    const c = B.state.channels.find(x => String(x.number) === el.dataset.n); if (!c) return;
    const k = c.number + ':' + (c.now ? c.now.start : ''); if (k === infoKey) return; infoKey = k;
    const n = c.now, nx = c.next, now = Date.now() / 1000;
    box.innerHTML = `
      <div class="pic">${n && n.image ? `<img alt="" src="${esc(n.image)}" onerror="this.remove()">` : ''}<span class="cn">${c.number} · ${esc(c.name)}</span></div>
      ${n ? `<h2>${esc(n.title)}</h2>${n.sub ? `<div class="sub">${esc(n.sub)}</div>` : ''}
        <div class="when">${hm(n.start)} – ${hm(n.end)}<span>${Math.max(1, Math.round((n.end - now) / 60))} min left</span></div>
        <i class="pr big" style="--p:${Math.max(0, Math.min(1, (now - n.start) / (n.end - n.start)))}"></i>` : `<h2>${esc(c.name)}</h2>`}
      ${nx ? `<div class="next"><span>Next ${hm(nx.start)}</span>${esc(nx.title)}</div>` : ''}`;
  }

  // ================================================================ doing things
  async function openApp(a, el) {
    press(el);
    if (a.id === 'livetv') { snd('select'); return show('livetv', { fresh: true }); }
    if (a.id === 'browser') { snd('select'); return browser.open(); }
    if (!B.state.tv) { snd('wrong'); return toast('Your TV isn’t linked yet. See Settings › TV link.'); }
    snd('select'); A.used({ kind: 'app', id: a.id, name: a.name });
    await A.open(a);
    root.classList.add('leaving');
  }
  function switchInput(id, el) {
    press(el);
    const s = B.state.sources.find(x => String(x.id) === String(id)); if (!s) return;
    if (!B.setSource(id)) { snd('wrong'); return toast('Your TV isn’t linked yet.'); }
    snd('select'); root.classList.add('leaving');
  }
  function tune(n, el) {
    press(el);
    const c = B.state.channels.find(x => +x.number === +n);
    zapShow(n, c);
    if (!B.channel(n)) { snd('wrong'); setTimeout(zapHide, 1600); return toast('Your TV isn’t linked yet.'); }
    snd('select'); A.used({ kind: 'channel', id: String(n), name: c ? c.name : '' });
    setTimeout(() => { zapHide(); root.classList.add('leaving'); }, 1400);
  }
  let toastT = null;
  function toast(msg) { const t = $('.toast', root); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3000); }

  // the channel banner: number keys anywhere on home, like any TV
  let digits = '', digT = null;
  function zapShow(num, c) {
    const z = $('.zap', root), n = c && c.now, now = Date.now() / 1000;
    z.innerHTML = `<span class="zn">${esc(num)}</span><div class="zt"><b>${esc(c ? c.name : 'Channel ' + num)}</b>
      ${n ? `<span>${esc(n.title)}</span><i class="pr" style="--p:${Math.max(0, Math.min(1, (now - n.start) / (n.end - n.start)))}"></i>` : ''}</div>
      ${n ? `<span class="zw">${hm(n.start)} – ${hm(n.end)}</span>` : ''}`;
    z.classList.add('on');
  }
  const zapHide = () => $('.zap', root).classList.remove('on');
  function typeChannel(d) {
    digits = (digits + d).slice(-3); snd('digit');
    zapShow(digits, B.state.channels.find(x => String(x.number) === digits));
    clearTimeout(digT); digT = setTimeout(commitChannel, 1600);
  }
  function commitChannel() { clearTimeout(digT); if (!digits) return; const n = digits; digits = ''; tune(n); }

  // in-app player for .m3u8 streams listed on the Pi
  const player = $('.player', root), video = $('video', player);
  let hls = null, playing = null, quietT = null;
  function play(s) {
    if (!s) return;
    snd('select'); playing = s;
    $('.tag', player).innerHTML = `${esc(s.name)}<small>Stream</small>`;
    player.classList.add('on'); player.classList.remove('quiet');
    clearTimeout(quietT); quietT = setTimeout(() => player.classList.add('quiet'), 3500);
    if (hls) { hls.destroy(); hls = null; }
    if (video.canPlayType('application/vnd.apple.mpegurl')) video.src = s.url;
    else if (window.Hls && Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 20, backBufferLength: 10 }); hls.loadSource(s.url); hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) { toast('This stream isn’t working right now'); stop(); } });
    } else { toast('This TV can’t play this stream'); return stop(); }
    video.play().catch(() => {});
  }
  function stop() { if (hls) { hls.destroy(); hls = null; } video.removeAttribute('src'); video.load(); player.classList.remove('on'); playing = null; }

  // ================================================================ search
  let query = '';
  const KB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890'.split('');
  function buildKeys() {
    const k = $('.p-search .keys', root);
    if (!k.children.length) k.innerHTML = KB.map(c => `<button class="key" data-k="${c}">${c}</button>`).join('') +
      `<button class="key w3" data-k=" ">Space</button><button class="key w3" data-k="del">${I('back')}</button>`;
    $('.p-search .q', root).innerHTML = `${esc(query)}<i class="caret"></i>`;
  }
  function runSearch() {
    const q = query.trim().toLowerCase();
    let html = '';
    if (q) {
      const apps = A.ALL.filter(a => a.name.toLowerCase().includes(q));
      const chans = B.state.channels.filter(c => c.name.toLowerCase().includes(q) || String(c.number).startsWith(q) || (c.now && c.now.title.toLowerCase().includes(q)));
      const srcs = B.state.sources.filter(s => s.name !== 'TV' && (s.name + ' ' + (s.label || '')).toLowerCase().includes(q));
      html = apps.slice(0, 6).map(tile).join('') +
        chans.slice(0, 6).map(c => `<button class="tile chn" data-n="${c.number}"><span class="cnum">${c.number}</span><b>${esc(c.name)}</b><small>${c.now ? esc(c.now.title) : ''}</small></button>`).join('') +
        srcs.slice(0, 4).map(s => `<button class="tile inp" data-src="${esc(s.id)}"><span class="lg ic">${I('device', '26%', 2.2)}</span><b>${esc(s.name)}</b><small>${esc(s.label || '')}</small></button>`).join('') +
        `<button class="tile web" data-web="${esc(query.trim())}"><span class="lg ic">${I('globe', '26%', 2.2)}</span><b>On the web</b></button>`;
    }
    $('.results', root).innerHTML = q ? `<div class="grid">${html}</div>` : '';
    const keys = $$('.p-search .key', root), res = $$('.results .tile', root);
    const kr = chunk(keys.slice(0, 36), 6); kr.push(keys.slice(36));
    const rr = byRows(res);
    setRows(kr.map((r, i) => r.concat(rr[i] || [])).concat(rr.slice(kr.length)));
  }
  function typeSearch(k, el) {
    press(el);
    if (k === 'del') { if (!query) return snd('back'); query = query.slice(0, -1); snd('digit'); }
    else { if (query.length >= 24) return; query += k; snd('digit'); }
    buildKeys(); runSearch(); paint();
  }

  // ================================================================ apps: the home editor
  let editing = false, grabbing = null;
  function toggleEdit(el) { press(el); snd('select'); editing = !editing; grabbing = null; BUILD.apps(); paint(); }
  function editTap(el) {
    const id = el.dataset.id, inDock = !!el.closest('.dockg');
    let d = A.dock();
    if (inDock) {
      if (grabbing) { grabbing = null; snd('select'); A.saveDock(d); BUILD.apps(); return paint(); }
      grabbing = id; snd('select'); el.classList.add('grab'); toast('Left and right to move it. Down takes it off your home.'); return;
    }
    if (d.length >= 16) { snd('wrong'); return toast('Home holds 16 apps'); }
    d.push(id); snd('select');
    A.saveDock(d); press(el); BUILD.apps(); paint();
  }
  function dropGrab() {                                   // a picked-up tile pressed down comes off your home
    let d = A.dock(); if (d.length <= 1) return snd('wrong');
    d = d.filter(x => x !== grabbing); grabbing = null; A.saveDock(d); snd('back');
    BUILD.apps(); setRows(rows); paint();
  }
  function moveGrab(dx) {
    const d = A.dock(), i = d.indexOf(grabbing), j = i + dx;
    if (i < 0 || j < 0 || j >= d.length) return;
    [d[i], d[j]] = [d[j], d[i]]; A.saveDock(d); snd('move');
    BUILD.apps(); const t = $$('.dockg .tile', root)[j];
    rows.forEach((r, ri) => { const c = r.indexOf(t); if (c >= 0) { row = ri; col = c; } });
    paint(); t && t.classList.add('grab');
  }

  // ================================================================ settings: categories on the left, choices on the right
  let cat = 0, inOpts = false, cats = [];
  const hasPicture = typeof window.Hisense_GetPictureModeList === 'function' && typeof window.Hisense_SetPictureMode === 'function';
  function pictureModes() { try { return String(Hisense_GetPictureModeList()).split(/[,;|]/).map(x => x.trim()).filter(Boolean); } catch (e) { return []; } }
  const tvInfo = f => { try { return typeof window[f] === 'function' ? String(window[f]()) : ''; } catch (e) { return ''; } };
  const ORD = ['Ask me', '1st profile', '2nd profile', '3rd profile', '4th profile', '5th profile'];
  function CATS() {
    const l = look(), s = B.state, many = (PMCSYS.profiles() || []).length > 1;
    const c = [];
    if (hasPicture) {
      const modes = pictureModes(); let cur = 0; try { cur = +Hisense_GetPictureMode(); } catch (e) {}
      if (modes.length) c.push({ name: 'Picture', icon: 'image', rows: [{ k: 'Picture mode', choice: modes, value: modes[cur] || modes[0], set: v => { try { Hisense_SetPictureMode(modes.indexOf(v)); } catch (e) {} } }] });
    }
    c.push({ name: 'Sound', icon: 'volume', rows: [
      { k: 'Volume', slider: true, value: s.tv ? s.volume : null },
      { k: 'Mute', toggle: true, value: s.mute, act: () => { if (!B.toggleMute()) toast('Your TV isn’t linked yet.'); } },
      { k: 'Menu sounds', choice: Object.keys(SOUNDS), value: l.sounds, set: v => { setLook('sounds', v); } },
    ] });
    c.push({ name: 'Theme', icon: 'sparkle', rows: [
      { k: 'Colour', choice: Object.keys(THEMES), value: l.theme, set: v => setLook('theme', v), swatch: true },
      { k: 'Background', choice: BGS, value: l.bg, set: v => setLook('bg', v) },
    ] });
    c.push({ name: 'Screensaver', icon: 'moon', rows: [
      { k: 'Starts after', choice: SAVER.map(m => m ? m + ' min' : 'Never'), value: l.saver ? l.saver + ' min' : 'Never', set: v => setLook('saver', parseInt(v) || 0) },
      { k: 'Then the TV turns off', choice: OFF.map(m => m ? 'After ' + m + ' min' : 'Never'), value: l.off ? 'After ' + l.off + ' min' : 'Never', set: v => setLook('off', parseInt(v.replace(/\D/g, '')) || 0) },
    ] });
    c.push({ name: 'People', icon: 'users', rows: [
      ...(many ? [{ k: 'Switch person', act: () => PMCSYS.go('login') }] : []),
      { k: 'Add a person', act: () => PMCSYS.addPerson() },
    ] });
    const gated = A.dock().map(A.byId).filter(a => a && a.profiles);
    c.push({ name: 'Apps', icon: 'apps', rows: [
      { k: 'Edit home', act: () => { editing = true; show('apps', { fresh: true }); } },
      ...gated.map(a => ({ k: `${a.name} opens as`, choice: ORD, value: ORD[A.pickFor(a)] || ORD[0], set: v => A.setPick(a.id, ORD.indexOf(v)) })),
    ] });
    const addr = B.address().replace(/^ws:\/\//, '').replace(/:8765$/, '');
    const guideOk = s.channels.some(x => x.now);
    c.push({ name: 'TV link', icon: 'link', rows: [
      { k: 'Pi bridge', info: s.online ? 'Linked' : 'Not found', good: s.online },
      { k: 'TV', info: s.tv ? 'Answering' : 'Not answering', good: s.tv },
      { k: 'TV guide', info: guideOk ? 'Up to date' : 'Not loaded', good: guideOk },
      { k: 'Pi address', info: addr || 'Not set', act: () => osk.open({ value: addr, keys: 'ip', title: 'Pi address', done: v => { B.setAddress(v); toast(v ? 'Linking to ' + v : 'Pi address cleared'); keepRow(); } }) },
    ] });
    c.push({ name: 'Power', icon: 'bolt', rows: [{ k: 'Rest, restart or turn off', act: () => PMC.openPower() }] });
    const model = (tvInfo('Hisense_GetBrand') + ' ' + tvInfo('Hisense_GetModelName')).trim();
    c.push({ name: 'About', icon: 'info', rows: [
      ...(model ? [{ k: 'TV', info: model }] : []),
      ...(tvInfo('Hisense_GetFirmWareVersion') ? [{ k: 'TV software', info: tvInfo('Hisense_GetFirmWareVersion') }] : []),
      { k: 'PMC TV', info: window.PMC_VERSION || 'This version' },
      { k: 'Restart PMC TV', act: () => location.reload() },
    ] });
    return c;
  }
  function buildSettings() {
    cats = CATS(); cat = Math.min(cat, cats.length - 1);
    $('.cats', root).innerHTML = cats.map((c, i) => `<button class="cat${i === cat ? ' sel' : ''}" data-c="${i}">${I(c.icon)}<span>${c.name}</span></button>`).join('');
    $('.opts', root).innerHTML = cats[cat].rows.map((r, i) => {
      let v = '';
      if (r.slider) v = r.value == null ? '<span class="dim">Not linked</span>' : `<span class="slider" style="--v:${r.value / 100}"><i></i></span><span class="n">${r.value}</span>`;
      else if (r.toggle) v = `<span class="toggle${r.value ? ' on' : ''}"></span>`;
      else if (r.choice) v = `<span class="chv">${r.swatch ? `<i class="sw" style="background:${THEMES[r.value]}"></i>` : ''}${esc(r.value)}</span>`;
      else if (r.info != null) v = `${r.good != null ? `<i class="dot${r.good ? ' ok' : ''}"></i>` : ''}<span>${esc(r.info)}</span>`;
      return `<button class="opt${r.info != null && !r.act ? ' ro' : ''}${r.choice ? ' cho' : ''}" data-r="${i}"><span class="k">${esc(r.k)}</span><span class="v">${v}</span></button>`;
    }).join('');
    const opts = $$('.opts .opt', root).filter(e => !e.classList.contains('ro'));
    if (inOpts && opts.length) setRows(opts.map(e => [e]));
    else { inOpts = false; rows = $$('.cats .cat', root).map(e => [e]); row = cat; col = 0; }
  }
  function settingsKey(k) {
    if (!inOpts) {
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const to = cat + (k === 'ArrowUp' ? -1 : 1); if (to < 0 || to >= cats.length) return true;
        cat = to; snd('move'); buildSettings(); paint(); return true;
      }
      if (k === 'ArrowRight' || k === 'Enter') {
        if (!$$('.opts .opt:not(.ro)', root).length) return true;
        inOpts = true; row = 0; snd('move'); buildSettings(); paint(); return true;
      }
      return false;
    }
    const el = current(), r = el && cats[cat].rows[+el.dataset.r];
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const d = k === 'ArrowRight' ? 1 : -1;
      if (r && r.slider) { if (!B.setVolume((B.state.volume || 0) + d * 2)) toast('Your TV isn’t linked yet.'); else snd('move'); return true; }
      if (r && r.choice) { const i = r.choice.indexOf(r.value), j = Math.max(0, Math.min(r.choice.length - 1, i + d)); if (i !== j) { r.set(r.choice[j]); snd('move'); keepRow(); } return true; }
      if (d < 0) { inOpts = false; snd('move'); buildSettings(); paint(); }
      return true;
    }
    if (k === 'Enter') {
      if (!r) return true; press(el);
      if (r.choice) { const i = r.choice.indexOf(r.value); r.set(r.choice[(i + 1) % r.choice.length]); snd('select'); keepRow(); return true; }
      if (r.act) { snd('select'); r.act(); if (page === 'settings') keepRow(); }
      return true;
    }
    if (BACKS.includes(k)) { inOpts = false; snd('back'); buildSettings(); paint(); return true; }
    return false;
  }
  function keepRow() { if (page !== 'settings') return; const r = row; buildSettings(); if (inOpts) row = Math.min(r, rows.length - 1); paint(); }

  // ================================================================ on-screen keyboard (Coe, the browser, the Pi address)
  const osk = (() => {
    const el = $('.osk', root), field = $('.ofield', el), keysEl = $('.okeys', el);
    const SETS = {
      text: ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL\'', 'ZXCVBNM,.?'],
      web: ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL-', 'ZXCVBNM./:'],
      ip: ['123', '456', '789', '.0'],
    };
    let o = null, val = '', grid = [], r = 0, c = 0, physical = false;   // physical: typing on a real keyboard, so Enter means done
    function open(opts) {
      o = opts; val = opts.value || ''; r = opts.keys === 'ip' ? 0 : 1; c = 0; physical = false;
      const set = SETS[opts.keys || 'text'];
      const extra = opts.keys === 'ip' ? [['del', I('back')], ['ok', 'Done']] : [[' ', 'Space'], ['del', I('back')], ['ok', opts.okLabel || 'Done']];
      keysEl.className = 'okeys ' + (opts.keys || 'text');
      keysEl.innerHTML = set.map(rw => `<div class="orow">${[...rw].map(ch => `<button class="ok-k" data-k="${esc(ch)}">${esc(ch)}</button>`).join('')}</div>`).join('') +
        `<div class="orow">${extra.map(([k, l]) => `<button class="ok-k w" data-k="${k}">${l}</button>`).join('')}</div>`;
      grid = $$('.orow', keysEl).map(rw => $$('.ok-k', rw));
      el.dataset.at = opts.at || 'mid';
      el.classList.add('on'); paintK(); paintF(false);
    }
    const close = () => { el.classList.remove('on'); o = null; };
    const paintF = typed => { field.innerHTML = `${o.title ? `<span class="ot">${esc(o.title)}</span>` : ''}<span class="ov">${esc(val)}<i class="caret"></i></span>`; if (typed !== false && o.change) o.change(val); };
    function paintK() { $$('.ok-k', keysEl).forEach(k => k.classList.remove('f')); grid[r][c].classList.add('f'); }
    function typeKey(k, btn) {
      if (btn) press(btn);
      if (k === 'ok') { const v = val.trim(), d = o.done; snd('select'); close(); d && d(v); return; }
      if (k === 'del') { if (!val) return snd('back'); val = val.slice(0, -1); snd('digit'); return paintF(); }
      if (val.length >= (o.max || 120)) return snd('wrong');
      const ch = o.keys === 'text' ? (val.length === 0 || /[.?!]\s$/.test(val) ? k : k.toLowerCase()) : o.keys === 'web' ? k.toLowerCase() : k;
      val += ch; snd('digit'); paintF();
    }
    function key(e, k) {
      if (!o) return false;
      if (k.startsWith('Arrow')) physical = false;
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const to = r + (k === 'ArrowUp' ? -1 : 1); if (to < 0 || to >= grid.length) return true;
        const x = grid[r][c].getBoundingClientRect(), cx = x.left + x.width / 2; r = to; let b = 0, bd = 1e9;
        grid[r].forEach((kk, i) => { const q = kk.getBoundingClientRect(), d = Math.abs(q.left + q.width / 2 - cx); if (d < bd) { bd = d; b = i; } });
        c = b; snd('move'); paintK(); return true;
      }
      if (k === 'ArrowLeft' || k === 'ArrowRight') { const to = c + (k === 'ArrowLeft' ? -1 : 1); if (to < 0 || to >= grid[r].length) return true; c = to; snd('move'); paintK(); return true; }
      if (k === 'Enter') { if (physical) { typeKey('ok'); return true; } const b = grid[r][c]; typeKey(b.dataset.k, b); return true; }
      if (BACKS.includes(k)) { snd('back'); const cl = o.cancel; close(); cl && cl(); return true; }
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey) { physical = true; if (val.length < (o.max || 120)) { val += e.key; snd('digit'); paintF(); } return true; }
      return true;
    }
    keysEl.addEventListener('click', e => { const b = e.target.closest('.ok-k'); if (b && o) typeKey(b.dataset.k, b); });
    return { open, close, key, get on() { return !!o; } };
  })();

  // ================================================================ Coe: the bar along the bottom, with the ripple
  const coe = (() => {
    const ov = $('.coe-ov', root), you = $('.you', ov), ans = $('.ans', ov), cv = $('.ripple', ov), ctx = cv.getContext('2d');
    let open = false, talk = [], busy = false, raf = 0, energy = 0, target = .15, speaker = 'you', closeT = null;
    function words(el, text) {                   // new words fade in; the line stays centred
      const have = el.querySelectorAll('span').length, ws = text.split(/(\s+)/).filter(Boolean);
      for (let i = have; i < ws.length; i++) { const s = document.createElement('span'); s.textContent = ws[i]; el.appendChild(s); }
    }
    function show() {
      if (open) return; open = true; ov.classList.add('on'); you.textContent = ''; ans.textContent = '';
      target = .15; speaker = 'you'; loop(); ask();
    }
    function hide() { open = false; ov.classList.remove('on'); osk.close(); cancelAnimationFrame(raf); clearTimeout(closeT); }
    function ask() {
      if (!open) return;
      osk.open({ keys: 'text', at: 'coe', okLabel: 'Ask', max: 200,
        change: v => { you.textContent = v; target = v ? .4 : .15; speaker = 'you'; clearTimeout(closeT); },
        done: v => { if (v) send(v); else ask(); }, cancel: hide });
    }
    async function send(q) {
      if (busy) return; busy = true; you.textContent = q; ans.textContent = ''; speaker = 'coe'; target = .55;
      talk.push({ role: 'user', content: q });
      try {
        if (!B.online) throw new Error('Coe needs the Pi bridge. See Settings › TV link.');
        const r = await B.coe(talk, t => { words(ans, t); target = .9; });
        if (r.error) throw new Error(r.error);
        words(ans, r.text || ''); talk.push({ role: 'assistant', content: r.text || '' });
      } catch (e) { ans.textContent = e.message === 'timeout' ? 'Coe took too long. Try again.' : e.message || 'Coe couldn’t answer.'; talk.pop(); }
      busy = false; target = .15;
      clearTimeout(closeT); closeT = setTimeout(() => { if (open) hide(); }, 10000);      // quiet for a while: Coe goes
      if (open) setTimeout(ask, 400);
    }
    function loop() {                               // the intro's ripple, sideways only: dots along the bottom
      const W = cv.width = cv.clientWidth, H = cv.height = cv.clientHeight, S = Math.max(5, H / 9), t = performance.now() / 1000;
      energy += (target - energy) * .08;
      ctx.clearRect(0, 0, W, H);
      const n = Math.ceil(W / S), mid = W / 2;
      const c1 = speaker === 'coe' ? '#4E9A6E' : '#FAFAF7', c2 = '#B49A57';
      for (let i = 0; i <= n; i++) {
        const x = i * S, d = Math.abs(x - mid) / mid;
        const wave = Math.sin(d * 14 - t * 3.2) * .5 + .5, fall = Math.max(0, 1 - d * 1.15);
        const r = S * .48 * Math.min(1, (.18 + energy * wave * 1.25) * (.35 + fall));
        for (let j = 0; j < 3; j++) {
          const rr = r * (1 - j * .28); if (rr < .6) continue;
          ctx.fillStyle = j === 1 ? c2 : c1; ctx.globalAlpha = .9 - j * .25;
          ctx.beginPath(); ctx.arc(x, H - S * (j + .6), rr, 0, 7); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (open && !window.__pmcStill) raf = requestAnimationFrame(loop);
    }
    return { show, hide, send, get open() { return open; } };
  })();

  // ================================================================ the PMC TV browser: pages read by the Pi, laid out here
  const browser = (() => {
    const el = $('.browser', root), addr = $('.addr', el), title = $('.btitle', el), view = $('.bview', el), pg = $('.bpage', el);
    let isOpen = false, hist = [], cur = null, items = [], fi = 0, y = 0, loading = false;
    const HKEY = 'pmc-tv-history';
    const recent = () => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch (e) { return []; } };
    const remember = (u, t) => { const r = recent().filter(x => x.url !== u); r.unshift({ url: u, title: t }); try { localStorage.setItem(HKEY, JSON.stringify(r.slice(0, 8))); } catch (e) {} };
    function open(q) { isOpen = true; el.classList.add('on'); hist = []; cur = null; if (q) return go({ q }); start(); }
    function close() { isOpen = false; el.classList.remove('on'); osk.close(); }
    function start() {
      cur = null; addr.innerHTML = `${I('search', '2.4vh')}<span class="ph">Search or type a web address</span>`; title.textContent = '';
      const r = recent();
      pg.innerHTML = r.length ? `<div class="lab">Recent</div>` + r.map(x => `<a class="res" data-href="${esc(x.url)}"><b>${esc(x.title)}</b><span>${esc(x.url.replace(/^https?:\/\//, ''))}</span></a>`).join('') : '';
      layout();
    }
    function typeAddress() {
      osk.open({ keys: 'web', at: 'top', value: cur && cur.kind === 'page' ? cur.url : '', okLabel: 'Go', max: 200,
        done: v => { if (!v) return; go(/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) || /^https?:\/\//.test(v) ? { url: v } : { q: v }); } });
    }
    async function go(req, back) {
      if (!B.online) { snd('wrong'); return toast('The browser needs the Pi bridge. See Settings › TV link.'); }
      if (loading) return; loading = true;
      title.textContent = 'Loading'; addr.classList.add('busy');
      let r;
      try { r = await B.browse(req); } catch (e) { r = { kind: 'error', title: 'This page didn’t load' }; }
      loading = false; addr.classList.remove('busy');
      if (!isOpen) return;
      if (cur && !back) hist.push(cur.req);
      cur = { ...r, req };
      render(r);
    }
    function render(r) {
      addr.innerHTML = `${I(r.kind === 'search' ? 'search' : 'globe', '2.4vh')}<span>${esc(r.kind === 'search' ? r.q : (r.url || '').replace(/^https?:\/\//, ''))}</span>`;
      title.textContent = r.kind === 'page' ? r.title : '';
      if (r.kind === 'error') pg.innerHTML = `<h1>${esc(r.title)}</h1><p>Check the address, or try another page.</p>`;
      else if (r.kind === 'search') pg.innerHTML = r.results.length ? r.results.map(x => `<a class="res" data-href="${esc(x.url)}"><b>${esc(x.title)}</b><span>${esc(x.url.replace(/^https?:\/\//, ''))}</span>${x.snippet ? `<p>${esc(x.snippet)}</p>` : ''}</a>`).join('') : '<p>Nothing found.</p>';
      else {
        remember(r.url, r.title);
        const ownHeading = r.blocks.length && r.blocks[0].t === 'h';      // the page's own heading, so no second title
        pg.innerHTML = (ownHeading ? '' : `<h1>${esc(r.title)}</h1>`) + r.blocks.map((b, i) => {
          if (i === 0 && ownHeading) return `<h1>${b.spans.map(s => esc(s.x)).join('')}</h1>`;
          if (b.t === 'img') return `<img alt="" src="${esc(b.src)}" onerror="this.remove()">`;
          const inner = b.spans.map(s => s.href ? `<a data-href="${esc(s.href)}">${esc(s.x)}</a>` : esc(s.x)).join('');
          return b.t === 'h' ? `<h2>${inner}</h2>` : b.t === 'h3' ? `<h3>${inner}</h3>` : b.t === 'li' ? `<p class="li">${inner}</p>` : `<p>${inner}</p>`;
        }).join('');
      }
      layout();
    }
    function layout() { items = [addr, ...$$('[data-href]', pg)]; fi = 0; scrollTo(0); paintB(); }
    const scrollTo = v => { y = Math.max(0, Math.min(v, Math.max(0, pg.offsetHeight - view.clientHeight + 40))); pg.style.transform = `translateY(${-y}px)`; };
    function paintB() {
      items.forEach(i => i.classList.remove('f')); const f = items[fi]; if (!f) return; f.classList.add('f');
      if (f === addr) return;
      const top = f.offsetTop, h = f.offsetHeight, vh = view.clientHeight;
      if (top - y < vh * .1 || top + h - y > vh * .9) scrollTo(top - vh * .35);
    }
    function step(d) {                               // the next link if it's close, otherwise read on by scrolling
      const vh = view.clientHeight, next = items[fi + d];
      if (next === addr) { fi = 0; scrollTo(0); snd('move'); return paintB(); }
      if (next) {
        const top = next.offsetTop - y;
        if ((d > 0 && top < vh * 1.2) || (d < 0 && top > -vh * .2)) { fi += d; snd('move'); return paintB(); }
      }
      const before = y; scrollTo(y + d * vh * .6);
      if (y === before) return;
      snd('move');
      const f = items[fi];
      if (f && f !== addr && (f.offsetTop < y || f.offsetTop > y + vh)) {      // keep the highlight on something you can see
        const j = items.findIndex((i, n) => n > 0 && i.offsetTop >= y && i.offsetTop < y + vh);
        items.forEach(i => i.classList.remove('f')); fi = j > 0 ? j : fi; items[fi].classList.add('f');
      }
    }
    function key(e, k) {
      if (!isOpen) return false;
      if (osk.on) return osk.key(e, k);
      if (k === 'ArrowDown') { step(1); return true; }
      if (k === 'ArrowUp') { step(-1); return true; }
      if (k === 'Enter') { const f = items[fi]; press(f); snd('select'); if (f === addr) typeAddress(); else go({ url: f.dataset.href }); return true; }
      if (BACKS.includes(k)) { snd('back'); if (hist.length) go(hist.pop(), true); else if (cur) start(); else close(); return true; }
      return true;
    }
    pg.addEventListener('click', e => { const a = e.target.closest('[data-href]'); if (a) go({ url: a.dataset.href }); });
    addr.addEventListener('click', typeAddress);
    return { open, close, key, render, get on() { return isOpen; } };
  })();

  // ================================================================ volume: our own display, for the slider and the physical remote
  const hud = $('.volhud', root); let hudT = null, volKeyed = false;
  function paintVolume(s) {
    const v = s.volume;
    $('.top .vol', root).innerHTML = s.tv && v != null ? `${I(s.mute ? 'mute' : 'volume')}<span>${s.mute ? 'Muted' : v}</span>` : '';
    $('.num', hud).textContent = s.mute ? '–' : (v ?? '–'); hud.style.setProperty('--v', (v || 0) / 100);
    $('.ic', hud).innerHTML = I(s.mute ? 'mute' : 'volume'); hud.classList.toggle('mute', !!s.mute);
    PMCSound.setLevel(s.mute ? 0 : SOUNDS[look().sounds] ?? 1);          // muted means muted: the menu sounds too
    if (page === 'settings' && inOpts && cats[cat] && cats[cat].name === 'Sound') keepRow();
  }
  function showHud() { if (page === 'settings' && inOpts) return; hud.classList.add('on'); clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove('on'), 2200); }
  B.on('volume', s => { paintVolume(s); if (s.fromRemote || volKeyed) showHud(); volKeyed = false; });
  function volume(d) { volKeyed = true; if (!B.setVolume((B.state.volume || 0) + d)) { volKeyed = false; return toast('Your TV isn’t linked yet.'); } snd('move'); }
  function paintLink() { $('.top .link', root).innerHTML = B.state.tv ? '' : `<i class="dot"></i>${B.state.online ? 'TV not answering' : 'TV not linked'}`; }
  function refresh() { if (!page) return; const r = [row, col]; BUILD[page](); if (page !== 'settings' || inOpts) { [row, col] = r; setRows(rows); } paint(); }
  B.on('status', () => { paintLink(); if (page === 'settings' || page === 'home' || page === 'livetv') refresh(); });
  B.on('sources', () => { if (page === 'home') refresh(); });
  B.on('source', () => { if (page === 'home') refresh(); });
  B.on('channels', () => { if (page === 'livetv') { infoKey = ''; refresh(); } });
  B.on('apps', () => { if (page === 'home' || page === 'apps') refresh(); });

  // ================================================================ OK
  function activate() {
    if (zone === 'menu') {
      const el = menu[menuF], g = el.dataset.go; press(el);
      if (g === 'profile') {
        snd('select');
        if ((PMCSYS.profiles() || []).length > 1) return PMCSYS.go('login');
        inOpts = false; cat = Math.max(0, CATS().findIndex(c => c.name === 'People')); return show('settings', { fresh: true });
      }
      if (g === 'coe') { snd('select'); return coe.show(); }
      snd('select'); if (g === 'settings') inOpts = false;
      return show(g, { fresh: g !== page });
    }
    const el = current(); if (!el) return;
    if (page === 'search' && el.classList.contains('key')) return typeSearch(el.dataset.k, el);
    if (page === 'apps' && el.classList.contains('edit')) return toggleEdit(el);
    if (page === 'apps' && editing && el.classList.contains('tile')) return editTap(el);
    if (el.dataset.go === 'apps') { press(el); snd('select'); return show('apps', { fresh: true }); }
    if (el.dataset.web) { press(el); snd('select'); return browser.open(el.dataset.web); }
    if (el.dataset.n) return tune(el.dataset.n, el);
    if (el.dataset.s) { press(el); return play(B.state.streams.find(x => x.id === el.dataset.s)); }
    if (el.dataset.src) return switchInput(el.dataset.src, el);
    const a = A.byId(el.dataset.id); if (a) openApp(a, el);
  }

  // ================================================================ keys (system.js passes them here while home is showing)
  function key(e, k, num) {
    if (coe.open) { if (osk.on) return osk.key(e, k); if (BACKS.includes(k)) { snd('back'); return coe.hide(); } return; }
    if (browser.on) return browser.key(e, k);
    if (osk.on) return osk.key(e, k);
    if (playing) {
      if (BACKS.includes(k) || k === 'MediaStop') { snd('back'); return stop(); }
      const l = B.state.streams, i = l.findIndex(x => x.id === playing.id);
      if (k === 'ArrowUp' && l[i - 1]) return play(l[i - 1]);
      if (k === 'ArrowDown' && l[i + 1]) return play(l[i + 1]);
      player.classList.remove('quiet'); clearTimeout(quietT); quietT = setTimeout(() => player.classList.add('quiet'), 3000);
      return;
    }
    if (k === 'AudioVolumeUp' || k === 'VolumeUp' || k === '+' || k === '=') return volume(2);
    if (k === 'AudioVolumeDown' || k === 'VolumeDown' || k === '-') return volume(-2);
    if (k === 'AudioVolumeMute' || k === 'VolumeMute' || ((k === 'm' || k === 'M') && page !== 'search')) {
      volKeyed = true; if (!B.toggleMute()) { volKeyed = false; toast('Your TV isn’t linked yet.'); } else showHud(); return;
    }
    if (k === 'ChannelUp' || k === 'ChannelDown') { B.key(k === 'ChannelUp' ? 'KEY_CHANNELUP' : 'KEY_CHANNELDOWN'); return; }

    if (page === 'search' && zone === 'page') {
      if (e.key && /^[a-zA-Z0-9 ]$/.test(e.key)) return typeSearch(e.key.toUpperCase(), $(`.p-search .key[data-k="${e.key.toUpperCase()}"]`, root));
    } else if (num != null) return typeChannel(num);              // channel numbers work everywhere else
    if (digits && k === 'Enter') return commitChannel();

    if (page === 'settings' && zone === 'page' && settingsKey(k)) return;
    if (k === 'ArrowLeft') return move(-1, 0);
    if (k === 'ArrowRight') return move(1, 0);
    if (k === 'ArrowUp') return move(0, -1);
    if (k === 'ArrowDown') return move(0, 1);
    if (k === 'Enter' || k === ' ') return activate();
    if (BACKS.includes(k)) {                                       // Back walks home and stops there: it never leaves PMC TV
      if (grabbing) { grabbing = null; BUILD.apps(); return paint(); }
      if (zone === 'page') { zone = 'menu'; menuF = Math.max(0, menu.findIndex(m => m.dataset.go === page)); snd('back'); return paint(); }
      if (page !== 'home') { snd('back'); return show('home', { menu: true }); }
      if (menuF !== 1) { menuF = 1; snd('back'); return paint(); }
    }
  }

  // pointer and touch
  const HIT = '.mi, .tile, .chrow, .key, .btn, .cat, .opt:not(.ro)';
  root.addEventListener('mouseover', e => {
    const el = e.target.closest(HIT); if (!el || el.classList.contains('f') || coe.open || browser.on || osk.on) return;
    const mi = menu.indexOf(el);
    if (mi >= 0) { zone = 'menu'; menuF = mi; return paint(); }
    rows.forEach((r, i) => { const c = r.indexOf(el); if (c >= 0) { zone = 'page'; row = i; col = c; paint(); } });
  });
  root.addEventListener('click', e => { if (e.target.closest(HIT) && !coe.open && !browser.on && !osk.on) activate(); });

  // ================================================================ coming and going
  function enter() {
    root.classList.remove('leaving');
    const p = PMCSYS.current();
    if (p) { PMCSYS.paint($('.menu .pfp', root), p); $('.menu .who', root).textContent = p.name; }
    applyLook(); paintVolume(B.state); paintLink();
    const first = !page;
    show(page || 'home');
    if (first) { zone = rows.length ? 'page' : 'menu'; paint(); }
    B.ready('home');
  }
  function tick() { const d = new Date(); $('.top .clock', root).textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
  setInterval(tick, 1000); tick();
  setInterval(() => { if (page === 'livetv' && !coe.open) { infoKey = ''; refresh(); } }, 60000);

  return {
    key, enter, show, toast, volume, browser, coe, osk,
    get page() { return page; }, get playing() { return !!playing; }, get moving() { return moving(); }, get plain() { return plain(); },
    get busy() { return coe.open || browser.on || !!playing; },
  };
})();
