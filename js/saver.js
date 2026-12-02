/* Screen savers. PMC TV rests after a while with a choice of four: a wandering clock, a night sky, the PMC waves, or your photos.
   Each is built inside one box, so putting it away only ever removes its own pieces. Every one moves a little, so nothing stays lit in one place. */
(() => {
  'use strict';
  const { h } = PMC;

  // a clock that wanders: big on its own, small on top of the others
  function clock(big) {
    const t = h('span.stime'), ap = h('span.sap'), d = h('div.sdate'), el = h('div.sclock' + (big ? '' : '.small'), t, ap, d);
    const paint = () => { const n = PMC.now(); t.textContent = n.time; ap.textContent = n.ap || ''; d.textContent = n.date; };
    const place = () => {
      el.style.left = (big ? 10 + Math.random() * 40 : 5 + Math.random() * 70) + '%';
      el.style.top = (big ? 14 + Math.random() * 50 : 8 + Math.random() * 76) + '%';
    };
    paint(); place();
    // the time is checked every few seconds; the clock steps to a new spot once a minute, in the first seconds of it
    let last = -1;
    const iv = setInterval(() => { paint(); const m = new Date().getMinutes(); if (m !== last) { last = m; place(); } }, 4000);
    const op = PMC.on('pref', e => { if (e.key === 'clock24') paint(); });
    return { el, stop: () => { clearInterval(iv); op(); } };
  }

  const KINDS = {
    clock(box) {
      const c = clock(true); box.appendChild(c.el);
      return c.stop;
    },

    // pixel stars that twinkle, and now and then one falls
    sky(box) {
      const W = 480, H = 270, cv = h('canvas.ssky', { width: W, height: H }), g = cv.getContext('2d'), c = clock(false);
      box.appendChild(cv); box.appendChild(c.el);
      const rnd = (a, b) => a + Math.random() * (b - a);
      const tones = ['250,250,247', '250,250,247', '250,250,247', '200,230,212', '230,210,150'];
      const stars = Array.from({ length: 150 }, () => ({ x: Math.floor(rnd(0, W)), y: Math.floor(rnd(0, H)), s: Math.random() < .12 ? 2 : 1, a: rnd(.25, .95), p: rnd(0, 6.3), v: rnd(.4, 1.6), c: tones[Math.floor(Math.random() * tones.length)] }));
      let fall = null, next = performance.now() + rnd(5000, 12000);
      const draw = now => {
        g.clearRect(0, 0, W, H);
        stars.forEach(s => {
          const a = s.a * (.55 + .45 * Math.sin(now / 1000 * s.v + s.p));
          g.fillStyle = 'rgba(' + s.c + ',' + a.toFixed(2) + ')'; g.fillRect(s.x, s.y, s.s, s.s);
        });
        if (!fall && now > next) { fall = { x: rnd(60, W - 40), y: rnd(10, H * .4), t: 0 }; next = now + rnd(14000, 28000); }
        if (fall) {
          fall.t += .1;
          for (let i = 0; i < 9; i++) {
            const k = fall.t * 26 - i * 1.5, px = Math.round(fall.x - k * 1.3), py = Math.round(fall.y + k * .75);
            if (k < 0) continue;
            g.fillStyle = 'rgba(250,250,247,' + (Math.max(0, .9 - i * .11)).toFixed(2) + ')'; g.fillRect(px, py, 1, 1);
          }
          if (fall.t > 1.8) fall = null;
        }
      };
      draw(performance.now());
      const iv = setInterval(() => draw(performance.now()), 100);
      return () => { clearInterval(iv); c.stop(); };
    },

    // the same waves as the background, kept dim, with a small clock
    waves(box) {
      const c = clock(false); box.appendChild(c.el);
      box.parentNode.classList.add('clear');
      PMC.stage.waves(true, .5); PMC.stage.tint(PMC.accent().tint);
      return () => { c.stop(); if (box.parentNode) box.parentNode.classList.remove('clear'); };
    },

    // photos sent from a phone or kept on the Pi, fading from one to the next
    photos(box, fallback) {
      let dead = false, iv = null, cstop = null, layers = [], n = 0, list = [];
      PMC.api('/photos').then(r => {
        if (dead) return;
        list = ((r && r.photos) || []).filter(p => p && p.url);
        if (!list.length) { fallback(); return; }
        layers = [h('img.sph', { alt: '' }), h('img.sph', { alt: '' })];
        layers.forEach(l => box.appendChild(l));
        const c = clock(false); box.appendChild(c.el); cstop = c.stop;
        n = Math.floor(Math.random() * list.length);
        let top = 0;
        const show = () => {
          const next = layers[top ^ 1], prev = layers[top];
          next.onload = () => { next.classList.add('on'); prev.classList.remove('on'); top ^= 1; };
          next.src = list[n % list.length].url; n++;
        };
        show(); iv = setInterval(show, 14000);
      }).catch(() => { if (!dead) fallback(); });
      return () => { dead = true; clearInterval(iv); cstop && cstop(); };
    },
  };

  PMC.saver = {
    LIST: [['clock', 'Clock'], ['sky', 'Night sky'], ['waves', 'Waves'], ['photos', 'Photos']],
    // fills the screen-saver layer and gives back the function that puts it away
    start(root) {
      const want = PMC.dev.get('saver');
      const box = h('div.sbox'); root.appendChild(box);
      let stop = null;
      const run = kind => { root.dataset.kind = kind; stop = (KINDS[kind] || KINDS.clock)(box, () => { stop && stop(); PMC.clear(box); run('clock'); }); };
      run(KINDS[want] ? want : 'clock');
      return () => { try { stop && stop(); } catch (e) {} if (box.parentNode) box.parentNode.removeChild(box); };
    },
  };
})();
