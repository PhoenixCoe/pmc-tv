/* First-time setup, and adding a person. One question on each screen, big and centred, with Back and Next always in the same place.
   /setup          the whole thing, the first time
   /setup?again    everything but making a profile (from Settings › About)
   /setup?add      only making a profile (from Who's watching) */
(() => {
  'use strict';
  const { h } = PMC;
  const A = () => PMC.apps, B = () => PMC.bridge, S = () => PMC.bridge.state;
  const COLOUR_NAMES = ['Green', 'Burgundy', 'Gold', 'Red', 'Blue', 'Purple', 'Teal', 'Pink', 'White'];
  const PROFILE = ['profile'];

  PMC.scene('setup', (params, el) => {
    const q = (PMC.path.split('?')[1] || '');
    const mode = /\badd\b/.test(q) ? 'add' : /\bagain\b/.test(q) ? 'again' : 'first';
    const ids = mode === 'add' ? PROFILE : mode === 'again' ? ['look', 'network', 'link', 'remote', 'done'] : ['hi', 'profile', 'more', 'look', 'network', 'link', 'apps', 'remote', 'done'];
    const asks = ids.filter(i => i !== 'hi' && i !== 'done' && i !== 'more');
    const st = { name: '', colour: PMC.COLOURS.find(c => !PMC.profiles.some(p => p.colour === c)) || PMC.COLOURS[0], pin: '' };
    let idx = 0, offs = [], made = null, busy = false, cur = null, extra = false;
    const nextColour = () => PMC.COLOURS.find(c => !PMC.profiles.some(p => p.colour === c)) || PMC.COLOURS[0];
    const prog = h('ol.su-prog'), main = h('main.su-main'), foot = h('footer.su-nav');
    el.appendChild(h('div.setup', h('img.wmark', { src: '/logos/pmc-mark-white.svg', alt: 'PMC' }), main, prog));

    const btn = (label, ok, cls) => PMC.f(h('button.btn' + (cls ? '.' + cls : ''), { text: label }), { ok });
    const ico = (n, cls) => h('span.sui' + (cls ? '.' + cls : ''), { html: PMC.icon(n) });

    // a row of pick-one tiles: [[value, label]]. Picking one marks it and calls set(value); the label can be a function so a tile can reword itself.
    const radio = (items, now, set, small) => {
      const g = h('div.su-tiles' + (small ? '.sm' : '')), tiles = [];
      items.forEach(([v, label], n) => {
        const text = h('b', { text: typeof label === 'function' ? label() : label }), ck = h('span.su-ck');
        const t = PMC.f(h('button.su-tile', { data: { key: 't' + n } }, text, ck), { ok: async () => {
          const r = await set(v); if (r === false) return;
          tiles.forEach(x => x.paint()); if (typeof label === 'function') text.textContent = label();
        } });
        t.paint = () => { const on = now() === v; t.classList.toggle('on', on); ck.innerHTML = on ? PMC.icon('check') : ''; };
        t.paint(); tiles.push(t); g.appendChild(t);
      });
      g.selected = () => tiles.find(t => t.classList.contains('on')) || tiles[0];
      return g;
    };
    const swatches = (curc, pick) => {
      const g = h('div.swgrid');
      PMC.COLOURS.forEach((c, i) => g.appendChild(PMC.f(h('button.swb' + (c === curc ? '.on' : ''), { style: 'background:' + c, title: COLOUR_NAMES[i], data: { key: 'c' + i } }, h('span.swt', { html: PMC.icon('check') })),
        { ok: () => { pick(c); PMC.$$('.swb', g).forEach((b, j) => b.classList.toggle('on', PMC.COLOURS[j] === c)); } })));
      g.selected = () => PMC.$('.swb.on', g) || PMC.$('.swb', g);
      return g;
    };
    const group = (label, body) => h('div.su-grp', h('div.su-gl', { text: label }), body);
    const status = (_k, text, sub) => h('div.stat', h('div', h('b', { text }), sub ? h('small', { text: sub }) : null));

    // ---- the screens. Each returns { title, sub, body, focus, label, wide, next }
    const STEPS = {
      hi: () => ({ title: 'Hi. This is PMC TV.', sub: 'A few quick questions to set it up. It takes about two minutes.', mark: true, label: 'Let’s go' }),

      // everything a person needs, on one screen: their picture changes as they type and pick, so it is clear what they are making
      profile: () => {
        const prev = h('div.pprev'), paintPrev = () => { PMC.clear(prev); prev.appendChild(PMC.avatar({ name: st.name || '?', colour: st.colour }, 'big')); };
        const f = PMC.f(h('button.su-field', { data: { key: 'name' } }), { ok: async () => { const v = await PMC.ask({ title: 'Your name', value: st.name, max: 16, hint: 'Up to 16 letters' }); if (v != null) { st.name = v.trim(); paint(); } } });
        const paint = () => { f.textContent = st.name || 'Your first name'; f.classList.toggle('empty', !st.name); paintPrev(); };
        const sw = swatches(st.colour, c => { st.colour = c; paintPrev(); });
        const pin = radio([['none', 'No PIN'], ['pin', () => st.pin ? 'PIN is set' : 'Add a PIN']], () => st.pin ? 'pin' : 'none', async v => {
          if (v === 'none') { st.pin = ''; return; }
          const p = await PMC.ask({ kind: 'pin', title: 'Choose a PIN', hint: 'Four digits' });
          if (!p) return false; st.pin = p;
        });
        paint();
        const form = h('div.su-form', group('Name', f), group('Colour', sw), group('PIN, if you want one', pin));
        return { title: mode === 'add' || extra ? 'Add someone.' : 'Make your profile.', sub: 'Apps, bookmarks and scores are kept for each person.', body: h('div.su-prof', prev, form), focus: f, label: 'Create',
          next: () => { if (!st.name) { PMC.toast('Type a name first', { icon: 'warn', bad: true }); PMC.focus.set(f); return false; } return createProfile(); } };
      },

      // everyone who will use the TV: add as many people as you like, then carry on
      more: () => {
        const row = h('div.su-people'), paint = () => {
          PMC.clear(row);
          PMC.profiles.forEach(p => row.appendChild(h('div.su-person', PMC.avatar(p, 'big'), h('b', { text: p.name }))));
        };
        paint();
        const add = PMC.profiles.length < 6 ? btn('Add another person', () => { extra = true; st.name = ''; st.pin = ''; st.colour = nextColour(); show(ids.indexOf('profile')); }, 'wi') : null;
        return { title: 'Anyone else?', sub: 'Each person gets their own colour, apps and scores.', body: h('div.su-col', row, add ? h('div.su-add', add) : null),
          focus: add || undefined, label: () => PMC.profiles.length > 1 ? 'Next' : 'Just me' };
      },

      look: () => {
        const bg = radio([['waves', 'Waves'], ['plain', 'Plain black']], () => PMC.dev.get('bg'), v => { PMC.dev.set('bg', v); PMC.stage.waves(v === 'waves', .8); });
        return { title: 'Pick a look.', sub: '', body: h('div.su-col', group('Background', bg)), focus: bg.selected() };
      },

      network: () => {
        const body = h('div.su-col', status('mid', 'Checking…'));
        PMC.api('/net').then(async n => {
          if (!body.isConnected) return;
          PMC.clear(body);
          if (n && n.online) body.appendChild(h('div.su-chip', status('ok', n.ethernet ? 'Online, by cable' : n.managed === false ? 'Online' : 'Online, by Wi‑Fi', n.ip || '')));
          else if (n && n.managed !== false) {
            body.appendChild(h('div.su-chip', status('bad', 'Not online', 'Pick a Wi‑Fi network, or plug in a cable.')));
            const w = await PMC.api('/wifi'); if (!body.isConnected) return;
            const list = h('div.su-wifis');
            ((w && w.networks) || []).slice(0, 6).forEach(x => list.appendChild(PMC.f(h('button.su-tile.sm', h('b', { text: x.ssid }), h('small', { text: x.secure ? 'Password' : 'Open' })), { ok: async () => {
              let pw = ''; if (x.secure) { pw = await PMC.ask({ title: x.ssid, hint: 'Wi‑Fi password', secret: true, max: 63 }); if (pw == null) return; }
              PMC.toast('Joining ' + x.ssid + '…', { icon: 'wifi', ms: 6000 }); const r = await PMC.api('/wifi/connect', { ssid: x.ssid, password: pw });
              PMC.toast(r && r.ok ? 'Joined ' + x.ssid : 'Could not join. Check the password.', { icon: 'wifi', bad: !(r && r.ok) }); show(idx); } })));
            body.appendChild(list);
          } else body.appendChild(h('div.su-chip', status('ok', 'Connected', 'This TV is using the network the Pi gave it.')));
        });
        return { title: 'Is it online?', sub: 'PMC TV needs the internet for weather, radio and the web.', body };
      },

      link: () => {
        const body = h('div.su-col'), paint = () => {
          PMC.clear(body);
          const l = S().link || {}, st2 = l.status || 'unknown';
          if (!S().online) { body.appendChild(h('div.su-chip', status('bad', 'Bridge not found', 'PMC TV cannot reach the program on the Raspberry Pi.'))); body.appendChild(h('ol.steps.su-fix', ['Check the Pi is on', 'On the Pi: sudo systemctl status pmc-tv-bridge', 'Settings › TV link has the address'].map(t => h('li', { text: t })))); return; }
          if (st2 === 'ok') { body.appendChild(h('div.su-chip', status('ok', 'TV linked', 'Volume, inputs and apps now work.'))); return; }
          body.appendChild(h('div.su-chip', status(st2 === 'wait' || st2 === 'pin' ? 'mid' : 'bad', { notv: 'TV not found', auth: 'Not linked yet', cert: 'Certificate missing', tls: 'Secure link failed', pin: 'Waiting for the code', wait: 'Linking…', tvoff: 'The TV is off', unknown: 'Not linked yet' }[st2] || 'Not linked yet', l.why || 'Linking lets PMC TV change volume and open apps.')));
          if (l.fix && l.fix.length) body.appendChild(h('ol.steps.su-fix', l.fix.map(t => h('li', { text: t }))));
          body.appendChild(btn('Link the TV', () => PMC.pairFlow ? PMC.pairFlow() : (B().pairStart(), PMC.toast('Look at the TV for a 4-digit code', { icon: 'tv', ms: 6000 }))));
        };
        paint();
        offs.push(B().on('link', () => { paint(); }), B().on('status', paint));
        offs.push(B().on('pair', async m => { if (m.step === 'pin') { const pin = await PMC.ask({ title: 'Code from the TV', kind: 'num', max: 4, hint: 'The TV is showing 4 digits' }); if (pin) B().pairPin(pin); } else if (m.step === 'fail') PMC.toast(m.why || 'That did not work', { icon: 'warn', bad: true, ms: 6000 }); }));
        return { title: 'Link your TV.', sub: 'So PMC TV can change the volume and inputs, and open your apps.', body, label: () => S().tv ? 'Next' : 'Skip for now' };
      },

      apps: () => {
        const grid = h('div.pgrid', { 'data-scroll': 'v' });
        A().ALL.forEach(a => {
          const on = () => A().shown().some(x => x.id === a.id);
          const t = PMC.f(h('button.tile.pick' + (on() ? '.on' : ''), { data: { key: a.id } }, A().art(a), h('span.lbl', { text: a.name }), h('i.tick', { html: PMC.icon('check') })),
            { ok: () => { A().setVisible(a, !on()); t.classList.toggle('on', on()); }, quiet: false });
          grid.appendChild(t);
        });
        return { title: 'Pick your apps.', sub: '', body: grid, wide: true, focus: PMC.$('[data-f]', grid) };
      },

      remote: () => {
        const box = h('div.qrbox'), url = h('b.qrurl', { text: '…' });
        PMC.remoteURL().then(u => { box.innerHTML = PMC.qrSvg(u); url.textContent = u.replace(/^http:\/\//, ''); });
        return { title: 'Your phone is a remote.', sub: 'Scan this on the same Wi‑Fi. Add it to your home screen.', body: h('div.remote', box, h('div.rtxt', h('div.lab', { text: 'Or type this' }), url)) };
      },

      done: () => {
        const who = PMC.person;
        const chips = [who && who.name, PMC.dev.get('bg') === 'waves' ? 'Waves' : 'Plain black', S().tv && 'TV linked', who && who.pin && 'PIN on'].filter(Boolean);
        return { title: who ? 'Nice to meet you, ' + who.name + '.' : 'All set.', sub: 'Settings has anything you want to change.',
          body: h('div.su-col', who ? h('div.pprev', PMC.avatar(who, 'big')) : null, h('ul.su-chips', chips.map((c, n) => h('li', { text: c, style: 'animation-delay:' + (.1 + n * .07) + 's' })))),
          label: 'Go to Home', next: async () => { await PMC.api('/system', { setupV: 2, setupDone: true }); PMC.system.setupV = 2; PMC.system.setupDone = true; if (PMC.person) PMC.go('/home'); else PMC.go('/who', { replace: true }); return false; } };
      },
    };

    async function createProfile() {
      if (made && !extra) return;                         // already made (they came back): nothing more to do
      if (!st.name) { PMC.toast('Type a name first', { icon: 'warn', bad: true }); return false; }
      const r = await PMC.api('/profiles/create', { name: st.name, colour: st.colour, pin: st.pin || undefined });
      if (!r || !r.ok) { PMC.toast({ taken: 'Someone already has that name', full: 'That is the most people', name: 'Letters, numbers and spaces only' }[r && r.error] || 'That did not work', { icon: 'warn', bad: true }); return false; }
      await PMC.loadPeople();
      if (extra) { extra = false; PMC.toast(st.name + ' added', { icon: 'check' }); show(ids.indexOf('more')); return false; }   // another person: back to the list, the first person stays signed in
      made = PMC.profiles.find(p => p.id === r.id);
      if (mode === 'add') { PMC.lastId = made.id; PMC.go('/who', { replace: true }); return false; }   // back to Who’s watching, with the new person lit
      await PMC.me.use(made.id); PMC.person = made; PMC.applyLook();
    }

    // ---- drawing a screen
    function show(i) {
      idx = PMC.clamp(i, 0, ids.length - 1);
      offs.forEach(f => f && f()); offs = [];
      const id = ids[idx], s = cur = STEPS[id]();
      const ask = asks.indexOf(id === 'more' ? 'profile' : id);
      main.className = 'su-main' + (s.wide ? ' wide' : '') + (s.mark ? ' hi' : '');
      PMC.clear(main); main.style.animation = 'none'; void main.offsetWidth; main.style.animation = '';
      if (s.mark) main.appendChild(h('img.su-mark', { src: '/logos/pmc-mark-white.svg', alt: '' }));
      main.appendChild(h('h1.su-h', { text: s.title }));
      if (s.sub) main.appendChild(h('p.su-p', { text: s.sub }));
      if (s.body) main.appendChild(s.body);

      // progress: one small square for each question
      PMC.clear(prog); prog.style.display = asks.length > 1 ? '' : 'none';
      asks.forEach((a, n) => prog.appendChild(h('li' + (n < ask || id === 'done' ? '.done' : n === ask ? '.now' : ''))));

      // Back and Next
      PMC.clear(foot);
      const label = () => typeof s.label === 'function' ? s.label() : s.label || 'Next';
      const next = PMC.f(h('button.btn.pri.su-next', h('span', { text: label() }), ico('chevron')), { ok: async () => {
        if (busy) return; busy = true;
        try { if (s.next && (await s.next()) === false) return; go(1); } finally { busy = false; }
      } });
      if (typeof s.label === 'function') offs.push(B().on('link', () => { next.firstChild.textContent = label(); }), B().on('status', () => { next.firstChild.textContent = label(); }));
      const back = (idx > 0 || mode !== 'first') ? PMC.f(h('button.btn.su-back', ico('chevron', 'fl'), h('span', { text: 'Back' })), { ok: () => go(-1) }) : h('span');
      foot.appendChild(back); foot.appendChild(next); main.appendChild(foot);

      // from the last thing on the screen, Down goes to the main button (not to Back, which only happens to be nearer)
      if (s.body) { const all = PMC.focus.all(s.body); const low = Math.max(0, ...all.map(e => e.getBoundingClientRect().bottom)); all.forEach(e => { if (e.getBoundingClientRect().bottom > low - 4) e._to = { down: next }; }); }
      PMC.focus.cur = null;
      PMC.focus.set(s.focus || next, { quiet: true, instant: true });
    }
    // the profile screens are done once the person exists, so going on or back skips over them
    function go(d) {
      if (extra && d < 0) { extra = false; PMC.snd('back'); show(ids.indexOf('more')); return; }
      let t = idx + d;
      while (made && mode === 'first' && PROFILE.includes(ids[t])) t += d;
      if (ids[t] === 'more' && d < 0 && !extra) { /* going back past the list: nothing special */ }
      if (t < 0 || t >= ids.length) { if (t < 0 && mode !== 'first') PMC.go(mode === 'add' ? '/who' : '/settings', { replace: true }); return; }
      PMC.snd(d > 0 ? 'select' : 'back'); show(t);
    }

    show(0);
    return {
      el, noFirst: true,
      back() { PMC.snd('back'); if (idx > 0 || mode !== 'first') go(-1); return true; },
      destroy() { offs.forEach(f => f && f()); },
    };
  });
})();
