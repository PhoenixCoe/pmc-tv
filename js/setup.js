/* First-time setup, and adding a person. One thing per screen, large, with Back and Continue always in the same place.
   /setup          the whole thing, the first time
   /setup?again    everything but making a profile (from Settings › About)
   /setup?add      only making a profile (from Who's watching) */
(() => {
  'use strict';
  const { h } = PMC;
  const A = () => PMC.apps, B = () => PMC.bridge, S = () => PMC.bridge.state;
  const COLOUR_NAMES = ['Green', 'Gold', 'Red', 'Blue', 'Purple', 'Teal', 'Pink', 'White'];

  PMC.scene('setup', (params, el) => {
    const q = (PMC.path.split('?')[1] || '');
    const mode = /\badd\b/.test(q) ? 'add' : /\bagain\b/.test(q) ? 'again' : 'first';
    const ids = mode === 'add' ? ['profile'] : mode === 'again' ? ['look', 'network', 'link', 'remote', 'done'] : ['welcome', 'look', 'network', 'link', 'profile', 'apps', 'remote', 'done'];
    const st = { name: '', colour: PMC.COLOURS[Math.min(PMC.profiles.length, 6)], pin: '' };
    let idx = 0, offs = [], made = null;
    const stage = h('div.setstage'), dots = h('div.sdots');
    el.appendChild(h('div.setup', h('img.wmark', { src: '/logos/pmc-mark-white.svg', alt: '' }), stage, dots));

    const btn = (label, ok, cls) => PMC.f(h('button.btn' + (cls ? '.' + cls : ''), { text: label }), { ok });
    const swatchGrid = (cur, pick) => {
      const g = h('div.swgrid');
      PMC.COLOURS.forEach((c, i) => g.appendChild(PMC.f(h('button.swb' + (c === cur ? '.on' : ''), { style: 'background:' + c, title: COLOUR_NAMES[i], data: { key: 'c' + i } }, h('span.swt', { html: PMC.icon('check') })),
        { ok: () => { pick(c); PMC.$$('.swb', g).forEach((b, j) => b.classList.toggle('on', PMC.COLOURS[j] === c)); } })));
      return g;
    };
    const status = (dotCls, text, sub) => h('div.stat', h('i.dot.' + dotCls), h('div', h('b', { text }), sub ? h('small', { text: sub }) : null));

    // ---- the steps. Each returns { title, sub, body, actions, focus }
    const STEPS = {
      welcome: () => ({ big: true, title: 'Welcome to PMC TV', sub: 'A quick setup. It takes about two minutes.', body: null, actions: [btn('Start', () => go(1), 'pri')] }),

      look: () => {
        const bg = h('div.choice', [['waves', 'Waves'], ['plain', 'Plain black']].map(([v, l]) => PMC.f(h('button.opt' + (PMC.dev.get('bg') === v ? '.on' : ''), { text: l, data: { key: 'bg-' + v } }),
          { ok: () => { PMC.dev.set('bg', v); PMC.stage.waves(v === 'waves', .8); PMC.$$('.opt', bg).forEach(b => b.classList.toggle('on', b.dataset.key === 'bg-' + v)); } })));
        return { title: 'Make it yours', sub: 'Pick a colour. You can change it any time in Settings.', body: h('div', swatchGrid(PMC.dev.get('accent'), c => { PMC.dev.set('accent', c); PMC.applyLook(); PMC.stage.tint(c); }), h('div.lab', { text: 'Background' }), bg), actions: nav() };
      },

      network: () => {
        const body = h('div.netbox', status('mid', 'Checking…'));
        PMC.api('/net').then(async n => {
          if (!body.isConnected) return;
          PMC.clear(body);
          if (n && n.online) body.appendChild(status('ok', n.ethernet ? 'Online, by cable' : n.managed === false ? 'Online' : 'Online, by Wi‑Fi', n.ip ? n.ip : ''));
          else if (n && n.managed !== false) {
            body.appendChild(status('bad', 'Not online', 'Pick a Wi‑Fi network, or plug in a cable.'));
            const w = await PMC.api('/wifi'); const list = h('div.wifis', { 'data-scroll': 'v' });
            ((w && w.networks) || []).slice(0, 6).forEach(x => list.appendChild(PMC.f(h('button.opt.wide', { text: x.ssid + (x.secure ? '  ·  password' : '') }), { ok: async () => {
              let pw = ''; if (x.secure) { pw = await PMC.ask({ title: x.ssid, hint: 'Wi‑Fi password', secret: true, max: 63 }); if (pw == null) return; }
              PMC.toast('Joining ' + x.ssid + '…', { icon: 'wifi', ms: 6000 }); const r = await PMC.api('/wifi/connect', { ssid: x.ssid, password: pw });
              PMC.toast(r && r.ok ? 'Joined ' + x.ssid : 'Could not join. Check the password.', { icon: 'wifi', bad: !(r && r.ok) }); show(idx); } })));
            body.appendChild(list);
          } else body.appendChild(status('ok', 'Connected', 'This TV is using the network the Pi gave it.'));
        });
        return { title: 'Network', sub: 'PMC TV needs the internet for weather, radio and the web.', body, actions: nav('Continue') };
      },

      link: () => {
        const body = h('div.linkbox'), paint = () => {
          PMC.clear(body);
          const l = S().link || {}, st2 = l.status || 'unknown';
          if (!S().online) { body.appendChild(status('bad', 'Bridge not found', 'PMC TV cannot reach the program on the Raspberry Pi.')); body.appendChild(h('ol.steps', ['Check the Pi is on', 'On the Pi: sudo systemctl status pmc-tv-bridge', 'Settings › TV link has the address'].map(t => h('li', { text: t })))); return; }
          if (st2 === 'ok') { body.appendChild(status('ok', 'TV linked', 'Volume, inputs and apps now work.')); return; }
          body.appendChild(status(st2 === 'wait' || st2 === 'pin' ? 'mid' : 'bad', { notv: 'TV not found', auth: 'Not linked yet', cert: 'Certificate missing', tls: 'Secure link failed', pin: 'Waiting for the code', wait: 'Linking…', tvoff: 'The TV is off', unknown: 'Not linked yet' }[st2] || 'Not linked yet', l.why || 'Linking lets PMC TV change volume and open apps.'));
          if (l.fix && l.fix.length) body.appendChild(h('ol.steps', l.fix.map(t => h('li', { text: t }))));
          body.appendChild(btn('Link the TV', () => PMC.pairFlow ? PMC.pairFlow() : (B().pairStart(), PMC.toast('Look at the TV for a 4-digit code', { icon: 'tv', ms: 6000 }))));
        };
        paint();
        offs.push(B().on('link', () => { paint(); }), B().on('status', paint));
        offs.push(B().on('pair', async m => { if (m.step === 'pin') { const pin = await PMC.ask({ title: 'Code from the TV', kind: 'num', max: 4, hint: 'The TV is showing 4 digits' }); if (pin) B().pairPin(pin); } else if (m.step === 'fail') PMC.toast(m.why || 'That did not work', { icon: 'warn', bad: true, ms: 6000 }); }));
        return { title: 'Link your TV', sub: 'So PMC TV can change the volume and inputs, and open your apps.', body, actions: nav('Continue', () => S().tv ? 'Continue' : 'Skip for now') };
      },

      profile: () => {
        const prev = h('div.pprev'), nameBtn = PMC.f(h('button.opt.wide', { data: { key: 'name' } }), { ok: async () => { const v = await PMC.ask({ title: 'Your name', value: st.name, max: 16, hint: 'Up to 16 letters' }); if (v != null) { st.name = v.trim(); paint(); } } });
        const pinBtn = PMC.f(h('button.opt.wide', { data: { key: 'pin' } }), { ok: async () => { if (st.pin) { st.pin = ''; return paint(); } const p = await PMC.ask({ kind: 'pin', title: 'Choose a PIN', hint: 'Four digits' }); if (p) { st.pin = p; paint(); } } });
        const create = btn('Create', async () => {
          if (!st.name) return PMC.toast('Type a name first', { icon: 'warn', bad: true });
          const r = await PMC.api('/profiles/create', { name: st.name, colour: st.colour, pin: st.pin || undefined });
          if (!r || !r.ok) return PMC.toast({ taken: 'Someone already has that name', full: 'That is the most people', name: 'Letters, numbers and spaces only' }[r && r.error] || 'That did not work', { icon: 'warn', bad: true });
          await PMC.loadPeople(); made = PMC.profiles.find(p => p.id === r.id);
          if (mode === 'add') return PMC.go('/who', { replace: true });
          await PMC.me.use(made.id); PMC.person = made; go(1);
        }, 'pri');
        const paint = () => {
          PMC.clear(prev); prev.appendChild(PMC.avatar({ name: st.name || '?', colour: st.colour }, 'big'));
          nameBtn.textContent = st.name || 'Type your name'; nameBtn.classList.toggle('empty', !st.name);
          pinBtn.textContent = st.pin ? 'PIN is on (press to remove)' : 'No PIN (press to add one)';
        };
        const body = h('div.pform', prev, h('div.pctl', nameBtn, swatchGrid(st.colour, c => { st.colour = c; paint(); }), pinBtn));
        paint();
        return { title: mode === 'add' ? 'Add a person' : 'Who is watching?', sub: 'Everyone gets their own apps, bookmarks and scores.', body, actions: [btn('Back', () => (mode === 'add' ? PMC.go('/who', { replace: true }) : go(-1))), create], focus: nameBtn };
      },

      apps: () => {
        const grid = h('div.pgrid', { 'data-scroll': 'v' });
        A().ALL.filter(a => a.id !== 'livetv' || true).forEach(a => {
          const on = () => A().shown().some(x => x.id === a.id);
          const t = PMC.f(h('button.tile.pick' + (on() ? '.on' : ''), { data: { key: a.id } }, A().art(a), h('span.lbl', { text: a.name }), h('i.tick', { html: PMC.icon('check') })),
            { ok: () => { A().setVisible(a, !on()); t.classList.toggle('on', on()); }, quiet: false });
          grid.appendChild(t);
        });
        return { title: 'Pick your apps', sub: S().apps.length ? 'These are on your TV. Hide any you do not want.' : 'Hide any you do not want. You can add more later.', body: grid, actions: nav('Continue'), wide: true };
      },

      remote: () => {
        const box = h('div.qrbox'), url = h('b.qrurl', { text: '…' });
        PMC.remoteURL().then(u => { box.innerHTML = PMC.qrSvg(u); url.textContent = u.replace(/^http:\/\//, ''); });
        return { title: 'Your phone is a remote', sub: 'Scan this on the same Wi‑Fi. Add it to your home screen.', body: h('div.remote', box, h('div.rtxt', h('div.lab', { text: 'Or type this' }), url)), actions: nav('Continue') };
      },

      done: () => {
        const who = PMC.person;
        return { big: true, title: who ? 'All set, ' + who.name : 'All set', sub: 'Everything is ready. Settings has anything you want to change.', body: who ? h('div.pprev', PMC.avatar(who, 'big')) : null,
          actions: [btn('Go to Home', async () => { await PMC.api('/system', { setupV: 2, setupDone: true }); PMC.system.setupV = 2; PMC.system.setupDone = true; if (PMC.person) PMC.go('/home'); else PMC.go('/who', { replace: true }); }, 'pri')] };
      },
    };

    // Back and Continue
    function nav(next, label) {
      const c = btn(label ? label() : (next || 'Continue'), () => go(1), 'pri');
      if (label) { c._label = label; offs.push(B().on('link', () => { c.textContent = label(); }), B().on('status', () => { c.textContent = label(); })); }
      return [btn('Back', () => go(-1)), c];
    }

    function show(i) {
      idx = PMC.clamp(i, 0, ids.length - 1);
      offs.forEach(f => f && f()); offs = [];
      const s = STEPS[ids[idx]]();
      PMC.clear(stage);
      stage.className = 'setstage' + (s.big ? ' big' : '') + (s.wide ? ' wide' : '');
      stage.appendChild(h('div.stp', h('div.stpl', h('h1', { text: s.title }), h('p', { text: s.sub }), h('div.stpa', s.actions)), s.body ? h('div.stpr', s.body) : null));
      PMC.clear(dots); ids.forEach((id, k) => dots.appendChild(h('i' + (k === idx ? '.cur' : k < idx ? '.done' : ''))));
      if (ids.length === 1) dots.style.display = 'none';
      PMC.focus.cur = null;
      const first = s.big ? s.actions[0] : s.focus || (/^(look|apps)$/.test(ids[idx]) && s.body ? PMC.$('[data-f]', s.body) : null) || s.actions[s.actions.length - 1];
      PMC.focus.set(first, { quiet: true, instant: true });
    }
    function go(d) { PMC.snd(d > 0 ? 'select' : 'back'); if (idx + d < 0) return; show(idx + d); }

    show(0);
    return {
      el, noFirst: true,
      back() { if (mode === 'add') { PMC.snd('back'); PMC.go('/who', { replace: true }); return true; } if (idx > 0 && ids[idx] !== 'done') { go(-1); return true; } return true; },
      destroy() { offs.forEach(f => f && f()); },
    };
  });
})();
