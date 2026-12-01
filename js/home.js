/* Home: Sources, Apps, Games and Shortcuts, with the rail on the left. Also the rail itself, shared by Search and Apps. */
(() => {
  'use strict';
  const { h } = PMC;
  const A = PMC.apps;

  // ---- the rail: icons only; it opens to show names while you are on it ------------------------------------------------------
  PMC.rail = active => {
    const mk = (id, icon, label, go) => { const b = PMC.f(h('button.ri' + (id === active ? '.cur' : ''), { data: { rail: id } }, h('span.icw', { html: PMC.icon(icon) }), h('span.rl', { text: label })), { ok: go }); return b; };
    const me = PMC.person;
    const prof = PMC.f(h('button.ri.me', { data: { rail: 'me' } }, h('span.icw', me ? PMC.avatar(me, 'sm') : null), h('span.rl', { text: me ? me.name : 'Profile' })), { ok: () => PMC.signOut() });
    const items = [
      mk('home', 'home', 'Home', () => PMC.go('/home')),
      mk('search', 'search', 'Search', () => PMC.go('/search')),
      mk('manage', 'apps', 'Apps', () => PMC.go('/manage')),
      mk('settings', 'settings', 'Settings', () => PMC.go('/settings')),
    ];
    const pw = mk('power', 'power', 'Power', () => PMC.overlays.power());
    const rail = h('nav.rail', h('div.rtop', prof), h('div.rmid', items), h('div.rbot', pw));
    const off = PMC.on('focus', el => rail.classList.toggle('open', rail.contains(el)));
    rail._off = off;
    return rail;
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

  // tile for an app, a game or a source
  function tile(a, o) {
    const t = PMC.f(h('button.tile' + (o && o.cls ? '.' + o.cls : ''), { data: { key: a.id } }, A.art(a), h('span.lbl', { text: a.name })), { ok: () => o.open(a), opt: o.opt ? () => o.opt(a, t) : null });
    return t;
  }

  PMC.scene('home', (params, el) => {
    const B = PMC.bridge, page = h('div.page', { 'data-scroll': 'v' }), strip = statusStrip();
    const rail = PMC.rail('home');
    const body = h('div.hbody', page);
    el.appendChild(h('div.home', h('span.hlogo', h('img', { src: '/logos/pmc-mark-white.svg', alt: 'PMC' }), h('b', { text: 'TV' })), rail, body, strip.el));
    let moving = null, offs = [];

    function section(title, cls) { const s = h('section.sec' + (cls ? '.' + cls : '')); s.appendChild(h('h2', { text: title })); return s; }

    // ---- Sources: the TV and its HDMI inputs only
    function sources() {
      if (!PMC.dev.get('secSources')) return null;
      const s = section('Sources', 'src'), g = h('div.sgrid'), st = B.state;
      if (!st.tv || !st.sources.length) {
        const t = PMC.f(h('button.tile.srcn.wide', { data: { key: 'link' } }, h('span.sic', { html: PMC.icon('link') }), h('span.stx', h('b', { text: st.online ? 'Link your TV' : 'Pi bridge not found' }),
          h('small', { text: st.online ? 'Inputs show here once the TV is linked' : 'Settings › TV link shows what to do' }))), { ok: () => PMC.go('/settings/tv') });
        g.appendChild(t);
      } else st.sources.forEach(x => {
        const on = String(st.source) === String(x.id);
        g.appendChild(PMC.f(h('button.tile.srcn' + (on ? '.on' : ''), { data: { key: 's' + x.id } }, h('span.sic', { html: PMC.icon(srcIcon(x)) }),
          h('span.stx', h('b', { text: x.name }), h('small', { text: on ? 'Now showing' : (x.label || (x.signal === false ? 'No signal' : '')) }))),
          { ok: () => { B.setSource(x); PMC.toast('Switching to ' + (x.label || x.name), { icon: 'input' }); } }));
      });
      s.appendChild(g); return s;
    }


    // ---- On now: what the TV's channels are showing
    function onNow() {
      const chs = (B.state.channels || []).filter(c => c.now);
      if (!chs.length) return null;
      const fav = PMC.me.get('chfav', []) || [], t = Date.now() / 1000;
      const list = chs.slice().sort((a, b) => (fav.indexOf(b.number) >= 0) - (fav.indexOf(a.number) >= 0) || a.number - b.number).slice(0, PMC.dev.get('tile') + 1);
      const s = section('On now'), g = h('div.agrid');
      list.forEach(c => {
        const n = c.now, pct = PMC.clamp((t - n.start) / (n.end - n.start), 0, 1) * 100;
        const art = h('span.art', n.image ? h('img.pthumb', { src: n.image, alt: '' }) : h('span.bl', { text: String(c.number) }), h('span.nbar', h('i', { style: 'width:' + pct + '%' })));
        g.appendChild(PMC.f(h('button.tile.nowt', { data: { key: 'n' + c.number } }, art, h('span.lbl', { text: n.title }), h('span.sub', { text: c.number + '  ' + c.name })),
          { ok: () => { if (B.state.tv) { B.channel(c.number); PMC.toast('Tuning to ' + c.name, { icon: 'tv', ms: 4000 }); } else PMC.go('/apps/live'); } }));
      });
      s.appendChild(g); return s;
    }

    // ---- Apps
    function appsGrid() {
      const s = section('Apps'), g = h('div.agrid');
      const list = A.shown();
      list.forEach(a => g.appendChild(tile(a, { open: x => { if (moving) return stopMove(); A.open(x); }, opt: appMenu })));
      if (!list.length) g.appendChild(h('p.empty', { text: 'No apps shown. Press the Apps button on the left to add some.' }));
      s.appendChild(g); return s;
    }

    function games() {
      if (!PMC.dev.get('secGames') || !PMC.games) return null;
      const s = section('Games'), g = h('div.agrid');
      PMC.games.LIST.forEach(a => g.appendChild(tile(a, { open: x => PMC.go('/games/' + x.id) })));
      s.appendChild(g); return s;
    }

    function shortcuts() {
      if (!PMC.dev.get('secShortcuts')) return null;
      const s = section('Shortcuts'), g = h('div.shgrid');
      const sh = (icon, label, sub, ok) => PMC.f(h('button.tile.sh', { data: { key: 'sh-' + label } }, h('span.sic', { html: PMC.icon(icon) }), h('span.stx', h('b', { text: label }), sub ? h('small', { text: sub }) : null)), { ok });
      const sleepBtn = sh('moon', 'Sleep timer', PMC.overlays.sleep.at ? PMC.overlays.sleep.minutes() + ' min left' : 'Off', () => { PMC.overlays.sleep.cycle(1); const b = PMC.$('[data-key="sh-Sleep timer"] small', el); if (b) b.textContent = PMC.overlays.sleep.at ? PMC.overlays.sleep.minutes() + ' min' : 'Off'; });
      g.appendChild(sh('sliders', 'Quick settings', '', () => PMC.overlays.quick()));
      g.appendChild(sleepBtn);
      g.appendChild(sh('rest', 'Rest', '', () => PMC.rest()));
      s.appendChild(g); return s;
    }

    function render(keep) {
      const key = keep && PMC.focus.cur && PMC.focus.cur.dataset ? PMC.focus.cur.dataset.key : (PMC.homeFocus || null);
      const top = page.scrollTop;
      PMC.clear(page);
      [sources(), onNow(), appsGrid(), games(), shortcuts()].forEach(s => s && page.appendChild(s));
      page.scrollTop = top;
      const t = key && PMC.$('[data-key="' + key + '"]', page);
      if (keep) { if (t) PMC.focus.set(t, { quiet: true, instant: true }); else PMC.focus.first(page); }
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
      else if (label === 'Move') { moving = a.id; t.classList.add('moving'); PMC.toast('Move with the arrows, press OK when done', { icon: 'grid' }); }
      else if (label === 'Hide from Home') { A.setVisible(a, false); render(true); PMC.toast(a.name + ' hidden. Apps on the left brings it back.', { icon: 'close' }); }
      else if (label === 'Open as profile') {
        const n = A.pick(a.id), nx = (n + 1) % 7; A.setPick(a.id, nx);
        PMC.toast(nx ? a.name + ' will open profile ' + nx : a.name + ' will ask who is watching', { icon: 'user' });
      } else if (label === 'Open the website') PMC.openSite(a.web, a.name);
      else if (label === 'Remove') { A.removeWeb(a.id); render(true); }
    }
    function stopMove() { moving = null; PMC.$$('.moving', page).forEach(x => x.classList.remove('moving')); PMC.snd('select'); }

    // ---- first paint, and keeping it current
    render();
    offs.push(B.on('sources', () => render(true)), B.on('channels', () => { if (!PMC.layers.count) render(true); }), B.on('status', () => { render(true); strip.paint(); }), B.on('apps', () => render(true)));
    offs.push(PMC.on('pref', e => { if (/^(sec|recentFirst)/.test(e.key)) render(true); }));
    offs.push(PMC.on('focus', t => { if (page.contains(t) && t.dataset.key) PMC.homeFocus = t.dataset.key; }));
    const want = PMC.homeFocus && PMC.$('[data-key="' + PMC.homeFocus + '"]', page);
    const first = want || PMC.$('.tile', page);

    const inst = {
      last: first,
      key(k) {
        const F = PMC.focus, cur = F.cur;
        if (moving && cur && page.contains(cur)) {
          const cols = +PMC.dev.get('tile') + 1, d = { left: -1, right: 1, up: -cols, down: cols }[k];
          if (d) { if (A.move(moving, d)) { const id = moving; render(false); const t = PMC.$('[data-key="' + id + '"]', page); if (t) { t.classList.add('moving'); F.set(t, { quiet: true }); } PMC.snd('move'); } return true; }
          if (k === 'back') { stopMove(); return true; }
          return false;
        }
        if (k === 'left' && cur && page.contains(cur)) { if (!F.move('left', page)) { const r = PMC.$('.ri.cur', rail) || PMC.$('.ri', rail); F.set(r); } return true; }
        if (k === 'right' && cur && rail.contains(cur)) { F.set(PMC.$('.tile', page)); return true; }
        if (k === 'up' && cur && page.contains(cur) && !F.move('up', page)) { F.set(strip.btn); return true; }
        if (k === 'down' && cur === strip.btn) { F.set(PMC.$('.tile', page)); return true; }
        if (k === 'left' && cur === strip.btn) { F.set(PMC.$('.tile', page)); return true; }
        return false;
      },
      back() { if (moving) { stopMove(); return true; } return true; },     // Home is the bottom of the stack
      destroy() { offs.forEach(f => f && f()); strip.stop(); if (rail._off) rail._off(); },
    };
    return inst;
  });

  // the top-right strip: how the link stands, the volume and the time. Press it for quick settings.
  function statusStrip() {
    const vol = h('span.vl'), time = h('span.tm');
    const btn = PMC.f(h('button.strip', vol, time), { ok: () => PMC.overlays.quick() });
    const el = h('div.stripw', btn);
    const paint = () => {
      const s = PMC.bridge.state, n = PMC.now();
      vol.innerHTML = s.tv && s.volume != null ? PMC.icon(s.mute ? 'mute' : 'volume') + '<b>' + (s.mute ? '' : s.volume) + '</b>' : '';
      time.textContent = n.time + (n.ap ? ' ' + n.ap : '');
    };
    paint(); const t = setInterval(paint, 15000); const o = PMC.bridge.on('volume', paint);
    return { el, btn, paint, stop() { clearInterval(t); o(); } };
  }
})();
