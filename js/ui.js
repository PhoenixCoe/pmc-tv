/* PMC TV interface parts used everywhere: PMC Icons, profile pictures, dialogs, menus, toasts and the on-screen keyboard. */
(() => {
  'use strict';
  const { h } = PMC;

  // ---- PMC Icons: blocky, square ends, curves only where the thing is round ------------------------------
  const I = {
    home: 'M3 11l9-8 9 8M5 10v11h5v-6h4v6h5V10',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l5 5',
    apps: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    settings: 'M3 6h18M3 12h18M3 18h18M7 3v6M15 9v6M9 15v6',
    power: 'M12 3v9M6.5 6.5a8 8 0 1 0 11 0',
    user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21v-3h16v3',
    tv: 'M3 5h18v12H3zM8 21h8M12 17v4',
    input: 'M4 8h16v7H4zM8 15v4h8v-4M8 11h.1M12 11h.1M16 11h.1',
    volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
    mute: 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6',
    wifi: 'M3 9a13 13 0 0 1 18 0M6 12.5a8.5 8.5 0 0 1 12 0M9 16a4 4 0 0 1 6 0M12 19.5v.5',
    ethernet: 'M4 5h16v9H4zM8 14v4h8v-4M8 8v3M12 8v3M16 8v3',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5h4',
    moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z',
    play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', stop: 'M6 6h12v12H6z',
    next: 'M5 5v14l10-7zM17 5v14', prev: 'M19 5v14L9 12zM7 5v14',
    back: 'M10 6l-6 6 6 6M4 12h16', close: 'M5 5l14 14M19 5L5 19', check: 'M4 12l5 5L20 6',
    plus: 'M12 4v16M4 12h16', minus: 'M4 12h16', edit: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9h.1',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
    cloud: 'M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.3 3.3 0 0 1 17.5 18z',
    rain: 'M7 14a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.3 3.3 0 0 1 17.5 14zM8 17l-1 3M12 17l-1 3M16 17l-1 3',
    snow: 'M12 3v18M4 7.5l16 9M20 7.5l-16 9',
    bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
    radio: 'M3 9h18v11H3zM7 9l11-5M8 14.5h.1M13 13h5M13 16h5',
    pad: 'M5 8h14a3 3 0 0 1 3 3v3a3 3 0 0 1-5 2l-2-2h-6l-2 2a3 3 0 0 1-5-2v-3a3 3 0 0 1 3-3zM8 10v4M6 12h4M16 11h.1M18 13h.1',
    bookmark: 'M6 3h12v18l-6-5-6 5z', refresh: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5', lock: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5',
    palette: 'M12 3a9 9 0 0 0 0 18c1.5 0 2-1 1.5-2.2-.5-1.3.2-2.3 1.5-2.3h2a4 4 0 0 0 4-4C21 6.5 17 3 12 3zM7 11h.1M10 7h.1M15 7h.1',
    keyboard: 'M2 6h20v12H2zM6 10h.1M10 10h.1M14 10h.1M18 10h.1M7 14h10',
    remote: 'M8 2h8v20H8zM12 6h.1M10 10h4v4h-4zM12 18h.1',
    qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v6M14 20h3',
    live: 'M3 5h18v14H3zM7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4',
    music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3M20 16a3 3 0 1 1-3-3',
    doc: 'M5 3h11l3 3v15H5zM8 9h8M8 13h8M8 17h5',
    box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
    timer: 'M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10v5M9 2h6',
    alarm: 'M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',
    chevron: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7',
    star: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z',
    sliders: 'M3 6h12M19 6h2M3 12h4M11 12h10M3 18h12M19 18h2M15 4v4h4V4zM7 10v4h4v-4zM15 16v4h4v-4z',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    battery: 'M3 7h16v10H3zM21 10v4M6 10v4M9 10v4',
    sleep: 'M4 5h6L4 12h6M13 12h5l-5 6h5',
    rest: 'M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z',
    grid: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
    upload: 'M12 16V4M6 10l6-6 6 6M4 20h16', download: 'M12 4v12M6 10l6 6 6-6M4 20h16',
    zoom: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l5 5M8 10.5h5M10.5 8v5',
    warn: 'M12 3L2 20h20zM12 10v5M12 17.5v.5',
  };
  const FILL = { play: 1, pause: 1, stop: 1, next: 1, prev: 1, star: 1, bolt: 1 };
  PMC.icon = (n, cls) => '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="' + (FILL[n] ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="' + (FILL[n] ? 1.2 : 2.4) + '" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="' + (I[n] || '') + '"/></svg>';
  PMC.ico = (n, cls) => { const s = h('span.icw', { html: PMC.icon(n, cls) }); return s; };

  // ---- profile pictures: the person's colour with a halftone of dots ----------------------------------------------
  PMC.avatar = (p, cls) => {
    const lum = PMC.lum(p.colour), el = h('span.av' + (cls ? '.' + cls : ''), { text: (p.name || '?')[0].toUpperCase() });
    el.style.setProperty('--c', p.colour);
    el.style.setProperty('--dot', PMC.shade(p.colour, lum > .55 ? -.16 : .14));
    el.style.setProperty('--fg', lum > .62 ? '#171717' : '#FAFAF7');
    el.style.setProperty('--shd', PMC.shade(p.colour, -.62));
    return el;
  };
  PMC.COLOURS = ['#337957', '#B49A57', '#B4503F', '#3F6FB4', '#7A55B4', '#2E9AA6', '#D46A8F', '#FAFAF7'];

  // ---- overlays: a panel above the screen that takes the keys until it closes --------------------------------------------
  const overlays = () => PMC.$('#overlays');
  PMC.overlay = (cls, content, o) => {
    o = o || {};
    const el = h('div.ov.' + cls.split(' ').join('.'), content);
    overlays().appendChild(el);
    const layer = {
      el, name: cls, noFirst: !!o.noFirst,
      key: o.key, back: o.back, edge: o.edge,
      close(quiet) {
        if (layer.closed) return; layer.closed = true;
        PMC.layers.pop(layer);
        el.classList.remove('on');
        setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
        if (o.onClose) o.onClose(quiet);
      },
    };
    PMC.layers.push(layer);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
    return layer;
  };

  // a yes/no (or any few choices) box
  PMC.dialog = o => new Promise(res => {
    let done = false;
    const finish = v => { if (done) return; done = true; layer.close(); res(v); };
    const acts = (o.actions || [{ label: 'OK', value: true, primary: true }]).map(a => {
      const b = h('button.btn' + (a.primary ? '.pri' : '') + (a.danger ? '.danger' : ''), { text: a.label });
      return PMC.f(b, { ok: () => finish(a.value) });
    });
    const layer = PMC.overlay('dlg', h('div.dlgbox', o.icon ? h('div.dlgic', { html: PMC.icon(o.icon) }) : null, h('h2', { text: o.title || '' }), o.text ? h('p', { text: o.text }) : null, h('div.dlgacts', acts)),
      { back: () => { PMC.snd('back'); finish(o.cancel === undefined ? false : o.cancel); return true; }, noFirst: true });
    PMC.focus.set(acts[o.focus != null ? o.focus : acts.length - 1], { quiet: true });
  });
  PMC.confirm = (title, text, yes, o) => PMC.dialog(Object.assign({ title, text, actions: [{ label: 'Cancel', value: false }, { label: yes || 'OK', value: true, primary: true }], focus: 0 }, o || {}));
  PMC.notice = (title, text, icon) => PMC.dialog({ title, text, icon, actions: [{ label: 'OK', value: true, primary: true }] });

  // a short list of choices (options on a tile, "more" on a page)
  PMC.menu = o => new Promise(res => {
    let done = false;
    const finish = v => { if (done) return; done = true; layer.close(); res(v); };
    const rows = o.items.filter(Boolean).map((it, i) => PMC.f(h('button.mrow' + (it.danger ? '.danger' : ''), { html: (it.icon ? PMC.icon(it.icon) : '') + '<span>' + PMC.esc(it.label) + '</span>' + (it.value ? '<em>' + PMC.esc(it.value) + '</em>' : '') }),
      { ok: () => { finish(i); if (it.ok) it.ok(); } }));
    const layer = PMC.overlay('menu', h('div.menubox', h('h2', { text: o.title || '' }), h('div.mlist', rows)), { back: () => { finish(-1); return true; } });
  });

  // ---- toasts, bottom left, small ------------------------------------------------------------------------------
  let toastT = null;
  PMC.toast = (text, o) => {
    o = o || {};
    const box = PMC.$('#toasts'); if (!box) return;
    const t = h('div.toast' + (o.bad ? '.bad' : ''), { html: (o.icon ? PMC.icon(o.icon) : '') + '<span>' + PMC.esc(text) + '</span>' });
    PMC.clear(box).appendChild(t);
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('on')));
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.parentNode && t.parentNode.removeChild(t), 300); }, o.ms || 3200);
  };

  // ---- the on-screen keyboard ------------------------------------------------------------------------------------
  // PMC.ask({ title, value, hint, secret, kind: 'text'|'url'|'pin'|'num', max }) → the text, or null when cancelled.
  // Typing on a phone remote or a keyboard goes straight in as well.
  const ROWS = {
    abc: ['1234567890', 'qwertyuiop', 'asdfghjkl-', 'zxcvbnm,.?'],
    ABC: ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL_', 'ZXCVBNM;:!'],
    sym: ['1234567890', '@#$%&*()+=', '[]{}<>/\\|~', '"\'`^_-.,:;'],
  };
  PMC.ask = o => new Promise(res => {
    o = o || {};
    let val = String(o.value || ''), mode = 'abc', done = false;
    const max = o.max || 120, pin = o.kind === 'pin' || o.kind === 'num';
    const field = h('div.kfield'), hint = h('div.khint', { text: o.hint || '' });
    const paint = () => {
      const shown = o.secret ? '•'.repeat(val.length) : val;
      field.innerHTML = '';
      if (pin && o.kind === 'pin') {
        for (let i = 0; i < 4; i++) field.appendChild(h('i' + (i < val.length ? '.on' : '')));
        field.classList.add('pinbox');
      } else {
        field.appendChild(h('span.kt', { text: shown })); field.appendChild(h('span.kc'));
        if (!shown && o.placeholder) field.insertBefore(h('span.kph', { text: o.placeholder }), field.firstChild);
      }
    };
    const finish = v => { if (done) return; done = true; PMC.typing = null; off && off(); layer.close(); res(v); };
    const add = c => { if (val.length < max) { val += c; paint(); if (o.kind === 'pin' && val.length === 4) setTimeout(() => finish(val), 140); } };
    const del = () => { val = val.slice(0, -1); paint(); };
    const grid = h('div.kgrid' + (pin ? '.pin' : ''));
    const keyEl = (label, ok, cls) => PMC.f(h('button.key' + (cls ? '.' + cls.split(' ').join('.') : ''), { text: label }), { ok, quiet: false });
    const build = () => {
      PMC.clear(grid);
      if (pin) {
        '123456789'.split('').forEach(c => grid.appendChild(keyEl(c, () => add(c))));
        grid.appendChild(keyEl('Cancel', () => finish(null), 'wide2'));
        grid.appendChild(keyEl('0', () => add('0')));
        grid.appendChild(keyEl('Del', del, 'wide2'));
        if (o.kind === 'num') grid.appendChild(keyEl(o.done || 'Done', () => finish(val), 'go full'));
        return;
      }
      ROWS[mode].forEach(r => { const row = h('div.krow'); r.split('').forEach(c => row.appendChild(keyEl(c, () => { add(c); if (mode === 'ABC') { mode = 'abc'; build(); } }))); grid.appendChild(row); });
      const r5 = h('div.krow');
      r5.appendChild(keyEl(mode === 'sym' ? 'abc' : '123', () => { mode = mode === 'sym' ? 'abc' : 'sym'; build(); PMC.focus.set(PMC.$$('.key', grid).find(k => /^(abc|123)$/.test(k.textContent)), { quiet: true }); }, 'w2'));
      r5.appendChild(keyEl(mode === 'abc' ? 'Shift' : mode === 'ABC' ? 'shift' : 'Shift', () => { mode = mode === 'abc' ? 'ABC' : 'abc'; build(); const k = PMC.$$('.key', grid).find(x => /shift/i.test(x.textContent)); if (k) PMC.focus.set(k, { quiet: true }); }, 'w2'));
      r5.appendChild(keyEl('space', () => add(' '), 'space'));
      if (o.kind === 'url') r5.appendChild(keyEl('.com', () => { add('.com'); }, 'w2'));
      r5.appendChild(keyEl('Del', del, 'w2'));
      r5.appendChild(keyEl(o.done || 'Done', () => finish(val), 'w3 go'));
      grid.appendChild(r5);
    };
    build(); paint();
    const layer = PMC.overlay('kb' + (pin ? ' kbpin' : ''), h('div.kbox', h('h2', { text: o.title || 'Type' }), field, hint, grid),
      { back: () => { PMC.snd('back'); finish(null); return true; }, noFirst: true });
    PMC.focus.set(PMC.$$('.key', grid)[pin ? 0 : 10], { quiet: true });
    PMC.typing = { char: c => (c === '\n' ? 0 : add(c)), del, submit: () => (o.kind === 'pin' ? null : finish(val)), physical: false };
    // a phone remote's keyboard sends the whole text so far
    const off = PMC.on('remote-type', m => { if (typeof m.value === 'string') { val = m.value.slice(0, max); paint(); if (m.submit) finish(val); } });
  });
})();
