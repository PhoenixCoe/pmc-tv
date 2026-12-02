/* Picture and Sound: built from the TV's own list of settings (the bridge asks the TV, the TV answers).
   Nothing here is made up. Whatever the TV says it has is what shows, as a slider, a choice or a switch; if it says nothing, the page says so. */
(() => {
  'use strict';
  const { h } = PMC;

  // which group a setting sits in, judged by its name (the TV sends a flat list). First match wins; the rest go under "More from your TV".
  const GROUPS = {
    picture: [
      ['Basic', /^(backlight|brightness|contrast|colou?r|tint|sharpness|saturation|hue)$/i],
      ['White balance', /white|gain|offset|rgb|point/i],
      ['Colour', /colou?r|temperature|gamut|space|skin|tone|vivid/i],
      ['Motion', /motion|smooth|judder|blur|24p|frame|film|clear/i],
      ['HDR', /hdr|dolby|hlg|tone map|dynamic range/i],
      ['Detail', /sharp|noise|mpeg|resolution|detail|edge|upscal/i],
      ['Advanced', /gamma|dimming|black|blue|ambient|sensor|eco|light|overscan|aspect|size|zoom|game|latency|lag/i],
    ],
    sound: [
      ['Basic', /^(bass|treble|balance)$/i],
      ['Equaliser', /\d\s?(hz|khz)|equali[sz]er|^eq\b/i],
      ['Voice and space', /dialog|speech|voice|surround|spatial|virtual|3d|dolby|dts|atmos|clear/i],
      ['Volume', /volume|loud|night|auto|normali|limit|compress|dynamic range/i],
      ['Output', /speaker|optical|arc|digital|output|headphone|delay|sync|lip|spdif|bluetooth/i],
    ],
  };
  // a short plain sentence for the settings people ask about most. No sentence is better than a wrong one, so unknown settings get none.
  const HELP = [
    [/^backlight/i, 'How bright the whole screen is. Turn it down in a dark room.'],
    [/^brightness/i, 'How bright the darkest parts are. Too high turns black into grey.'],
    [/^contrast/i, 'The gap between the brightest and the darkest parts.'],
    [/^colou?r$|saturation/i, 'How rich the colours are.'],
    [/^tint|^hue/i, 'Shifts skin tones towards green or towards red.'],
    [/sharp/i, 'How crisp edges look. Too high adds a rough halo around shapes.'],
    [/noise/i, 'Smooths grain and speckle. Too much makes the picture soft.'],
    [/motion|smooth|judder|blur/i, 'Makes fast movement smoother. Some people dislike how it makes films look.'],
    [/temperature/i, 'Warm is more yellow, cool is more blue. Warm suits films.'],
    [/gamma/i, 'Changes how the middle greys look.'],
    [/hdr/i, 'Brighter highlights for HDR films and shows.'],
    [/dimming/i, 'Darkens parts of the screen separately, for deeper blacks.'],
    [/^bass/i, 'The low sounds. Raise it for more rumble.'],
    [/^treble/i, 'The high sounds. Raise it if speech is hard to hear.'],
    [/balance/i, 'Left speaker against right speaker.'],
    [/dialog|speech|voice/i, 'Makes voices easier to follow.'],
    [/surround|spatial|virtual/i, 'Spreads the sound out around the room.'],
    [/\d\s?(hz|khz)/i, 'Changes how loud this part of the sound is.'],
  ];
  const helpFor = name => { const m = HELP.find(x => x[0].test(name)); return m ? m[1] : ''; };
  const isMode = (it, kind) => it.kind === 'choice' && new RegExp('^(' + kind + ' )?(mode|preset|style)$', 'i').test(it.name.trim());

  PMC.tvGroups = (kind, items) => {
    const mode = items.find(i => isMode(i, kind)) || null;
    const rest = items.filter(i => i !== mode), out = [];
    const defs = GROUPS[kind].concat([['More from your TV', /./]]);
    defs.forEach(([name, re]) => out.push({ name, items: [] }));
    rest.forEach(it => { const g = out.find((x, n) => defs[n][1].test(it.name)); g.items.push(it); });
    return { mode, groups: out.filter(g => g.items.length) };
  };

  const hhmm = d => PMC.pad(d.getHours()) + ':' + PMC.pad(d.getMinutes());
  const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };

  PMC.scene('tvset', (params, el) => {
    const kind = params.kind === 'sound' ? 'sound' : 'picture', B = PMC.bridge, NAME = kind === 'sound' ? 'Sound' : 'Picture';
    const root = h('div.tvset.t-' + kind), offs = [], timers = {}, rail = PMC.rail('settings');
    el.appendChild(root); el.appendChild(rail);
    let model = null, gi = 0, readAt = null, tried = null, pc = 0;

    const mine = () => { const c = PMC.focus.cur; return !c || !c.isConnected || root.contains(c); }, fset = (e, o) => { if (mine()) PMC.focus.set(e, o); };
    const back = PMC.f(h('button.tback', h('span.tbi', { html: PMC.icon('back') }), h('span', { text: 'Settings' })), { ok: () => PMC.go('/settings/' + kind) });
    const head = h('h1.tvh', { text: NAME });
    const body = h('div.tvbody');
    const foot = h('div.tvfoot');
    root.appendChild(back); root.appendChild(head); root.appendChild(body); root.appendChild(foot);

    // ---- one setting -> one row ------------------------------------------------------------------------------------------------
    const state = () => B.state.menus[kind];
    function queue(it, v) {                       // show it now, tell the TV a moment later (so holding a key is not a flood of messages)
      it.value = String(v); clearTimeout(timers[it.id]);
      timers[it.id] = setTimeout(() => B.menuSet(kind, it, v), 140);
    }
    let streak = 0, lastAdj = 0;
    const accel = () => { const t = performance.now(); streak = t - lastAdj < 260 ? streak + 1 : 0; lastAdj = t; return streak > 8 ? 5 : streak > 3 ? 2 : 1; };
    const SEG = 24;
    function seg(it) {
      const lo = it.min, hi = it.max, v = PMC.clamp(num(it.value), lo, hi), on = Math.round((v - lo) / (hi - lo) * SEG);
      const w = h('span.seg');
      for (let i = 0; i < SEG; i++) w.appendChild(h('i' + (i < on ? '.on' : '') + (i === on - 1 && on > 0 ? '.hd' : '') + (lo < 0 && i === Math.round(-lo / (hi - lo) * SEG) ? '.zero' : '')));
      return w;
    }
    const shown = it => it.kind === 'switch' ? (it.options.find(o => o.v === it.value) || {}).n || it.value : it.kind === 'choice' ? (it.options.find(o => o.v === it.value) || {}).n || it.value : it.value;
    const sign = (it, v) => (it.min < 0 && v > 0 ? '+' : '') + v;

    function rowFor(it) {
      let b;
      const paint = () => {
        PMC.clear(b);
        b.appendChild(h('span.tn', { text: it.name }));
        if (it.kind === 'range') { b.appendChild(seg(it)); b.appendChild(h('span.tvv', { text: sign(it, num(it.value)) })); }
        else if (it.kind === 'switch') { const on = /^(1|on|yes|enable|enabled)$/i.test(((it.options.find(o => o.v === it.value) || {}).n || it.value)); b.appendChild(h('span.tvv'));
          b.lastChild.appendChild(h('i.tsw' + (on ? '.on' : ''))); }
        else b.appendChild(h('span.tvv.txt', { text: it.kind === 'info' ? it.value : shown(it) }));
        if (it.kind === 'choice' || it.kind === 'range') b.appendChild(h('span.tar', { html: PMC.icon('chevron') + PMC.icon('chevron') }));
      };
      b = h('button.trow.k-' + it.kind, { data: { key: 'i' + it.id } });
      const step = d => {
        if (it.kind === 'range') { const s = (it.step || 1) * accel(); queue(it, PMC.clamp(num(it.value) + d * s, it.min, it.max)); }
        else if (it.kind === 'choice' || it.kind === 'switch') { const i = Math.max(0, it.options.findIndex(o => o.v === it.value)); const n = it.options[(i + d + it.options.length) % it.options.length]; queue(it, n.v); }
        else return;
        paint(); sideFor(it); PMC.snd('move');
      };
      paint(); b._paint = paint; b._it = it;
      PMC.f(b, { ok: () => { if (it.kind === 'switch') step(1); else if (it.kind === 'choice') choose(it, b); }, adj: it.kind === 'info' ? null : step, focus: () => sideFor(it), quiet: it.kind !== 'switch' });
      return b;
    }
    async function choose(it, b) {                 // a long choice list opens as a menu, so you can jump straight to one
      const i = await PMC.menu({ title: it.name, items: it.options.map(o => ({ label: o.n, icon: o.v === it.value ? 'check' : null })) });
      if (i >= 0) { queue(it, it.options[i].v); b._paint(); sideFor(it); }
    }

    // ---- the side: a test card (picture) and what the setting is ------------------------------------------------------------------------
    const sidecard = h('div.tcard'), side = h('aside.tside');
    function sideFor(it) {
      PMC.clear(sidecard);
      if (!it) return;
      const t = helpFor(it.name);
      sidecard.appendChild(h('h3', { text: it.name }));
      if (t) sidecard.appendChild(h('p', { text: t }));
      sidecard.appendChild(h('small', { text: it.kind === 'range' ? 'Now ' + sign(it, num(it.value)) + ' · ' + it.min + ' to ' + it.max : it.kind === 'info' ? 'Set on the TV' : 'Now ' + shown(it) }));
    }
    function testCard() {
      const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
      return h('div.tpat', h('div.tbars', bars.map(c => h('i', { style: 'background:' + c }))), h('div.tgrey', Array.from({ length: 11 }, (_, i) => h('i', { style: 'background:hsl(0 0% ' + (i * 10) + '%)' }))),
        h('span.tlab', { text: 'PMC TV' }));
    }
    async function playTest() {                    // a soft burst of pink-ish noise through the TV's speakers, so you can hear what you are changing
      try {
        const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
        const ac = PMC._ac = PMC._ac || new C(), n = ac.sampleRate * 2.4, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.05; d[i] = (b0 + b1 + b2 + w * .18) * .09; }
        const src = ac.createBufferSource(), g = ac.createGain(); src.buffer = buf; g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(.5, ac.currentTime + .15); g.gain.linearRampToValueAtTime(0, ac.currentTime + 2.3);
        src.connect(g); g.connect(ac.destination); src.start(); PMC.toast('Playing a test sound', { icon: 'volume', ms: 2400 });
      } catch (e) {}
    }

    // ---- the rows of the group you are on ----------------------------------------------------------------------------------------------------------------------
    const colGroups = h('nav.tgroups'), colRows = h('div.trows', { 'data-scroll': 'v' });
    function drawRows(keepKey) {
      PMC.clear(colRows);
      const g = model.groups[gi]; if (!g) return;
      const eq = kind === 'sound' && g.name === 'Equaliser' && g.items.filter(i => i.kind === 'range').length >= 3;
      if (eq) colRows.appendChild(eqPanel(g.items)); else g.items.forEach(it => colRows.appendChild(rowFor(it)));
      if (keepKey) { const t = PMC.$('[data-key="' + keepKey + '"]', colRows); if (t) fset(t, { quiet: true, instant: true }); }
    }
    function eqPanel(items) {                      // bands side by side, each a column you raise and lower with Up and Down
      const w = h('div.eq');
      items.filter(i => i.kind === 'range').forEach(it => {
        const col = h('button.eqc', { data: { key: 'i' + it.id } });
        const paint = () => {
          PMC.clear(col);
          const N = 15, v = PMC.clamp(num(it.value), it.min, it.max), on = Math.round((v - it.min) / (it.max - it.min) * N), zero = Math.round(-it.min / (it.max - it.min) * N);
          col.appendChild(h('span.eqv', { text: sign(it, v) }));
          const bars = h('span.eqb'); for (let i = N - 1; i >= 0; i--) bars.appendChild(h('i' + (i < on ? '.on' : '') + (i === on - 1 && on > 0 ? '.hd' : '') + (it.min < 0 && i === zero ? '.zero' : ''))); col.appendChild(bars);
          col.appendChild(h('span.eql', { text: it.name.replace(/\s*(hz)$/i, ' Hz').replace(/\s*(khz)$/i, ' kHz') }));
        };
        const step = d => { queue(it, PMC.clamp(num(it.value) + d * (it.step || 1) * accel(), it.min, it.max)); paint(); sideFor(it); PMC.snd('move'); };
        paint(); col._paint = paint; col._it = it;
        PMC.f(col, { key: k => { if (k === 'up') { step(1); return true; } if (k === 'down') { step(-1); return true; } return false; }, focus: () => sideFor(it), quiet: true });
        w.appendChild(col);
      });
      return w;
    }
    function drawGroups() {
      PMC.clear(colGroups);
      model.groups.forEach((g, n) => {
        const b = h('button.tgr' + (n === gi ? '.cur' : ''), { data: { key: 'g' + n } }, h('span', { text: g.name }), h('em', { text: String(g.items.length) }));
        PMC.f(b, { ok: () => { const f = PMC.$('[data-f]', colRows); if (f) PMC.focus.set(f); }, focus: () => { if (gi !== n) { gi = n; PMC.$$('.tgr', colGroups).forEach((x, i) => x.classList.toggle('cur', i === n)); drawRows(); } sideFor(null); }, quiet: true });
        colGroups.appendChild(b);
      });
    }
    function drawModes() {
      if (!model.mode) return null;
      const m = model.mode, bar = h('div.tmodes');
      m.options.forEach((o, n) => {
        const on = o.v === m.value;
        const c = PMC.f(h('button.tmode' + (on ? '.on' : ''), { data: { key: 'm' + n } }, on ? h('span.tmi', { html: PMC.icon('check') }) : null, h('span', { text: o.n })),
          { ok: () => { m.value = o.v; B.menuSet(kind, m, o.v); PMC.$$('.tmode', bar).forEach((x, i) => { x.classList.toggle('on', i === n); const ic = PMC.$('.tmi', x); if (i === n && !ic) x.insertBefore(h('span.tmi', { html: PMC.icon('check') }), x.firstChild); if (i !== n && ic) ic.remove(); });
              setTimeout(() => B.menuGet(kind), 700); } });
        bar.appendChild(c);
      });
      return bar;
    }

    // ---- the whole page, for whatever the TV said ----------------------------------------------------------------------------------------------------
    function notice(title, text, buttons) {
      return h('div.tnote', h('div.tnh', h('span.tni', { html: PMC.icon('warning') }), h('h2', { text: title })), h('p', { text: text }), h('div.tnb', buttons), tried ? h('small', { text: 'Last tried at ' + hhmm(tried) }) : null);
    }
    const again = () => { tried = new Date(); B.menuGet(kind); draw(); };
    const tvMenu = () => { if (B.key('KEY_MENU')) PMC.toast('Opened the TV’s own menu', { icon: 'tv' }); else PMC.toast('The TV is not linked', { icon: 'warn', bad: true }); };

    function draw(keepKey) {
      PMC.clear(body); PMC.clear(foot);
      const st = state();
      if (!B.state.tv) {
        body.appendChild(notice('PMC TV can’t reach your TV yet', 'Link the TV first, then its ' + kind + ' settings show here.', [
          PMC.f(h('button.btn.pri.wi', { html: PMC.icon('link') + '<span>Link the TV</span>' }), { ok: () => PMC.go('/settings/inputs') }),
          PMC.f(h('button.btn', { text: 'Try again' }), { ok: again })]));
        return fset(PMC.$('[data-f]', body) || back, { quiet: true, instant: true });
      }
      if (st.status === 'wait') { body.appendChild(h('div.tnote.wait', h('h2', { text: 'Asking your TV…' }), h('p', { text: 'This takes a few seconds.' }))); return; }
      if (st.status !== 'ok' || !st.items.length) {
        body.appendChild(notice('Your TV isn’t sharing its ' + kind + ' settings', 'PMC TV asked and the TV didn’t answer. You can still change them in the TV’s own menu.', [
          PMC.f(h('button.btn.pri.wi', { html: PMC.icon('tv') + '<span>Open the TV’s menu</span>' }), { ok: tvMenu }),
          PMC.f(h('button.btn', { text: 'Try again' }), { ok: again })]));
        return fset(PMC.$('[data-f]', body) || back, { quiet: true, instant: true });
      }
      model = PMC.tvGroups(kind, st.items.map(i => Object.assign({}, i)));
      if (gi >= model.groups.length) gi = 0;
      const modes = drawModes(); if (modes) body.appendChild(modes);
      drawGroups(); drawRows(keepKey);
      side.innerHTML = ''; side.appendChild(kind === 'picture' ? testCard() : h('div.tcard.tsnd', h('h3', { text: 'Test sound' }), h('p', { text: 'Plays through the TV, so you hear your settings.' }),
        PMC.f(h('button.btn.pri.wi', { html: PMC.icon('play') + '<span>Play</span>' }), { ok: playTest })));
      side.appendChild(sidecard); sideFor(null);
      body.appendChild(h('div.tcols', colGroups, colRows, side));
      readAt = readAt || new Date();
      foot.appendChild(h('span.fck', { html: PMC.icon('check') })); foot.appendChild(h('span', { text: 'Read from your TV at ' + hhmm(readAt) + ' · ' + st.items.length + ' settings. Changes go straight to it.' }));
      if (!keepKey) { const g0 = PMC.$('.tgr.cur', colGroups) || PMC.$('.tgr', colGroups); fset(g0, { quiet: true, instant: true }); }
    }

    // ---- keys ------------------------------------------------------------------------------------------------------------------------------------------------------------
    const inRows = c => c && colRows.contains(c), inGroups = c => c && colGroups.contains(c);
    const inst = {
      el, last: null,
      key(k) {
        const F = PMC.focus, cur = F.cur; if (!cur) return false;
        if (rail.contains(cur)) { if (k === 'right') { F.set(PMC.$('.tgr.cur', colGroups) || back); return true; } return false; }
        const toRail = () => { F.set(PMC.$('.ri.cur', rail) || PMC.$('.ri', rail)); return true; };
        if (k === 'left' && (inGroups(cur) || cur === back || (cur.classList.contains('tmode') && !cur.previousSibling))) return toRail();
        if (inRows(cur) && k === 'left' && !cur._adj) { F.set(PMC.$('.tgr.cur', colGroups) || PMC.$('.tgr', colGroups)); return true; }
        if (inRows(cur) && k === 'left' && cur.classList.contains('eqc')) { if (!F.move('left', colRows)) F.set(PMC.$('.tgr.cur', colGroups)); return true; }
        if (inGroups(cur) && k === 'right') { const f = PMC.$('[data-f]', colRows); if (f) F.set(f); return true; }
        if (inGroups(cur) && (k === 'up' || k === 'down')) { if (!F.move(k, colGroups)) { if (k === 'up') { const m = PMC.$('.tmode.on', body) || PMC.$('.tmode', body); F.set(m || back); } } return true; }
        if (cur.classList.contains('tmode')) { if (k === 'left' || k === 'right') { F.move(k, PMC.$('.tmodes', body)); return true; } if (k === 'down') { F.set(PMC.$('.tgr.cur', colGroups) || PMC.$('.tgr', colGroups)); return true; } if (k === 'up') { F.set(back); return true; } }
        if (cur === back && k === 'down') { const m = PMC.$('.tmode.on', body) || PMC.$('.tmode', body) || PMC.$('[data-f]', body); F.set(m); return true; }
        if (inRows(cur) && (k === 'up' || k === 'down')) { if (cur.classList.contains('eqc')) return true; if (!F.move(k, colRows) && k === 'up') F.set(PMC.$('.tgr.cur', colGroups)); return true; }
        return false;
      },
      back() { const F = PMC.focus; if (inRows(F.cur)) { PMC.snd('back'); F.set(PMC.$('.tgr.cur', colGroups) || PMC.$('.tgr', colGroups)); return true; } PMC.snd('back'); PMC.go('/settings/' + kind); return true; },
      destroy() { if (rail._off) rail._off(); offs.forEach(f => f && f()); Object.keys(timers).forEach(k => clearTimeout(timers[k])); },
    };
    // the TV answers: draw again (keeping your place if you were on a row)
    offs.push(B.on('menu', m => { if (m.kind !== kind || !m.items) return; if (state().status === 'ok' && model && root.isConnected) { const c = PMC.focus.cur; draw(c && c.dataset && c.dataset.key && colRows.contains(c) ? c.dataset.key : null); } else draw(); }));
    offs.push(B.on('status', () => { if (!model || !B.state.tv) draw(); }));
    if (B.state.tv && state().status !== 'ok') { tried = new Date(); B.menuGet(kind); }
    draw();
    inst.last = PMC.focus.cur && el.contains(PMC.focus.cur) ? PMC.focus.cur : null;
    return inst;
  });
})();
