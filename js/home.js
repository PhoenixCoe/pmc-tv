/* Home: Sources, Apps, Games and Shortcuts, with the rail on the left. Also the rail itself, shared by Search and Apps. */
(() => {
  'use strict';
  const { h } = PMC;
  const A = PMC.apps;

  // the sidebar's halftone: dots that start big at the top left and shrink away down the panel. Drawn once, used as a mask so the accent colour fills it.
  let HT = null;
  function halftone() {
    if (HT !== null) return HT;
    try {
      const W = 224, H = 1080, P = 16, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); g.fillStyle = '#000';
      for (let j = 0, y = P / 2; y < H + P; j++, y += P * .866) for (let x = (j % 2 ? P / 2 : 0); x < W + P; x += P) {
        const t = Math.max(0, 1 - (y / H * .95 + x / W * .3)), r = P * .56 * Math.pow(t, .85);
        if (r < .5) continue; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
      }
      HT = 'url(' + c.toDataURL('image/png') + ')';
    } catch (e) { HT = ''; }
    return HT;
  }

  // ---- the rail: icons only; it opens to show names while you are on it ------------------------------------------------------
  // the slanted panel on the left of every screen: the time and volume, who you are, and where to go. Icons only: they say it on their own.
  PMC.rail = active => {
    const mk = (id, icon, label, go) => { const b = PMC.f(h('button.ri' + (id === active ? '.cur' : ''), { data: { rail: id }, 'aria-label': label }, h('span.icw', { html: PMC.icon(icon) })), { ok: go }); return b; };
    const me = PMC.person;
    const prof = PMC.f(h('button.ri.me', { data: { rail: 'me' }, 'aria-label': me ? me.name : 'Profile' }, h('span.icw', me ? PMC.avatar(me, 'sm') : null)), { ok: () => PMC.signOut() });
    const items = [
      mk('home', 'home', 'Home', () => PMC.go('/home')),
      mk('search', 'search', 'Search', () => PMC.go('/search')),
      mk('manage', 'apps', 'Apps', () => PMC.go('/manage')),
      mk('settings', 'settings', 'Settings', () => PMC.go('/settings')),
    ];
    const pw = mk('power', 'power', 'Power', () => PMC.overlays.power());
    const strip = statusStrip();
    const ht = h('i.dots'); if (halftone()) { ht.style.webkitMaskImage = halftone(); ht.style.maskImage = halftone(); } else ht.style.display = 'none';
    const wl = h('div.wl', ht, strip.el, h('nav.rail', h('div.rtop', prof), h('div.rmid', items), h('div.rbot', pw)));
    wl._strip = strip;
    const offB = PMC.bridge.on('status', strip.paint);
    wl._off = () => { strip.stop(); offB(); };
    return wl;
  };

  // an icon for a source, from what it is called
  function srcIcon(x) {
    const n = String(x.name || '').toLowerCase(), t = n + ' ' + String(x.label || '').toLowerCase();
    if (/^(tv|antenna|tuner|freeview)$/.test(n)) return 'tv';
    if (/playstation|\bps[2-5]\b|xbox|switch|nintendo|console|\bgame/.test(t)) return 'gamepad';
    if (/\bsky\b|virgin|cable|set.?top|youview|tivo|\bbox\b/.test(t)) return 'settop';
    if (/fire|roku|chromecast|stick|apple tv|google tv|shield/.test(t)) return 'stick';
    if (/blu|dvd|disc/.test(t)) return 'disc';
    if (/laptop|\bpc\b|computer|\bmac\b|desktop/.test(t)) return 'laptop';
    return 'input';
  }

  // the tile you are on rises, the ones beside it rise a little less. Only a straight lift, so the slanted pattern never changes shape.
  if (!PMC._lift) {
    PMC._lift = true;
    PMC.on('focus', el => {
      document.querySelectorAll('[data-rise]').forEach(row => {
        const kids = Array.prototype.filter.call(row.children, k => k.classList.contains('dt') || k.classList.contains('tile')), i = kids.indexOf(el), r = row.dataset.rise.split(',');
        kids.forEach((k, j) => { const d = i < 0 ? 9 : Math.abs(j - i); const v = d < r.length ? r[d] : '0'; k.style.setProperty('--rise', v + 'rem'); k.style.setProperty('--rs', v); });
      });
    });
  }
  // tile for an app, a game or a source
  function tile(a, o) {
    const t = PMC.f(h('button.tile' + (o && o.cls ? '.' + o.cls : ''), { data: { key: a.id } }, A.art(a), h('span.lbl', { text: a.name })), { ok: () => o.open(a), opt: o.opt ? () => o.opt(a, t) : null });
    return t;
  }

  // the colour a tile takes on the strip (the strip is the screen: tiles are tall coloured slants). Light tiles for the brands whose logo is white or dark.
  const SRC_COL = { gamepad: ['#2F3A8F', '#5A68D6'], stick: ['#C2571A', '#F08A45'], settop: ['#6B3FA0', '#9B6FD6'], disc: ['#7E6A33', '#C8AC5C'], laptop: ['#1F6F7D', '#46A9BA'], input: ['#3A3A3A', '#8A8A8A'] };

  // one tile on the strip. u = how many units wide (the TV is two)
  function tileCard(o) {
      const u = o.u || 1;
      const fc = h('span.fc', h('span.pl', o.u > 1 ? h('i.dots') : null, h('span.in', h('span.la', o.art), o.app ? null : h('span.ln', h('b', { text: o.name }), o.sub ? h('small', { text: o.sub }) : null))));
      const b = PMC.f(h('button.dt' + (o.on ? '.live' : ''), { data: { key: o.key }, style: '--bg:' + o.bg + ';--fg:' + (o.fg || '#FBF6EC') + ';--plate:' + (o.plate || 'var(--accent-hi)') + ';--u:' + u }, fc),
        { ok: o.ok, opt: o.opt ? () => o.opt(b) : null });
      return b;
    }
    const icon = n => h('span.si', { html: PMC.icon(n) });
    function appArt(a) {
      if (a.file) return h('img.lg.' + (a.fit || 'w') + (a.big ? '.big' : '') + (a.stack ? '.stack' : ''), { src: '/logos/apps/' + a.file, alt: a.name, draggable: 'false' });
      if (a.svg) return h('span.si.gsvg', { html: a.svg });
      return icon(a.icon || 'apps');
    }

  // ---- everything on one strip: the TV and its inputs, your apps, then the games
  function launchItems(hk) {
      const B = PMC.bridge, out = [], st = B.state;
      if (PMC.dev.get('secSources')) {
        if (!st.tv || !st.sources.length) out.push({ key: 'link', name: st.online ? 'Link your TV' : 'No bridge', sub: st.online ? 'Inputs show here' : 'See TV link', art: icon('link'), bg: '#2A2A2A', u: 2, ok: () => PMC.go('/settings/tv') });
        else st.sources.forEach(x => {
          const ic = srcIcon(x), on = String(st.source) === String(x.id), isTv = ic === 'tv', col = isTv ? [PMC.shade(PMC.accent().plate, -.25), PMC.accent().hi] : SRC_COL[ic] || SRC_COL.input;
          out.push({ key: 's' + x.id, name: x.label || x.name, sub: on ? 'Watching' : [x.label ? x.name : '', x.signal === false ? 'No signal' : ''].filter(Boolean).join(' · '), art: icon(ic === 'tv' ? 'livetv' : ic), bg: col[0], plate: col[1], u: isTv ? 2 : 1, on,
            ok: () => { B.setSource(x); PMC.toast('Switching to ' + (x.label || x.name), { icon: 'input' }); } });
        });
      }
      const hasTv = st.tv && st.sources.some(x => srcIcon(x) === 'tv');
      A.shown().filter(a => !(hasTv && a.id === 'livetv')).forEach(a => { out.push({ key: a.id, name: a.name, art: appArt(a), bg: a.bg || '#1A1A1A', fg: a.fg, app: a,
        ok: hk.app(a), opt: hk.opt ? hk.opt(a) : null }); });
      if (PMC.dev.get('secGames') && PMC.games) out.push({ key: 'games', name: 'Games', art: icon('dice'), bg: '#B09A57', fg: '#1A1608', plate: '#E3CD83', ok: () => PMC.go('/games') });
      return out;
    }



  // ---- the small bar: the same tiles, icons only, over whatever you are on. Up (from a screen with nothing above) opens it; Back or Down closes it.
  PMC.dock = () => {
    const id = PMC.sceneId && PMC.sceneId();
    if (PMC.layers.count || id === 'home' || id === 'setup' || id === 'who' || PMC.asleep || PMC.resting || PMC.booting) return;
    let layer;
    const row = h('div.wrow.dockrow', { 'data-scroll': 'h' });
    const list = launchItems({ app: a => () => A.open(a) });
    list.forEach(o => { const ok = o.ok; o.ok = () => { layer.close(); ok(); }; o.u = 1; o.sub = ''; o.name = o.name; row.appendChild(tileCard(o)); });
    layer = PMC.overlay('dock', h('div.dockbar', row), {
      noFirst: true,
      key: k => { if (k === 'down') { layer.close(); return true; } return false; },
      edge: k => { if (k === 'up') { layer.close(); } },
      back: () => { layer.close(); return true; },
    });
    const cur = PMC.$('.dt.live', row) || PMC.$('.dt', row);
    if (cur) PMC.focus.set(cur, { quiet: true, instant: true });
    PMC.snd('select');
  };

  PMC.scene('home', (params, el) => {
    const B = PMC.bridge;
    const rail = PMC.rail('home'), strip = rail._strip;
    const row = h('div.wrow', { 'data-scroll': 'h', 'data-rise': '2,1,.35' });
    const hero = PMC.f(h('button.whero', { data: { key: 'guide' } }), { ok: () => PMC.go('/apps/live'), quiet: true });
    const wash = [h('div.hwash'), h('div.hwash')];
    el.appendChild(h('div.home.wo', h('div.hbg'), wash[0], wash[1], rail, hero, h('div.wstrip', row)));
    let moving = null, offs = [];

    const card = tileCard;
    const items = () => launchItems({ app: a => () => { if (moving) return stopMove(); A.open(a); }, opt: a => b => appMenu(a, b) });

    // ---- the line over the strip: what the TV's channels are showing, or the day
    function paintHero() {
      PMC.clear(hero); hero.dataset.on = '';
      const chs = (B.state.channels || []).filter(c => c.now), fav = PMC.me.get('chfav', []) || [];
      if (chs.length) {
        const c = chs.slice().sort((x, y) => (fav.indexOf(y.number) >= 0) - (fav.indexOf(x.number) >= 0) || x.number - y.number)[0], n = c.now;
        const left = Math.max(0, Math.round((n.end - Date.now() / 1000) / 60)), pct = PMC.clamp((Date.now() / 1000 - n.start) / (n.end - n.start), 0, 1) * 100;
        hero.appendChild(h('div.hk', { text: 'On now · ' + c.number + ' ' + c.name + ' · ' + left + ' min left' })); hero.appendChild(h('div.ht', { text: n.title })); hero.appendChild(h('div.hp', h('i', { style: 'width:' + pct + '%' }))); hero.appendChild(h('div.hg', { text: 'OK for the guide' })); hero.dataset.on = '1';
      } else {
        const d = new Date(), hr = d.getHours(), me = PMC.person && PMC.person.name;
        hero.appendChild(h('div.hk', { text: d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) }));
        hero.appendChild(h('div.ht', { text: (hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + (me ? ', ' + me : '') }));
      }
    }

    function render(keep) {
      const key = keep && PMC.focus.cur && PMC.focus.cur.dataset ? PMC.focus.cur.dataset.key : (PMC.homeFocus || null);
      const sl = row.scrollLeft;
      PMC.clear(row);
      items().forEach((o, i) => { const c = card(o); c.style.setProperty('--n', Math.min(i, 14)); row.appendChild(c); });
      row.scrollLeft = sl; paintHero();
      const t = key && PMC.$('[data-key="' + key + '"]', row);
      if (keep) { if (t) PMC.focus.set(t, { quiet: true, instant: true }); else PMC.focus.first(row); }
      return t;
    }

    // ---- the tile menu (Options key)
    async function appMenu(a, t) {
      const items = [{ label: 'Open', icon: 'play' }];
      const isWeb = a.kind === 'web';
      items.push({ label: 'Move', icon: 'grid' }, { label: 'Hide from Home', icon: 'close' });
      if (a.kind === 'tv' && a.profiles) items.push({ label: 'Open as profile', icon: 'user', value: A.pick(a.id) ? 'Profile ' + A.pick(a.id) : 'Ask me' });
      if (a.kind === 'tv' && a.web) items.push({ label: 'Open the website', icon: 'globe' });
      if (isWeb) items.push({ label: 'Remove', icon: 'trash', danger: true });
      const i = await PMC.menu({ title: a.name, items });
      if (i < 0) return;
      const label = items[i].label;
      if (label === 'Open') A.open(a);
      else if (label === 'Move') { moving = a.id; t.classList.add('moving'); PMC.toast('Move with left and right, press OK when done', { icon: 'grid' }); }
      else if (label === 'Hide from Home') { A.setVisible(a, false); render(true); PMC.toast(a.name + ' hidden. Apps on the left brings it back.', { icon: 'close' }); }
      else if (label === 'Open as profile') {
        const n = A.pick(a.id), nx = (n + 1) % 7; A.setPick(a.id, nx);
        PMC.toast(nx ? a.name + ' will open profile ' + nx : a.name + ' will ask who is watching', { icon: 'user' });
      } else if (label === 'Open the website') PMC.openSite(a.web, a.name);
      else if (label === 'Remove') { A.removeWeb(a.id); render(true); }
    }
    function stopMove() { moving = null; PMC.$$('.moving', row).forEach(x => x.classList.remove('moving')); PMC.snd('select'); }

    // ---- first paint, and keeping it current
    render();
    offs.push(B.on('sources', () => render(true)), B.on('channels', () => { if (!PMC.layers.count) render(true); }), B.on('status', () => render(true)), B.on('apps', () => render(true)));
    offs.push(PMC.on('pref', e => { if (/^(sec|recentFirst|tile)/.test(e.key)) render(true); }));
    // the background takes the colour of the app you are on, and crossfades to the next
    let wi = 0, wcol = '';
    const tint = t => {
      const c = t && row.contains(t) ? t.style.getPropertyValue('--bg').trim() : '';
      if (!c || c === wcol) return; wcol = c;
      const a = wash[wi ^= 1], b = wash[wi ^ 1];
      a.style.setProperty('--wc', c); a.classList.add('on'); b.classList.remove('on');
    };
    offs.push(PMC.on('focus', t => { if (row.contains(t) && t.dataset.key) PMC.homeFocus = t.dataset.key; tint(t); }));
    const heroT = setInterval(paintHero, 30000);
    const want = PMC.homeFocus && PMC.$('[data-key="' + PMC.homeFocus + '"]', row);
    const first = want || PMC.$('.dt', row);
    tint(first);

    const inst = {
      last: first,
      key(k) {
        const F = PMC.focus, cur = F.cur;
        if (moving && cur && row.contains(cur)) {
          const d = { left: -1, right: 1 }[k];
          if (d) { if (A.move(moving, d)) { const id = moving; render(false); const t = PMC.$('[data-key="' + id + '"]', row); if (t) { t.classList.add('moving'); F.set(t, { quiet: true }); } PMC.snd('move'); } return true; }
          if (k === 'back') { stopMove(); return true; }
          return k === 'up' || k === 'down';
        }
        if (k === 'left' && cur && row.contains(cur)) { if (!F.move('left', row)) { const r = PMC.$('.ri.cur', rail) || PMC.$('.ri', rail); F.set(r); } return true; }
        if (k === 'right' && cur && rail.contains(cur)) { F.set(PMC.$('[data-key="' + (PMC.homeFocus || '') + '"]', row) || PMC.$('.dt', row)); return true; }
        if (k === 'up' && cur && row.contains(cur)) { if (hero.dataset.on) F.set(hero); return true; }
        if (cur === hero) { if (k === 'up') return true; if (k === 'down') { F.set(PMC.$('[data-key="' + (PMC.homeFocus || '') + '"]', row) || PMC.$('.dt', row)); return true; } if (k === 'left') { F.set(PMC.$('.ri.cur', rail) || PMC.$('.ri', rail)); return true; } return k === 'right'; }
        return false;
      },
      back() { if (moving) { stopMove(); return true; } return true; },     // Home is the bottom of the stack
      destroy() { offs.forEach(f => f && f()); clearInterval(heroT); if (rail._off) rail._off(); },
    };
    return inst;
  });

  // the top-right strip: how the link stands, the volume and the time. 
  function statusStrip() {
    const vol = h('span.vl'), time = h('span.tm');
    const el = h('div.stripw', h('div.strip', vol, time));
    const paint = () => {
      const s = PMC.bridge.state, n = PMC.now();
      vol.innerHTML = s.tv && s.volume != null ? PMC.icon(s.mute ? 'mute' : 'volume') + '<b>' + (s.mute ? '' : s.volume) + '</b>' : '';
      time.textContent = n.time + (n.ap ? ' ' + n.ap : '');
    };
    paint(); const t = setInterval(paint, 15000); const o = PMC.bridge.on('volume', paint), op = PMC.on('pref', e => { if (e.key === 'clock24') paint(); });
    return { el, paint, stop() { clearInterval(t); o(); op(); } };
  }
})();
