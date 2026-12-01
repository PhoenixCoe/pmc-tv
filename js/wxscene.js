/* Weather scenes. A small pixel world drawn on a canvas (448 by 270) and blown up with hard edges.
   PMC.wxScene(canvas) gives { set(kind, opts), destroy() }.
   kinds: clear partly cloud fog drizzle rain storm snow.   opts: { night, wind (mph), cold, seed } */
(() => {
  'use strict';
  const W = 448, H = 270;

  const rgb = c => [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16));
  const hx = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const tone = (c, k) => hx(rgb(c).map(v => v * k));
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; };
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

  // a filled disc made of whole pixels. clipY stops it at a flat bottom, dither lays only every other pixel
  const disc = (g, cx, cy, r, color, clipY, dither) => {
    g.fillStyle = color;
    for (let dy = -r; dy <= r; dy++) {
      const y = cy + dy; if (clipY != null && y > clipY) break;
      const dx = Math.floor(Math.sqrt(r * r - dy * dy) + .5);
      if (!dither) g.fillRect(cx - dx, y, dx * 2 + 1, 1);
      else for (let x = cx - dx; x <= cx + dx; x++) if (((x + y) & 1) === 0) g.fillRect(x, y, 1, 1);
    }
  };

  // ---- colours ---------------------------------------------------------------------------------------------
  const SKY = {
    clear:   ['#1B4A86', '#235A9B', '#2F6FB0', '#4688C4', '#6AA4D4', '#94C0E2'],
    partly:  ['#245089', '#2E629F', '#3F77B3', '#5A93C6', '#7FAED6', '#A4C6E0'],
    cloud:   ['#363D44', '#414950', '#4E5760', '#5D6770', '#6F7A83', '#838E97'],
    drizzle: ['#2C3339', '#353D44', '#40484F', '#4C555D', '#59636B', '#68727A'],
    rain:    ['#1D2328', '#252C32', '#2D353C', '#373F47', '#424B54', '#4F5961'],
    storm:   ['#0C0F13', '#12161B', '#181D23', '#20262D', '#292F37', '#323A43'],
    snow:    ['#4F5D6B', '#627282', '#788A9B', '#8FA2B3', '#A7BACA', '#BED0DD'],
  };
  const NIGHT_CLEAR = ['#000000', '#01030A', '#030712', '#060C1E', '#0A142E', '#0F1D40'];
  const CLOUD = {
    clear: ['#FFFFFF', '#E4ECF4', '#B9C8D8'], partly: ['#FFFFFF', '#E4ECF4', '#B9C8D8'], cloud: ['#B8C0C8', '#98A2AC', '#78828C'],
    drizzle: ['#8B959E', '#6B757F', '#4E5861'], rain: ['#7A858F', '#5E6872', '#444D56'], storm: ['#4A525B', '#353C44', '#232830'], snow: ['#D3DCE4', '#B4C0CC', '#93A1AF'],
  };
  const LAND = {   // far ridge, near hill, ground, trees, house wall, roof
    clear:   ['#3C7A6B', '#2A6350', '#1D4A3B', '#12392C', '#CDBE92', '#8E3C30'],
    partly:  ['#3A7466', '#295E4D', '#1C463A', '#12372B', '#CDBE92', '#8E3C30'],
    cloud:   ['#46665E', '#33554B', '#254238', '#183029', '#B3A67F', '#7A3A30'],
    drizzle: ['#38544D', '#2A453D', '#1E352F', '#13261F', '#9C9170', '#6A3128'],
    rain:    ['#2E4640', '#233933', '#192B26', '#101E1A', '#8F8566', '#5C2B24'],
    storm:   ['#1E302C', '#16231F', '#0F1A17', '#0A120F', '#6E664E', '#43201B'],
    snow:    ['#C9D6E0', '#E2EAF1', '#F0F5F9', '#2B4A44', '#CDBE92', '#8E3C30'],
  };

  const farY = x => Math.round((196 - (Math.sin(x * .018) + Math.sin(x * .047 + 1.3) * .6) * 9) / 2) * 2;
  const nearY = x => Math.round((228 - (Math.sin(x * .011 + 2) + Math.sin(x * .029 + .5) * .5) * 8) / 2) * 2;
  const HOUSE_X = 196;

  const SHAPES = [
    [[0, 0, 9], [12, -3, 12], [26, 0, 10], [36, 3, 7], [-8, 4, 6]],
    [[0, 0, 7], [9, -4, 9], [19, 0, 8]],
    [[0, 0, 12], [16, -6, 15], [34, -2, 12], [48, 3, 9], [-14, 5, 8]],
  ];

  // ---- the parts that never move: sky, hills, trees, the little house --------------------------------------
  function buildSky(kind, night) {
    const bands = night ? (kind === 'clear' || kind === 'partly' ? NIGHT_CLEAR : SKY[kind].map(c => tone(c, .3))) : SKY[kind];
    const [c, g] = cv(W, H), n = bands.length, bh = Math.ceil(H / n);
    for (let i = 0; i < n; i++) { g.fillStyle = bands[i]; g.fillRect(0, i * bh, W, bh + 1); }
    for (let i = 1; i < n; i++) {   // a halftone dither where one band meets the next
      const y0 = i * bh; g.fillStyle = bands[i];
      for (let dy = -4; dy < 0; dy++) { const thr = (dy + 5) * 3; for (let x = 0; x < W; x++) if (BAYER[(y0 + dy) & 3][x & 3] < thr) g.fillRect(x, y0 + dy, 1, 1); }
    }
    return c;
  }

  function buildLand(kind, night, o) {
    const [c, g] = cv(W, H), L = LAND[kind].map(x => night ? tone(x, .32) : x), snow = kind === 'snow';
    for (let x = 0; x < W; x += 2) { g.fillStyle = L[0]; g.fillRect(x, farY(x), 2, H); }
    for (let x = 0; x < W; x += 2) { g.fillStyle = L[1]; g.fillRect(x, nearY(x), 2, H); }
    g.fillStyle = L[2]; g.fillRect(0, 246, W, H);
    // a stepped halftone where the hill meets the ground
    g.fillStyle = L[1]; for (let x = 0; x < W; x++) if (BAYER[246 & 3][x & 3] < 8) g.fillRect(x, 244, 1, 2);
    const cap = snow ? (night ? tone('#E8F0F6', .5) : '#F4F8FB') : null;
    const pine = (x, hh) => {
      const y = nearY(x), th = Math.ceil(hh / 3);
      g.fillStyle = tone(L[3], .7); g.fillRect(x - 1, y - 2, 3, 6);
      for (let t = 0; t < 3; t++) {
        const top = y - hh + Math.floor(t * th * .85);
        for (let r = 0; r < th + 2; r++) { const w = Math.round(1 + (r / (th + 1)) * (4 + t * 3)); g.fillStyle = L[3]; g.fillRect(x - w, top + r, w * 2 + 1, 1); if (cap && r < 3) { g.fillStyle = cap; g.fillRect(x - w, top + r, w * 2 + 1, 1); } }
      }
    };
    [[28, 32], [50, 26], [72, 34], [96, 24], [312, 30], [334, 36], [358, 26], [402, 32], [426, 28]].forEach(p => pine(p[0], p[1]));
    // the house
    const hxp = HOUSE_X, hy = nearY(hxp + 14), body = L[4], roof = L[5];
    g.fillStyle = tone(L[3], .8); g.fillRect(hxp + 20, hy - 30, 5, 12);                       // chimney
    g.fillStyle = body; g.fillRect(hxp, hy - 16, 30, 18);
    for (let r = 0; r < 11; r++) { g.fillStyle = roof; g.fillRect(hxp - 4 + r, hy - 17 - r, 38 - r * 2, 1); }
    if (cap) { g.fillStyle = cap; for (let r = 0; r < 11; r++) g.fillRect(hxp - 4 + r, hy - 17 - r, Math.max(2, 38 - r * 2), 1 + (r < 8 ? 0 : 0)); g.fillStyle = roof; g.fillRect(hxp - 2, hy - 15, 34, 1); }
    g.fillStyle = tone(roof, .55); g.fillRect(hxp + 12, hy - 8, 6, 10);                       // door
    g.fillStyle = night ? '#07090C' : '#2A3A44'; g.fillRect(hxp + 4, hy - 12, 5, 5); g.fillRect(hxp + 21, hy - 12, 5, 5);   // windows
    return c;
  }


  // ---- fog is the one sky drawn the way it really looks: soft light, hills fading into the mist, banks of fog drifting through
  const FOGHILL = {
    far:  x => 146 - (Math.sin(x * .012 + .4) * .8 + Math.sin(x * .031 + 2) * .5) * 11,
    mid:  x => 180 - (Math.sin(x * .016 + 1.2) + Math.sin(x * .043) * .45) * 9,
    near: x => 214 - (Math.sin(x * .011 + 2) + Math.sin(x * .029 + .5) * .5) * 7,
  };
  function buildFog(night, rnd) {
    const P = c => night ? tone(c, .3) : c, out = { night, bands: [] };
    const ridge = (fn, top, bot, y0) => {
      const [c, g] = cv(W, H), gr = g.createLinearGradient(0, y0, 0, H); gr.addColorStop(0, P(top)); gr.addColorStop(1, P(bot));
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 2) g.lineTo(x, fn(x)); g.lineTo(W, H); g.closePath(); g.fill();
      return [c, g];
    };
    const pine = (g, x, y, h, col) => {
      g.fillStyle = col; g.fillRect(x - h * .03, y - h * .1, h * .06 + .5, h * .12);
      for (let i = 0; i < 3; i++) { const top = y - h + i * h * .27, w = h * .2 * (1 + i * .55); g.beginPath(); g.moveTo(x, top); g.lineTo(x - w, top + h * .42); g.lineTo(x + w, top + h * .42); g.closePath(); g.fill(); }
    };
    const oak = (g, x, y, h, col) => {
      g.fillStyle = col; g.fillRect(x - h * .04, y - h * .45, h * .08 + .5, h * .5);
      [[0, -.62, .3], [-.2, -.5, .22], [.2, -.5, .22], [0, -.42, .28]].forEach(b => { g.beginPath(); g.ellipse(x + b[0] * h, y + b[1] * h, b[2] * h, b[2] * h * .85, 0, 0, 6.2832); g.fill(); });
    };
    // the sky, with the sun a pale glow behind the mist
    { const [c, g] = cv(W, H), gr = g.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, P('#8C959B')); gr.addColorStop(.55, P('#B3BBBF')); gr.addColorStop(1, P('#D9DCDB'));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const sun = g.createRadialGradient(330, 96, 3, 330, 96, 150);
      sun.addColorStop(0, night ? 'rgba(205,215,235,.34)' : 'rgba(255,247,226,.85)'); sun.addColorStop(.3, night ? 'rgba(170,185,210,.14)' : 'rgba(255,240,208,.34)'); sun.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sun; g.fillRect(0, 0, W, H); out.sky = c; }
    // far hills and their trees, almost the colour of the sky
    { const [c, g] = ridge(FOGHILL.far, '#B0B9BA', '#BCC4C4', 120); g.fillStyle = P('#A3AEAF');
      for (let x = 6; x < W; x += 9 + Math.floor(rnd() * 9)) pine(g, x, FOGHILL.far(x) + 3, 10 + rnd() * 9, P('#A3AEAF'));
      out.far = c; }
    // middle hills
    { const [c, g] = ridge(FOGHILL.mid, '#8D9B99', '#A0ACAA', 150);
      for (let x = 10; x < W; x += 16 + Math.floor(rnd() * 16)) (rnd() > .45 ? pine : oak)(g, x, FOGHILL.mid(x) + 4, 16 + rnd() * 14, P('#7B8B89'));
      out.mid = c; }
    // the near field, big dark trees at the edges, the house
    { const [c, g] = ridge(FOGHILL.near, '#627368', '#4A5B50', 190);
      [[24, 50], [52, 40], [82, 46], [108, 32], [330, 44], [358, 52], [388, 38], [418, 48], [440, 34]].forEach((p, i) => (i % 3 === 1 ? oak : pine)(g, p[0], FOGHILL.near(p[0]) + 5, p[1], P(i % 2 ? '#3F5048' : '#475A50')));
      const hy = FOGHILL.near(HOUSE_X + 14);
      g.fillStyle = P('#6E6A5E'); g.fillRect(HOUSE_X + 20, hy - 31, 5, 13);
      g.fillStyle = P('#9A988C'); g.fillRect(HOUSE_X, hy - 16, 30, 18);
      g.fillStyle = P('#5F5651'); g.beginPath(); g.moveTo(HOUSE_X - 5, hy - 16); g.lineTo(HOUSE_X + 15, hy - 29); g.lineTo(HOUSE_X + 35, hy - 16); g.closePath(); g.fill();
      g.fillStyle = P('#4F4944'); g.fillRect(HOUSE_X + 12, hy - 8, 6, 10);
      g.fillStyle = P('#566267'); g.fillRect(HOUSE_X + 4, hy - 12, 5, 5); g.fillRect(HOUSE_X + 21, hy - 12, 5, 5);
      out.near = c; out.hy = hy; }
    // banks of fog: soft blobs on a strip that repeats, so it can drift without a seam
    [[104, 70, .26, .07], [136, 74, .34, -.1], [166, 76, .38, .14], [200, 70, .46, -.19]].forEach(b => {
      const [c, g] = cv(W, b[1]), col = night ? '112,124,132' : '244,246,246';
      for (let i = 0; i < 16; i++) {
        const x = rnd() * W, y = b[1] * (.35 + rnd() * .3), rx = 60 + rnd() * 110, ry = b[1] * (.32 + rnd() * .22), a = b[2] * (.45 + rnd() * .55);
        [-W, 0, W].forEach(dx => { g.save(); g.translate(x + dx, y); g.scale(rx / ry, 1); const gr = g.createRadialGradient(0, 0, 0, 0, 0, ry); gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); g.fillStyle = gr; g.fillRect(-ry, -ry, ry * 2, ry * 2); g.restore(); });
      }
      out.bands.push({ c, y: b[0], v: b[3] });
    });
    // the damp air along the ground
    { const [c, g] = cv(W, H), gr = g.createLinearGradient(0, 170, 0, H), col = night ? '84,94,102' : '226,229,228'; gr.addColorStop(0, 'rgba(' + col + ',0)'); gr.addColorStop(.55, 'rgba(' + col + ',.42)'); gr.addColorStop(1, 'rgba(' + col + ',.62)'); g.fillStyle = gr; g.fillRect(0, 170, W, H); out.mist = c; }
    return out;
  }
  function drawFog(s, g, t) {
    const f = s.real, wind = 1 + s.wind / 18;
    const band = i => { const b = f.bands[i], o = (((t * b.v * wind) % W) + W) % W; g.drawImage(b.c, -o, b.y); g.drawImage(b.c, W - o, b.y); };
    g.drawImage(f.sky, 0, 0); g.drawImage(f.far, 0, 0); band(0); band(1);
    g.drawImage(f.mid, 0, 0); band(2);
    g.drawImage(f.near, 0, 0);
    if (f.night) {   // a lit window, and its glow in the mist
      const x = HOUSE_X + 6.5, y = f.hy - 9.5, gr = g.createRadialGradient(x + 8, y, 1, x + 8, y, 46); gr.addColorStop(0, 'rgba(246,201,69,.42)'); gr.addColorStop(1, 'rgba(246,201,69,0)');
      g.fillStyle = gr; g.fillRect(x - 40, y - 46, 112, 92); g.fillStyle = '#F6C945'; g.fillRect(HOUSE_X + 4, f.hy - 12, 5, 5); g.fillRect(HOUSE_X + 21, f.hy - 12, 5, 5);
    }
    band(3); g.drawImage(f.mist, 0, 0);
  }

  // ---- the scene ---------------------------------------------------------------------------------------------
  PMC.wxScene = canvas => {
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    let S = null, raf = 0, dead = false, last = 0, frame = 0;

    // patterns for rain and the lit flash: every other pixel
    const [pc] = cv(2, 2); const pg = pc.getContext('2d');
    const checker = col => { pg.clearRect(0, 0, 2, 2); pg.fillStyle = col; pg.fillRect(0, 0, 1, 1); pg.fillRect(1, 1, 1, 1); return ctx.createPattern(pc, 'repeat'); };
    const quarter = col => { pg.clearRect(0, 0, 2, 2); pg.fillStyle = col; pg.fillRect(0, 0, 1, 1); return ctx.createPattern(pc, 'repeat'); };

    function set(kind, o) {
      o = o || {};
      const night = !!o.night, rnd = rng(o.seed || 7), wind = Math.max(0, Math.min(40, o.wind || 6));
      const s = S = { kind, night, wind, cold: !!o.cold, rnd, sky: kind === 'fog' ? null : buildSky(kind, night), land: kind === 'fog' ? null : buildLand(kind, night, o), drops: [], splashes: [], flakes: [], clouds: [], stars: [], puffs: [], bolt: null, nextBolt: 50, flash: 0, };
      canvas.style.imageRendering = kind === 'fog' ? 'auto' : '';
      if (kind === 'fog') { s.real = buildFog(night, rnd); return; }
      const cc = CLOUD[kind].map(x => night ? tone(x, .3) : x);
      s.cc = cc;
      // sun or moon, drawn once
      if ((kind === 'clear' || kind === 'partly')) {
        const [c, g] = cv(96, 96), mx = 48, my = 48;
        if (!night) { disc(g, mx, my, 40, '#8FBFE6', null, true); disc(g, mx, my, 30, '#B7D6EE', null, true); disc(g, mx, my, 22, '#D5E6F4'); disc(g, mx, my, 15, '#F6C945'); disc(g, mx - 3, my - 3, 8, '#FBE28A'); }
        else { disc(g, mx, my, 34, '#0F1D40', null, true); disc(g, mx, my, 15, '#EDEBDD'); disc(g, mx + 7, my - 5, 13, '#02050E'); }
        s.orb = c; s.ox = 328; s.oy = 64;
      }
      if (night && (kind === 'clear' || kind === 'partly')) for (let i = 0; i < 80; i++) s.stars.push({ x: Math.floor(rnd() * W), y: Math.floor(rnd() * 170), p: Math.floor(rnd() * 60), big: rnd() > .88 });
      // clouds
      const nCloud = { clear: 0, partly: 4, cloud: 8, drizzle: 8, rain: 9, storm: 10, snow: 7 }[kind];
      for (let i = 0; i < nCloud; i++) {
        const big = kind === 'cloud' || kind === 'rain' || kind === 'storm' || kind === 'drizzle' || kind === 'snow';
        s.clouds.push({ x: rnd() * (W + 120) - 60, y: big ? 18 + rnd() * 100 : 24 + rnd() * 90, sh: Math.floor(rnd() * 3), sc: big ? 1.1 + rnd() * .9 : .7 + rnd() * .7, v: (.05 + rnd() * .14) * (1 + wind / 14) });
      }
      if (kind === 'clear' && !night) s.clouds.push({ x: 90, y: 50, sh: 1, sc: .8, v: .05 });
      const wsl = Math.min(1.5, wind / 22);
      s.slant = wsl;
      const nDrop = { drizzle: 90, rain: 210, storm: 320 }[kind] || 0;
      for (let i = 0; i < nDrop; i++) s.drops.push({ x: rnd() * (W + 60), y: rnd() * H, v: 4.2 + rnd() * 3.4, len: kind === 'drizzle' ? 2 : 3 + Math.floor(rnd() * 3), gy: 232 + Math.floor(rnd() * 32), near: rnd() > .6 });
      for (let i = 0; i < (kind === 'snow' ? 110 : 0); i++) s.flakes.push({ x: rnd() * W, y: rnd() * H, v: .35 + rnd() * .75, ph: rnd() * 6.28, sw: .3 + rnd() * .7, sz: rnd() > .78 ? 3 : rnd() > .45 ? 2 : 1 });
      s.fx = { rain: checker(night ? '#566474' : '#C4D0DC'), lit: quarter('#DDE7F6') };
    }

    // lightning: a ragged line from the clouds towards the ground, and a branch or two
    function strike() {
      const s = S, r = s.rnd, pts = []; let x = 60 + r() * (W - 120), y = 40;
      pts.push([x, y]);
      while (y < 214) { y += 8 + r() * 8; x += (r() - .5) * 26; pts.push([x, y]); }
      const br = [], k = 1 + Math.floor(r() * 2);
      for (let i = 0; i < k; i++) { const at = 1 + Math.floor(r() * (pts.length - 3)); let bx = pts[at][0], by = pts[at][1]; const dir = r() > .5 ? 1 : -1, b = [[bx, by]]; for (let j = 0; j < 3; j++) { bx += dir * (8 + r() * 10); by += 8 + r() * 8; b.push([bx, by]); } br.push(b); }
      s.bolt = { pts, br, t: 0 };
    }
    const FLASH = ['inv', 'inv', 'lit', 'lit', 'thin', 'thin', 'thin', 'none', 'none', 'none', 'lit', 'thin', 'thin'];
    const FLASH_CALM = ['thin', 'thin', 'thin', 'thin', 'thin', 'thin'];
    const line = (g, p, w, col) => { g.fillStyle = col; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let k = 0; k <= n; k++) g.fillRect(Math.round(a[0] + (b[0] - a[0]) * k / n - w / 2), Math.round(a[1] + (b[1] - a[1]) * k / n), w, 2); } };

    function cloud(c, g) {
      const sh = SHAPES[c.sh], sc = c.sc, x = Math.round(c.x), y = Math.round(c.y), base = y + Math.round(9 * sc);
      const part = (dx, dy, k, col, clip) => sh.forEach(d => disc(g, x + Math.round(d[0] * sc) + dx, y + Math.round(d[1] * sc) + dy, Math.max(2, Math.round(d[2] * sc) - k), col, clip));
      part(0, 3, 0, S.cc[2], base + 3); part(0, 0, 0, S.cc[1], base); part(-1, -2, 3, S.cc[0], base - 5);
    }

    function draw() {
      const s = S, g = ctx, t = frame, kind = s.kind, calm = document.body.classList.contains('reduce');
      g.globalAlpha = 1;
      if (s.real) return drawFog(s, g, t);
      const fl = s.bolt ? (calm ? FLASH_CALM : FLASH)[s.bolt.t] : 'none';
      if (fl === 'inv') { g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H); line(g, s.bolt.pts, 9, '#121212'); s.bolt.br.forEach(b => line(g, b, 5, '#121212')); return; }
      g.drawImage(s.sky, 0, 0);
      s.stars.forEach(a => { const on = ((t + a.p) % 60) < 52; if (!on) return; g.fillStyle = a.big ? '#FFFFFF' : '#8FA0C8'; g.fillRect(a.x, a.y, a.big ? 2 : 1, a.big ? 2 : 1); });
      if (s.orb) {
        g.drawImage(s.orb, s.ox - 48, s.oy - 48);
        if (!s.night) {    // the rays hop between two positions
          const ph = Math.floor(t / 14) % 2; g.fillStyle = '#F6C945';
          for (let i = 0; i < 8; i++) { const a = (i + ph * .5) * Math.PI / 4; for (let k = 0; k < 5; k++) { const rr = 24 + k * 2; g.fillRect(Math.round(s.ox + Math.cos(a) * rr) - 1, Math.round(s.oy + Math.sin(a) * rr) - 1, 2, 2); } }
        }
      }
      s.clouds.forEach(c => { c.x += c.v; if (c.x > W + 70) c.x = -90; cloud(c, g); });
      if (fl === 'lit' || fl === 'thin') {
        if (fl === 'lit') { g.fillStyle = s.fx.lit; g.fillRect(0, 0, W, H); line(g, s.bolt.pts, 7, '#B9C8F0'); s.bolt.br.forEach(b => line(g, b, 5, '#B9C8F0')); }
        line(g, s.bolt.pts, fl === 'lit' ? 4 : 2, '#FFFFFF'); s.bolt.br.forEach(b => line(g, b, fl === 'lit' ? 2 : 1, '#FFFFFF'));
      }
      g.drawImage(s.land, 0, 0);
      // a lit window at night, and smoke from the chimney when it is cold
      if (s.night) {
        const wy = nearY(HOUSE_X + 14) - 12; g.fillStyle = '#F6C945'; g.fillRect(HOUSE_X + 4, wy, 5, 5); g.fillRect(HOUSE_X + 21, wy, 5, 5);
        g.fillStyle = '#6B5A22'; for (let y = 0; y < 8; y++) for (let x = -3; x < 12; x++) if (((x + y) & 1) === 0 && BAYER[y & 3][x & 3] < 8) g.fillRect(HOUSE_X + 3 + x, wy + 6 + y, 1, 1);
      }
      if (s.cold && kind !== 'storm') {
        if (t % 16 === 0) s.puffs.push({ x: HOUSE_X + 22, y: nearY(HOUSE_X + 14) - 32, a: 0 });
        s.puffs = s.puffs.filter(p => p.a < 110); g.fillStyle = s.night ? '#3B434A' : '#AEB8C0';
        s.puffs.forEach(p => { p.a++; p.y -= .22; p.x += .08 + s.wind / 160; const z = p.a > 60 ? 3 : 2; g.fillRect(Math.round(p.x), Math.round(p.y), z, z); });
      }
      // rain
      if (s.drops.length) {
        const sl = s.slant;
        s.drops.forEach(d => {
          d.y += d.v; d.x -= d.v * sl * .35;
          if (d.y > d.gy) { s.splashes.push({ x: d.x, y: d.gy, t: 0 }); d.y = -6 - Math.random() * 40; d.x = Math.random() * (W + 60); d.gy = 232 + Math.floor(Math.random() * 32); }
          g.fillStyle = d.near ? (s.night ? '#6E7E90' : '#DCE6F0') : (s.night ? '#445263' : '#9FB4C8');
          for (let i = 0; i < d.len; i++) g.fillRect(Math.round(d.x + i * sl * .35), Math.round(d.y - i), 1, 1);
        });
        g.fillStyle = s.night ? '#5E6E80' : '#C9D8E6';
        s.splashes = s.splashes.filter(p => p.t < 5);
        s.splashes.forEach(p => { const x = Math.round(p.x), y = Math.round(p.y); if (p.t < 3) { g.fillRect(x - 1, y, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x, y - 1 - (p.t === 1 ? 1 : 0), 1, 1); } else { g.fillRect(x - 2, y - 1, 1, 1); g.fillRect(x + 2, y - 1, 1, 1); } p.t += .5; });
      }
      // snow
      if (s.flakes.length) s.flakes.forEach(f => {
        f.y += f.v * (f.sz > 1 ? 1.3 : 1); f.ph += .03; f.x += Math.sin(f.ph) * f.sw * .6 - s.wind / 90;
        if (f.y > H - 4) { f.y = -4; f.x = Math.random() * W; } if (f.x < -4) f.x = W + 2; if (f.x > W + 4) f.x = -2;
        g.fillStyle = f.sz > 2 ? '#FFFFFF' : f.sz > 1 ? '#EAF1F8' : '#C7D4E0'; g.fillRect(Math.round(f.x), Math.round(f.y), f.sz, f.sz);
      });
    }

    function tick(now) {
      if (dead || !canvas.isConnected) { dead = true; return; }
      raf = requestAnimationFrame(tick);
      const calm = document.body.classList.contains('reduce');
      if (now - last < (calm ? 66 : 33)) return;
      last = now; frame++;
      if (!S) return;
      const s = S;
      if (s.kind === 'storm') {
        if (s.bolt) { s.bolt.t++; if (s.bolt.t >= (calm ? 6 : 13)) { s.bolt = null; s.nextBolt = 70 + Math.floor(Math.random() * 150); } }
        else if (--s.nextBolt <= 0) strike();
      }
      draw();
    }
    raf = requestAnimationFrame(tick);
    return PMC.wxScene.last = {
      set,
      strike: () => { if (S) strike(); },
      destroy() { dead = true; cancelAnimationFrame(raf); },
    };
  };
})();
