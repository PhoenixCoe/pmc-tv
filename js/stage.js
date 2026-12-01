/* PMC TV stage: the canvas behind everything. It plays the boot ripple, the turn-on ring and the shut-down, and keeps the waves moving
   behind Home and the other screens. The dots are drawn by halftone.js on the GPU. If the TV's browser can't do that, a plain
   2D version draws instead, so the screen is never left black. */
(() => {
  'use strict';
  const { clamp } = PMC;
  const sm = v => (v = clamp(v, 0, 1), v * v * v * (v * (v * 6 - 15) + 10));
  const outCubic = v => 1 - Math.pow(1 - clamp(v, 0, 1), 3);
  const S = PMC.stage = {};
  let cv = null, mark = null, G = null, gl = true, ctx = null;
  let amb = 0, ambTo = 0, tint = [.2, .475, .341], tintTo = tint.slice(), lastNow = 0, wavesOn = false, frame = 0, phase = null, dirty = true;
  const still = () => !!window.__pmcStill;
  S.glOK = () => gl;

  S.init = canvas => new Promise(res => {
    cv = canvas;
    mark = new Image();
    mark.onload = mark.onerror = () => {
      try { HT.setup(cv, mark); G = HT.G; gl = true; }
      catch (e) { console.warn('PMC TV: no WebGL2, drawing the plain way', e); gl = false; ctx = cv.getContext('2d'); size2d(); addEventListener('resize', size2d); }
      requestAnimationFrame(loop); res(gl);
    };
    mark.src = '/logos/pmc-mark-white.svg';
  });
  function size2d() { cv.width = Math.min(innerWidth, 1280); cv.height = Math.round(cv.width * innerHeight / innerWidth); dirty = true; }

  // ---- the waves behind the screens ---------------------------------------------------------------
  S.waves = (on, level) => { wavesOn = on; ambTo = on ? (level == null ? .8 : level) : 0; dirty = true; };
  S.tint = hex => { tintTo = PMC.rgb(hex); dirty = true; };
  S.ambient = () => amb;
  S.setAmbientNow = v => { amb = v; dirty = true; };
  S.clear = () => { phase = null; if (gl) HT.clear(); else if (ctx) ctx.clearRect(0, 0, cv.width, cv.height); };

  function waves(now, a) {
    if (gl) { HT.draw({ mode: 1, time: still() ? 40 : now / 1000 + 20, ambient: a, tint: tint }); return; }
    // plain version: a coarse grid of dots, bigger where a slow wave passes
    const W = cv.width, H = cv.height, cols = 56, cell = W / cols, t = still() ? 40 : now / 1000;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgb(' + Math.round(tint[0] * 255 * .8) + ',' + Math.round(tint[1] * 255 * .8) + ',' + Math.round(tint[2] * 255 * .8) + ')';
    for (let y = cell / 2; y < H; y += cell) for (let x = cell / 2; x < W; x += cell) {
      const w = .5 + .25 * Math.sin(Math.hypot(x - W * .4, y - H * .5) / (cell * 7) - t * .8) + .25 * Math.sin(Math.hypot(x - W * .7, y - H * .3) / (cell * 11) - t * .55);
      const r = Math.max(0, (w - .3) / .7) * cell * .42 * a;
      if (r > .4) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
    }
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (phase) {
      const t = (now - phase.t0) / 1000;
      if (t < 0) return;
      if (phase.draw(t, now)) { const p = phase; phase = null; dirty = true; if (p.res) p.res(); }
      return;
    }
    if (!wavesOn && amb < .002) { if (dirty) { S.clear(); dirty = false; } return; }
    const dt = Math.min(.1, (now - lastNow) / 1000); lastNow = now;
    const k = 1 - Math.exp(-dt * 3);
    const moving = Math.abs(ambTo - amb) > .002 || Math.abs(tintTo[0] - tint[0]) + Math.abs(tintTo[1] - tint[1]) + Math.abs(tintTo[2] - tint[2]) > .003;
    amb += (ambTo - amb) * k;
    if (moving) { const kt = 1 - Math.exp(-dt * 3.2); tint = tint.map((v, i) => v + (tintTo[i] - v) * kt); }
    if (still()) { if (!moving && !dirty) return; dirty = false; return waves(now, amb); }
    if (document.hidden || window.__pmcCalm) return;
    if ((frame++ & 1) === 0 || moving) waves(now, amb);
  }

  const run = (draw, lead) => new Promise(res => { phase = { t0: performance.now() + (lead || 0) * 1000, draw, res }; });

  // ---- the boot ripple: rings keep going until everything is loaded, then the last one lets go ----------------------
  const B = { inStart: .4, pulse: 2.2, minHold: 3.6, outLen: 1.6, tail: .3, maxWait: 25 };
  S.intro = async isReady => {
    const lead = window.PMCSound ? await PMCSound.prime() : 0;
    PMC.snd('boot', B.inStart);
    let ready = null, outAt = null, end = Infinity, endSound = false;
    if (!gl) {
      return run(t => {
        const a = sm(t / 1) * (1 - sm((t - 2.6) / .6));
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
        if (mark.complete) { const w = cv.width * .22, h = w * 1454 / 2582; ctx.globalAlpha = a; ctx.drawImage(mark, (cv.width - w) / 2, (cv.height - h) / 2, w, h); ctx.globalAlpha = 1; }
        if (!endSound && t > 2.6) { endSound = true; PMC.snd('bootend'); }
        return t > 3.4 && isReady(t);
      }, lead);
    }
    return run(t => {
      if (ready === null && ((t >= B.minHold && isReady(t)) || t > B.maxWait)) ready = t;
      if (ready !== null && outAt === null) { outAt = B.inStart + Math.ceil((ready - B.inStart) / B.pulse) * B.pulse; end = outAt + B.outLen + B.tail; }
      const since = Math.max(0, t - B.inStart), k = Math.floor(since / B.pulse), out = outAt !== null && t >= outAt;
      const pIn = out ? 1 : (since - k * B.pulse) / B.pulse, pOut = out ? (t - outAt) / B.outLen : 0;
      if (out && !endSound) { endSound = true; PMC.snd('bootend'); }
      HT.draw({
        started: t >= B.inStart, out, rIn: outCubic(pIn) * G.reach, rLogo: k === 0 && !out ? outCubic(pIn) * G.reach : G.reach * 3, rOut: sm(pOut) * G.reach,
        ampIn: sm(pIn / .12) * (1 - sm((pIn - .6) / .4)) * (k === 0 ? 1 : .8), ampOut: sm(pOut / .15) * (1 - sm((pOut - .65) / .35)), zoom: 1,
      });
      return t >= end;
    }, lead);
  };

  // ---- waking from rest: one quick ring ---------------------------------------------------------------------
  const Q = { inStart: .12, pulse: 1.05, hold: 1.55, outEnd: 2.45, end: 2.7 };
  S.turnOn = async () => {
    const lead = window.PMCSound ? await PMCSound.prime() : 0;
    PMC.snd('wake');
    if (!gl) return run(t => { S.clear(); return t > .6; }, lead);
    return run(t => {
      const pIn = (t - Q.inStart) / Q.pulse, pOut = (t - Q.hold) / (Q.outEnd - Q.hold);
      HT.draw({ started: t >= Q.inStart, out: t >= Q.hold, rIn: outCubic(pIn) * G.reach, rOut: sm(pOut) * G.reach,
        ampIn: sm(pIn / .12) * (1 - sm((pIn - .6) / .4)), ampOut: sm(pOut / .15) * (1 - sm((pOut - .65) / .35)), zoom: 1 });
      return t >= Q.end;
    }, lead);
  };

  // ---- shutting down: the waves settle, the mark appears and rings away ---------------------------------------------
  const D = { logoIn: .5, out: 1.5, outEnd: 3.0, end: 3.4 };
  S.shutdown = () => {
    const from = amb; wavesOn = false; ambTo = 0;
    PMC.snd('shutdown', .2);
    if (!gl) return run(t => { if (t < .5) waves(performance.now(), from * (1 - t / .5)); else S.clear(); return t > 1.2; });
    return run(t => {
      if (from > 0 && t < D.logoIn) { HT.draw({ mode: 1, time: performance.now() / 1000 + 20, ambient: from * (1 - sm(t / D.logoIn)), tint }); return false; }
      const pOut = (t - D.out) / (D.outEnd - D.out);
      HT.draw({ started: true, out: t >= D.out, rIn: G.reach * 2, rOut: sm(pOut) * G.reach, ampOut: sm(pOut / .15) * (1 - sm((pOut - .65) / .35)),
        logo: sm((t - D.logoIn) / .55), zoom: 1.02 - .02 * sm((t - D.logoIn) / 1.1) - .03 * sm((t - D.out) / 1.9) });
      return t >= D.end;
    });
  };
  S.busy = () => !!phase;
})();
