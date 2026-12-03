/* PMC TV interface parts used everywhere: PMC Icons, profile pictures, dialogs, menus, toasts and the on-screen keyboard. */
(() => {
  'use strict';
  const { h } = PMC;

  // ---- PMC Icons live in /js/icons.js so the phone remote can use the very same set
  PMC.icon = PMC_ICONS.svg;
  PMC.ico = (n, cls) => { const s = h('span.icw', { html: PMC.icon(n, cls) }); return s; };

  // ---- profile pictures: the person's colour with a halftone of dots ----------------------------------------------
  PMC.avatar = (p, cls) => {
    const lum = PMC.lum(p.colour), el = h('span.av' + (cls ? '.' + cls : ''), { text: (p.name || '?')[0].toUpperCase() });
    el.style.setProperty('--c', p.colour); el.dataset.tint = p.colour;   // the waves take this colour while it is focused
    el.style.setProperty('--dot', PMC.shade(p.colour, lum > .55 ? -.16 : .14));
    el.style.setProperty('--fg', lum > .62 ? '#171717' : '#FAFAF7');
    el.style.setProperty('--shd', PMC.shade(p.colour, -.62));
    // the hover: the picture lifts and a hard shadow of its own colour, a darker shade, shows underneath
    el.style.setProperty('--fsh', PMC.shade(p.colour, lum > .72 ? -.34 : -.45));
    return el;
  };
  PMC.COLOURS = ['#337957', '#7E2A3E', '#B49A57', '#B4503F', '#3F6FB4', '#7A55B4', '#2E9AA6', '#D46A8F', '#FAFAF7'];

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
        el.classList.remove('on'); el.classList.add('off');
        setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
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
      const b = h('button.btn' + (a.primary ? '.pri' : '') + (a.danger ? '.danger' : '') + (a.icon ? '.wi' : ''), a.icon ? { html: PMC.icon(a.icon) + '<span>' + PMC.esc(a.label) + '</span>' } : { text: a.label });
      return PMC.f(b, { ok: () => finish(a.value) });
    });
    const layer = PMC.overlay('dlg', h('div.dlgbox' + (o.danger ? '.danger' : ''), o.icon ? h('div.dlgic', { html: PMC.icon(o.icon) }) : null, h('h2', { text: o.title || '' }), o.text ? h('p', { text: o.text }) : null, h('div.dlgacts', acts)),
      { back: () => { PMC.snd('back'); finish(o.cancel === undefined ? false : o.cancel); return true; }, noFirst: true });
    PMC.focus.set(acts[o.focus != null ? o.focus : acts.length - 1], { quiet: true });
  });
  // danger: true makes the yes button red (deleting, resetting); yesIcon puts a PMC icon on it, the bin for a delete
  PMC.confirm = (title, text, yes, o) => { o = o || {}; return PMC.dialog(Object.assign({ title, text, actions: [{ label: 'Cancel', value: false }, { label: yes || 'OK', value: true, primary: true, danger: !!o.danger, icon: o.yesIcon }], focus: 0 }, o)); };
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
    if (o.bad) { o.icon = 'warn'; PMC.snd('wrong'); }
    const t = h('div.toast' + (o.bad ? '.bad' : ''), { html: (o.icon ? PMC.icon(o.icon) : '') + '<span>' + PMC.esc(text) + '</span>' });
    PMC.clear(box).appendChild(t);
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('on')));
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.classList.remove('on'); t.classList.add('off'); setTimeout(() => t.parentNode && t.parentNode.removeChild(t), 260); }, o.ms || 3200);
  };

  // ---- the on-screen keyboard ------------------------------------------------------------------------------------
  // PMC.ask({ title, value, hint, secret, kind: 'text'|'url'|'pin'|'num', max }) → the text, or null when cancelled.
  // Typing on a phone remote or a keyboard goes straight in as well.
  // Laid out like a console keyboard: docked at the bottom, a tall Done key on the right, cursor arrows, Shift and 123 on the left.
  const NUM = '1234567890';
  const ROWS = {
    abc: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    ABC: ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'],
    sym: ['@#$%&*()+=', '[]{}<>/\\|~', '"\'`^_:;!?-'],
  };
  PMC.ask = o => new Promise(res => {
    o = o || {};
    let val = String(o.value || ''), pos = val.length, mode = 'abc', done = false;
    const max = o.max || 120, pin = o.kind === 'pin' || o.kind === 'num', web = o.kind === 'url';
    const field = h('div.kfield'), hint = h('div.khint', { text: o.hint || '' });
    const paint = () => {
      const shown = o.secret ? '•'.repeat(val.length) : val;
      field.innerHTML = '';
      if (pin && o.kind === 'pin') {
        for (let i = 0; i < 4; i++) field.appendChild(h('i' + (i < val.length ? '.on' : '')));
        field.classList.add('pinbox');
      } else {
        const cur = h('span.kc');
        field.appendChild(h('span.kt', { text: shown.slice(0, pos) })); field.appendChild(cur); field.appendChild(h('span.kt', { text: shown.slice(pos) }));
        if (!shown && o.placeholder) field.insertBefore(h('span.kph', { text: o.placeholder }), field.firstChild);
        const left = cur.offsetLeft, room = field.clientWidth;      // keep the caret in view
        if (left > field.scrollLeft + room - 24) field.scrollLeft = left - room + 24; else if (left < field.scrollLeft + 8) field.scrollLeft = Math.max(0, left - 8);
      }
    };
    const finish = v => { if (done) return; done = true; PMC.typing = null; off && off(); layer.close(); res(v); };
    const add = c => { if (val.length + c.length <= max) { val = val.slice(0, pos) + c + val.slice(pos); pos += c.length; paint(); if (o.kind === 'pin' && val.length === 4) setTimeout(() => finish(val), 140); } };
    const del = () => { if (pos > 0) { val = val.slice(0, pos - 1) + val.slice(pos); pos--; paint(); } };
    const move = d => { pos = Math.max(0, Math.min(val.length, pos + d)); paint(); };
    const grid = h('div.kgrid' + (pin ? '.pin' : '')); let letters = [], shift = null;
    const relabel = () => { const flat = ROWS[mode].join(''); letters.forEach((k, i) => { k.textContent = flat[i]; }); if (shift) shift.classList.toggle('on', mode === 'ABC'); };
    const modeKey = () => PMC.$$('.key', grid).find(k => /^(abc|123)$/.test(k.textContent));
    const keyEl = (label, ok, cls, icon) => PMC.f(h('button.key' + (cls ? '.' + cls.split(' ').join('.') : ''), icon ? { html: PMC.icon(icon), 'aria-label': label } : { text: label }), { ok, quiet: false });
    const put = c => { const k = keyEl(c, () => { add(k.textContent); if (mode === 'ABC') { mode = 'abc'; relabel(); } }); return k; };
    const build = () => {
      PMC.clear(grid); letters = []; shift = null;
      if (pin) {
        '123456789'.split('').forEach(c => grid.appendChild(keyEl(c, () => add(c))));
        grid.appendChild(keyEl('Cancel', () => finish(null)));
        grid.appendChild(keyEl('0', () => add('0')));
        grid.appendChild(keyEl('Del', del));
        if (o.kind === 'num') grid.appendChild(keyEl(o.done || 'Done', () => finish(val), 'go full'));
        return;
      }
      const alpha = mode !== 'sym', rows = ROWS[mode];
      const run = (str, extra) => { str.split('').forEach(c => { const k = put(c); letters.push(k); grid.appendChild(k); }); if (extra) grid.appendChild(keyEl(extra, () => add(extra))); };
      NUM.split('').forEach(c => grid.appendChild(keyEl(c, () => add(c))));
      grid.appendChild(keyEl('Del', del, 's2'));
      run(rows[0]);
      grid.appendChild(keyEl(o.done || 'Done', () => finish(val), 's2 t4 go'));
      run(rows[1], alpha && "'");
      if (alpha) grid.appendChild(shift = keyEl('Shift', () => { mode = mode === 'abc' ? 'ABC' : 'abc'; relabel(); }, 's2'));
      run(rows[2], alpha && '-');
      grid.appendChild(keyEl(alpha ? '123' : 'abc', () => { mode = alpha ? 'sym' : 'abc'; build(); PMC.focus.set(modeKey(), { quiet: true }); }, 's2'));
      grid.appendChild(keyEl('space', () => add(' '), web ? 's2' : 's4'));
      if (web) grid.appendChild(keyEl('.com', () => add('.com'), 's2'));
      if (!web) grid.appendChild(keyEl(',', () => add(',')));
      if (web) grid.appendChild(keyEl('/', () => add('/')));
      grid.appendChild(keyEl('.', () => add('.')));
      grid.appendChild(keyEl('Cursor left', () => move(-1), '', 'back')); grid.appendChild(keyEl('Cursor right', () => move(1), '', 'arrow'));
    };
    build(); paint();
    const layer = PMC.overlay('kb' + (pin ? ' kbpin' : ''), h('div.kbox', h('div.khead', h('h2', { text: o.title || 'Type' }), hint), field, grid),
      { back: () => { PMC.snd('back'); finish(null); return true; }, noFirst: true });
    PMC.focus.set(pin ? PMC.$$('.key', grid)[0] : letters[0], { quiet: true });
    PMC.typing = { char: c => { if (c === '\n') return 0; if (mode === 'ABC') { mode = 'abc'; relabel(); } return add(c); }, del, submit: () => (o.kind === 'pin' ? null : finish(val)), physical: false };
    // a phone remote's keyboard sends the whole text so far
    const off = PMC.on('remote-type', m => { if (typeof m.value === 'string') { val = m.value.slice(0, max); pos = val.length; paint(); if (m.submit) finish(val); } });
  });
})();
