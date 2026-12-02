/* PMC TV apps: the TV's own apps (opened through the bridge), PMC's built-in apps, and websites added as apps.
   Logos are the real ones, as files in /logos/apps, on each app's own brand colour. */
(() => {
  'use strict';
  const T = (id, name, bg, file, fit, names, web, extra) => Object.assign({ id, name, kind: 'tv', bg, file, fit, names, web }, extra || {});
  const TV = [
    T('youtube', 'YouTube', '#FF0000', 'youtube.png', 'w', ['YouTube'], 'https://www.youtube.com/tv', { starter: 1 }),
    T('netflix', 'Netflix', '#141414', 'netflix.svg', 'h', ['Netflix'], 'https://www.netflix.com', { starter: 1, profiles: 1 }),
    T('primevideo', 'Prime Video', '#0779FF', 'primevideo.svg', 'w', ['Prime Video', 'Amazon Prime Video', 'Amazon'], 'https://www.primevideo.com', { starter: 1, profiles: 1, big: 1 }),
    T('disney', 'Disney+', '#113CCF', 'disney.png', 'w', ['Disney+', 'Disney Plus'], 'https://www.disneyplus.com', { starter: 1, profiles: 1 }),
    T('iplayer', 'BBC iPlayer', '#FF4C96', 'iplayer.svg', 'h', ['BBC iPlayer', 'iPlayer'], 'https://www.bbc.co.uk/iplayer', { starter: 1, stack: 1 }),
    T('bbcsounds', 'BBC Sounds', '#FFFFFF', 'bbcsounds.svg', 'h', ['BBC Sounds', 'Sounds'], 'https://www.bbc.co.uk/sounds', { stack: 1 }),
    T('itvx', 'ITVX', '#DEEB52', 'itvx.svg', 'h', ['ITVX', 'ITV Hub', 'ITV'], 'https://www.itv.com', { starter: 1, big: 1 }),
    T('channel4', 'Channel 4', '#AAFF89', 'channel4.svg', 'h', ['Channel 4', 'All 4', 'All4'], 'https://www.channel4.com', { starter: 1 }),
    T('my5', '5', '#FBF433', '5.svg', 'h', ['5', 'My5', 'Channel 5'], 'https://www.channel5.com', { starter: 1 }),
    T('stv', 'STV Player', '#000000', 'stv.png', 'w', ['STV Player', 'STV'], 'https://player.stv.tv'),
    T('now', 'NOW', 'radial-gradient(circle at 44% 62%,rgba(150,240,244,.65) 0%,rgba(150,240,244,0) 32%),linear-gradient(135deg,#0B7F85 0%,#06565B 55%,#032F33 100%)', 'now.svg', 'w', ['NOW', 'NOW TV', 'Now'], 'https://www.nowtv.com', { starter: 1 }),
    T('appletv', 'Apple TV', '#000000', 'appletv.svg', 'h', ['Apple TV', 'Apple TV+'], 'https://tv.apple.com', { big: 1 }),
    T('paramount', 'Paramount+', '#0064FF', 'paramount.png', 'w', ['Paramount+', 'Paramount Plus'], 'https://www.paramountplus.com'),
    T('pluto', 'Pluto TV', '#000000', 'pluto.png', 'w', ['Pluto TV'], 'https://pluto.tv'),
    T('plex', 'Plex', '#1F1F1F', 'plex.svg', 'h', ['Plex'], 'https://app.plex.tv', { big: 1 }),
    T('twitch', 'Twitch', '#9146FF', 'twitch.svg', 'h', ['Twitch'], 'https://www.twitch.tv'),
    T('dazn', 'DAZN', '#000000', 'dazn.svg', 'h', ['DAZN'], 'https://www.dazn.com'),
    T('bbcnews', 'BBC News', '#B80000', 'news.svg', 'w', ['BBC News'], 'https://www.bbc.co.uk/news'),
    T('spotify', 'Spotify', '#1ED760', 'spotify.svg', 'h', ['Spotify'], 'https://open.spotify.com', { starter: 1 }),
    T('applemusic', 'Apple Music', '#FFFFFF', 'applemusic.svg', 'h', ['Apple Music'], 'https://music.apple.com', { starter: 1, big: 1, stack: 1 }),
    T('amazonmusic', 'Amazon Music', '#05111F', 'amazonmusic.svg', 'h', ['Amazon Music'], 'https://music.amazon.co.uk', { big: 1 }),
    T('youtubemusic', 'YouTube Music', '#000000', 'youtubemusic.svg', 'h', ['YouTube Music'], 'https://music.youtube.com'),
    T('tiktok', 'TikTok', '#000000', 'tiktok.svg', 'h', ['TikTok'], 'https://www.tiktok.com'),
  ];
  // the waves behind a screen take an app's colour while you are on it; the ones whose tile is black give their logo's colour (approximate)
  const TINT = { netflix: '#E50914', primevideo: '#0779FF', iplayer: '#FF4C96', bbcsounds: '#FA6300', itvx: '#DEEB52', now: '#0B7F85', spotify: '#1ED760', amazonmusic: '#25D1DA', channel4: '#7EE0A0', stv: '#2D8CFF', appletv: '#BDBDB6', pluto: '#FFD500', plex: '#E5A00D', dazn: '#E0E000', youtubemusic: '#FF0000' };
  TV.forEach(a => { if (TINT[a.id]) a.tint = TINT[a.id]; });
  const BI = (id, name, icon, bg, fg, route, desc, extra) => Object.assign({ id, name, kind: 'builtin', icon, bg, fg: fg || '#FAFAF7', route, desc }, extra || {});
  const BUILTIN = [
    BI('livetv', 'Live TV', 'livetv', 'linear-gradient(160deg,#2E7D5A,#0E2A1F)', null, '/apps/live', 'Channels and what is on'),
    BI('browser', 'Browser', 'globe', 'linear-gradient(160deg,#3C74C2,#14294A)', null, '/apps/browser', 'Websites and search'),
    BI('photos', 'Photos', 'photo', 'linear-gradient(160deg,#C9AE63,#5E4D22)', null, '/apps/photos', 'Slideshows from your Pi'),
    BI('weather', 'Weather', 'cloudsun', 'linear-gradient(160deg,#2A93A3,#0D3A44)', null, '/apps/weather', 'Now and the week ahead'),
    BI('radio', 'Radio', 'radio', 'linear-gradient(160deg,#C65D49,#4D1E17)', null, '/apps/radio', 'Stations from around the world', { off: 1 }),
  ];
  const ORDER = ['livetv', 'youtube', 'netflix', 'primevideo', 'iplayer', 'bbcsounds', 'itvx', 'disney', 'channel4', 'my5', 'stv', 'now', 'appletv', 'paramount', 'pluto', 'plex', 'twitch', 'dazn', 'bbcnews',
    'bbcsounds', 'spotify', 'applemusic', 'amazonmusic', 'youtubemusic', 'tiktok', 'browser', 'photos', 'weather', 'radio'];

  const A = PMC.apps = { TV, BUILTIN, ALL: TV.concat(BUILTIN) };

  const webApps = () => (PMC.me.get('webapps', []) || []).map(w => ({ id: w.id, name: w.name, kind: 'web', bg: w.colour || '#1F1F1F', fg: PMC.lum(w.colour || '#1F1F1F') > .62 ? '#171717' : '#FAFAF7', web: w.url, letter: (w.name || '?')[0].toUpperCase() }));
  A.web = webApps;
  A.byId = id => A.ALL.concat(webApps()).find(a => a.id === id) || (PMC.games && PMC.games.LIST.find(g => g.id === id));

  const nameMatch = (a, l) => l.some(x => { const n = String(x.name || '').toLowerCase(); return a.names.some(w => { w = w.toLowerCase(); return n === w || (w.length > 3 && n.indexOf(w) >= 0); }); });
  // is the app on this TV? The TV's own app list says; with no list (TV not linked) the popular ones are assumed
  A.installed = a => {
    if (a.kind !== 'tv') return true;
    const l = PMC.bridge.state.apps;
    return l && l.length ? nameMatch(a, l) : !!a.starter;
  };
  A.knowsTV = () => !!(PMC.bridge.state.apps && PMC.bridge.state.apps.length);

  // what Home shows for this person: apps on the TV, built-ins, their websites; minus hidden, plus any they added by hand
  A.natural = a => a.kind === 'tv' ? !!a.starter && A.installed(a) : !a.off;
  A.shown = () => {
    const hidden = PMC.me.get('hidden', []), extra = PMC.me.get('extra', []);
    let list = A.ALL.filter(a => (A.natural(a) || extra.indexOf(a.id) >= 0) && hidden.indexOf(a.id) < 0).concat(webApps());
    const order = PMC.me.get('order', null) || ORDER;
    list.sort((x, y) => { const i = order.indexOf(x.id), j = order.indexOf(y.id); return (i < 0 ? 999 : i) - (j < 0 ? 999 : j); });
    if (PMC.dev.get('recentFirst') && !PMC.me.get('order', null)) {          // the ones used last come first (unless they arranged them by hand)
      const rec = PMC.me.get('recent', []).filter(id => list.some(a => a.id === id)).slice(0, 4);
      list = rec.map(id => list.find(a => a.id === id)).concat(list.filter(a => rec.indexOf(a.id) < 0));
    }
    return list;
  };
  A.used = id => { const r = PMC.me.get('recent', []).filter(x => x !== id); r.unshift(id); PMC.me.set('recent', r.slice(0, 12)); };
  A.isHidden = id => PMC.me.get('hidden', []).indexOf(id) >= 0;
  A.setVisible = (a, on) => {
    let hidden = PMC.me.get('hidden', []).filter(x => x !== a.id), extra = PMC.me.get('extra', []).filter(x => x !== a.id);
    const natural = A.natural(a);
    if (on && !natural) extra.push(a.id);
    if (!on) hidden.push(a.id);
    PMC.me.set('hidden', hidden); PMC.me.set('extra', extra);
  };
  A.move = (id, dir) => {
    const ids = A.shown().map(a => a.id), i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return false;
    ids.splice(j, 0, ids.splice(i, 1)[0]);
    PMC.me.set('order', ids); return true;
  };
  A.addWeb = (name, url, colour) => {
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    const w = PMC.me.get('webapps', []);
    w.push({ id: 'w' + Date.now().toString(36), name, url, colour: colour || PMC.COLOURS[w.length % 7] });
    PMC.me.set('webapps', w);
  };
  A.removeWeb = id => PMC.me.set('webapps', PMC.me.get('webapps', []).filter(w => w.id !== id));

  A.tintOf = a => { if (!a) return null; if (a.tint) return a.tint; const m = /#[0-9a-fA-F]{6}/.exec(a.bg || ''); return m && PMC.lum(m[0]) > .2 ? m[0] : null; };

  // ---- the picture on a tile ------------------------------------------------------------------------------------
  A.art = a => {
    const el = PMC.h('span.art');
    el.style.background = a.bg;
    const tn = A.tintOf(a); if (tn) el.dataset.tint = tn;
    el.style.color = a.fg || '#FAFAF7';
    if (a.file) el.appendChild(PMC.h('img.lg.' + (a.fit || 'w') + (a.big ? '.big' : '') + (a.stack ? '.stack' : ''), { src: '/logos/apps/' + a.file, alt: a.name, draggable: 'false' }));
    else if (a.svg) el.appendChild(PMC.h('span.bi.gsvg', { html: a.svg }));
    else if (a.kind === 'builtin' && a.icon) el.appendChild(PMC.h('span.bi.pi', { html: PMC.icon(a.icon) }, PMC.h('b.bt', { text: a.name })));   // PMC's own apps: a big PMC icon with the name on the tile
    else if (a.icon) el.appendChild(PMC.h('span.bi', { html: PMC.icon(a.icon) }));
    else if (a.letter) el.appendChild(PMC.h('span.bl', { text: a.letter }));
    return el;
  };

  // which of an app's own people to open (Netflix profile 1, 2, 3...), per person; 0 = ask in the app
  A.pick = id => (PMC.me.get('picks', {}) || {})[id] || 0;
  A.setPick = (id, n) => { const p = Object.assign({}, PMC.me.get('picks', {})); if (n) p[id] = n; else delete p[id]; PMC.me.set('picks', p); };

  // ---- opening an app ---------------------------------------------------------------------------------------------
  A.open = async (a, o) => {
    if (!a) return;
    A.used(a.id);
    if (a.kind === 'builtin') return PMC.go(a.route);
    if (a.route) return PMC.go(a.route);                                   // games
    if (a.kind === 'web') return PMC.openSite(a.web, a.name);
    const B = PMC.bridge;
    if (B.state.tv && B.launch(a.names, A.pick(a.id))) { PMC.toast('Opening ' + a.name, { icon: 'tv', ms: 4000 }); PMC.emit('app-open', a); return; }
    try {                                                                  // VIDAA's own launcher, if the TV's browser gives it to the page
      if (typeof window.Hisense_launchAppViaName === 'function') { window.Hisense_launchAppViaName(a.names[0]); return; }
      if (window.HiJsBridge && typeof window.HiJsBridge.launchApp === 'function') { window.HiJsBridge.launchApp(a.names[0]); return; }
    } catch (e) {}
    const acts = [{ label: 'Cancel', value: 'no' }];
    if (a.web) acts.push({ label: 'Open the website', value: 'web' });
    acts.push({ label: 'Link the TV', value: 'link', primary: true });
    const r = await PMC.dialog({ title: 'The TV is not linked yet', text: 'PMC TV needs the link to the TV to open ' + a.name + '. Settings › TV link shows what is missing.', icon: 'link', actions: acts, focus: acts.length - 1, cancel: 'no' });
    if (r === 'web') PMC.openSite(a.web, a.name); else if (r === 'link') PMC.go('/settings/tv');
  };

  // a website, opened in the TV's own browser (Back brings PMC TV up again)
  PMC.openSite = (url, name) => {
    if (PMC.browser && PMC.browser.open) return PMC.browser.open(url, name);
    location.assign(url);
  };

  // the phone remote shows the same apps this person sees, so tell the bridge whenever they change
  let pushT = 0;
  A.pushRemote = () => {
    clearTimeout(pushT);
    pushT = setTimeout(() => {
      if (!PMC.person || !PMC.bridge.state.online) return;
      const list = A.shown().filter(a => a.kind !== 'web').map(a => ({ id: a.id, name: a.name, kind: a.kind, bg: a.bg, fg: a.fg, logo: a.file ? '/logos/apps/' + a.file : null, fit: a.fit, icon: a.icon, svg: a.kind === 'builtin' ? a.svg : null, names: a.names || [] }));
      PMC.bridge.send({ t: 'osapps', list });
    }, 500);
  };
  PMC.bridge.on('status', A.pushRemote); PMC.bridge.on('apps', A.pushRemote); PMC.on('signin', A.pushRemote);
  PMC.on('pref', e => { if (e && /^p-/.test(e.scope) && /^(hidden|extra|order)$/.test(e.key)) A.pushRemote(); });
})();
