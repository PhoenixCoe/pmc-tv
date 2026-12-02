/* PMC TV input: every way of driving the TV becomes the same small set of keys
   (up down left right ok back home options menu power play pause stop next prev ff rw red green yellow blue 0-9 volup voldown mute),
   then goes to the top layer (an open dialog or panel, otherwise the current screen).
   The focus engine moves the highlight with the D-pad using where things are on screen, and scrolls to keep it in view. */
(() => {
  'use strict';
  const { $$ } = PMC;

  // ---- key names -------------------------------------------------------------------------------
  const BY_KEY = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', NumpadEnter: 'ok', Select: 'ok',
    Escape: 'back', BrowserBack: 'back', GoBack: 'back', XF86Back: 'back', Backspace: 'back',
    Home: 'home', BrowserHome: 'home', XF86HomePage: 'home',
    ContextMenu: 'options', Info: 'options', '*': 'options', F10: 'options',
    Menu: 'quick', F2: 'quick', Settings: 'quick',
    Power: 'power', PowerOff: 'power', Standby: 'power', F4: 'power',
    MediaPlayPause: 'play', MediaPlay: 'play', MediaPause: 'pause', MediaStop: 'stop',
    MediaTrackNext: 'next', MediaTrackPrevious: 'prev', MediaFastForward: 'ff', MediaRewind: 'rw',
    AudioVolumeUp: 'volup', AudioVolumeDown: 'voldown', AudioVolumeMute: 'mute',
    ColorF0Red: 'red', ColorF1Green: 'green', ColorF2Yellow: 'yellow', ColorF3Blue: 'blue',
  };
  const BY_CODE = { 13: 'ok', 27: 'back', 166: 'back', 461: 'back', 10009: 'back', 8: 'back', 36: 'home', 172: 'home', 457: 'options', 18: 'quick',
    415: 'play', 19: 'pause', 413: 'stop', 417: 'ff', 412: 'rw', 403: 'red', 404: 'green', 405: 'yellow', 406: 'blue',
    175: 'volup', 174: 'voldown', 173: 'mute', 179: 'play', 176: 'next', 177: 'prev' };
  const LETTER = { o: 'options', m: 'quick', q: 'quick', p: 'power', h: 'home' };

  PMC.typing = null;           // set while text is being entered: { char(c), del(), submit(), physical }
  PMC.lastInput = Date.now();

  function nameOf(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return null;
    const k = e.key;
    if (PMC.typing) {
      if (k && k.length === 1) return { k: 'char', ch: k };
      if (k === 'Backspace') return { k: 'del' };
    }
    if (k === ' ') return { k: 'ok' };
    if (/^[0-9]$/.test(k || '')) return { k: 'digit', ch: k };
    if (/^Numpad[0-9]$/.test(e.code || '')) return { k: 'digit', ch: e.code.slice(-1) };
    if (BY_KEY[k]) return { k: BY_KEY[k] };
    if (BY_CODE[e.keyCode]) return { k: BY_CODE[e.keyCode] };
    if (k && k.length === 1 && LETTER[k.toLowerCase()]) return { k: LETTER[k.toLowerCase()] };
    return null;
  }

  // ---- layers: the base screen, then dialogs and panels on top --------------------------------
  const stack = [];
  let base = null;
  PMC.layers = {
    setBase(l) { base = l; PMC.focus.enter(l); },
    push(l) { stack.push(l); PMC.focus.enter(l); return l; },
    pop(l) { const i = stack.indexOf(l); if (i < 0) return; stack.splice(i, 1); PMC.focus.leave(l); PMC.focus.enter(PMC.layers.top()); },
    top: () => stack[stack.length - 1] || base,
    get base() { return base; },
    get count() { return stack.length; },
    clearAbove() { while (stack.length) { const l = stack.pop(); l.close && l.close(true); } },
  };

  // ---- one key pressed, from any source -------------------------------------------------------
  PMC.press = (k, ch, ev) => {
    PMC.lastInput = Date.now(); PMC.emit('activity', k);
    const top = PMC.layers.top();
    if (PMC.typing) {
      if (k === 'char') { PMC.typing.physical = true; return PMC.typing.char(ch); }
      if (k === 'del') { PMC.typing.physical = true; return PMC.typing.del(); }
      if (k === 'ok' && PMC.typing.physical && PMC.typing.submit) return PMC.typing.submit();
    }
    if (top && top.key && top.key(k, ch, ev) === true) return true;
    if (PMC.globalKey && PMC.globalKey(k, ch) === true) return true;
    const f = PMC.focus;
    switch (k) {
      case 'up': case 'down': case 'left': case 'right': {
        const cur = f.cur;
        if (cur && cur._adj && (k === 'left' || k === 'right') && top && top.el && top.el.contains(cur)) { cur._adj(k === 'left' ? -1 : 1); return true; }
        if (cur && cur._key && cur._key(k) === true) return true;
        if (!f.move(k)) { if (top && top.edge) top.edge(k); else if (k === 'up' && PMC.dock) PMC.dock(); }
        return true;
      }
      case 'ok': if (f.cur) f.activate(f.cur); return true;
      case 'options': if (f.cur && f.cur._opt) { f.cur._opt(f.cur); return true; } return false;
      case 'back':
        if (top && top.back && top.back() === true) return true;
        if (top && top !== base && top.close) { PMC.snd('back'); top.close(); return true; }
        return false;
      case 'digit': if (f.cur && f.cur._digit) { f.cur._digit(ch); return true; } return false;
    }
    return false;
  };

  let lastMove = 0;
  addEventListener('keydown', e => {
    const n = nameOf(e);
    if (!n) return;
    if (e.repeat && n.k !== 'up' && n.k !== 'down' && n.k !== 'left' && n.k !== 'right' && n.k !== 'del' && n.k !== 'volup' && n.k !== 'voldown') return e.preventDefault();
    if (e.repeat) { const t = performance.now(); if (t - lastMove < 80) return e.preventDefault(); lastMove = t; }
    document.body.classList.remove('mouse');
    const handled = PMC.press(n.k, n.ch, e);
    if (handled || n.k === 'back' || n.k === 'ok' || n.k === 'up' || n.k === 'down' || n.k === 'left' || n.k === 'right') e.preventDefault();
  }, true);

  // ---- a pointer remote or mouse: hover moves the highlight, click presses -------------------------
  let lastPt = 0;
  addEventListener('mousemove', e => {
    const t = performance.now();
    if (t - lastPt < 60) return; lastPt = t;
    if (!document.body.classList.contains('mouse')) document.body.classList.add('mouse');
    PMC.lastInput = Date.now();
    let el = e.target; while (el && el !== document.body && !(el.hasAttribute && el.hasAttribute('data-f'))) el = el.parentNode;
    if (el && el.hasAttribute && el.hasAttribute('data-f') && el !== PMC.focus.cur) {
      const top = PMC.layers.top();
      if (top && top.el && top.el.contains(el)) PMC.focus.set(el, { reveal: false });
    }
  });
  addEventListener('click', e => {
    let el = e.target; while (el && el !== document.body && !(el.hasAttribute && el.hasAttribute('data-f'))) el = el.parentNode;
    if (el && el.hasAttribute && el.hasAttribute('data-f')) { const top = PMC.layers.top(); if (top && top.el && top.el.contains(el)) { PMC.focus.set(el, { reveal: false, quiet: true }); PMC.focus.activate(el); } }
  });
  let wheelAt = 0;
  addEventListener('wheel', e => { const t = performance.now(); if (t - wheelAt < 120) return; wheelAt = t; PMC.press(e.deltaY > 0 ? 'down' : 'up'); }, { passive: true });

  // ---- a game controller --------------------------------------------------------------------------
  const pad = { down: {}, at: {} };
  setInterval(() => {
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    const g = [].find.call(gps || [], x => x && x.connected);
    if (!g) return;
    const ax = g.axes || [], b = i => g.buttons[i] && g.buttons[i].pressed;
    const now = {
      up: b(12) || ax[1] < -.6, down: b(13) || ax[1] > .6, left: b(14) || ax[0] < -.6, right: b(15) || ax[0] > .6,
      ok: b(0), back: b(1), options: b(3), quick: b(9), home: b(16),
    };
    const t = performance.now();
    for (const k in now) {
      if (now[k] && (!pad.down[k] || (/^(up|down|left|right)$/.test(k) && t - pad.at[k] > 200))) { pad.at[k] = t; PMC.press(k); }
      pad.down[k] = now[k];
    }
  }, 60);

  // ---- the focus engine ---------------------------------------------------------------------------
  const F = PMC.focus = { cur: null };
  const rectOf = el => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, w: r.width, h: r.height }; };
  const usable = el => !el.hasAttribute('data-off') && el.offsetWidth > 0 && el.offsetHeight > 0;

  // make any element something the D-pad can land on
  PMC.f = (el, o) => {
    el.setAttribute('data-f', '');
    if (o) { if (o.ok) el._ok = o.ok; if (o.opt) el._opt = o.opt; if (o.adj) el._adj = o.adj; if (o.key) el._key = o.key; if (o.digit) el._digit = o.digit; if (o.quiet) el.dataset.quiet = '1'; if (o.focus) el._focus = o.focus; if (o.key2) el._key = o.key2; }
    return el;
  };
  F.all = root => $$('[data-f]', root).filter(usable);
  F.first = root => { const l = F.all(root || (PMC.layers.top() || {}).el || document.body); if (l[0]) F.set(l[0], { quiet: true }); return l[0] || null; };

  F.set = (el, o) => {
    o = o || {};
    if (!el || el === F.cur) { if (el && o.reveal !== false) F.reveal(el); return; }
    const prev = F.cur;
    if (prev) { prev.classList.remove('f'); if (prev._blur) prev._blur(prev); }
    F.cur = el; el.classList.add('f');
    const top = PMC.layers.top(); if (top) top.last = el;
    if (o.reveal !== false) F.reveal(el, o.instant);
    if (prev && !o.quiet) PMC.snd('move');
    if (el._focus) el._focus(el);
    PMC.emit('focus', el);
  };

  F.activate = el => {
    if (!el) return;
    el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 140);
    if (!el.dataset.quiet) PMC.snd('select');
    if (el._ok) el._ok(el);
  };

  F.enter = layer => {
    if (!layer || !layer.el) return;
    const want = layer.last && layer.el.contains(layer.last) && usable(layer.last) ? layer.last : null;
    if (F.cur && F.cur !== want) F.cur.classList.remove('f');
    F.cur = null;
    if (want) F.set(want, { quiet: true, instant: true });
    else if (!layer.noFirst) F.first(layer.el);
  };
  F.leave = layer => { if (F.cur && layer.el && layer.el.contains(F.cur)) { F.cur.classList.remove('f'); F.cur = null; } };

  F.move = (dir, root) => {
    const top = PMC.layers.top();
    root = root || (top && top.el) || document.body;
    const cur = F.cur;
    if (!cur || !root.contains(cur) || !usable(cur)) return !!F.first(root);
    // a screen can say where a direction should go from one element (el._to = { down: other }), for when the nearest one is the wrong one
    const to = cur._to && cur._to[dir];
    if (to && root.contains(to) && usable(to)) { F.set(to); return true; }
    const c = rectOf(cur), inRail = !!cur.closest('.rail');
    let best = null, bs = Infinity;
    F.all(root).forEach(el => {
      if (el === cur) return;
      if (!inRail && (dir === 'up' || dir === 'down') && el.closest('.rail')) return;   // the sidebar is reached with Left, never by running off the bottom
      const r = rectOf(el);
      let prim, sec, off;
      if (dir === 'right') { if (r.cx <= c.cx + Math.max(2, Math.min(c.w, r.w) * .4)) return; prim = Math.max(0, r.l - c.r); sec = r.t > c.b ? r.t - c.b : c.t > r.b ? c.t - r.b : 0; off = Math.abs(r.cy - c.cy); }
      else if (dir === 'left') { if (r.cx >= c.cx - Math.max(2, Math.min(c.w, r.w) * .4)) return; prim = Math.max(0, c.l - r.r); sec = r.t > c.b ? r.t - c.b : c.t > r.b ? c.t - r.b : 0; off = Math.abs(r.cy - c.cy); }
      else if (dir === 'down') { if (r.cy <= c.cy + Math.max(2, Math.min(c.h, r.h) * .4)) return; prim = Math.max(0, r.t - c.b); sec = r.l > c.r ? r.l - c.r : c.l > r.r ? c.l - r.r : 0; off = Math.abs(r.cx - c.cx); }
      else { if (r.cy >= c.cy - Math.max(2, Math.min(c.h, r.h) * .4)) return; prim = Math.max(0, c.t - r.b); sec = r.l > c.r ? r.l - c.r : c.l > r.r ? c.l - r.r : 0; off = Math.abs(r.cx - c.cx); }
      const score = prim + sec * 4 + off * .6;
      if (score < bs) { bs = score; best = el; }
    });
    if (best) { F.set(best); return true; }
    return false;
  };

  // ---- scrolling the focused thing into view (eased, so it never jumps) ----------------------------------
  const anims = new WeakMap();
  function glide(box, prop, to, ms) {
    const from = box[prop], d = to - from;
    if (Math.abs(d) < 1) return;
    const old = anims.get(box); if (old) cancelAnimationFrame(old);
    if (ms === 0 || document.body.classList.contains('reduce')) { box[prop] = to; return; }
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      box[prop] = from + d * e;
      if (k < 1) anims.set(box, requestAnimationFrame(step)); else anims.delete(box);
    };
    anims.set(box, requestAnimationFrame(step));
  }
  F.reveal = (el, instant) => {
    let box = el.parentNode;
    while (box && box !== document.body) {
      if (box.hasAttribute && box.hasAttribute('data-scroll')) {
        const mode = box.getAttribute('data-scroll'), cr = box.getBoundingClientRect(), er = el.getBoundingClientRect(), ms = instant ? 0 : 260;
        if (mode.indexOf('v') >= 0) {
          const ch = cr.height, rel = er.top - cr.top;
          if (rel < ch * .08 || er.bottom - cr.top > ch * .88) glide(box, 'scrollTop', Math.max(0, box.scrollTop + rel - ch * .2), ms);
        }
        if (mode.indexOf('h') >= 0) {
          const cw = cr.width, rel = er.left - cr.left;
          if (rel < cw * .06 || er.right - cr.left > cw * .94) glide(box, 'scrollLeft', Math.max(0, box.scrollLeft + rel - cw * .12), ms);
        }
      }
      box = box.parentNode;
    }
  };

  // ---- sounds, through the user's settings -------------------------------------------------------------
  PMC.snd = (k, delay) => {
    if (!window.PMCSound) return;
    if (k === 'boot' || k === 'bootend' || k === 'wake' || k === 'shutdown' || k === 'rest') { if (!PMC.dev.get('bootSound')) return; }
    else if (!PMC.dev.get('sounds')) return;
    PMCSound.play(k, delay || 0);
  };
})();
