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

    <section class="page p-home" data-p="home"><div class="hd"><div class="hn"></div><div class="hs"></div></div><div class="tw"><div class="tiles"></div></div><div class="hint hh"><span><b>OK</b>Open</span><span><b>I</b>Options</span><span><b>Back</b>Menu</span></div></section>
    <section class="page p-livetv" data-p="livetv">
      <h1>Live TV</h1>
      <div class="tabs"></div>
      <div class="guide"><div class="chs"><div class="list"></div></div><div class="info"></div></div>
      <div class="empty"></div>
      <div class="hint"></div>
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
    <div class="osk"><div class="ofield"></div><div class="okeys"></div></div>
    <div class="nd"><div class="ndc"><b class="ndt"></b><p class="nds"></p><div class="ndb"></div></div></div>
    <button class="qhot" aria-label="Quick settings"></button><div class="qb"></div>`;

  const menu = $$('.menu .mi', root);
  let page = null, zone = 'menu', menuF = 1, rows = [], row = 0, col = 0, memory = {};

  // ================================================================ looks: themes, per person
  const THEMES = { Green: '#337957', Gold: '#B49A57', Red: '#B4503F', Blue: '#3F6FB4', Purple: '#6B4FB4', Grey: '#7A7A7A' };
  const BGS = ['Moving waves', 'Still waves', 'Plain'];
  const SOUNDS = { Off: 0, Low: .45, Medium: 1, High: 1.6 };
  const SAVER = [5, 10, 15, 30, 0], OFF = [15, 30, 60, 0];
  const lkey = () => 'pmc-tv-look-' + (PMCSYS.current()?.id || 'all');
  function look() { let l = {}; try { l = JSON.parse(localStorage.getItem(lkey())) || {}; } catch (e) {} return { theme: 'Green', bg: 'Moving waves', sounds: 'Medium', saver: 10, off: 15, size: 'Normal', safe: 'Normal', motion: 'Full', clock: '24 hour', names: 'When selected', hints: 'On', inputs: 'On', cols: '8', start: 'Home', ltab: 'Channels', ...l }; }
  function setLook(k, v) { const l = look(); l[k] = v; try { localStorage.setItem(lkey(), JSON.stringify(l)); } catch (e) {} applyLook(); }
  function applyLook() {
    const l = look(), c = THEMES[l.theme] || THEMES.Green;
    document.documentElement.style.setProperty('--acc', c);
    root.dataset.bg = l.bg === 'Plain' ? 'plain' : 'waves';
    PMCSYS.tint(c);
    PMCSound.setLevel(B.state.mute ? 0 : SOUNDS[l.sounds] ?? 1);
    PMCSYS.setPower({ saver: l.saver, off: l.off });
    const de = document.documentElement.style, SZ = { Compact: .74, Normal: .82, Large: .92 }, SF = { Small: [1.4, 1.8], Normal: [2.4, 3.2], Large: [3.6, 4.8] };
    de.setProperty('--v', (SZ[l.size] || .82) + 'vh');
    const sf = SF[l.safe] || SF.Normal; de.setProperty('--sx', sf[0] + 'vw'); de.setProperty('--sy', sf[1] + 'vh');
    de.setProperty('--cols', l.cols || '8');
    root.dataset.motion = l.motion === 'Reduced' ? 'reduced' : 'full'; root.dataset.names = l.names === 'Always' ? 'always' : 'focus'; root.dataset.hints = l.hints === 'Off' ? 'off' : 'on';
    tick();
  }
  const moving = () => look().bg === 'Moving waves';
  const plain = () => look().bg === 'Plain';

  // ================================================================ focus
  function setRows(r) { rows = r.filter(x => x && x.length); row = Math.max(0, Math.min(row, rows.length - 1)); col = Math.max(0, Math.min(col, (rows[row] || []).length - 1)); }
  const current = () => zone === 'menu' ? menu[menuF] : rows[row]?.[col];
  function paint() {
    $$('.f', root).forEach(e => { if (!e.closest('.osk') && !e.closest('.browser') && !e.closest('.qb')) e.classList.remove('f'); });
    menu.forEach(m => m.classList.toggle('on', m.dataset.go === page));
    root.classList.toggle('inmenu', zone === 'menu');
    const el = current(); if (el) el.classList.add('f');
    if (zone === 'page') follow(el);
    $$('.tiles, .list, .abody, .opts, .cats', root).forEach(paintMore);
    if (page === 'livetv') guideInfo();
    if (page === 'home') paintHd(el);
  }
  // the heading over the tiles says what you are on, like Roku and Google TV do
  const hn = $('.hd .hn', root), hs = $('.hd .hs', root);
  function paintHd(el) {
    let n, t;
    if (page === 'home') { n = 'Home'; t = zone === 'page' && el && el.dataset.name ? el.dataset.name + (el.dataset.sub ? ' · ' + el.dataset.sub : '') : new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); }
    else if (zone === 'page' && el && el.dataset.name) { n = el.dataset.name; t = el.dataset.sub || ''; }
    else { const who = PMCSYS.current() && PMCSYS.current().name; n = who ? `Hello, ${who}` : 'Home'; t = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); }
    if (hn.textContent !== n) hn.textContent = n; if (hs.textContent !== t) hs.textContent = t;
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
    const strip = el.closest('.tiles, .list, .abody, .opts, .cats');
    if (!strip) return;
    const view = strip.parentElement.clientHeight, top = el.offsetTop, h = el.offsetHeight;
    let y = strip._y || 0;
    if (top - y + h > view * .9) y = top + h - view * .9;
    if (top - y < view * .06) y = Math.max(0, top - view * .06);
    strip._y = y; strip.style.transform = `translateY(${-y}px)`; paintMore(strip);
  }
  function paintMore(strip) {
    const p = strip.parentElement; if (!p) return;
    if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
    const y = strip._y || 0;
    p.classList.toggle('mu', y > 2); p.classList.toggle('md', y + p.clientHeight < strip.offsetHeight - 4);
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
      const live = dock.find(a => a.id === 'livetv'), rest = dock.filter(a => a.id !== 'livetv');
      const inputs = B.state.tv && look().inputs !== 'Off' ? B.state.sources.filter(s => s.name !== 'TV').map(devOf).filter(s => !s.hidden) : [];
      const inTile = s => `<button class="tile inp${String(s.id) === String(B.state.source) ? ' now' : ''}" data-src="${esc(s.id)}" data-name="${esc(s.name)}" data-sub="${esc(s.label || (s.signal === false ? 'No signal' : 'Switch to this input'))}">
            <span class="face"><span class="lg ic">${I(s.icon || 'device', '34%', 2.2)}</span><span class="in">${esc(s.name)}${s.label ? `<small>${esc(s.label)}</small>` : ''}</span></span></button>`;
      const liveT = live ? tile(live).replace('class="tile', 'class="tile live') : '';
      $('.tiles', root).innerHTML = `<div class="sec">Watch</div><div class="grid strip">${liveT}${inputs.map(inTile).join('')}</div>
        <div class="sec">Apps</div><div class="grid aps">${rest.map(tile).join('')}<button class="tile add" data-go="apps" data-name="Add apps" data-sub="Choose what is on your home"><span class="face"><span class="lg ic">${I('plus', '30%', 2.4)}</span></span></button></div>`;
      const g = c => byRows($$(`.tiles .${c} .tile`, root));
      setRows([...g('strip'), ...g('aps')]);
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
    const sub = a.id === 'livetv' ? (B.state.tv ? 'Channels, guide and favourites' : 'Needs your TV linked') : a.id === 'browser' ? 'Search and read the web' : 'Opens on your TV';
    return `<button class="tile${word}" data-id="${a.id}" data-name="${esc(a.name)}" data-sub="${esc(sub)}" style="--a:${a.bg};--fg2:${a.fg}"><span class="face">${A.logo(a, '52%')}<span class="pin">${I('check')}</span></span><span class="nm">${esc(a.name)}</span></button>`;
  }

  // ================================================================ Live TV: the guide
  let ltab = ({ Channels: 'now', Guide: 'guide', Favourites: 'fav' })[look().ltab] || 'now', keepTab = false;
  const TABS = [['now', 'Channels'], ['guide', 'Guide'], ['fav', 'Favourites']];
  const favKey = () => 'pmc-tv-fav-' + (PMCSYS.current() ? PMCSYS.current().id : 'all');
  const favs = () => { try { return new Set(JSON.parse(localStorage.getItem(favKey())) || []); } catch (e) { return new Set(); } };
  function toggleFav(n) {
    const f = favs(), k = String(n); const had = f.has(k); had ? f.delete(k) : f.add(k);
    try { localStorage.setItem(favKey(), JSON.stringify([...f])); } catch (e) {}
    snd('select'); toast(had ? 'Taken off your favourites' : 'Added to your favourites'); infoKey = ''; refresh();
  }
  function buildGuide() {
    const ch = B.state.channels, st = B.state.streams, ok = B.state.tv, fv = favs();
    const tabsEl = $('.p-livetv .tabs', root), guide = $('.p-livetv .guide', root), empty = $('.p-livetv .empty', root), hint = $('.p-livetv .hint', root);
    if (!ok || !ch.length) {
      tabsEl.style.display = hint.style.display = guide.style.display = 'none';
      empty.textContent = ok ? 'Getting the channels' : 'Live TV needs your TV linked. See Settings › TV link.';
      return setRows([]);
    }
    tabsEl.style.display = hint.style.display = '';
    tabsEl.innerHTML = TABS.map(([k, n]) => `<button class="tab${k === ltab ? ' sel' : ''}" data-t="${k}">${n}</button>`).join('');
    const list = ltab === 'fav' ? ch.filter(c => fv.has(String(c.number))) : ch, now = Date.now() / 1000;
    guide.classList.toggle('wide', ltab === 'guide');
    const star = c => `<span class="star" data-f="${c.number}">${I('star')}</span>`;
    const span = n => n ? `${hm(n.start)} – ${hm(n.end)}` : '';
    $('.list', guide).innerHTML = (ltab === 'guide'
      ? list.map(c => `<button class="chrow gd${fv.has(String(c.number)) ? ' fav' : ''}" data-n="${c.number}"><span class="num">${c.number}</span><span class="nm">${esc(c.name)}</span>
          <span class="gn">${c.now ? esc(c.now.title) : ''}<small>${span(c.now)}</small></span><span class="gn">${c.next ? esc(c.next.title) : ''}<small>${span(c.next)}</small></span>${star(c)}</button>`)
      : list.map(c => {
          const n = c.now, p = n ? Math.max(0, Math.min(1, (now - n.start) / (n.end - n.start))) : 0;
          return `<button class="chrow${fv.has(String(c.number)) ? ' fav' : ''}" data-n="${c.number}"><span class="num">${c.number}</span><span class="nm">${esc(c.name)}</span>
            <span class="pg">${n ? esc(n.title) : ''}</span>${star(c)}${n ? `<i class="pr" style="--p:${p}"></i>` : ''}</button>`;
        })).join('') +
      (ltab === 'now' ? st.map(s => `<button class="chrow" data-s="${esc(s.id)}"><span class="num">${I('play', '2.6vh')}</span><span class="nm">${esc(s.name)}</span><span class="pg">Stream</span></button>`).join('') : '');
    const none = ltab === 'fav' && !list.length;
    guide.style.display = none ? 'none' : '';
    empty.textContent = none ? 'No favourites yet. Press the yellow button on a channel, or tap its star.' : '';
    hint.innerHTML = '<span><b>OK</b>Watch</span><span><b>Yellow</b>Favourite</span><span><b>Back</b>Menu</span>';
    setRows([$$('.tab', tabsEl), ...$$('.chrow', guide).map(e => [e])]);
    if (keepTab) { keepTab = false; row = 0; col = Math.max(0, TABS.findIndex(t => t[0] === ltab)); }
    else if (row === 0 && rows.length > 1) { row = 1; col = 0; }
  }
  let infoKey = '';
  function guideInfo() {
    const el = rows[row]?.[0]; const box = $('.p-livetv .info', root); if (!el || !box || !el.classList.contains('chrow') || ltab === 'guide') return;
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
    if (!B.state.tv && a.web) { snd('select'); A.used({ kind: 'app', id: a.id, name: a.name }); return browser.open(a.web); }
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
        chans.slice(0, 6).map(c => `<button class="tile chn" data-n="${c.number}"><span class="face"><span class="cnum">${c.number}</span><span class="in">${esc(c.name)}<small>${c.now ? esc(c.now.title) : ''}</small></span></span></button>`).join('') +
        srcs.slice(0, 4).map(s => `<button class="tile inp" data-src="${esc(s.id)}"><span class="face"><span class="lg ic">${I('device', '34%', 2.2)}</span><span class="in">${esc(s.name)}<small>${esc(s.label || '')}</small></span></span></button>`).join('') +
        `<button class="tile web" data-web="${esc(query.trim())}"><span class="face"><span class="lg ic">${I('globe', '34%', 2.2)}</span><span class="in">On the web</span></span></button>`;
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
  const SLEEPS = [0, 15, 30, 60, 90], sleepName = m => m ? m + ' min' : 'Off';
  let sleepMin = 0, sleepT = null;
  function setSleep(m) { sleepMin = m; clearTimeout(sleepT); if (m) sleepT = setTimeout(() => { sleepMin = 0; PMCSYS.rest(); }, m * 60000); }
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
    c.push({ name: 'Display', icon: 'image', rows: [
      { k: 'Size of everything', choice: ['Compact', 'Normal', 'Large'], value: l.size, set: v => setLook('size', v) },
      { k: 'Screen edge space', choice: ['Small', 'Normal', 'Large'], value: l.safe, set: v => setLook('safe', v) },
      { k: 'Movement', choice: ['Full', 'Reduced'], value: l.motion, set: v => setLook('motion', v) },
      { k: 'Clock', choice: ['24 hour', '12 hour'], value: l.clock, set: v => setLook('clock', v) },
    ] });
    c.push({ name: 'Home', icon: 'home', rows: [
      { k: 'Start on', choice: ['Home', 'Live TV'], value: l.start, set: v => setLook('start', v) },
      { k: 'Show inputs', choice: ['On', 'Off'], value: l.inputs, set: v => setLook('inputs', v) },
      { k: 'Apps in a row', choice: ['5', '6', '7', '8'], value: l.cols, set: v => setLook('cols', v) },
      { k: 'App names', choice: ['When selected', 'Always'], value: l.names, set: v => setLook('names', v) },
      { k: 'Button hints', choice: ['On', 'Off'], value: l.hints, set: v => setLook('hints', v) },
      { k: 'Edit home', act: () => { editing = true; show('apps', { fresh: true }); } },
    ] });
    c.push({ name: 'Live TV', icon: 'video', rows: [
      { k: 'Opens on', choice: ['Channels', 'Guide', 'Favourites'], value: l.ltab, set: v => { setLook('ltab', v); ltab = ({ Channels: 'now', Guide: 'guide', Favourites: 'fav' })[v]; } },
    ] });
    c.push({ name: 'Screensaver', icon: 'moon', rows: [
      { k: 'Starts after', choice: SAVER.map(m => m ? m + ' min' : 'Never'), value: l.saver ? l.saver + ' min' : 'Never', set: v => setLook('saver', parseInt(v) || 0) },
      { k: 'Then the TV turns off', choice: OFF.map(m => m ? 'After ' + m + ' min' : 'Never'), value: l.off ? 'After ' + l.off + ' min' : 'Never', set: v => setLook('off', parseInt(v.replace(/\D/g, '')) || 0) },
    ] });
    c.push({ name: 'People', icon: 'users', rows: [
      ...(many ? [{ k: 'Switch person', act: () => PMCSYS.go('login') }] : []),
      ...(PMCSYS.profiles() || []).map(p => ({ k: p.name, info: p.hasPin ? 'PIN on · Manage' : 'Manage', act: () => managePerson(p) })),
      { k: 'Add a person', act: () => PMCSYS.addPerson() },
    ] });
    const ins = s.tv ? s.sources.filter(x => x.name !== 'TV').map(devOf) : [];
    if (ins.length) c.push({ name: 'Inputs', icon: 'device', rows: ins.map(x => ({ k: x.name, info: (x.hidden ? 'Hidden · ' : '') + (x.label || 'Manage'), act: () => manageInput(x) })) });
    c.push({ name: 'TV menus', icon: 'gear', rows: [
      { k: 'Open the TV’s own menu', info: 'Picture, sound, network', act: () => { if (!B.key('KEY_MENU')) toast('Your TV isn’t linked yet.'); } },
      { k: 'Go to the TV’s own home', info: 'VIDAA', act: () => { if (!B.key('KEY_HOME')) toast('Your TV isn’t linked yet.'); } },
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
    c.push({ name: 'Phone remote', icon: 'mobile', rows: [
      { k: 'Open this on your phone', info: location.host ? location.host + '/remote/' : 'Needs the Pi' },
      { k: 'Controls', info: 'Volume, inputs, apps, typing' },
    ] });
    c.push({ name: 'Power', icon: 'bolt', rows: [
      { k: 'Sleep timer', choice: SLEEPS.map(sleepName), value: sleepName(sleepMin), set: v => setSleep(parseInt(v) || 0) },
      { k: 'Rest, restart or turn off', act: () => PMC.openPower() },
    ] });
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
      if (r.slider) v = r.value == null ? '<span class="dim">Not linked</span>' : `<span class="slider" style="--s:${r.value / 100}"><i></i></span><span class="n">${r.value}</span>`;
      else if (r.toggle) v = `<span class="toggle${r.value ? ' on' : ''}"></span>`;
      else if (r.choice) v = `<span class="chv"><i class="arr l${r.choice.indexOf(r.value) <= 0 ? ' dis' : ''}" data-d="-1"></i><span class="cv">${r.swatch ? `<i class="sw" style="background:${THEMES[r.value]}"></i>` : ''}${esc(r.value)}</span><i class="arr r${r.choice.indexOf(r.value) >= r.choice.length - 1 ? ' dis' : ''}" data-d="1"></i></span>`;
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
    let o = null, val = '', kb = null, physical = false, type = 'text';   // physical: typing on a real keyboard, so Enter means done
    const paintF = typed => { field.innerHTML = `${o.title ? `<span class="ot">${esc(o.title)}</span>` : ''}<span class="ov">${esc(val)}<i class="caret"></i></span>`; if (typed !== false && o.change) o.change(val); };
    function open(opts) {
      o = opts; val = opts.value || ''; physical = false; type = opts.keys === 'ip' ? 'ip' : opts.keys === 'web' ? 'web' : 'text';
      kb = PMCKB.make({ type, getValue: () => val, doneLabel: opts.okLabel || 'Done',
        onType: ch => { if (val.length + ch.length > (o.max || 120)) return snd('wrong'); if (type === 'ip' && !/^[0-9.]$/.test(ch)) return; val += ch; paintF(); },
        onDel: () => { val = val.slice(0, -1); paintF(); }, onDone: finish });
      keysEl.innerHTML = ''; keysEl.append(kb.el); kb.focusFirst(); kb.setActive(true);
      el.dataset.at = opts.at || 'mid'; el.dataset.kb = type; el.classList.add('on'); paintF(false);
    }
    const close = () => { el.classList.remove('on'); o = null; kb = null; keysEl.innerHTML = ''; };
    function finish() { const v = val.trim(), d = o && o.done; close(); d && d(v); }
    function key(e, k) {
      if (!o) return false;
      if (k.startsWith('Arrow')) physical = false;
      if (k === 'Enter' && physical) { snd('select'); finish(); return true; }
      if (k === 'Backspace' && physical && val) { val = val.slice(0, -1); snd('digit'); paintF(); return true; }
      if (kb && kb.key(e, k)) return true;
      if (BACKS.includes(k)) { snd('back'); const cl = o.cancel; close(); cl && cl(); return true; }
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        physical = true; if (type === 'ip' && !/[0-9.]/.test(e.key)) return true;
        if (val.length < (o.max || 120)) { val += type === 'web' ? e.key.toLowerCase() : e.key; snd('digit'); paintF(); }
        return true;
      }
      return true;
    }
    function setValue(v, submit) { if (!o) return; val = String(v).slice(0, o.max || 120); paintF(); if (submit) finish(); }
    return { open, close, key, setValue, get on() { return !!o; } };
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

  // ================================================================ quick settings: one press, over anything inside PMC TV
  const qb = (() => {
    const el = $('.qb', root), hot = $('.qhot', root);
    let on = false, grid = [], r = 0, c = 0, idle = null, dwell = null;
    const clamp01 = v => Math.max(0, Math.min(1, v));
    function html() {
      const st = B.state, srcs = st.tv ? st.sources : [], v = st.volume;
      const d = new Date(), clock = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      return `<div class="qh">Quick settings<small>${clock}</small></div>
        <div><div class="ql">Volume</div><div class="qr vol">
          <button class="qbt" data-q="vd">${I('minus')}</button><div class="qs" data-q="vs" style="--s:${(v || 0) / 100}"><i></i></div><span class="qn">${st.mute ? '–' : (v ?? '–')}</span>
          <button class="qbt${st.mute ? ' now' : ''}" data-q="mute">${I(st.mute ? 'mute' : 'volume')}</button><button class="qbt" data-q="vu">${I('plus')}</button></div></div>
        ${srcs.length ? `<div><div class="ql">Inputs</div><div class="qr">${srcs.map(x => `<button class="qbt${String(x.id) === String(st.source) ? ' now' : ''}" data-q="src" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div></div>` : ''}
        <div><div class="ql">Power</div><div class="qr"><button class="qbt" data-q="sleep">${I('timer')}Sleep ${esc(sleepName(sleepMin))}</button><button class="qbt" data-q="rest">${I('moon')}Rest</button><button class="qbt" data-q="power">${I('bolt')}Off or restart</button></div></div>
        ${st.tv ? '' : '<div class="qno">Your TV isn’t linked, so volume and inputs are off.</div>'}`;
    }
    function paintQ() { $$('.f', el).forEach(x => x.classList.remove('f')); const x = grid[r] && grid[r][c]; if (x) x.classList.add('f'); }
    function build() { el.innerHTML = html(); grid = $$('.qr', el).map(rw => $$('.qbt, .qs', rw)); r = Math.min(r, grid.length - 1); c = Math.min(c, grid[r].length - 1); paintQ(); }
    function open() {
      if (on) return; on = true; root.classList.add('qopen'); r = 0; c = 1; build(); el.classList.add('on'); snd('select'); poke();
    }
    function close() { if (!on) return; on = false; root.classList.remove('qopen'); el.classList.remove('on'); clearTimeout(idle); }
    function poke() { clearTimeout(idle); idle = setTimeout(close, 12000); }
    function setVol(fr) { if (!B.setVolume(Math.round(clamp01(fr) * 100))) toast('Your TV isn’t linked yet.'); else snd('move'); }
    function act(b) {
      if (!b) return; press(b); poke();
      const q = b.dataset.q;
      if (q === 'vd') return volume(-2);
      if (q === 'vu') return volume(2);
      if (q === 'mute') { volKeyed = true; if (!B.toggleMute()) { volKeyed = false; toast('Your TV isn’t linked yet.'); } else snd('select'); return; }
      if (q === 'src') { close(); return switchInput(b.dataset.id, b); }
      if (q === 'sleep') { const i = (SLEEPS.indexOf(sleepMin) + 1) % SLEEPS.length; setSleep(SLEEPS[i]); snd('select'); return build(); }
      if (q === 'rest') { close(); snd('select'); return PMCSYS.rest(); }
      if (q === 'power') { close(); return PMC.openPower(); }
    }
    function key(e, k) {
      poke();
      if (BACKS.includes(k) || k === 'Info' || k === 'ContextMenu' || k === 'Menu' || k === 'i' || k === 'I') { snd('back'); close(); return true; }
      const cur = grid[r] && grid[r][c];
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const d = k === 'ArrowRight' ? 1 : -1;
        if (cur && cur.dataset.q === 'vs') { volume(d * 2); return true; }
        const to = c + d; if (to >= 0 && to < grid[r].length) { c = to; snd('move'); paintQ(); } return true;
      }
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const to = r + (k === 'ArrowUp' ? -1 : 1); if (to < 0 || to >= grid.length) return true;
        const x = cur.getBoundingClientRect(), cx = x.left + x.width / 2; let best = 0, bd = 1e9;
        grid[to].forEach((e2, i) => { const q = e2.getBoundingClientRect(), dd = Math.abs(q.left + q.width / 2 - cx); if (dd < bd) { bd = dd; best = i; } });
        r = to; c = best; snd('move'); paintQ(); return true;
      }
      if (k === 'Enter' || k === ' ') { if (cur && cur.dataset.q === 'vs') { volKeyed = true; B.toggleMute(); return true; } act(cur); return true; }
      return true;
    }
    el.addEventListener('mouseover', e => { const b = e.target.closest('.qbt, .qs'); if (!b || !on) return; grid.forEach((rw, i) => { const j = rw.indexOf(b); if (j >= 0 && (i !== r || j !== c)) { r = i; c = j; paintQ(); } }); });
    el.addEventListener('click', e => {
      const b = e.target.closest('.qbt, .qs'); if (!b) return;
      if (b.dataset.q === 'vs') { const q = b.getBoundingClientRect(); return setVol((e.clientX - q.left) / q.width); }
      act(b);
    });
    // the bottom-right corner: a pointer remote moves there, or the key on the remote
    hot.addEventListener('mouseenter', () => { clearTimeout(dwell); dwell = setTimeout(open, 350); });
    hot.addEventListener('mouseleave', () => clearTimeout(dwell));
    hot.addEventListener('click', e => { e.stopPropagation(); clearTimeout(dwell); open(); });
    B.on('volume', () => { if (on) { const rr = r, cc = c; build(); r = rr; c = cc; paintQ(); } });
    B.on('source', () => { if (on) build(); });
    return { open, close, key, get on() { return on; } };
  })();

  // ================================================================ volume: our own display, for the slider and the physical remote
  const hud = $('.volhud', root); let hudT = null, volKeyed = false;
  function paintVolume(s) {
    const v = s.volume;
    $('.top .vol', root).innerHTML = s.tv && v != null ? `${I(s.mute ? 'mute' : 'volume')}<span>${s.mute ? 'Muted' : v}</span>` : '';
    $('.num', hud).textContent = s.mute ? '–' : (v ?? '–'); hud.style.setProperty('--s', (v || 0) / 100);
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


  // ================================================================ something new found: ask to set it up
  const DEVKEY = 'pmc-tv-devices', SEENKEY = 'pmc-tv-seen';
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const devOf = s => { const d = jget(DEVKEY, {})[s.id]; return d ? Object.assign({}, s, d.name ? { name: d.name, label: d.name === s.name ? s.label : '' } : {}, d.icon ? { icon: d.icon } : {}, { hidden: !!d.hidden }) : s; };
  const setDev = (id, patch) => { const d = jget(DEVKEY, {}); d[id] = Object.assign(d[id] || {}, patch); jset(DEVKEY, d); };
  const nd = (() => {
    const el = $('.nd', root), tEl = $('.ndt', el), sEl = $('.nds', el), bEl = $('.ndb', el);
    let on = false, btns = [], fi = 0, queue = [], cur = null;
    const seen = () => jget(SEENKEY, { s: [], a: [] });
    const mark = (k, v) => { const o = seen(); if (!o[k].includes(v)) o[k].push(v); jset(SEENKEY, o); };
    function show(title, sub, list) {
      tEl.textContent = title; sEl.textContent = sub; fi = 0;
      btns = list; bEl.innerHTML = list.map((b, i) => `<button class="btn${b.main ? ' fill' : ''}" data-i="${i}">${b.icon ? I(b.icon) : ''}<span>${esc(b.t)}</span></button>`).join('');
      on = true; el.classList.add('on'); paintNd();
    }
    const paintNd = () => $$('.btn', bEl).forEach((b, i) => b.classList.toggle('f', i === fi));
    function hide() { on = false; el.classList.remove('on'); cur = null; setTimeout(next, 400); }
    function next() {
      if (on || osk.on || page == null || playing || browser.on || coe.open || !B.state.tv) return;
      cur = queue.shift(); if (!cur) return;
      if (cur.k === 's') {
        const s = cur.item;
        show('New device found', `${s.name}${s.label ? ' · ' + s.label : ''} has something connected. Set it up?`,
          [{ t: 'Set up', main: 1, run: () => nameDevice(s) }, { t: 'Not now', run: () => { mark('s', cur.key); hide(); } }]);
      } else {
        const a = cur.item;
        show(a.name + ' is on your TV', 'Add it to your home screen?',
          [{ t: 'Add', main: 1, run: () => { A.saveDock([...A.dock(), a.id]); mark('a', a.id); hide(); toast(a.name + ' added'); if (page === 'home') refresh(); } }, { t: 'Not now', run: () => { mark('a', a.id); hide(); } }]);
      }
    }
    function nameDevice(s) {
      on = false; el.classList.remove('on'); const key = cur.key;
      osk.open({ keys: 'text', at: 'mid', title: 'Name this device', value: s.label || s.name, okLabel: 'Next', max: 24,
        done: v => iconStep(s, v || s.name, key), cancel: () => { mark('s', key); cur = null; setTimeout(next, 300); } });
    }
    function iconStep(s, name, key) {
      const pick = icon => { const d = jget(DEVKEY, {}); d[s.id] = { name, icon }; jset(DEVKEY, d); mark('s', key); hide(); toast(name + ' is ready'); if (page === 'home') refresh(); };
      cur = cur || { key };
      show('What is it?', name, [{ t: 'Games', icon: 'dice', main: 1, run: () => pick('dice') }, { t: 'Streamer', icon: 'video', run: () => pick('video') }, { t: 'Sound', icon: 'headphones', run: () => pick('headphones') }, { t: 'Other', icon: 'device', run: () => pick('device') }]);
    }
    function scan() {
      if (!B.state.tv) return;
      const sn = seen();
      (B.state.sources || []).filter(s => s.name !== 'TV' && (s.signal !== false || s.label)).forEach(s => {
        const key = s.id + ':' + (s.label || 'on');
        if (!sn.s.includes(key) && !queue.some(q => q.key === key) && !(cur && cur.key === key)) queue.push({ k: 's', key, item: s });
      });
      const dock = A.dock();
      (B.state.apps || []).forEach(t => {
        const n = String(t.name || '').toLowerCase();
        const a = A.CATALOGUE.find(c => (c.vidaa || [c.name]).some(v => v.toLowerCase() === n));
        if (a && !dock.includes(a.id) && !sn.a.includes(a.id) && !queue.some(q => q.k === 'a' && q.item.id === a.id) && !(cur && cur.k === 'a' && cur.item.id === a.id)) queue.push({ k: 'a', item: a });
      });
      next();
    }
    function key(e, k) {
      if (k === 'ArrowLeft' || k === 'ArrowUp') { fi = Math.max(0, fi - 1); snd('move'); paintNd(); }
      else if (k === 'ArrowRight' || k === 'ArrowDown') { fi = Math.min(btns.length - 1, fi + 1); snd('move'); paintNd(); }
      else if (k === 'Enter') { snd('select'); btns[fi].run(); }
      else if (BACKS.includes(k)) { snd('back'); const b = btns[btns.length - 1]; if (cur && cur.key) mark('s', cur.key); if (cur && cur.k === 'a') mark('a', cur.item.id); hide(); }
      return true;
    }
    el.addEventListener('click', e => { const b = e.target.closest('.btn'); if (b) { fi = +b.dataset.i; paintNd(); snd('select'); btns[fi].run(); } });
    function ask(title, sub, list) { queue = []; cur = { manual: true }; show(title, sub, list.map(b => Object.assign({}, b, { run: () => { on = false; el.classList.remove('on'); cur = null; b.run && b.run(); } }))); }
    return { scan, key, ask, close: () => { on = false; el.classList.remove('on'); cur = null; }, get on() { return on; } };
  })();
  B.on('sources', () => setTimeout(nd.scan, 800));
  B.on('apps', () => setTimeout(nd.scan, 800));


  // ================================================================ managing people and inputs (Settings)
  const PCOL = [['Green', '#2FA36B'], ['Blue', '#3E7BFA'], ['Purple', '#9B5DE5'], ['Pink', '#E85AA3'], ['Orange', '#FF7A45'], ['Yellow', '#F2B600'], ['Teal', '#12B5CB'], ['Red', '#E5484D']];
  const ERR = { auth: 'That PIN isn’t right.', taken: 'Someone already has that name.', name: 'Use 1 to 16 letters or numbers.', pin: 'A PIN is 4 numbers.', missing: 'They are already gone.' };
  async function afterPeople(msg) { await PMCSYS.reload(); PMCSYS.paint($('.menu .pfp', root), PMCSYS.current() || PMCSYS.profiles()[0] || { colour: '#337957', name: '?' }); if (msg) toast(msg); if (page === 'settings') keepRow(); }
  function pinThen(p, title, fn) {                         // a person with a PIN must give it before anything changes
    if (!p.hasPin) return fn('');
    osk.open({ keys: 'ip', at: 'mid', title, okLabel: 'Next', max: 4, done: v => fn((v || '').replace(/\D/g, '')), cancel: () => {} });
  }
  async function change(p, auth, body, ok) {
    const r = await PMCSYS.api('/profiles/update', Object.assign({ id: p.id, auth }, body));
    if (r && r.ok) { snd('select'); return afterPeople(ok); }
    snd('wrong'); toast(ERR[r && r.error] || 'That didn’t work.');
  }
  function managePerson(p) {
    nd.ask(p.name, p.hasPin ? 'PIN is on' : 'No PIN', [
      { t: 'Rename', main: 1, run: () => pinThen(p, 'Their PIN', a => osk.open({ keys: 'text', at: 'mid', title: 'New name', value: p.name, okLabel: 'Save', max: 16, done: v => v && change(p, a, { name: v }, 'Renamed') })) },
      { t: 'Colour', run: () => pinThen(p, 'Their PIN', a => nd.ask('Pick a colour', p.name, PCOL.map(([n, c]) => ({ t: n, run: () => change(p, a, { colour: c }, 'Colour changed') })))) },
      { t: 'PIN', run: () => pinThen(p, 'Their PIN', a => nd.ask('PIN for ' + p.name, p.hasPin ? 'Change it, or turn it off' : 'Keep their things private',
          [{ t: p.hasPin ? 'New PIN' : 'Set a PIN', main: 1, run: () => osk.open({ keys: 'ip', at: 'mid', title: '4 numbers', okLabel: 'Save', max: 4, done: v => change(p, a, { pin: (v || '').replace(/\D/g, '') }, 'PIN saved') }) },
           ...(p.hasPin ? [{ t: 'Turn PIN off', run: () => change(p, a, { pin: null }, 'PIN off') }] : []), { t: 'Back' }])) },
      { t: 'Remove', run: () => nd.ask('Remove ' + p.name + '?', 'Their home screen and settings are deleted. This can’t be undone.', [
          { t: 'Keep them', main: 1 },
          { t: 'Remove', run: () => pinThen(p, 'Their PIN', async a => {
              const r = await PMCSYS.api('/profiles/delete', { id: p.id, auth: a });
              if (r && r.ok) { snd('select'); await afterPeople(p.name + ' removed'); PMCSYS.after(p.id); } else { snd('wrong'); toast(ERR[r && r.error] || 'That didn’t work.'); }
            }) }]) },
      { t: 'Back' }]);
  }
  const ICONS = [['Games', 'dice'], ['Streamer', 'video'], ['Sound', 'headphones'], ['Other', 'device']];
  function manageInput(s) {
    nd.ask(s.name, s.label || 'Input', [
      { t: 'Rename', main: 1, run: () => osk.open({ keys: 'text', at: 'mid', title: 'Name this input', value: s.name, okLabel: 'Save', max: 24, done: v => { if (v) { setDev(s.id, { name: v }); toast('Renamed'); } keepRow(); } }) },
      { t: 'Icon', run: () => nd.ask('What is it?', s.name, ICONS.map(([n, i]) => ({ t: n, icon: i, run: () => { setDev(s.id, { icon: i }); toast('Icon changed'); keepRow(); } }))) },
      { t: s.hidden ? 'Show on home' : 'Hide from home', run: () => { setDev(s.id, { hidden: !s.hidden }); toast(s.hidden ? 'Shown on home' : 'Hidden from home'); keepRow(); } },
      { t: 'Back' }]);
  }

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
    if (el.classList.contains('tab')) { press(el); snd('select'); ltab = el.dataset.t; keepTab = true; BUILD.livetv(); return paint(); }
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
  const QUICK = ['Info', 'ContextMenu', 'Menu', 'ColorF3Blue', 'F10'];
  function key(e, k, num) {
    if (nd.on) return nd.key(e, k);
    if (osk.on) return osk.key(e, k);
    if (qb.on) return qb.key(e, k);
    if (QUICK.includes(k) || ((k === 'i' || k === 'I') && !osk.on && !coe.open && page !== 'search') || (k === 'ColorF2Yellow' && page !== 'livetv')) return qb.open();
    if (page === 'livetv' && zone === 'page' && !osk.on && ['ColorF2Yellow', 'Yellow', 'y', 'Y'].includes(k)) { const el = current(); if (el && el.dataset.n) toggleFav(el.dataset.n); return; }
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
  const HIT = '.mi, .tile, .chrow, .key, .btn, .cat, .tab, .opt:not(.ro)';
  const blocked = () => coe.open || browser.on || osk.on || qb.on;
  function settingsPointer(e) {
    const t = e.target, cEl = t.closest('.cat'), oEl = t.closest('.opt:not(.ro)');
    if (cEl) { cat = +cEl.dataset.c; inOpts = false; snd('move'); buildSettings(); zone = 'page'; paint(); return true; }
    if (!oEl) return false;
    const idx = +oEl.dataset.r, arr = t.closest('.arr'), sl = t.closest('.slider');
    if (!inOpts) { inOpts = true; buildSettings(); }
    const el = $(`.opts .opt[data-r="${idx}"]`, root), ri = rows.findIndex(x => x[0] === el);
    if (ri >= 0) { zone = 'page'; row = ri; col = 0; paint(); }
    const rw = cats[cat].rows[idx];
    if (arr) { settingsKey(+arr.dataset.d > 0 ? 'ArrowRight' : 'ArrowLeft'); return true; }
    if (sl && rw.slider) { const q = sl.getBoundingClientRect(); if (!B.setVolume(Math.round(Math.max(0, Math.min(1, (e.clientX - q.left) / q.width)) * 100))) toast('Your TV isn’t linked yet.'); else snd('move'); return true; }
    settingsKey('Enter'); return true;
  }
  root.addEventListener('mouseover', e => {
    if (blocked()) return;
    if (page === 'settings') {
      const cEl = e.target.closest('.cat'), oEl = e.target.closest('.opt:not(.ro)');
      if (cEl) { const i = +cEl.dataset.c; if (i !== cat || inOpts) { cat = i; inOpts = false; buildSettings(); zone = 'page'; paint(); } return; }
      if (oEl) {
        const idx = +oEl.dataset.r; if (!inOpts) { inOpts = true; buildSettings(); }
        const el = $(`.opts .opt[data-r="${idx}"]`, root), ri = rows.findIndex(x => x[0] === el);
        if (ri >= 0 && (zone !== 'page' || ri !== row)) { zone = 'page'; row = ri; col = 0; paint(); }
        return;
      }
    }
    const el = e.target.closest(HIT); if (!el || el.classList.contains('f')) return;
    const mi = menu.indexOf(el);
    if (mi >= 0) { zone = 'menu'; menuF = mi; return paint(); }
    rows.forEach((r, i) => { const c = r.indexOf(el); if (c >= 0) { zone = 'page'; row = i; col = c; paint(); } });
  });
  root.addEventListener('click', e => {
    if (qb.on) { if (!e.target.closest('.qb')) qb.close(); return; }
    if (coe.open || browser.on || osk.on) return;
    const st = e.target.closest('.star'); if (st && page === 'livetv') { toggleFav(st.dataset.f); return; }
    if (page === 'settings' && settingsPointer(e)) return;
    const hit = e.target.closest(HIT);
    if (hit) { focusEl(hit); activate(); }
  });
  function focusEl(el) {                       // a click always acts on the thing clicked, even if the pointer never "hovered" it first
    const mi = menu.indexOf(el);
    if (mi >= 0) { zone = 'menu'; menuF = mi; return paint(); }
    rows.forEach((r, i) => { const c = r.indexOf(el); if (c >= 0) { zone = 'page'; row = i; col = c; paint(); } });
  }
  let wheelT = 0;
  root.addEventListener('wheel', e => {
    if (qb.on || osk.on) return; const n = performance.now(); if (n - wheelT < 110) return; wheelT = n;
    key(e, e.deltaY > 0 ? 'ArrowDown' : 'ArrowUp');
  }, { passive: true });

  // the phone remote: typed text and the bottom row of buttons
  function phoneText(value, submit) {
    if (osk.on) return osk.setValue(value, submit);
    if (!String(value).trim()) return;
    if (page !== 'search') { closeAll(); show('search', { fresh: true }); }
    query = String(value).slice(0, 24); buildKeys(); runSearch(); paint();
  }
  function closeAll() { if (coe.open) coe.hide(); if (browser.on) browser.close(); if (playing) stop(); osk.close(); qb.close(); root.classList.remove('leaving'); }
  function navTo(to) {
    if (to === 'quick') return qb.open();
    closeAll();
    if (to === 'coe') return coe.show();
    if (to === 'home') return show('home', { menu: true });
    if (BUILD[to]) { if (to === 'settings') inOpts = false; show(to, { fresh: true }); }
  }

  // ================================================================ coming and going
  function enter() {
    setTimeout(() => nd.scan(), 1500);
    root.classList.remove('leaving');
    const p = PMCSYS.current();
    if (p) { PMCSYS.paint($('.menu .pfp', root), p); $('.menu .who', root).textContent = p.name; }
    applyLook(); paintVolume(B.state); paintLink();
    const first = !page;
    show(page || (look().start === 'Live TV' ? 'livetv' : 'home'));
    if (first) { zone = rows.length ? 'page' : 'menu'; paint(); }
    B.ready('home');
  }
  function tick() { const d = new Date(), h12 = look().clock === '12 hour', h = h12 ? (d.getHours() % 12 || 12) : pad2(d.getHours()); $('.top .clock', root).textContent = `${h}:${pad2(d.getMinutes())}${h12 ? (d.getHours() < 12 ? ' am' : ' pm') : ''}`; }
  setInterval(tick, 1000); tick();
  setInterval(() => { if (page === 'livetv' && !coe.open) { infoKey = ''; refresh(); } }, 60000);

  return {
    key, enter, show, toast, volume, browser, coe, osk, qb, phoneText, navTo,
    get page() { return page; }, get playing() { return !!playing; }, get moving() { return moving(); }, get plain() { return plain(); },
    get busy() { return coe.open || browser.on || !!playing || qb.on; },
  };
})();
