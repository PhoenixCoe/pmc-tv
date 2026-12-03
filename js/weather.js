/* Weather, from Open-Meteo (free, no account). The whole screen is the sky: it follows the weather and the time of day,
   with the big reading on top and hours and days as slanted glass tiles along the bottom. Move along them and the sky and reading change to match. */
(() => {
  'use strict';
  const { h } = PMC;
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const LABEL = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunder and hail', 99: 'Thunder and hail' };
  // a weather code becomes a kind of sky, a name and a PMC icon
  const WMO = (c, night) => {
    const label = LABEL[c] || 'Unknown';
    if (c === 0) return { kind: 'clear', label, icon: night ? 'moon' : 'sun' };
    if (c === 1) return { kind: 'clear', label, icon: night ? 'cloudmoon' : 'cloudsun', few: true };
    if (c === 2) return { kind: 'partly', label, icon: night ? 'cloudmoon' : 'cloudsun' };
    if (c === 3) return { kind: 'cloud', label, icon: 'cloud' };
    if (c === 45 || c === 48) return { kind: 'fog', label, icon: 'fog' };
    if (c >= 51 && c <= 57) return { kind: 'drizzle', label, icon: 'drizzle' };
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { kind: 'rain', label, icon: 'rain' };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { kind: 'snow', label, icon: c === 77 || c === 71 ? 'snowfall' : 'snow' };
    if (c >= 95) return { kind: 'storm', label, icon: 'storm' };
    return { kind: 'cloud', label, icon: 'cloud' };
  };
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const uv = v => v < 3 ? 'Low' : v < 6 ? 'Moderate' : v < 8 ? 'High' : v < 11 ? 'Very high' : 'Extreme';
  PMC.wxGet = u => fetch(u).then(r => r.json());

  // choosing the place lives in Settings › Apps; resolves true when a place was set
  PMC.pickPlace = async () => {
    const q = await PMC.ask({ title: 'Where?', hint: 'A town or city', max: 40, done: 'Find' }); if (!q || !q.trim()) return;
    let r; try { r = await PMC.wxGet('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(q.trim())); } catch (e) { return PMC.toast('Could not look that up. Is the TV online?', { icon: 'warn', bad: true }); }
    const res = (r && r.results) || [];
    if (!res.length) return PMC.toast('No place called “' + q.trim() + '”', { icon: 'warn', bad: true });
    let pick = res[0];
    if (res.length > 1) { const i = await PMC.menu({ title: 'Which one?', items: res.map(x => ({ label: x.name, value: [x.admin1, x.country_code].filter(Boolean).join(', ') })) }); if (i < 0) return; pick = res[i]; }
    PMC.dev.set('weatherPlace', { name: pick.name, lat: pick.latitude, lon: pick.longitude }); return true;
  };


  // ---- the sky: fills the whole screen behind everything and follows the weather being looked at (hover an hour and the sky changes to match)
  const SKY = {   // [day top, day bottom], [night top, night bottom]
    clear: [['#2C7BD3', '#8FC8F2'], ['#060B22', '#1A2A5E']], partly: [['#4C84BC', '#A2BDD6'], ['#0C1530', '#2A3A63']],
    cloud: [['#566170', '#8E98A3'], ['#161C26', '#303B49']], fog: [['#788086', '#A5ABAF'], ['#1E242B', '#3A444C']],
    drizzle: [['#2F4B6B', '#6381A0'], ['#0E1826', '#27394E']], rain: [['#223B5A', '#4B6A89'], ['#0A1220', '#1E2F44']],
    snow: [['#6C86A0', '#B3C4D3'], ['#1F2D42', '#5A6D84']], storm: [['#1B1530', '#4A3C6B'], ['#0B0817', '#2B2342']],
  };
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  function makeSky() {
    const W = 960, H = 540, cv = h('canvas.wxsky', { width: W, height: H }), g = cv.getContext('2d');
    const rnd = (a, b) => a + Math.random() * (b - a);
    // one soft cloud, drawn once and reused
    const spr = document.createElement('canvas'); spr.width = 360; spr.height = 150;
    { const c = spr.getContext('2d'); [[110, 90, 62], [180, 70, 74], [250, 88, 60], [150, 100, 52], [215, 104, 50]].forEach(([x, y, r]) => { const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2); }); }
    let kind = 'clear', night = false, top = rgb('#2C7BD3'), bot = rgb('#8FC8F2'), tt = top.slice(), tb = bot.slice();
    // everything is made once and fades in or out, so changing the weather is a slow blend and never a jump
    let seeded = false, flash = 0, nextFlash = 0, raf = 0, last = 0, on = true;
    const clouds = Array.from({ length: 11 }, () => ({ x: rnd(-200, W), y: rnd(-10, 240), s: rnd(.8, 1.9), v: rnd(.08, .28), k: rnd(.55, 1), l: 0, t: 0 }));
    const drops = Array.from({ length: 230 }, () => ({ x: rnd(0, W + 80), y: rnd(0, H), l: rnd(10, 22), v: rnd(11, 19) }));
    const flakes = Array.from({ length: 130 }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(1, 3.2), v: rnd(.6, 1.8), p: rnd(0, 6.3) }));
    const stars = Array.from({ length: 110 }, () => ({ x: rnd(0, W), y: rnd(0, H * .7), r: rnd(.6, 1.6), p: rnd(0, 6.3), a: rnd(.3, 1) }));
    const lv = { rain: 0, snow: 0, star: 0, sun: 0, moon: 0, cloud: 0 }, tg = { rain: 0, snow: 0, star: 0, sun: 0, moon: 0, cloud: 0 };
    let nRain = 0, nSnow = 0, tRain = 0, tSnow = 0, cloudA = .5, tCloudA = .5;
    const reduce = () => document.body.classList.contains('reduce');
    function retarget() {
      const dark = kind === 'rain' || kind === 'drizzle' || kind === 'storm';
      const nc = { clear: 0, partly: 5, cloud: 9, fog: 8, drizzle: 9, rain: 10, snow: 7, storm: 11 }[kind] || 0;
      clouds.forEach((c, i) => { c.t = i < nc ? 1 : 0; });
      tCloudA = kind === 'fog' ? .2 : dark ? .34 : night ? .18 : .55;
      tRain = { drizzle: 70, rain: 150, storm: 230 }[kind] || 0; tSnow = kind === 'snow' ? 130 : 0;
      tg.star = night && (kind === 'clear' || kind === 'partly' || kind === 'cloud') ? 1 : 0;
      tg.sun = !night && (kind === 'clear' || kind === 'partly') ? 1 : 0;
      tg.moon = night && (kind === 'clear' || kind === 'partly') ? 1 : 0;
      nextFlash = performance.now() + rnd(2500, 6000);
    }
    const ease = (a, b, k) => a + (b - a) * k;
    function frame(t) {
      raf = 0;
      // colours and every layer ease toward where they should be
      for (let i = 0; i < 3; i++) { top[i] += (tt[i] - top[i]) * .06; bot[i] += (tb[i] - bot[i]) * .06; }
      for (const k of ['star', 'sun', 'moon']) lv[k] = ease(lv[k], tg[k], .05);
      nRain = ease(nRain, tRain, .05); nSnow = ease(nSnow, tSnow, .05); cloudA = ease(cloudA, tCloudA, .05);
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgb(' + top.map(Math.round) + ')'); gr.addColorStop(1, 'rgb(' + bot.map(Math.round) + ')');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const sec = t / 1000;
      if (lv.sun > .01) {      // sun
        const r = 230 + Math.sin(sec * .6) * 14, sg = g.createRadialGradient(W * .78, H * .16, 0, W * .78, H * .16, r);
        g.globalAlpha = lv.sun; sg.addColorStop(0, 'rgba(255,246,200,.95)'); sg.addColorStop(.12, 'rgba(255,238,170,.75)'); sg.addColorStop(1, 'rgba(255,230,150,0)'); g.fillStyle = sg; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      }
      if (lv.moon > .01) {     // moon
        g.globalAlpha = lv.moon; const mg = g.createRadialGradient(W * .78, H * .17, 0, W * .78, H * .17, 130); mg.addColorStop(0, 'rgba(235,240,255,.35)'); mg.addColorStop(1, 'rgba(235,240,255,0)'); g.fillStyle = mg; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(244,246,255,.96)'; g.beginPath(); g.arc(W * .78, H * .17, 26, 0, 6.3); g.fill();
        g.fillStyle = 'rgb(' + top.map(Math.round) + ')'; g.beginPath(); g.arc(W * .78 + 11, H * .17 - 5, 23, 0, 6.3); g.fill(); g.globalAlpha = 1;
      }
      if (lv.star > .01) stars.forEach(s => { g.fillStyle = 'rgba(255,255,255,' + (lv.star * s.a * (.55 + .45 * Math.sin(sec * 1.4 + s.p))).toFixed(2) + ')'; g.fillRect(s.x, s.y, s.r, s.r); });
      clouds.forEach(c => { c.l = ease(c.l, c.t, .04); if (c.l < .01) return; c.x += c.v * (reduce() ? 0 : 1); if (c.x > W + 40) c.x = -360 * c.s; g.globalAlpha = cloudA * c.k * c.l; g.drawImage(spr, c.x, c.y, 360 * c.s, 150 * c.s); });
      g.globalAlpha = 1;
      const dn = Math.round(nRain);
      if (dn > 1) { g.strokeStyle = 'rgba(210,225,245,' + (.55 * Math.min(1, nRain / 40)).toFixed(2) + ')'; g.lineWidth = 1.2; g.beginPath(); const sp = kind === 'drizzle' ? .6 : 1; for (let i = 0; i < dn; i++) { const d = drops[i]; g.moveTo(d.x, d.y); g.lineTo(d.x - d.l * .22, d.y + d.l); d.y += d.v * sp; d.x -= d.v * sp * .22; if (d.y > H) { d.y = -20; d.x = rnd(0, W + 80); } } g.stroke(); }
      const sn = Math.round(nSnow);
      if (sn > 1) { g.fillStyle = 'rgba(255,255,255,' + (.9 * Math.min(1, nSnow / 40)).toFixed(2) + ')'; for (let i = 0; i < sn; i++) { const f = flakes[i]; f.y += f.v; f.x += Math.sin(sec + f.p) * .5; if (f.y > H) { f.y = -6; f.x = rnd(0, W); } g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.3); g.fill(); } }
      if (kind === 'storm') { if (t > nextFlash) { flash = 1; nextFlash = t + rnd(3500, 9000); } if (flash > .02) { g.fillStyle = 'rgba(235,235,255,' + (flash * .4).toFixed(2) + ')'; g.fillRect(0, 0, W, H); flash *= .86; } }
      schedule();
    }
    function schedule() {
      if (!on || raf) return;
      const settled = [0, 1, 2].every(i => Math.abs(top[i] - tt[i]) < .6 && Math.abs(bot[i] - tb[i]) < .6) && Math.abs(nRain - tRain) < 1 && Math.abs(nSnow - tSnow) < 1;
      if (reduce() && settled) return;   // reduced motion: one still picture
      raf = requestAnimationFrame(t => { if (t - last > 33) { last = t; frame(t); } else { raf = 0; schedule(); } });
    }
    return {
      el: cv,
      set(k, n) { if (seeded && k === kind && !!n === night) return; seeded = true; kind = k; night = !!n; const c = SKY[k] || SKY.cloud, p = c[n ? 1 : 0]; tt = rgb(p[0]); tb = rgb(p[1]); retarget(); schedule(); },
      stop() { on = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
    };
  }

  PMC.appScene('weather', (params, el) => {
    const place = () => PMC.dev.get('weatherPlace');
    const head = PMC.appHead('Weather', 'cloudsun');
    const when = h('small.wxwhen'), big = h('div.wxbig'), cond = h('h2.wxcond'), line = h('p.wxline'), ic = h('span.wxic');
    const hero = h('div.wxhero', when, big, head, h('div.wxrow', ic, cond), line);
    const sky = makeSky(), shade = h('div.wxshade');
    const info = h('div.wxinfo'), hours = h('div.wxtr.hrs', { 'data-scroll': 'h' }), days = h('div.wxtr.dys', { 'data-scroll': 'h' });
    const hl = h('h3.wxl.l1', { text: 'Next hours' }), dl_ = h('h3.wxl.l2', { text: 'This week' });
    const root = h('div.app.wx', sky.el, shade, hero, info, hl, hours, dl_, days);
    el.appendChild(root);
    let token = 0, now = null, first = null, lastData = null;

    function preview(v) {
      sky.set(v.kind, v.night);
      if (when.textContent !== v.when || big.textContent !== v.temp) { hero.classList.remove('swp'); void hero.offsetWidth; hero.classList.add('swp'); }
      when.textContent = v.when; big.textContent = v.temp; cond.textContent = v.label; ic.innerHTML = PMC.icon(v.icon);
      line.textContent = [v.l1, v.l2].filter(Boolean).join('   ·   ');
    }
    const hourName = iso => { const hh = +iso.slice(11, 13); return PMC.dev.get('clock24') ? String(hh).padStart(2, '0') + ':00' : (hh % 12 || 12) + (hh < 12 ? ' am' : ' pm'); };
    const clockName = iso => { const hh = +iso.slice(11, 13), mm = iso.slice(14, 16); return PMC.dev.get('clock24') ? String(hh).padStart(2, '0') + ':' + mm : (hh % 12 || 12) + ':' + mm + (hh < 12 ? ' am' : ' pm'); };
    const show = on => { [hero, info, hl, hours, dl_, days].forEach(x => x.style.display = on ? '' : 'none'); if (!on) sky.set('cloud', true); };
    let msgEl = null;
    const msg = (title, text, label, ok) => {
      show(false); if (msgEl) msgEl.remove();
      const b = ok ? PMC.f(h('button.btn.pri', { text: label }), { ok }) : null;
      msgEl = h('div.wxmsg', h('h2', { text: title }), h('p', { text }), b ? h('div.pacts', b) : null); root.appendChild(msgEl);
      if (b) PMC.focus.set(b, { quiet: true, instant: true });
    };
    const tile = (key, label, v, sub, onFocus) => {
      return PMC.f(h('button.wxt', { data: { key } }, h('span.fc', h('span.pl', h('span.dots'), h('span.in', h('small', { text: label }), h('span.ti', { html: PMC.icon(v.icon) }), h('b', { text: v.temp }), h('em', { text: sub || '' }))))), { quiet: true, focus: onFocus });
    };

    async function load() {
      const p = place(), mine = ++token;
      head.querySelector('h1').textContent = p ? p.name : 'Weather';
      now = null; first = null;
      if (!p) return msg('Where are you?', 'Pick a town or city in Settings, under Apps.', 'Open settings', () => PMC.go('/settings/apps'));
      msg('Getting the weather', p.name, null, null);
      let d;
      try { d = await PMC.wxGet('https://api.open-meteo.com/v1/forecast?latitude=' + p.lat + '&longitude=' + p.lon + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,weather_code,is_day,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset&wind_speed_unit=mph&timezone=auto&forecast_days=7'); }
      catch (e) { d = null; }
      if (mine !== token) return;
      if (!d || !d.current) return msg('The weather did not load', 'Check the TV is online.', 'Try again', load);
      draw(d);
    }

    function draw(d) {
      lastData = d;
      if (msgEl) { msgEl.remove(); msgEl = null; }
      show(true);
      const c = d.current, dl = d.daily, deg = v => Math.round(v) + '°', night = !c.is_day, wi = WMO(c.weather_code, night);
      now = { kind: wi.kind, night, icon: wi.icon, temp: deg(c.temperature_2m), label: wi.label, when: 'Now', l1: 'High ' + deg(dl.temperature_2m_max[0]) + '   Low ' + deg(dl.temperature_2m_min[0]), l2: 'Feels like ' + deg(c.apparent_temperature) };
      preview(now);

      // the numbers beside the reading
      const dir = COMPASS[Math.round((c.wind_direction_10m || 0) / 45) % 8];
      PMC.clear(info);
      [['wind', 'Wind', Math.round(c.wind_speed_10m) + ' mph ' + dir], ['drop', 'Humidity', c.relative_humidity_2m + '%'], ['rain', 'Rain today', (dl.precipitation_probability_max[0] || 0) + '%'],
        ['sun', 'UV', Math.round(dl.uv_index_max[0] || 0) + ' ' + uv(dl.uv_index_max[0] || 0)], ['sunrise', 'Sunrise', clockName(dl.sunrise[0])], ['sunset', 'Sunset', clockName(dl.sunset[0])]]
        .forEach(t => info.appendChild(h('div.wxi', h('span.i', { html: PMC.icon(t[0]) }), h('small', { text: t[1] }), h('b', { text: t[2] }))));

      // the next twelve hours
      PMC.clear(hours); PMC.clear(days);
      const idx = Math.max(0, d.hourly.time.findIndex(x => x >= c.time.slice(0, 13) + ':00'));
      for (let i = idx; i < idx + 12 && i < d.hourly.time.length; i++) {
        const t = d.hourly.time[i], hn = !d.hourly.is_day[i], hi = WMO(d.hourly.weather_code[i], hn), pop = d.hourly.precipitation_probability[i] || 0, tm = i === idx ? 'Now' : hourName(t);
        const v = { kind: hi.kind, night: hn, icon: hi.icon, temp: deg(d.hourly.temperature_2m[i]), label: hi.label, when: i === idx ? 'Now' : 'At ' + tm, l1: pop >= 20 ? pop + '% chance of rain' : '', l2: '' };
        const card = tile('h' + (i - idx), tm, v, pop >= 20 ? pop + '%' : '', () => preview(i === idx ? now : v));
        if (i === idx) first = card; hours.appendChild(card);
      }
      // the week
      dl.time.forEach((day, i) => {
        const dt = new Date(day + 'T12:00'), name = i === 0 ? 'Today' : DAYS[dt.getDay()].slice(0, 3), full = i === 0 ? 'Today' : DAYS[dt.getDay()], di = WMO(dl.weather_code[i], false), pop = dl.precipitation_probability_max[i] || 0;
        const v = { kind: di.kind, night: false, icon: di.icon, temp: deg(dl.temperature_2m_max[i]), label: di.label, when: full, l1: 'Low ' + deg(dl.temperature_2m_min[i]), l2: pop >= 20 ? pop + '% chance of rain' : '' };
        days.appendChild(tile('d' + i, name, v, 'Low ' + deg(dl.temperature_2m_min[i]), () => preview(i === 0 ? now : v)));
      });
      [hours, days].forEach(r => Array.prototype.forEach.call(r.children, (c, i) => c.style.setProperty('--n', i)));
      PMC.focus.set(first, { quiet: true, instant: true });
    }
    load();
    const op = PMC.on('pref', e => { if (e.key === 'clock24' && lastData) draw(lastData); });
    return { el, noFirst: true, back: PMC.backDefault, destroy() { op(); sky.stop(); head._stop(); }, get last() { return this._l || first; }, set last(v) { this._l = v; } };
  });
})();
