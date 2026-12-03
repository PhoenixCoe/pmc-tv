/* Settings: two columns that slide. The categories sit on the left; the one you are on shows its settings on the right.
   OK or Right goes in (the categories shrink to icons), Back comes out. */
(() => {
  'use strict';
  const { h } = PMC;
  const B = () => PMC.bridge, S = () => PMC.bridge.state;
  const CATS = [
    { id: 'picture', name: 'Picture', icon: 'image', tv: true },
    { id: 'sound', name: 'Sound', icon: 'volume', tv: true },
    { id: 'display', name: 'Look', icon: 'palette' },
    { id: 'menus', name: 'Menu sounds', icon: 'note' },
    { id: 'home', name: 'Home', icon: 'home' },
    { id: 'apps', name: 'Apps', icon: 'apps' },
    { id: 'rest', name: 'Rest', icon: 'rest' },
    { id: 'network', name: 'Network', icon: 'wifi' },
    { id: 'tv', name: 'TV link', icon: 'link' },
    { id: 'accounts', name: 'Accounts', icon: 'user' },
    { id: 'remote', name: 'Phone remote', icon: 'remote' },
    { id: 'power', name: 'Power', icon: 'power' },
    { id: 'about', name: 'About', icon: 'info' },
  ];
  const COLOUR_NAMES = ['Green', 'Burgundy', 'Gold', 'Red', 'Blue', 'Purple', 'Teal', 'Pink', 'White'];

  PMC.qrSvg = (text, dark, light) => {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + 3) + ' ' + (r + 3) + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + (n + 6) + ' ' + (n + 6) + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="' + (light || '#FAFAF7') + '"/><path d="' + d + '" fill="' + (dark || '#171717') + '"/></svg>';
  };
  PMC.remoteURL = async () => {
    const n = PMC.onPi ? await PMC.api('/net') : null;
    const port = location.port || '7171';
    return n && n.ip ? 'http://' + n.ip + ':' + port + '/remote/' : location.origin + '/remote/';
  };

  PMC.scene('settings', (params, el) => {
    const rail = PMC.rail('settings');
    const catsEl = h('div.scats'), panel = h('div.spanel', { 'data-scroll': 'v' }), head = h('h1.stitle');
    const root = h('div.set', rail, h('div.sbody', catsEl, h('div.scol', head, panel)));
    el.appendChild(root);
    let cat = CATS.find(c => c.id === params.cat) || CATS[0], deep = !!params.cat && !(CATS.find(c => c.id === params.cat) || {}).tv, painters = [], token = 0;

    // ---- the pieces a settings row is made of
    const paintAll = () => painters.forEach(p => p());
    const toggle = on => h('i.tg' + (on ? '.on' : ''), { 'aria-label': on ? 'On' : 'Off' });
    function row(o) {
      const val = h('span.rv');
      const b = h('button.srow' + (o.cls ? '.' + o.cls : ''), o.icon ? h('span.ri2', { html: PMC.icon(o.icon) }) : null, h('span.rt', h('b', { text: o.label }), o.sub ? h('small', { text: o.sub }) : null), val, o.chev ? h('span.rc', { html: PMC.icon('chevron') }) : null);
      const paint = () => {
        const v = typeof o.value === 'function' ? o.value() : o.value;
        PMC.clear(val);
        if (o.type === 'toggle') val.appendChild(toggle(!!v)); else if (v && v.nodeType) val.appendChild(v); else val.textContent = v == null ? '' : v;
      };
      paint(); painters.push(paint);
      return PMC.f(b, { ok: () => { if (o.ok) o.ok(b); paintAll(); }, adj: o.adj ? d => { o.adj(d); paintAll(); PMC.snd('move'); } : null, quiet: !!o.quiet });
    }
    const info = (label, value, bad) => h('div.sinfo' + (bad ? '.bad' : ''), h('span', { text: label }), h('b', { text: value }));
    const group = t => h('h3.sg', { text: t });
    const note = t => h('p.sn', { text: t });
    // a setting that is on/off
    const tgl = (label, key, sub, after) => row({ label, sub, type: 'toggle', value: () => PMC.dev.get(key), ok: () => { PMC.dev.set(key, !PMC.dev.get(key)); after && after(); }, adj: () => { PMC.dev.set(key, !PMC.dev.get(key)); after && after(); }, quiet: false });
    // a setting that is one of a few
    const pick = (label, key, opts, after, sub) => {
      const idx = () => Math.max(0, opts.findIndex(o => o[0] === PMC.dev.get(key)));
      const step = d => { PMC.dev.set(key, opts[(idx() + d + opts.length) % opts.length][0]); after && after(); };
      return row({ label, sub, value: () => opts[idx()][1], ok: () => step(1), adj: step });
    };
    const act = (label, sub, ok, o) => row(Object.assign({ label, sub, chev: true, ok }, o || {}));

    // ---- what each category holds
    const BUILD = {
      display: () => [
        pick('Theme', 'theme', [['dark', 'Dark'], ['colour', 'Colour']], () => PMC.applyLook(), 'Dark is black with soft waves. Colour fills the screen with your colour'),
        pick('Background', 'bg', [['waves', 'Waves'], ['plain', 'Plain black']], () => PMC.stage.waves(PMC.dev.get('bg') === 'waves', .8), 'Plain black is the kindest to an OLED'),
        pick('Tile size', 'tile', [[7, 'Small'], [6, 'Medium'], [5, 'Large']], () => PMC.applyLook(), 'Large shows fewer apps in a row'),
        pick('Text size', 'text', [[.9, 'Small'], [1, 'Medium'], [1.12, 'Large']], () => PMC.applyLook()),
        pick('Clock', 'clock24', [[true, '24-hour'], [false, '12-hour']]),
        tgl('Reduce motion', 'reduce', 'Fewer slides and fades', () => PMC.applyLook()),
      ],
      picture: () => [act('Picture', 'Mode, backlight, contrast and more, read from your TV', () => PMC.go('/tv/picture'), { icon: 'image' })],
      sound: () => [act('Sound', 'Mode, bass, equaliser and more, read from your TV', () => PMC.go('/tv/sound'), { icon: 'volume' })],
      menus: () => [
        tgl('Menu sounds', 'sounds', 'The soft taps when you move around'),
        pick('Menu volume', 'soundLevel', [[.5, 'Low'], [1, 'Medium'], [1.6, 'High']], () => { window.PMCSound && PMCSound.setLevel(PMC.dev.get('soundLevel')); PMC.snd('select'); }),
        tgl('Start-up sound', 'bootSound', 'The chime when PMC TV starts'),
        act('Play a sound', 'Check it on your speakers', () => PMC.snd('wake'), { chev: false }),
        note('Change the TV volume with the volume buttons on your remote.'),
      ],
      home: () => [
        tgl('Sources row', 'secSources', 'The TV and its inputs, at the top of Home'),
        tgl('Games row', 'secGames'),
        tgl('Shortcuts row', 'secShortcuts'),
        tgl('Recent apps first', 'recentFirst', 'The last few you opened move to the front'),
        act('Choose apps', 'Show, hide and add apps for ' + (PMC.person ? PMC.person.name : 'you'), () => PMC.go('/manage')),
        act('Reset app order', 'Back to the standard order', async () => { if (await PMC.confirm('Reset app order?', 'Your apps go back to the standard order.', 'Reset')) { PMC.me.set('order', null); PMC.toast('App order reset', { icon: 'check' }); } }, { chev: false }),
      ],
      apps: () => [
        act('Weather place', 'The town or city for the forecast', async () => { await PMC.pickPlace(); }, { chev: false, value: () => (PMC.dev.get('weatherPlace') || {}).name || 'Not set' }),
      ],
      rest: () => [
        pick('Screen saver', 'saver', PMC.saver.LIST, null, 'Press Rest now to see it. Black ones are kindest to an OLED'),
        pick('Rest after', 'rest', [[0, 'Never'], [5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes'], [30, '30 minutes']], null, 'How long with no button pressed'),
        pick('Turn the TV off after', 'standby', [[0, 'Never'], [10, '10 more minutes'], [15, '15 more minutes'], [30, '30 more minutes'], [60, '1 hour']], null, 'Once it has been resting'),
        tgl('Move the screen a little', 'shift', 'A few pixels every two minutes, to protect the OLED'),
        row({ label: 'Sleep timer', sub: 'Turns the TV off after this long. A reminder comes a minute before', value: () => { const m = PMC.overlays.sleep.minutes(); return m ? m + ' min left' : 'Off'; }, ok: () => PMC.overlays.sleep.cycle(1), adj: d => PMC.overlays.sleep.cycle(d) }),
        act('Rest now', '', () => setTimeout(PMC.rest, 200), { chev: false }),
      ],
      network: () => networkRows(),
      tv: () => tvRows(),
      accounts: () => accountRows(),
      remote: () => remoteRows(),
      power: () => [
        act('Rest', 'Starts the screen saver', () => setTimeout(PMC.rest, 200), { chev: false, icon: 'rest' }),
        act('Restart PMC TV', 'Reloads everything', () => PMC.shutdown(true), { chev: false, icon: 'refresh' }),
        act('Restart the Raspberry Pi', 'PMC TV is back in about a minute', async () => { if (await PMC.confirm('Restart the Raspberry Pi?', 'PMC TV is back in about a minute.', 'Restart')) { PMC.api('/power/restart', {}); PMC.toast('Restarting', { icon: 'refresh' }); } }, { chev: false, icon: 'device' }),
        h('div.sgap'),
        act('Shut down', 'Turns the TV off. Any button on the remote wakes it', () => PMC.shutdown(false), { chev: false, cls: 'danger', icon: 'power' }),
      ],
      about: () => aboutRows(),
    };

    // ---- Network
    function networkRows(rescan) {
      const out = [group('Connection'), h('div.sinfo', h('span', { text: 'Loading…' }))], mine = token;
      Promise.all([PMC.api('/net'), PMC.api('/wifi' + (rescan ? '?rescan=1' : ''))]).then(([n, w]) => {
        if (mine !== token) return;
        const rows = [group('Connection')];
        if (!n) rows.push(info('Pi', 'Not answering', true));
        else {
          rows.push(info('Status', n.online ? (n.ethernet ? 'Online, by cable' : n.managed === false ? 'Online' : 'Online, by Wi‑Fi') : 'Offline', !n.online));
          if (n.ip) rows.push(info('Address', n.ip));
          if (n.ssid) rows.push(info('Wi‑Fi', n.ssid));
        }
        rows.push(info('PMC TV address', location.host || '—'));
        if (n && n.managed !== false && w && w.networks) {
          rows.push(group('Wi‑Fi networks'));
          if (!w.networks.length) rows.push(note('No networks found. A cable is more reliable for a TV anyway.'));
          w.networks.forEach(x => rows.push(row({ label: x.ssid, sub: x.secure ? 'Needs a password' : 'Open', value: () => h('span.bars', { html: bars(x.signal) }), chev: false, ok: () => joinWifi(x) })));
          rows.push(act('Look again', 'Scans for networks', () => { PMC.toast('Looking…', { icon: 'wifi' }); ++token; painters = []; draw(networkRows(true)); }, { chev: false }));
        }
        draw(rows);
      });
      return out;
    }
    const bars = s => [20, 40, 60, 80].map((t, i) => '<i style="height:' + (.4 + i * .3) + 'rem" class="' + (s >= t ? 'on' : '') + '"></i>').join('');
    async function joinWifi(x) {
      let pw = '';
      if (x.secure) { pw = await PMC.ask({ title: x.ssid, hint: 'Wi‑Fi password', secret: true, max: 63 }); if (pw == null) return; }
      PMC.toast('Joining ' + x.ssid + '…', { icon: 'wifi', ms: 6000 });
      const r = await PMC.api('/wifi/connect', { ssid: x.ssid, password: pw });
      PMC.toast(r && r.ok ? 'Joined ' + x.ssid : 'Could not join ' + x.ssid + '. Check the password.', { icon: 'wifi', bad: !(r && r.ok) });
      render(cat, 0, true);
    }

    // ---- TV link: where it stands and what to do about it
    function tvRows() {
      const l = S().link || {}, st = l.status || 'unknown', rows = [];
      const label = { ok: 'Linked', nobridge: 'Bridge not found', notv: 'TV not found', auth: 'Not linked yet', cert: 'Certificate missing', tls: 'Secure link failed', pin: 'Waiting for the PIN', unknown: 'Checking…', tvoff: 'TV is off', wait: 'Linking…' }[st] || st;
      rows.push(group('Link'), info('Status', label, st !== 'ok' && st !== 'unknown'));
      if (l.why && st !== 'ok') rows.push(note(l.why));
      if (l.fix && l.fix.length && st !== 'ok') rows.push(h('ol.steps', l.fix.map(t => h('li', { text: t }))));
      if (st === 'ok') { rows.push(info('Volume', S().volume == null ? '—' : String(S().volume)), info('Input', (S().sources.find(q => String(q.id) === String(S().source)) || {}).name || '—'), info('Apps found', String(S().apps.length))); }
      if (st === 'ok') {
        const m = S().menus, cnt = k => m[k].status === 'ok' ? m[k].items.length + ' found' : m[k].status === 'wait' ? 'Asking…' : 'Not shared';
        rows.push(group('What your TV shares'),
          info('Picture settings', cnt('picture'), m.picture.status === 'none'), info('Sound settings', cnt('sound'), m.sound.status === 'none'),
          info('Volume and mute', S().volume == null ? 'Not shared' : 'Works', S().volume == null), info('Switch input', S().sources.length ? S().sources.length + ' found' : 'Not shared', !S().sources.length),
          info('Open apps on the TV', S().apps.length ? S().apps.length + ' found' : 'Not shared', !S().apps.length), info('Channel list', S().channels.length ? S().channels.length + ' found' : 'Not shared', !S().channels.length),
          info('Remote keys', 'Not tested here'));
      }
      rows.push(group('Actions'));
      if (S().online) {
        rows.push(act(st === 'ok' ? 'Link again' : 'Link the TV', 'The TV shows a 4-digit code; type it here', () => pairFlow(), { chev: false }));
        rows.push(act('Check the link', '', () => { B().check(); PMC.toast('Checking…', { icon: 'refresh' }); }, { chev: false }));
        if (st === 'ok') rows.push(act('Ask the TV for picture and sound again', '', () => { B().menuGet('picture'); B().menuGet('sound'); PMC.toast('Asking the TV…', { icon: 'refresh' }); setTimeout(() => render(cat, null, true), 6000); }, { chev: false }));
        if (st === 'ok') rows.push(act('Reload apps and inputs', '', () => { B().refresh(); PMC.toast('Asking the TV…', { icon: 'refresh' }); }, { chev: false }));
      }
      rows.push(act('Bridge address', B().address() || 'Not set', async () => { const v = await PMC.ask({ title: 'Bridge address', value: (B().address() || '').replace(/^ws:\/\//, ''), hint: 'The Raspberry Pi, e.g. 192.168.1.20', kind: 'url' }); if (v != null) { B().setAddress(v); PMC.toast('Trying ' + (v || 'default'), { icon: 'link' }); } }, { chev: false }));
      return rows;
    }
    PMC.pairFlow = pairFlow;
    async function pairFlow() {
      if (!S().online) return PMC.notice('Bridge not found', 'PMC TV cannot reach the bridge on the Raspberry Pi. Check the Pi is on, then try again.', 'link');
      B().pairStart();
      PMC.toast('Look at the TV for a 4-digit code', { icon: 'tv', ms: 6000 });
    }
    const offPair = B().on('pair', async m => {
      if (m.step === 'pin') {
        const pin = await PMC.ask({ title: 'Code from the TV', kind: 'num', max: 4, hint: 'The TV is showing 4 digits' });
        if (pin) B().pairPin(pin);
      } else if (m.step === 'done') PMC.toast('The TV is linked', { icon: 'check' });
      else if (m.step === 'fail') PMC.toast(m.why || 'That did not work', { icon: 'warn', bad: true, ms: 6000 });
    });
    const offLink = B().on('link', () => { if (cat.id === 'tv') render(cat, null, true); });

    // ---- Accounts
    const auth = async p => { if (!p.pin) return ''; const pin = await PMC.ask({ kind: 'pin', secret: true, title: p.name + '’s PIN', hint: 'Type your 4-digit PIN' }); return pin; };
    async function change(p, body, okMsg) {
      const a = await auth(p); if (a == null) return;
      const r = await PMC.api('/profiles/update', Object.assign({ id: p.id, auth: a }, body));
      if (r && r.ok) { await PMC.loadPeople(); PMC.person = PMC.profiles.find(x => x.id === p.id) || PMC.person; PMC.applyLook(); PMC.toast(okMsg, { icon: 'check' }); render(cat, null, true); }
      else PMC.toast(r && r.error === 'auth' ? 'That PIN is not right' : r && r.error === 'taken' ? 'Someone already has that name' : 'That did not work', { icon: 'warn', bad: true });
    }
    function accountRows() {
      const p = PMC.person; if (!p) return [note('Pick who is watching first.')];
      const many = PMC.profiles.length, ci = Math.max(0, PMC.COLOURS.indexOf(p.colour));
      const rows = [h('div.sme', PMC.avatar(p, 'big'), h('div', h('b', { text: p.name }), h('small', { text: p.pin ? 'Locked with a PIN' : 'No PIN' })))];
      rows.push(group('Your profile'));
      rows.push(act('Name', '', async () => { const v = await PMC.ask({ title: 'Name', value: p.name, max: 16 }); if (v && v.trim()) change(p, { name: v.trim() }, 'Name changed'); },
        { chev: false, icon: 'pen', value: p.name }));
      rows.push(act('Colour', '', async () => { const i = await PMC.menu({ title: 'Colour', items: PMC.COLOURS.map((c, i) => ({ label: COLOUR_NAMES[i], icon: c === p.colour ? 'check' : null })) }); if (i >= 0) change(p, { colour: PMC.COLOURS[i] }, 'Colour changed'); },
        { chev: false, icon: 'theme', value: () => h('span.cval', h('i.sw2.on', { style: 'background:' + p.colour }), COLOUR_NAMES[ci]) }));
      // one row for the PIN: with none it asks for one, with one it offers to change or take it off
      const newPin = async () => { const pin = await PMC.ask({ kind: 'pin', title: p.pin ? 'New PIN' : 'Choose a PIN', hint: 'Four digits' }); if (pin) change(p, { pin }, 'PIN saved'); };
      rows.push(act('PIN', p.pin ? 'Whoever picks you types it first' : 'Keeps your profile private', async () => {
        if (!p.pin) return newPin();
        const i = await PMC.menu({ title: 'PIN', items: [{ label: 'Change PIN', icon: 'lock' }, { label: 'Take the PIN off', icon: 'close' }] });
        if (i === 0) newPin(); else if (i === 1) change(p, { pin: null }, 'PIN removed');
      }, { chev: false, icon: 'lock', value: p.pin ? 'On' : 'Off' }));
      rows.push(group('This TV'));
      rows.push(act('Switch profile', 'Back to Who’s watching', () => PMC.signOut(), { chev: false, icon: 'user' }));
      if (many < 6) rows.push(act('Add a profile', 'For someone else who uses this TV', () => PMC.go('/setup?add'), { chev: false, icon: 'plus', value: many + ' of 6' }));
      if (many > 1) {
        rows.push(h('div.sgap'));
        rows.push(act('Delete ' + p.name, 'Their apps, bookmarks and scores go too', async () => {
          if (!(await PMC.confirm('Delete ' + p.name + '?', 'This cannot be undone.', 'Delete', { icon: 'trash', danger: true, yesIcon: 'trash' }))) return;
          const a = await auth(p); if (a == null) return;
          const r = await PMC.api('/profiles/delete', { id: p.id, auth: a });
          if (r && r.ok) { await PMC.loadPeople(); PMC.signOut(); } else PMC.toast('That PIN is not right', { icon: 'warn', bad: true });
        }, { chev: false, cls: 'danger', icon: 'trash' }));
      }
      return rows;
    }

    // ---- Phone remote
    function remoteRows() {
      const box = h('div.qrbox'), url = h('b.qrurl', { text: '…' }), mine = token;
      PMC.remoteURL().then(u => { if (mine !== token) return; box.innerHTML = PMC.qrSvg(u); url.textContent = u.replace(/^http:\/\//, ''); });
      return [h('div.remote', box, h('div.rtxt', h('h2', { text: 'Scan with your phone' }), h('ol.steps', [h('li', { text: 'Join the same Wi‑Fi as the TV' }), h('li', { text: 'Scan this, or type the address' }), h('li', { text: 'Add it to your home screen' })]), url)),
        info('Phone remote', S().online ? 'Ready' : 'Bridge not found', !S().online)];
    }

    // ---- About
    function aboutRows() {
      const errs = (window.__pmcErrors || []).length;
      return [
        group('PMC TV'),
        info('Version', PMC.version || 'Development'),
        info('Address', location.host || 'Local file'),
        info('Bridge', S().online ? 'Connected' : 'Not found', !S().online),
        info('TV link', S().tv ? 'Linked' : 'Not linked', !S().tv),
        info('Graphics', PMC.stage.glOK && PMC.stage.glOK() ? 'WebGL2' : 'Basic'),
        info('Problems seen', errs ? String(errs) : 'None', !!errs),
        group('Actions'),
        act('Check for updates', 'Reloads when a new version is out', async () => {
          PMC.toast('Looking…', { icon: 'refresh' });
          try { const t = await (await fetch('/index.html?t=' + Date.now(), { cache: 'no-store' })).text(); const live = (/core\.js\?v=([\w.]+)/.exec(t) || [])[1], mine = (/v=([\w.]+)/.exec((document.querySelector('script[src*="core.js"]') || {}).src || '') || [])[1];
            if (live && mine && live !== mine) location.reload(); else PMC.toast('You have the latest', { icon: 'check' }); } catch (e) { PMC.toast('Could not look', { icon: 'warn', bad: true }); } }, { chev: false }),
        act('Run setup again', 'Your profiles stay', () => PMC.go('/setup?again'), { chev: false }),
        act('Reset TV settings', 'Look, sound and rest go back to the start', async () => { if (await PMC.confirm('Reset TV settings?', 'Colour, sound and rest go back to how they were. Profiles stay.', 'Reset', { danger: true })) { const d = PMC.scope('dev'); Object.keys(d.all()).forEach(k => d.del(k)); PMC.applyLook(); PMC.stage.waves(true, .8); PMC.toast('Reset', { icon: 'check' }); render(cat, null, true); } }, { chev: false, cls: 'danger' }),
      ];
    }

    // ---- drawing
    function draw(rows) {
      PMC.clear(panel);
      rows.forEach(r => panel.appendChild(r));
    }
    function render(c, keepIdx, again) {
      token++;
      cat = c; head.textContent = c.name; root.dataset.cat = c.id;
      painters = [];
      const rows = BUILD[c.id] ? BUILD[c.id]() : [];
      let idx = keepIdx;
      if (keepIdx === null && PMC.focus.cur && panel.contains(PMC.focus.cur)) idx = PMC.$$('.srow', panel).indexOf(PMC.focus.cur);
      PMC.clear(panel);
      rows.forEach(r => panel.appendChild(r));
      if (!again) panel.scrollTop = 0;
      if (idx != null && idx >= 0 && deep) { const all = PMC.$$('.srow', panel); const t = all[Math.min(idx, all.length - 1)]; if (t) PMC.focus.set(t, { quiet: true, instant: true }); }
    }
    const catBtns = CATS.map(c => PMC.f(h('button.scat' + (c.id === cat.id ? '.cur' : ''), { data: { key: c.id } }, h('span.icw', { html: PMC.icon(c.icon) }), h('span.cl', { text: c.name })), {
      ok: () => (c.tv ? PMC.go('/tv/' + c.id) : enter()), focus: () => { if (!deep && c !== cat) { render(c); } catBtns.forEach((b, i) => b.classList.toggle('cur', CATS[i] === c)); }, quiet: true }));
    // the panel leans like the main sidebar, so each button sits a little further left the lower it is
    catBtns.forEach((b, i) => { b.style.setProperty('--i', i); b.style.marginLeft = (1.1 - (5.6 + i * 4.05 + 1.85) / 6).toFixed(2) + 'rem'; catsEl.appendChild(b); });

    function setUrl(p) { try { history.replaceState({ p }, '', p); PMC.path = p; } catch (e) {} }
    function enter() {
      const first = PMC.$('.srow', panel); if (!first) return;
      deep = true; root.classList.add('deep'); setUrl('/settings/' + cat.id); PMC.focus.set(first);
    }
    function leave() { deep = false; root.classList.remove('deep'); setUrl('/settings'); const b = catBtns[CATS.indexOf(cat)]; PMC.focus.set(b, { quiet: true }); }

    render(cat);
    if (deep) root.classList.add('deep');
    if (params.cat && !deep) setTimeout(() => { const f = PMC.focus.cur; if (root.isConnected && (!f || rail.contains(f))) PMC.focus.set(catBtns[CATS.indexOf(cat)], { quiet: true, instant: true }); }, 120);
    const inst = {
      el,
      last: deep ? null : catBtns[CATS.indexOf(cat)],
      key(k) {
        const F = PMC.focus, cur = F.cur;
        if (!cur) return false;
        if (rail.contains(cur)) { if (k === 'right') { F.set(catBtns[CATS.indexOf(cat)]); return true; } return false; }
        if (catsEl.contains(cur)) {
          if (k === 'up' || k === 'down') { F.move(k, catsEl); return true; }
          if (k === 'left') { F.set(PMC.$('.ri.cur', rail) || PMC.$('.ri', rail)); return true; }
          if (k === 'right') { const c = CATS[catBtns.findIndex(b => b === cur)]; if (c && c.tv) PMC.go('/tv/' + c.id); else enter(); return true; }
          return false;
        }
        if (panel.contains(cur)) {
          if (k === 'up' || k === 'down') { F.move(k, panel); return true; }
          if (k === 'left' && !cur._adj) { leave(); return true; }
          if (k === 'right' && !cur._adj) return true;
        }
        return false;
      },
      back() { if (deep) { PMC.snd('back'); leave(); return true; } return PMC.backDefault(); },
      destroy() { offPair(); offLink(); if (rail._off) rail._off(); },
    };
    if (deep) setTimeout(() => { const f = PMC.$('.srow', panel); if (f) PMC.focus.set(f, { quiet: true, instant: true }); else leave(); }, 30);
    // keep the TV link and network panels live
    const offStatus = B().on('status', () => { if (cat.id === 'tv' || cat.id === 'about') render(cat, null, true); });
    const d0 = inst.destroy; inst.destroy = () => { offStatus(); d0(); };
    return inst;
  });
})();
