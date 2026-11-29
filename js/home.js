/* PMC TV home: the launcher. Rail on the left (profile, Coe, Home, Search, Apps, Live TV, Inputs, Settings),
   and the system's own volume, input and channel screens, so nothing of the TV's own menus is needed.
   D-pad, number keys and keyboard all work; focus never wraps round or jumps. */
const PMCHome = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const B = HardwareBridge, A = PMCApps, I = PMCIcons;
  const root = $('#home');
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const snd = k => PMCSound.play(k);
  const press = el => { if (!el) return; el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 150); };

  root.innerHTML = `
    <div class="shade"></div><div class="cover"></div>
    <aside class="rail">
      <button class="ri pfpb" data-go="profile"><span class="pfp"></span><span class="tip">Switch profile</span></button>
      <button class="ri coe" data-go="coe"><img src="logos/coe-star-white.svg" alt=""><span class="tip">Coe</span></button>
      <span class="gap"></span>
      <button class="ri" data-go="home">${I('home')}<span class="tip">Home</span></button>
      <button class="ri" data-go="search">${I('search')}<span class="tip">Search</span></button>
      <button class="ri" data-go="apps">${I('apps')}<span class="tip">Apps</span></button>
      <button class="ri" data-go="livetv">${I('video')}<span class="tip">Live TV</span></button>
      <button class="ri" data-go="inputs">${I('device')}<span class="tip">Inputs</span></button>
      <span class="sp"></span>
      <button class="ri" data-go="settings">${I('gear')}<span class="tip">Settings</span></button>
    </aside>
    <div class="status"><span class="vol"></span><span class="clock"></span></div>

    <section class="page p-home" data-p="home">
      <div class="hero"><span class="kick"></span><h2></h2><span class="sub"></span></div>
      <div class="recent"><div class="lab">Recent</div><div class="cards"></div></div>
      <nav class="ribbon"></nav>
    </section>
    <section class="page p-search" data-p="search">
      <div class="head"><h1>Search</h1><div class="hint">Apps, channels and inputs</div></div>
      <div class="body"><div><div class="q"></div><div class="keys"></div></div><div class="results"></div></div>
    </section>
    <section class="page p-apps" data-p="apps">
      <div class="head"><h1>Apps</h1><div class="hint">Pick what sits on your home row</div><button class="btn edit">${I('pen')}<span>Edit home row</span></button></div>
      <div class="body"><div><div class="lab">Home row</div><div class="grid dockg"></div></div><div><div class="lab">All apps</div><div class="grid allg"></div></div></div>
    </section>
    <section class="page p-livetv" data-p="livetv">
      <div class="head"><h1>Live TV</h1><div class="hint">Type a channel number at any time</div></div>
      <div class="body"><div><div class="lab">Freeview</div><div class="grid fv"></div></div><div class="strw"><div class="lab">Streams</div><div class="grid str"></div></div></div>
    </section>
    <section class="page p-inputs" data-p="inputs">
      <div class="head"><h1>Inputs</h1><div class="hint">Names come from the devices plugged in</div></div>
      <div class="body inputs"><div class="grid src"></div></div>
    </section>
    <section class="page p-settings" data-p="settings">
      <div class="head"><h1>Settings</h1></div>
      <div class="body"><div class="sets"></div></div>
      <div class="ipad"><div class="q"></div><div class="keys"></div></div>
    </section>

    <div class="volhud"><span class="num"></span><div class="bar"><i></i></div><span class="ic"></span></div>
    <div class="chin"></div><div class="toast"></div>
    <div class="player"><video playsinline></video><div class="tag"></div></div>`;

  const rail = $$('.rail .ri', root);
  let page = null, zone = 'page', railF = 3, rows = [], row = 0, col = 0, memory = {};

  // ---------- helpers ----------
  function tileHTML(a, cls = 'app') {
    const wordy = !a.logo && !a.icon ? ' wordy' : '';             // the tile already shows the name as its logo
    return `<button class="${cls}${wordy}" data-id="${a.id}" style="--a:${a.bg};--fg2:${a.fg}">${A.logo(a)}<b>${esc(a.name)}</b><span class="pin">${I('check')}</span></button>`;
  }
  const chroma = hex => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b); };
  const vivid = a => chroma(a.bg) >= chroma(a.fg) ? a.bg : a.fg;
  function ago(t) {
    if (!t) return 'Not opened yet';
    const d = new Date(t), now = new Date(), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (d.toDateString() === now.toDateString()) return 'Opened today at ' + hm;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'Opened yesterday at ' + hm;
    return 'Opened ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  }
  let toastT = null;
  function toast(msg) { const t = $('.toast', root); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
  const installed = a => !B.state.apps.length || B.state.apps.some(x => (a.vidaa || [a.name]).some(n => String(x.name || '').toLowerCase() === n.toLowerCase()));

  // ---------- focus ----------
  function setRows(r, keep) {
    rows = r.filter(x => x.length);
    if (!keep) { row = 0; col = 0; }
    row = Math.min(row, rows.length - 1); col = Math.min(col, (rows[row] || []).length - 1);
    paintFocus();
  }
  function current() { return zone === 'rail' ? rail[railF] : rows[row]?.[col]; }
  function paintFocus() {
    $$('.f', root).forEach(e => e.classList.remove('f'));
    rail.forEach(r => r.classList.toggle('on', r.dataset.go === page));
    const el = current(); if (el) el.classList.add('f');
    keepInView(el);
    onFocus(el);
  }
  // long rows slide sideways so the focused tile is always on screen (transform only)
  function keepInView(el) {
    const strip = el && el.parentElement;
    if (!strip || !strip.classList.contains('ribbon')) return;
    const kids = [...strip.children], i = kids.indexOf(el), w = kids[0].offsetWidth + parseFloat(getComputedStyle(strip).columnGap || 0);
    const view = root.querySelector('.p-home').clientWidth - strip.offsetLeft * 2, fit = Math.max(1, Math.floor(view / w));
    const first = Math.max(0, Math.min(i - fit + 2, kids.length - fit));
    strip.style.transform = `translateX(${-Math.max(0, first) * w}px)`;
  }
  function move(dx, dy) {
    if (zone === 'rail') {
      if (dx > 0) { zone = 'page'; snd('move'); return paintFocus(); }
      if (dy) { const to = Math.max(0, Math.min(rail.length - 1, railF + dy)); if (to !== railF) { railF = to; snd('move'); paintFocus(); } }
      return;
    }
    if (grabbing && dx) return moveGrab(dx);
    if (dx) {
      const to = col + dx;
      if (to < 0) { zone = 'rail'; railF = rail.findIndex(r => r.dataset.go === page); snd('move'); return paintFocus(); }
      if (to >= rows[row].length) return;
      col = to; snd('move'); return paintFocus();
    }
    if (dy) {
      const to = row + dy; if (to < 0 || to >= rows.length) return;
      const x = rect(rows[row][col]);                 // keep roughly the same column when changing rows
      let best = 0, bd = 1e9;
      rows[to].forEach((e, i) => { const d = Math.abs(rect(e) - x); if (d < bd) { bd = d; best = i; } });
      row = to; col = best; snd('move'); paintFocus();
    }
  }
  const rect = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };

  // ---------- pages ----------
  function show(p, opts = {}) {
    if (zone === 'page' && page) memory[page] = [row, col];
    page = p; root.dataset.page = p;
    $$('.page', root).forEach(s => s.classList.toggle('on', s.dataset.p === p));
    if (opts.fresh || !memory[p]) { row = p === 'apps' ? 1 : 0; col = 0; delete memory[p]; }
    else [row, col] = memory[p];
    BUILD[p]();
    setRows(rows, true);
    if (opts.rail) { zone = 'rail'; railF = rail.findIndex(r => r.dataset.go === p); }
    else zone = 'page';
    paintFocus();
  }
  const BUILD = {
    home() {
      const dock = A.dock().map(A.byId).filter(Boolean);
      $('.ribbon', root).innerHTML = dock.map(a => tileHTML(a)).join('') +
        `<button class="app" data-id="__apps" style="--a:#1a1a1a;--fg2:#FAFAF7"><span class="lg ic">${I('apps', '40%', 2.4)}</span><b>All apps</b></button>`;
      const rec = A.recent().slice(0, 5);
      $('.recent', root).style.visibility = rec.length ? 'visible' : 'hidden';
      $('.recent .cards', root).innerHTML = rec.map(r => cardHTML(r)).join('');
      setRows([$$('.recent .card', root), $$('.ribbon .app', root)], true);
      if (!memory.home) { row = rows.length - 1; col = 0; }
    },
    search() { buildKeys(); runSearch(); },
    apps() {
      const d = A.dock();
      $('.dockg', root).innerHTML = d.map(A.byId).filter(Boolean).map(a => tileHTML(a)).join('');
      $('.allg', root).innerHTML = A.ALL.map(a => tileHTML(a)).join('');
      $$('.allg .app', root).forEach(e => e.classList.toggle('pinned', d.includes(e.dataset.id)));
      $('.p-apps', root).classList.toggle('editing', editing);
      $('.p-apps .edit span', root).textContent = editing ? 'Done' : 'Edit home row';
      const all = $$('.allg .app', root);
      setRows([[$('.p-apps .edit', root)], ...byRows($$('.dockg .app', root)), ...byRows(all)], true);
    },
    livetv() {
      const ch = B.state.channels, st = B.state.streams;
      $('.fv', root).innerHTML = ch.map(c => `<button class="ch" data-n="${c.number}"><span class="n">${c.number}</span><b>${esc(c.name)}</b></button>`).join('');
      $('.str', root).innerHTML = st.map(s => `<button class="ch" data-s="${esc(s.id)}">${I('play')}<b>${esc(s.name)}</b><span class="st">Stream</span></button>`).join('');
      $('.strw', root).style.display = st.length ? '' : 'none';
      $$('.str .ch svg', root).forEach(s => s.classList.add('ic'));
      setRows([...byRows($$('.fv .ch', root)), ...byRows($$('.str .ch', root))], true);
    },
    inputs() {
      $('.src', root).innerHTML = B.state.sources.map(s => {
        const on = String(s.id) === String(B.state.source);
        return `<button class="ch${s.signal === false ? ' off' : ''}" data-src="${esc(s.id)}">${I(s.name === 'TV' ? 'video' : 'device')}
          ${on ? '<span class="now">On now</span>' : ''}<b>${esc(s.name === 'TV' ? 'Live TV' : s.name)}</b><span class="lab2">${esc(s.label || (s.signal === false ? 'No signal' : s.name === 'TV' ? 'Freeview' : 'Connected'))}</span></button>`;
      }).join('');
      $$('.src .ch svg', root).forEach(s => s.classList.add('ic'));
      setRows(byRows($$('.src .ch', root)), true);
    },
    settings() {
      const s = B.state, linked = s.online, many = (PMCSYS.profiles?.() || []).length > 1;
      $('.sets', root).innerHTML = `
        <button class="set" data-set="volume">${I(s.mute ? 'mute' : 'volume')}<span class="k">Volume</span><span class="v"><span class="slider" style="--v:${s.volume / 100}"><i></i></span><span class="num">${s.volume}</span></span></button>
        <button class="set" data-set="mute">${I('mute')}<span class="k">Mute</span><span class="v"><span class="toggle${s.mute ? ' on' : ''}"></span></span></button>
        ${many ? `<button class="set" data-set="profile">${I('user')}<span class="k">Switch profile</span><span class="v">${esc(PMCSYS.current()?.name || '')}</span></button>` : ''}
        <button class="set" data-set="bridge">${I('link')}<span class="k">TV link</span><span class="v"><span class="dot${linked && s.tv ? ' ok' : ''}"></span>${!B.address() ? 'Not set up' : `${linked ? (s.tv ? 'Linked' : 'Pi found, TV not answering') : 'Looking for the Pi'}<span>${esc(B.address().replace(/^ws:\/\//, '').replace(/:8765$/, ''))}</span>`}</span></button>
        <button class="set" data-set="power">${I('bolt')}<span class="k">Power</span><span class="v">Rest, restart, turn off</span></button>
        <button class="set" data-set="about">${I('info')}<span class="k">About</span><span class="v">PMC TV ${esc(window.PMC_VERSION || '')}</span></button>`;
      setRows($$('.sets .set', root).map(e => [e]), true);
    },
  };
  const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
  // rows as they actually wrap on screen, so up and down always land on the tile above or below
  function byRows(els) {
    const o = []; let top = null;
    els.forEach(e => { const t = Math.round(e.offsetTop); if (t !== top) { o.push([]); top = t; } o[o.length - 1].push(e); });
    return o;
  }

  function cardHTML(r) {
    if (r.kind === 'app') { const a = A.byId(r.id); if (!a) return '';
      return `<button class="card" data-kind="app" data-id="${a.id}" style="--a:${a.bg};--fg2:${a.fg};--sh:${vivid(a)}">${A.logo(a, '34%')}<b>${esc(a.name)}</b></button>`; }
    if (r.kind === 'input') return `<button class="card" data-kind="input" data-id="${esc(r.id)}" style="--a:#262626;--fg2:#FAFAF7;--sh:var(--g1)"><span class="lg ic">${I('device', '30%')}</span><b>${esc(r.name)}<small>${esc(r.sub || '')}</small></b></button>`;
    if (r.kind === 'channel') return `<button class="card" data-kind="channel" data-id="${esc(r.id)}" style="--a:#1A4934;--fg2:#FAFAF7;--sh:var(--g1)"><span class="lg"><span style="font-family:var(--d);font-size:6vh;line-height:1">${esc(r.id)}</span></span><b>${esc(r.name)}</b></button>`;
    if (r.kind === 'stream') return `<button class="card" data-kind="stream" data-id="${esc(r.id)}" style="--a:#1A4934;--fg2:#FAFAF7;--sh:var(--g1)"><span class="lg ic">${I('play', '30%')}</span><b>${esc(r.name)}</b></button>`;
    return '';
  }

  // what the hero says about the thing in focus
  let lastHero = '';
  function onFocus(el) {
    if (!el || page !== 'home' || !el.closest('.p-home')) return;
    const id = el.dataset.id, kind = el.dataset.kind || 'app';
    let kick = '', h = '', sub = '', tint = '#337957';
    const rec = A.recent();
    if (id === '__apps') { kick = 'Apps'; h = 'All apps'; sub = `${A.ALL.length} apps, and your home row`; }
    else if (id === 'livetv') { const last = rec.find(r => r.kind === 'channel'); kick = 'Live TV'; h = 'Freeview'; sub = last ? `Last on ${last.id} · ${last.name}` : 'Type a channel number at any time'; tint = '#337957'; }
    else if (id === 'inputs' || kind === 'input') {
      const s = B.state.sources.find(x => String(x.id) === String(kind === 'input' ? id : B.state.source)) || {};
      kick = kind === 'input' ? 'Input' : 'Switch input'; h = kind === 'input' ? (s.name === 'TV' ? 'Live TV' : s.name || 'Input') : 'Inputs';
      sub = kind === 'input' ? (s.label || 'Switch to this input') : `On now: ${s.name || '–'}${s.label ? ' · ' + s.label : ''}`; tint = '#5B7DB1';
    }
    else if (kind === 'channel') { kick = 'Channel ' + id; h = el.textContent.trim().replace(/^\d+/, '') || 'Live TV'; sub = 'Freeview'; }
    else if (kind === 'stream') { kick = 'Stream'; h = el.textContent.trim(); sub = 'Plays here, in PMC TV'; }
    else { const a = A.byId(id); if (!a) return; kick = 'App'; h = a.name; tint = vivid(a);
      const r = rec.find(x => x.kind === 'app' && x.id === id); sub = installed(a) ? ago(r && r.at) : 'Not installed on this TV yet'; }
    PMCSYS.tint(tint);
    const key = kick + h + sub; if (key === lastHero) return; lastHero = key;
    const hero = $('.hero', root);
    $('.kick', hero).textContent = kick; $('h2', hero).textContent = h; $('.sub', hero).textContent = sub;
    hero.classList.remove('swap'); void hero.offsetWidth; hero.classList.add('swap');
  }

  // ---------- doing things ----------
  async function openApp(a, el) {
    press(el);
    if (a.id === 'livetv') return setTimeout(() => show('livetv', { fresh: true }), 120);
    if (a.id === 'inputs') return setTimeout(() => show('inputs', { fresh: true }), 120);
    snd('select'); A.used({ kind: 'app', id: a.id, name: a.name });
    const how = await A.open(a);
    if (how === 'web' && !B.online) toast(`${a.name} opens on the TV when it's linked`);
    if (how !== 'web') { leaving = true; root.classList.add('leaving'); }
    rebuildSoon();
  }
  function switchInput(id, el) {
    press(el); snd('select');
    const s = B.state.sources.find(x => String(x.id) === String(id)); if (!s) return;
    B.setSource(id);
    if (s.name === 'TV') return tuneRecent();
    A.used({ kind: 'input', id: String(id), name: s.name, sub: s.label || '' });
    toast(`Switched to ${s.name}${s.label ? ' · ' + s.label : ''}`);
    rebuildSoon();
  }
  function tune(n, el) {
    press(el); snd('select');
    const c = B.state.channels.find(x => +x.number === +n);
    B.channel(n);
    A.used({ kind: 'channel', id: String(n), name: c ? c.name : 'Channel ' + n });
    showChin(String(n), c ? c.name : '');
    setTimeout(() => $('.chin', root).classList.remove('on'), 1800);
    rebuildSoon();
  }
  function tuneRecent() { const last = A.recent().find(r => r.kind === 'channel'); toast(last ? `Live TV · ${last.id} ${last.name}` : 'Live TV'); }
  let rebuildT = null; const rebuildSoon = () => { clearTimeout(rebuildT); rebuildT = setTimeout(() => { if (page === 'home') BUILD.home(), paintFocus(); }, 600); };

  // channel numbers typed with the remote: shown big, tuned after a moment or on OK
  let digits = '', digT = null;
  function showChin(d, name) { const c = $('.chin', root); c.innerHTML = `${esc(d)}${name ? `<small>${esc(name)}</small>` : ''}`; c.classList.add('on'); }
  function typeChannel(n) {
    digits = (digits + n).slice(-3); snd('digit');
    const c = B.state.channels.find(x => String(x.number) === digits);
    showChin(digits, c ? c.name : '');
    clearTimeout(digT); digT = setTimeout(commitChannel, 1700);
  }
  function commitChannel() { clearTimeout(digT); if (!digits) return; const n = +digits; digits = ''; tune(n); }

  // the in-app player for .m3u8 streams (hls.js, or the TV's own HLS support)
  const player = $('.player', root), video = $('video', player);
  let hls = null, playing = null, quietT = null;
  function play(s) {
    snd('select'); playing = s; A.used({ kind: 'stream', id: s.id, name: s.name });
    $('.tag', player).innerHTML = `${esc(s.name)}<small>Stream</small>`;
    player.classList.add('on'); player.classList.remove('quiet');
    clearTimeout(quietT); quietT = setTimeout(() => player.classList.add('quiet'), 3500);
    stopStream(true);
    if (video.canPlayType('application/vnd.apple.mpegurl')) video.src = s.url;
    else if (window.Hls && Hls.isSupported()) { hls = new Hls({ maxBufferLength: 20, backBufferLength: 10, enableWorker: true }); hls.loadSource(s.url); hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) { toast("This stream isn't working right now"); close(); } }); }
    else { toast("This TV can't play streams"); return close(); }
    video.play().catch(() => {});
    function close() { stopStream(); player.classList.remove('on'); playing = null; }
  }
  function stopStream(keepOpen) { if (hls) { hls.destroy(); hls = null; } video.removeAttribute('src'); video.load(); if (!keepOpen) { player.classList.remove('on'); playing = null; } }
  function nextStream(d) { const l = B.state.streams, i = l.findIndex(x => x.id === playing.id), n = l[i + d]; if (n) play(n); }

  // ---------- search ----------
  let query = '';
  const KB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890'.split('');
  function buildKeys() {
    const k = $('.p-search .keys', root);
    if (!k.children.length) {
      k.innerHTML = KB.map(c => `<button class="key" data-k="${c}">${c}</button>`).join('') +
        `<button class="key w3" data-k=" ">Space</button><button class="key w3" data-k="del">${I('back')}</button>`;
    }
    $('.p-search .q', root).innerHTML = query ? `${esc(query)}<i class="caret"></i>` : `<span class="ph">Type to search</span><i class="caret"></i>`;
  }
  function runSearch() {
    const q = query.trim().toLowerCase();
    let html = '';
    if (q) {
      const apps = A.ALL.filter(a => a.name.toLowerCase().includes(q));
      const chans = B.state.channels.filter(c => c.name.toLowerCase().includes(q) || String(c.number).startsWith(q));
      const srcs = B.state.sources.filter(s => (s.name + ' ' + (s.label || '')).toLowerCase().includes(q));
      html = apps.slice(0, 6).map(a => tileHTML(a)).join('') +
        chans.slice(0, 6).map(c => `<button class="ch" data-n="${c.number}"><span class="n">${c.number}</span><b>${esc(c.name)}</b></button>`).join('') +
        srcs.slice(0, 4).map(s => `<button class="ch" data-src="${esc(s.id)}"><span class="n" style="font-size:3vh">${esc(s.name)}</span><b>${esc(s.label || 'Input')}</b></button>`).join('');
    }
    $('.results', root).innerHTML = q ? (html ? `<div class="lab">Results</div><div class="grid">${html}</div>` : `<div class="none">Nothing called “${esc(query)}”</div>`) : '';
    const keys = $$('.p-search .key', root), res = $$('.results .grid > *', root);
    const kr = chunk(keys.slice(0, 36), 6); kr.push(keys.slice(36));
    // results sit to the right of the keyboard: each keyboard row continues into the results
    const resRows = byRows(res);
    setRows(kr.map((r, i) => r.concat(resRows[i] || [])), true);
  }
  function typeSearch(k, el) {
    press(el);
    if (k === 'del') { if (!query) return snd('back'); query = query.slice(0, -1); snd('digit'); }
    else { if (query.length >= 24) return; query += k; snd('digit'); }
    buildKeys(); runSearch();
  }

  // ---------- apps: home row editor ----------
  let editing = false, grabbing = null;
  function toggleEdit(el) { press(el); snd('select'); editing = !editing; grabbing = null; BUILD.apps(); paintFocus(); }
  function editTap(el) {
    const id = el.dataset.id, inDock = !!el.closest('.dockg');
    let d = A.dock();
    if (inDock) {   // pick up, move with left and right, put down
      if (grabbing) { grabbing = null; snd('select'); A.saveDock(d); BUILD.apps(); return paintFocus(); }
      grabbing = id; snd('select'); el.classList.add('grab'); return;
    }
    if (d.includes(id)) { if (d.length <= 1) return snd('wrong'); d = d.filter(x => x !== id); snd('back'); }
    else { if (d.length >= 12) { snd('wrong'); return toast('The home row holds 12 apps'); } d.push(id); snd('select'); }
    A.saveDock(d); press(el); BUILD.apps(); paintFocus();
  }
  function moveGrab(dx) {
    const d = A.dock(), i = d.indexOf(grabbing), j = i + dx;
    if (i < 0 || j < 0 || j >= d.length) return;
    [d[i], d[j]] = [d[j], d[i]]; A.saveDock(d); snd('move');
    BUILD.apps(); col = j; paintFocus();
    $$('.dockg .app', root)[j]?.classList.add('grab');
  }

  // ---------- settings ----------
  let ipOpen = false, ip = '';
  function settingTap(el) {
    const s = el.dataset.set; press(el);
    if (s === 'mute') { B.toggleMute(); snd('select'); BUILD.settings(); return paintFocus(); }
    if (s === 'profile') { snd('select'); return PMCSYS.go('login'); }
    if (s === 'power') return PMC.openPower();
    if (s === 'bridge') return openIp();
    if (s === 'volume') return;
    if (s === 'about') { snd('select'); toast(B.online ? 'Linked to the Pi bridge' : 'Running without the Pi bridge'); }
  }
  const IPK = ['1','2','3','4','5','6','7','8','9','.','0','del'];
  function openIp() {
    snd('select'); ipOpen = true; ip = B.address().replace(/^ws:\/\//, '').replace(/:8765$/, '');
    const pad = $('.ipad', root);
    $('.keys', pad).innerHTML = IPK.map(k => `<button class="key" data-k="${k}">${k === 'del' ? I('back') : k}</button>`).join('') + `<button class="key w3" data-k="ok">Save</button>`;
    paintIp(); pad.classList.add('on');
    const keys = $$('.ipad .key', root); memory.settings = [row, col];
    setRows([...chunk(keys.slice(0, 12), 3), [keys[12]]]); row = 4; col = 0; paintFocus();
  }
  const paintIp = () => { $('.ipad .q', root).innerHTML = (ip ? esc(ip) : '<span class="ph">Pi address</span>') + '<i class="caret"></i>'; };
  function ipKey(k, el) {
    press(el);
    if (k === 'del') { if (!ip) return closeIp(); ip = ip.slice(0, -1); snd('digit'); }
    else if (k === 'ok') { B.setAddress(ip); snd('select'); toast(ip ? 'Linking to ' + ip : 'TV link turned off'); return closeIp(); }
    else if (ip.length < 21) { ip += k; snd('digit'); }
    paintIp();
  }
  function closeIp() { ipOpen = false; $('.ipad', root).classList.remove('on'); BUILD.settings(); [row, col] = memory.settings || [0, 0]; setRows(rows, true); }

  // ---------- volume: our own display, for our slider and for the physical remote ----------
  const hud = $('.volhud', root); let hudT = null;
  function paintVolume(s) {
    $('.status .vol', root).innerHTML = `${I(s.mute ? 'mute' : 'volume')}<span>${s.mute ? 'Muted' : s.volume}</span>`;
    $('.num', hud).textContent = s.mute ? '–' : s.volume; hud.style.setProperty('--v', s.volume / 100);
    $('.ic', hud).innerHTML = I(s.mute ? 'mute' : 'volume'); hud.classList.toggle('mute', s.mute);
    if (page === 'settings' && !ipOpen) { const sl = $('.set[data-set="volume"]', root);
      if (sl) { $('.slider', sl).style.setProperty('--v', s.volume / 100); $('.num', sl).textContent = s.volume; }
      const t = $('.set[data-set="mute"] .toggle', root); if (t) t.classList.toggle('on', s.mute); }
  }
  function showHud() { if (page === 'settings' && current()?.dataset.set === 'volume') return; hud.classList.add('on'); clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove('on'), 2200); }
  B.on('volume', s => { paintVolume(s); if (s.fromRemote || volKeyed) showHud(); volKeyed = false; });
  let volKeyed = false;
  function volume(d) { volKeyed = true; B.setVolume(B.state.volume + d); snd('move'); showHud(); }

  B.on('sources', () => { if (page === 'inputs') { BUILD.inputs(); paintFocus(); } });
  B.on('source', () => { if (page === 'inputs') { BUILD.inputs(); paintFocus(); } });
  B.on('channels', () => { if (page === 'livetv') { BUILD.livetv(); paintFocus(); } });
  B.on('status', () => { if (page === 'settings' && !ipOpen) { BUILD.settings(); paintFocus(); } });

  // ---------- OK ----------
  function activate() {
    if (zone === 'rail') {
      const el = rail[railF], g = el.dataset.go; press(el);
      if (g === 'profile') { if ((PMCSYS.profiles?.() || []).length > 1) { snd('select'); return PMCSYS.go('login'); } return toast('Add more people in setup to switch profiles'); }
      if (g === 'coe') { snd('select'); return toast('Coe is coming to PMC TV soon'); }
      snd('select'); return show(g, { fresh: g !== page });
    }
    const el = current(); if (!el) return;
    if (ipOpen) return ipKey(el.dataset.k, el);
    if (page === 'search' && el.classList.contains('key')) return typeSearch(el.dataset.k, el);
    if (page === 'apps' && el.classList.contains('edit')) return toggleEdit(el);
    if (page === 'apps' && editing && el.classList.contains('app')) return editTap(el);
    if (page === 'settings') return settingTap(el);
    if (el.dataset.id === '__apps') { press(el); snd('select'); return show('apps', { fresh: true }); }
    if (el.dataset.n) return tune(el.dataset.n, el);
    if (el.dataset.s) { press(el); return play(B.state.streams.find(x => x.id === el.dataset.s)); }
    if (el.dataset.src) return switchInput(el.dataset.src, el);
    const kind = el.dataset.kind || 'app';
    if (kind === 'input') return switchInput(el.dataset.id, el);
    if (kind === 'channel') return tune(el.dataset.id, el);
    if (kind === 'stream') { const s = B.state.streams.find(x => x.id === el.dataset.id); if (s) { press(el); return play(s); } return; }
    const a = A.byId(el.dataset.id); if (a) openApp(a, el);
  }

  // ---------- keys (system.js passes them here while home is showing) ----------
  const BACK = ['Escape', 'Backspace', 'BrowserBack', 'GoBack'];
  function key(e, k, num) {
    if (playing) {                                     // watching a stream
      if (BACK.includes(k) || k === 'Stop') { snd('back'); stopStream(); return; }
      if (k === 'ArrowUp' || k === 'ChannelUp') return nextStream(-1);
      if (k === 'ArrowDown' || k === 'ChannelDown') return nextStream(1);
      player.classList.remove('quiet'); clearTimeout(quietT); quietT = setTimeout(() => player.classList.add('quiet'), 3000);
      return;
    }
    if (k === 'AudioVolumeUp' || k === 'VolumeUp' || k === '+' || k === '=') return volume(2);
    if (k === 'AudioVolumeDown' || k === 'VolumeDown' || k === '-') return volume(-2);
    if (k === 'AudioVolumeMute' || k === 'VolumeMute' || k === 'm' || k === 'M') { volKeyed = true; B.toggleMute(); return showHud(); }
    if (k === 'ChannelUp' || k === 'ChannelDown') { B.key(k === 'ChannelUp' ? 'KEY_CHANNELUP' : 'KEY_CHANNELDOWN'); return; }
    if (k === 'TV' || k === 'Live' || k === 'l' || k === 'L') { if (page !== 'search') return show('livetv', { fresh: true }); }
    if (k === 'TVInput' || k === 'i' || k === 'I') { if (page !== 'search') return show('inputs', { fresh: true }); }

    if (ipOpen) {
      if (num || k === '.') return ipKey(num || '.', $(`.ipad .key[data-k="${num || '.'}"]`, root));
      if (BACK.includes(k)) { snd('back'); return closeIp(); }
    }
    if (page === 'search' && !ipOpen) {
      if (/^[a-zA-Z0-9 ]$/.test(e.key) && e.key.length === 1) return typeSearch(e.key.toUpperCase(), $(`.p-search .key[data-k="${e.key.toUpperCase()}"]`, root));
      if (k === 'Backspace' && query) return typeSearch('del');
    } else if (num != null && !ipOpen) return typeChannel(num);   // channel numbers work everywhere else on home
    if (digits && k === 'Enter') return commitChannel();

    if (page === 'settings' && !ipOpen && zone === 'page' && current()?.dataset.set === 'volume' && (k === 'ArrowLeft' || k === 'ArrowRight')) {
      B.setVolume(B.state.volume + (k === 'ArrowRight' ? 2 : -2)); return snd('move');
    }
    if (k === 'ArrowLeft') return move(-1, 0);
    if (k === 'ArrowRight') return move(1, 0);
    if (k === 'ArrowUp') return move(0, -1);
    if (k === 'ArrowDown') return move(0, 1);
    if (k === 'Enter' || k === ' ') return activate();
    if (BACK.includes(k)) {                            // back never leaves PMC TV: it walks back to the home row
      if (grabbing) { grabbing = null; BUILD.apps(); return paintFocus(); }
      if (zone === 'rail') { zone = 'page'; snd('back'); return paintFocus(); }
      if (page !== 'home') { snd('back'); return show('home'); }
      const rib = rows.length - 1;
      if (row !== rib || col !== 0) { snd('back'); row = rib; col = 0; return paintFocus(); }
      return;                                          // already home: nothing to go back to
    }
  }

  // pointer and touch
  root.addEventListener('mouseover', e => {
    const el = e.target.closest('button'); if (!el || el.classList.contains('f')) return;
    const ri = rail.indexOf(el);
    if (ri >= 0) { zone = 'rail'; railF = ri; return paintFocus(); }
    rows.forEach((r, i) => { const c = r.indexOf(el); if (c >= 0) { zone = 'page'; row = i; col = c; paintFocus(); } });
  });
  root.addEventListener('click', e => { if (e.target.closest('button')) activate(); });

  // ---------- coming and going ----------
  let leaving = false, frameN = 0;
  function enter() {
    // demo only (no Pi set): something in Recent so the screen shows what it does
    if (!B.address() && !A.recent().length)
      [['app', 'youtube', 'YouTube'], ['input', '1', 'HDMI 1', 'PlayStation 5'], ['channel', '1', 'BBC One'], ['app', 'iplayer', 'BBC iPlayer'], ['app', 'spotify', 'Spotify']]
        .reverse().forEach(([kind, id, name, sub]) => A.used({ kind, id, name, sub }));
    leaving = false; root.classList.remove('leaving');
    const p = PMCSYS.current(); if (p) PMCSYS.paint($('.rail .pfp', root), p);
    paintVolume(B.state); show(page || 'home');
    B.ready('home');
  }
  // the waves behind the hero: drawn at 30 frames a second, and only while the home page is showing
  function frame(t, amb) {
    if (page !== 'home' || playing) return false;
    if ((frameN++ & 1) && t > .7) return true;
    return 'draw';
  }
  function tick() { const d = new Date(); $('.status .clock', root).textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
  setInterval(tick, 1000); tick();

  return { key, enter, frame, show, toast, get page() { return page; }, get playing() { return !!playing; }, volume };
})();
