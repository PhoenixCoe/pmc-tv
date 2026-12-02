/* PMC TV system overlays: volume, quick settings, power, inputs and the sleep timer. */
(() => {
  'use strict';
  const { h } = PMC;
  const O = PMC.overlays = {};
  const B = () => PMC.bridge;

  // ---- volume: a bar at the bottom that shows for two seconds -----------------------------------------------------------------
  let hudT = null, hud = null;
  const barOf = v => { let s = ''; for (let i = 0; i < 20; i++) s += '<i' + (i < Math.round(v / 5) ? ' class="on"' : '') + '></i>'; return s; };
  function showHud() {
    const s = B().state;
    hud = hud || PMC.$('#vol');
    hud.innerHTML = '<span class="vi">' + PMC.icon(s.mute || !s.volume ? 'mute' : 'volume') + '</span><span class="vb">' + barOf(s.mute ? 0 : s.volume || 0) + '</span><b>' + (s.mute ? 'Mute' : (s.volume == null ? '' : s.volume)) + '</b>';
    hud.classList.add('on'); clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove('on'), 2000);
  }
  O.volume = dir => {
    if (!B().state.tv) return PMC.toast('Link the TV to change the volume here', { icon: 'volume' });
    B().setVolume((B().state.volume == null ? 30 : B().state.volume) + dir * 2); showHud();
  };
  O.mute = () => { if (!B().state.tv) return PMC.toast('Link the TV to change the volume here', { icon: 'volume' }); B().toggleMute(); showHud(); };
  B().on('volume', (s) => { if (s.fromTV) showHud(); });

  // ---- inputs ------------------------------------------------------------------------------------------------------------------------------------
  O.sources = async () => {
    const s = B().state;
    if (!s.tv || !s.sources.length) return PMC.toast('Link the TV to switch inputs (Settings › TV link)', { icon: 'input' });
    const items = s.sources.map(x => ({ label: x.label || x.name, value: String(s.source) === String(x.id) ? 'Now' : '', icon: /tv|antenna/i.test(x.name) ? 'tv' : 'input' }));
    const i = await PMC.menu({ title: 'Input', items });
    if (i >= 0) { B().setSource(s.sources[i]); PMC.toast('Switching to ' + (s.sources[i].label || s.sources[i].name), { icon: 'input' }); }
  };

  // ---- sleep timer ----------------------------------------------------------------------------------------------------------------------------
  const SLEEP = [0, 15, 30, 45, 60, 90, 120];
  const sleep = O.sleep = { at: 0 };
  sleep.minutes = () => sleep.at ? Math.max(1, Math.ceil((sleep.at - Date.now()) / 60000)) : 0;
  sleep.set = m => { sleep.at = m ? Date.now() + m * 60000 : 0; PMC.emit('sleep'); };
  sleep.cycle = d => { const cur = sleep.at ? SLEEP.reduce((a, m) => Math.abs(m - sleep.minutes()) < Math.abs(a - sleep.minutes()) ? m : a, 15) : 0; const i = SLEEP.indexOf(cur); sleep.set(SLEEP[(i + d + SLEEP.length) % SLEEP.length]); };
  setInterval(() => {
    if (!sleep.at) return;
    const left = sleep.at - Date.now();
    if (left < 61000 && !sleep.warned) { sleep.warned = true; PMC.toast('Turning off in a minute. Press any key to stay on.', { icon: 'moon', ms: 8000 }); }
    if (left <= 0) { sleep.at = 0; sleep.warned = false; PMC.shutdown(false); }
  }, 5000);
  PMC.on('activity', () => { if (sleep.at && sleep.at - Date.now() < 61000) { sleep.set(15); sleep.warned = false; } });

  PMC.cycleAccent = d => { const L = ['green', 'burgundy', 'person'], i = Math.max(0, L.indexOf(PMC.dev.get('accentMode'))); PMC.dev.set('accentMode', L[(i + d + L.length) % L.length]); PMC.applyLook(); };

  // ---- quick settings: a panel from the right with the things you reach for ------------------------------------------------------------------
  O.quick = () => {
    if (PMC.layers.top() && PMC.layers.top().name === 'quick') return;
    const rows = [];
    const row = o => {
      const val = h('em'), el = h('button.qrow' + (o.cls ? '.' + o.cls : ''), h('span.qi', { html: PMC.icon(o.icon) }), h('span.ql', { text: o.label }), val, o.extra || null);
      const paint = () => { const v = o.value(); if (typeof v === 'string') { val.textContent = v; } else { val.innerHTML = ''; val.appendChild(v); } if (o.dis) el.classList.toggle('dis', !!o.dis()); };
      paint(); rows.push({ paint });
      return PMC.f(el, { ok: () => { o.ok && o.ok(); rows.forEach(r => r.paint()); }, adj: o.adj ? d => { o.adj(d); rows.forEach(r => r.paint()); } : null });
    };
    const s = () => B().state, linked = () => s().tv;
    const swatch = c => h('i.sw', { style: 'background:' + c });
    const items = [
      row({ icon: 'volume', label: 'Volume', value: () => linked() ? (s().mute ? 'Mute' : s().volume == null ? '—' : String(s().volume)) : 'Not linked', adj: d => O.volume(d), ok: () => O.mute(), dis: () => !linked() }),
      row({ icon: 'input', label: 'Input', value: () => { const x = s().sources.find(q => String(q.id) === String(s().source)); return linked() ? (x ? (x.label || x.name) : '—') : 'Not linked'; }, ok: () => { layer.close(); O.sources(); } }),
      row({ icon: 'moon', label: 'Sleep timer', value: () => sleep.at ? sleep.minutes() + ' min' : 'Off', adj: d => sleep.cycle(d), ok: () => sleep.cycle(1) }),
      row({ icon: 'palette', label: 'Accent', value: () => ({ green: 'Green', burgundy: 'Burgundy', person: 'Each person' })[PMC.dev.get('accentMode')] || 'Green', adj: d => PMC.cycleAccent(d), ok: () => PMC.cycleAccent(1) }),
      row({ icon: 'sliders', label: 'Background', value: () => PMC.dev.get('bg') === 'waves' ? 'Waves' : 'Plain', ok: () => { const v = PMC.dev.get('bg') === 'waves' ? 'plain' : 'waves'; PMC.dev.set('bg', v); PMC.stage.waves(v === 'waves', .8); }, adj: () => { const v = PMC.dev.get('bg') === 'waves' ? 'plain' : 'waves'; PMC.dev.set('bg', v); PMC.stage.waves(v === 'waves', .8); } }),
      row({ icon: 'volume', label: 'Menu sounds', value: () => PMC.dev.get('sounds') ? 'On' : 'Off', ok: () => PMC.dev.set('sounds', !PMC.dev.get('sounds')), adj: () => PMC.dev.set('sounds', !PMC.dev.get('sounds')) }),
      row({ icon: 'rest', label: 'Rest now', value: () => '', ok: () => { layer.close(); setTimeout(PMC.rest, 250); } }),
      row({ icon: 'power', label: 'Power', value: () => '', ok: () => { layer.close(); setTimeout(O.power, 250); } }),
    ];
    const layer = PMC.overlay('quick', h('aside.qpanel', h('header', h('h2', { text: 'Quick settings' }), h('span.qt', { text: PMC.now().time })), h('div.qlist', items), h('footer', { text: 'Back to close' })));
    const off = B().on('volume', () => rows.forEach(r => r.paint())); const off2 = B().on('status', () => rows.forEach(r => r.paint()));
    const c = layer.close; layer.close = q => { off(); off2(); c(q); };
    return layer;
  };

  // ---- power ----------------------------------------------------------------------------------------------------------------------------------------
  O.power = () => {
    if (PMC.layers.top() && PMC.layers.top().name === 'power') return;
    // in order of how much each one does: change person, rest the screen, restart, then turn the TV off, last and in red
    const mk = (icon, label, sub, act, danger) => PMC.f(h('button.prw' + (danger ? '.danger' : ''), h('span.pic', { html: PMC.icon(icon) }), h('span.ptx', h('b', { text: label }), h('small', { text: sub }))), { ok: () => { layer.close(); setTimeout(act, 260); } });
    const bs = [];
    if (PMC.scene.id() !== 'who' && PMC.person) bs.push(mk('user', 'Switch profile', 'Back to Who’s watching', () => PMC.signOut()));
    bs.push(mk('rest', 'Rest', 'Start the screen saver', () => PMC.rest()));
    bs.push(mk('refresh', 'Restart', 'Reload PMC TV', () => PMC.shutdown(true)));
    const off = mk('power', 'Shut down', 'Turn the TV off', () => PMC.shutdown(false), true);
    bs.push(off);
    const list = h('div.plist', bs.slice(0, -1), h('div.pdiv'), off);
    const layer = PMC.overlay('power', h('div.pwbox', h('h2', { text: 'Power' }), list), { noFirst: true });
    PMC.focus.set(bs[0], { quiet: true });
    return layer;
  };
})();
