/* Live TV (the TV's own channels and what is on), Photos (from the Pi and your phone) and Radio (stations from around the world). */
(() => {
  'use strict';
  const { h } = PMC;
  const B = () => PMC.bridge, S = () => PMC.bridge.state;

  // load a script once (the streaming library is big, so only when a stream needs it)
  const loaded = {};
  PMC.loadScript = src => loaded[src] || (loaded[src] = new Promise((res, rej) => { const s = h('script', { src }); s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('script')); }; document.head.appendChild(s); }));
  function attach(media, url) {
    const hls = /\.m3u8(\?|$)/i.test(url);
    if (hls && !media.canPlayType('application/vnd.apple.mpegurl')) {
      return PMC.loadScript('/js/hls.min.js').then(() => {
        if (!window.Hls || !Hls.isSupported()) { media.src = url; return null; }
        const x = new Hls({ lowLatencyMode: false }); x.loadSource(url); x.attachMedia(media);
        return x;
      });
    }
    media.src = url; return Promise.resolve(null);
  }

  // ---- full screen video for streams
  PMC.player = (url, title) => {
    const v = h('video.pvid', { autoplay: true, playsinline: true }), msg = h('div.pmsg2', { text: 'Starting…' });
    const top = h('div.ptop', h('b', { text: title || '' }), h('small', { text: 'Back to stop · OK to pause' }));
    let hls = null, topT = null;
    const layer = PMC.overlay('player', h('div.pwrap', v, top, msg), { noFirst: true, key: k => { if (k === 'ok' || k === 'play' || k === 'pause') { v.paused ? v.play() : v.pause(); showTop(); return true; } if (k === 'back') return false; return k !== 'options' && k !== 'quick' && k !== 'power' && k !== 'home' && k !== 'volup' && k !== 'voldown' && k !== 'mute'; } });
    const showTop = () => { top.classList.add('on'); clearTimeout(topT); topT = setTimeout(() => top.classList.remove('on'), 3500); };
    v.addEventListener('playing', () => { msg.style.display = 'none'; showTop(); });
    v.addEventListener('waiting', () => { msg.style.display = ''; msg.textContent = 'Buffering…'; });
    v.addEventListener('error', () => { msg.style.display = ''; msg.textContent = 'This stream will not play'; });
    attach(v, url).then(x => { hls = x; const p = v.play(); if (p && p.catch) p.catch(() => {}); }).catch(() => { msg.textContent = 'This stream will not play'; });
    PMC.keepAwake++;
    const c = layer.close; layer.close = q => { PMC.keepAwake--; clearTimeout(topT); try { v.pause(); } catch (e) {} if (hls) hls.destroy(); v.removeAttribute('src'); c(q); };
    layer.el.classList.add('full');
    return layer;
  };

  // ---- Live TV: a guide like Freely. What is on at the top; channels down the left, programmes across in time.
  PMC.appScene('live', (params, el) => {
    const head = PMC.appHead('Live TV', 'live');
    const hero = h('div.lvhero'), grid = h('div.lvgrid', { 'data-scroll': 'v' });
    el.appendChild(h('div.app.live', head, hero, grid));
    const favs = () => PMC.me.get('chfav', []) || [];
    const clock = t => { const d = new Date(t * 1000); return PMC.fmtTime(d, PMC.dev.get('clock24')) + (PMC.dev.get('clock24') ? '' : ' ' + PMC.ampm(d)); };
    const WIN = 3 * 3600;

    function tune(c) {
      if (!S().tv) return PMC.dialog({ title: 'The TV is not linked yet', text: 'Linking lets PMC TV switch to the TV’s channels.', icon: 'link', actions: [{ label: 'Cancel', value: false }, { label: 'Link the TV', value: true, primary: true }], focus: 1 }).then(v => v && PMC.go('/settings/tv'));
      B().channel(c.number); PMC.toast('Tuning to ' + c.name, { icon: 'tv', ms: 4000 });
    }
    // the top: the programme you are on, big
    function paint(c, e) {
      PMC.clear(hero);
      if (!c) return;
      const now = Date.now() / 1000, live = e && e.start <= now && e.end > now, pct = live ? PMC.clamp((now - e.start) / (e.end - e.start), 0, 1) * 100 : 0;
      const txt = h('div.lvon', h('small', { text: (c.number != null ? c.number + ' · ' : '') + c.name + (e ? ' · ' + clock(e.start) + ' to ' + clock(e.end) + (live ? ' · On now' : '') : '') }),
        e ? [h('h2', { text: e.title }), e.sub ? h('p', { text: e.sub }) : null,
          live ? h('div.lvbar', h('i', { style: 'width:' + pct + '%' })) : null] : [h('h2', { text: c.name }), h('p', { text: 'No guide for this channel yet. OK tunes to it.' })]);
      hero.appendChild(txt);
      if (e && e.image) hero.appendChild(h('img.lvimg', { src: e.image, alt: '' }));
    }
    function draw() {
      const keep = PMC.focus.cur && PMC.focus.cur.dataset ? PMC.focus.cur.dataset.key : null;
      PMC.clear(grid); PMC.clear(hero);
      const chs = (S().channels || []).slice().sort((a, b) => (favs().indexOf(b.number) >= 0) - (favs().indexOf(a.number) >= 0) || a.number - b.number);
      if (!chs.length) { grid.appendChild(h('div.pmsg', h('h2', { text: S().online ? 'No channels yet' : 'Bridge not found' }), h('p', { text: S().online ? 'The guide is loading. This can take a minute after the Pi starts.' : 'Live TV needs the Raspberry Pi bridge. Settings › TV link shows what to do.' }))); return; }
      const nowS = Date.now() / 1000, ws = Math.floor(nowS / 1800) * 1800, we = ws + WIN;
      const ruler = h('div.lvrule', h('span.lvrn', { text: '' }), h('div.lvrt'));
      for (let t = ws; t < we; t += 1800) ruler.lastChild.appendChild(h('span', { style: 'left:' + ((t - ws) / WIN * 100) + '%', text: t === ws ? 'Now' : clock(t) }));
      grid.appendChild(ruler);
      chs.forEach(c => {
        const fav = favs().indexOf(c.number) >= 0;
        const evs = (c.later && c.later.length ? c.later : [c.now, c.next]).filter(Boolean);
        const row = h('div.lvrow', h('div.lvch', h('b', { text: String(c.number) }), h('span', { text: c.name }), fav ? h('i', { html: PMC.icon('star') }) : null)), track = h('div.lvtrack');
        const opt = async () => { const i = await PMC.menu({ title: c.name, items: [{ label: 'Watch', icon: 'play' }, { label: fav ? 'Remove favourite' : 'Make a favourite', icon: 'star' }] }); if (i === 0) tune(c); if (i === 1) { PMC.me.set('chfav', fav ? favs().filter(x => x !== c.number) : favs().concat(c.number)); draw(); } };
        const blocks = evs.filter(e => e.end > ws && e.start < we);
        if (!blocks.length) blocks.push({ title: c.now ? c.now.title : 'Watch ' + c.name, start: ws, end: we, none: true });
        blocks.forEach((e, i) => {
          const l = Math.max(e.start, ws), r = Math.min(e.end, we), live = e.start <= nowS && e.end > nowS;
          track.appendChild(PMC.f(h('button.lvb' + (live ? '.on' : ''), { data: { key: 'c' + c.number + '-' + i }, style: 'left:' + ((l - ws) / WIN * 100) + '%;width:' + ((r - l) / WIN * 100) + '%' },
            h('b', { text: e.title }), e.none ? null : h('small', { text: clock(e.start) })),
            { ok: () => tune(c), focus: () => paint(c, e.none ? c.now : e), opt }));
        });
        row.appendChild(track); grid.appendChild(row);
      });
      const ss = S().streams || [];
      if (ss.length) {
        grid.appendChild(h('h2.sh2', { text: 'Streams' }));
        ss.forEach(s => grid.appendChild(h('div.lvrow', h('div.lvch', h('b', { html: PMC.icon('play') }), h('span', { text: s.name })), h('div.lvtrack', PMC.f(h('button.lvb.on', { data: { key: s.id }, style: 'left:0;width:100%' }, h('b', { text: 'Watch ' + s.name })), { ok: () => PMC.player(s.url, s.name), focus: () => paint({ name: s.name }, null) })))));
      }
      const t = keep && PMC.$('[data-key="' + keep + '"]', grid);
      PMC.focus.set(t || PMC.$('.lvb.on', grid) || PMC.$('.lvb', grid), { quiet: true, instant: true });
    }
    draw();
    const o1 = B().on('channels', () => { if (!PMC.layers.count) draw(); });
    const iv = setInterval(() => { if (!PMC.layers.count) draw(); }, 60000), op = PMC.on('pref', e => { if (e.key === 'clock24') draw(); });
    return { el, back: PMC.backDefault, destroy() { o1(); op(); clearInterval(iv); head._stop(); } };
  });

  // ---- Photos: a contact sheet. Small pictures edge to edge; the name shows on the one you are on
  PMC.appScene('photos', (params, el) => {
    const hud = h('span.hud'), slide = PMC.f(h('button.abtn', { data: { key: 'ss' } }, h('span', { html: PMC.icon('play') }), h('b', { text: 'Slideshow' })), { ok: () => view(0, true) });
    const head = PMC.appHead('Photos', 'photo', h('span.hx', hud, slide));
    const body = h('div.abody', { 'data-scroll': 'v' });
    el.appendChild(h('div.app.photos', head, body));
    let photos = [];
    slide.style.display = 'none';
    const empty = () => h('div.pmsg', h('h2', { text: 'No photos yet' }), h('p', { text: 'Send some from your phone: Settings › Phone remote, then Photos. Or put them in the PMC TV Photos folder on the Pi.' }),
      h('div.pacts', PMC.f(h('button.btn.pri', { text: 'Phone remote' }), { ok: () => PMC.go('/settings/remote') })));
    PMC.api('/photos').then(r => {
      if (!body.isConnected) return;
      photos = (r && r.photos) || []; PMC.clear(body);
      if (!photos.length) { body.appendChild(empty()); return PMC.focus.set(PMC.$('.btn', body), { quiet: true, instant: true }); }
      hud.append(h('b', { text: String(photos.length) }), document.createTextNode(photos.length === 1 ? ' photo' : ' photos')); slide.style.display = '';
      const g = h('div.pwall');
      photos.forEach((p, i) => g.appendChild(PMC.f(h('button.pc', { data: { key: 'p' + i } }, h('img.pthumb', { src: p.url, alt: '', loading: 'lazy' }), h('span.pcn', { text: p.name.replace(/\.[^.]+$/, '') })), { ok: () => view(i, false) })));
      body.appendChild(g); PMC.focus.set(PMC.$('.pc', g), { quiet: true, instant: true });
    });
    function view(i, play) {
      const img = h('img.vimg'), cap = h('div.vcap'); let t = null, idx = i, on = play, dx = 1;
      const show = n => { idx = (n + photos.length) % photos.length; img.style.animation = 'none'; void img.offsetWidth; img.src = photos[idx].url; img.style.animation = ''; img.style.transformOrigin = ['20% 30%', '80% 40%', '30% 80%', '70% 70%'][idx % 4]; cap.textContent = (idx + 1) + ' of ' + photos.length; };
      const timer = () => { clearInterval(t); if (on) t = setInterval(() => show(idx + 1), 8000); };
      const layer = PMC.overlay('viewer', h('div.vwrap', img, cap, h('div.vhint', { text: 'Left and Right to change · OK to ' + 'play or pause' })), { noFirst: true, key: k => {
        if (k === 'left') { show(idx - 1); timer(); return true; } if (k === 'right') { show(idx + 1); timer(); return true; }
        if (k === 'ok' || k === 'play') { on = !on; timer(); PMC.toast(on ? 'Slideshow playing' : 'Paused', { icon: on ? 'play' : 'pause', ms: 1500 }); return true; }
        if (k === 'back') return false; return k !== 'options' && k !== 'quick' && k !== 'power' && k !== 'home' && k !== 'volup' && k !== 'voldown' && k !== 'mute'; } });
      PMC.keepAwake++; show(idx); timer();
      const c = layer.close; layer.close = q => { PMC.keepAwake--; clearInterval(t); c(q); };
    }
    return { el, back: PMC.backDefault, destroy() { head._stop(); }, key: k => (k === 'up' || k === 'down' || k === 'left' || k === 'right') && !PMC.$('.pmsg', body) ? false : false };
  });

  // ---- Radio: the Radio Browser directory, played straight from the station
  const R = PMC.radio = { audio: null, station: null, hls: null };
  R.play = async st => {
    R.stop(); R.station = st; R.audio = R.audio || new Audio(); R.audio.crossOrigin = 'anonymous';
    PMC.emit('radio', st);
    try { R.hls = await attach(R.audio, st.url_resolved || st.url); const p = R.audio.play(); if (p && p.catch) await p.catch(() => { throw new Error('play'); }); }
    catch (e) { PMC.toast(st.name + ' will not play. Try another.', { icon: 'warn', bad: true }); R.station = null; PMC.emit('radio', null); }
  };
  R.stop = () => { if (R.audio) { try { R.audio.pause(); } catch (e) {} R.audio.removeAttribute('src'); R.audio.load && R.audio.load(); } if (R.hls) { R.hls.destroy(); R.hls = null; } R.station = null; PMC.emit('radio', null); };
  const GENRES = [['uk', 'UK', 'countrycode=GB'], ['pop', 'Pop', 'tag=pop&countrycode=GB'], ['rock', 'Rock', 'tag=rock'], ['dance', 'Dance', 'tag=dance'], ['jazz', 'Jazz', 'tag=jazz'], ['classical', 'Classical', 'tag=classical'], ['news', 'News', 'tag=news&countrycode=GB'], ['chill', 'Chill', 'tag=chillout'], ['world', 'World', '']];

  PMC.appScene('radio', (params, el) => {
    const head = PMC.appHead('Radio', 'radio');
    const genres = h('div.rg'), body = h('div.abody', { 'data-scroll': 'v' }), now = h('div.rnow');
    el.appendChild(h('div.app.radio', head, genres, body, now));
    let genre = PMC.me.get('radioGenre', 'uk'), token = 0;
    const favs = () => PMC.me.get('radioFav', []) || [];
    const paintNow = st => {
      PMC.clear(now); now.classList.toggle('on', !!st);
      if (!st) return;
      now.appendChild(h('span.eq', h('i'), h('i'), h('i'), h('i'), h('i'))); now.appendChild(h('div.ntx', h('small', { text: 'On air' }), h('b', { text: st.name }), h('small', { text: [st.country, st.tags && st.tags.split(',')[0]].filter(Boolean).join(' · ') })));
      now.appendChild(PMC.f(h('button.btn', { text: 'Stop', data: { key: 'stop' } }), { ok: () => { R.stop(); PMC.focus.set(PMC.$('.st', body) || PMC.$('.gl.on', genres), { quiet: true }); } }));
    };
    const off = PMC.on('radio', paintNow);

    GENRES.concat([['fav', 'Favourites', '']]).forEach(([id, label]) => genres.appendChild(PMC.f(h('button.gl' + (id === genre ? '.on' : ''), { data: { key: 'g-' + id } }, h('i'), h('span', { text: label })), { ok: () => { genre = id; PMC.me.set('radioGenre', id); PMC.$$('.gl', genres).forEach(c => c.classList.toggle('on', c.dataset.key === 'g-' + id)); load(); }, quiet: true })));

    function tiles(list) {
      PMC.clear(body);
      if (!list.length) { body.appendChild(h('div.pmsg', h('h2', { text: genre === 'fav' ? 'No favourites yet' : 'No stations came back' }), h('p', { text: genre === 'fav' ? 'Press Options on a station to make it a favourite.' : 'Check the internet, or try another kind of music.' }))); return; }
      const g = h('div.rst'); const isF = s => favs().some(f => f.id === s.stationuuid);
      list.forEach(s => {
        const art = h('span.sl', s.favicon ? h('img', { src: s.favicon, alt: '', onerror: "this.style.display='none'" }) : null, h('b', { text: (s.name[0] || '♪').toUpperCase() }));
        const sub = [s.country, s.tags && s.tags.split(',')[0]].filter(Boolean).join(' · ');
        g.appendChild(PMC.f(h('button.st', { data: { key: s.stationuuid } }, art, h('span.sx', h('b', { text: s.name }), h('small', { text: sub })), isF(s) ? h('i', { html: PMC.icon('star') }) : null), { ok: () => R.play(s),
          opt: async () => { const i = await PMC.menu({ title: s.name, items: [{ label: 'Play', icon: 'play' }, { label: isF(s) ? 'Remove favourite' : 'Make a favourite', icon: 'star' }] }); if (i === 0) R.play(s);
            if (i === 1) { const f = isF(s) ? favs().filter(x => x.id !== s.stationuuid) : favs().concat({ id: s.stationuuid, station: s }); PMC.me.set('radioFav', f); if (genre === 'fav') load(); else { PMC.toast(isF(s) ? 'Favourite saved' : 'Removed', { icon: 'star' }); const t = PMC.$('[data-key="' + s.stationuuid + '"]', body); if (t) { const star = PMC.$('i', t); if (isF(s) && !star) t.appendChild(h('i', { html: PMC.icon('star') })); if (!isF(s) && star) star.remove(); } } } } }));
      });
      body.appendChild(g);
    }
    async function load() {
      const mine = ++token; PMC.clear(body); body.appendChild(h('div.loading', h('i.spin'), h('b', { text: 'Finding stations' })));
      if (genre === 'fav') { tiles(favs().map(f => f.station)); return focusFirst(); }
      const q = (GENRES.find(g => g[0] === genre) || GENRES[0])[2];
      try {
        const r = await fetch('https://all.api.radio-browser.info/json/stations/search?' + (q ? q + '&' : '') + 'order=clickcount&reverse=true&hidebroken=true&limit=30&codec=MP3', { cache: 'no-store' });
        let list = await r.json(); if (mine !== token) return;
        const seen = {}; list = list.filter(s => s.url_resolved && !seen[s.name.trim().toLowerCase()] && (seen[s.name.trim().toLowerCase()] = 1)).slice(0, 24);
        tiles(list);
      } catch (e) { if (mine !== token) return; PMC.clear(body); body.appendChild(h('div.pmsg', h('h2', { text: 'Could not reach the radio directory' }), h('p', { text: 'Check the TV is online, then try again.' }), h('div.pacts', PMC.f(h('button.btn.pri', { text: 'Try again' }), { ok: load })))); }
      focusFirst();
    }
    function focusFirst() { const t = PMC.$('.st', body) || PMC.$('.btn', body); if (t && PMC.layers.top() && PMC.layers.top().el === el) PMC.focus.set(PMC.$('.gl.on', genres) || t, { quiet: true, instant: true }); }
    load(); paintNow(R.station);
    return {
      el, last: PMC.$('.gl.on', genres) || PMC.$('.gl', genres),
      key(k) {
        const F = PMC.focus, c = F.cur; if (!c) return false;
        if (genres.contains(c) && (k === 'up' || k === 'down')) { F.move(k, genres); return true; }
        if (k === 'down' && body.contains(c) && !F.move('down', body) && now.classList.contains('on')) { F.set(PMC.$('.btn', now)); return true; }
        if (k === 'up' && now.contains(c)) { F.set(PMC.$$('.st', body).pop() || PMC.$('.gl.on', genres)); return true; }
        if (k === 'up' && body.contains(c)) { F.move('up', body); return true; }
        return false;
      },
      back: PMC.backDefault, destroy() { off(); head._stop(); },
    };
  });
})();
