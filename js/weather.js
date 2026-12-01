/* Weather. A pixel sky behind the numbers, from Open-Meteo (free, no account).
   Move along the hours or down the week and the sky changes to match. */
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


  PMC.appScene('weather', (params, el) => {
    const place = () => PMC.dev.get('weatherPlace');
    const head = PMC.appHead('Weather', 'cloudsun');
    const under = h('canvas.wxcv', { width: 448, height: 270 }), canvas = h('canvas.wxcv', { width: 448, height: 270 });
    const scene = PMC.wxScene(canvas), ui = h('div.wxui', { 'data-scroll': 'v' });
    const app = h('div.app.wxapp', under, canvas, ui, head);
    el.appendChild(app);
    ui.addEventListener('scroll', () => app.classList.toggle('sc', ui.scrollTop > 30));
    let token = 0, now = null, shown = '', wind = 6;

    // change the sky. When the kind of weather changes the new sky arrives in comic-book dots over the old one.
    function sky(kind, night, instant) {
      const key = kind + (night ? 'n' : 'd');
      if (key === shown) return; shown = key;
      if (!instant) { under.style.imageRendering = canvas.style.imageRendering; under.getContext('2d').drawImage(canvas, 0, 0); }
      scene.set(kind, { night, wind, cold: !!(now && now.num < 10), seed: 11 });
      if (!instant) { canvas.classList.remove('cin'); void canvas.offsetWidth; canvas.classList.add('cin'); }
    }

    // what the big number and the words show: now, an hour you moved to, or a day
    const R = { when: h('span.wxwhen'), t: h('div.wxt'), c: h('h2.wxc'), hl: h('span.wxchip'), fl: h('span.wxchip') };
    function preview(s) {
      sky(s.kind, s.night);
      R.when.textContent = s.when; R.t.textContent = s.temp; R.c.textContent = s.label;
      R.hl.textContent = s.hl || ''; R.hl.style.display = s.hl ? '' : 'none'; R.fl.textContent = s.fl || ''; R.fl.style.display = s.fl ? '' : 'none';
    }

    const hourName = iso => { const hh = +iso.slice(11, 13); return PMC.dev.get('clock24') ? String(hh).padStart(2, '0') + ':00' : (hh % 12 || 12) + (hh < 12 ? ' am' : ' pm'); };
    const clockName = iso => { const hh = +iso.slice(11, 13), mm = iso.slice(14, 16); return PMC.dev.get('clock24') ? String(hh).padStart(2, '0') + ':' + mm : (hh % 12 || 12) + ':' + mm + (hh < 12 ? ' am' : ' pm'); };
    const msg = (title, text, label, ok) => {
      ui.scrollTop = 0; PMC.clear(ui); const b = PMC.f(h('button.btn.pri', { text: label }), { ok });
      ui.appendChild(h('div.wxmsg', h('h2', { text: title }), h('p', { text }), h('div.pacts', b)));
      PMC.focus.set(b, { quiet: true, instant: true });
    };

    async function load() {
      const p = place(), mine = ++token;
      head.querySelector('h1').textContent = p ? p.name : 'Weather';
      now = null; shown = ''; sky('partly', false, true);
      if (!p) return msg('Where are you?', 'Pick a town or city in Settings, under Apps.', 'Open settings', () => PMC.go('/settings/apps'));
      PMC.clear(ui); ui.appendChild(h('div.wxmsg', h('div.loading', h('i.spin'), h('b', { text: 'Getting the weather for ' + p.name }))));
      let d;
      try { d = await PMC.wxGet('https://api.open-meteo.com/v1/forecast?latitude=' + p.lat + '&longitude=' + p.lon + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max&wind_speed_unit=mph&timezone=auto&forecast_days=7'); }
      catch (e) { d = null; }
      if (mine !== token) return;
      if (!d || !d.current) { shown = ''; sky('cloud', false, true); return msg('The weather did not load', 'Check the TV is online.', 'Try again', load); }
      draw(d, p);
    }

    function draw(d, p) {
      const c = d.current, dl = d.daily, deg = v => Math.round(v) + '°', night = !c.is_day, info = WMO(c.weather_code, night);
      wind = c.wind_speed_10m || 0;
      now = { kind: info.kind, night, num: c.temperature_2m, temp: deg(c.temperature_2m), label: info.label, when: 'Now', hl: 'High ' + deg(dl.temperature_2m_max[0]) + '   Low ' + deg(dl.temperature_2m_min[0]), fl: 'Feels like ' + deg(c.apparent_temperature) };
      PMC.clear(ui); ui.scrollTop = 0;
      const first = [];

      // the big number, over the sky
      ui.appendChild(h('section.wxnow', R.when, h('div.wxrow', R.t, h('div.wxside', R.c, R.hl, R.fl))));
      shown = ''; sky(info.kind, night, true); preview(now);

      // the next twelve hours
      const idx = Math.max(0, d.hourly.time.findIndex(x => x >= c.time.slice(0, 13) + ':00'));
      const hrs = h('div.wxhrs', { 'data-scroll': 'h' });
      for (let i = idx; i < idx + 12 && i < d.hourly.time.length; i++) {
        const t = d.hourly.time[i], hn = !d.hourly.is_day[i], hi = WMO(d.hourly.weather_code[i], hn), pop = d.hourly.precipitation_probability[i] || 0, tm = i === idx ? 'Now' : hourName(t);
        const card = PMC.f(h('button.wxh', { data: { key: 'h' + (i - idx) } }, h('small.t', { text: tm }), h('span.i', { html: PMC.icon(hi.icon) }), h('b', { text: deg(d.hourly.temperature_2m[i]) }), h('em', { text: pop >= 20 ? pop + '%' : '' })),
          { quiet: true, focus: () => preview(i === idx ? now : { kind: hi.kind, night: hn, temp: deg(d.hourly.temperature_2m[i]), label: hi.label, when: 'At ' + tm, hl: '', fl: pop >= 20 ? pop + '% chance of rain' : '' }) });
        if (i === idx) first.push(card); hrs.appendChild(card);
      }
      ui.appendChild(h('section.wxsec', h('h2', { text: 'Next hours' }), hrs));

      // the week
      const lo = Math.min(...dl.temperature_2m_min), hi = Math.max(...dl.temperature_2m_max), span = Math.max(1, hi - lo), days = h('div.wxdays');
      dl.time.forEach((day, i) => {
        const dt = new Date(day + 'T12:00'), name = i === 0 ? 'Today' : DAYS[dt.getDay()], di = WMO(dl.weather_code[i], false), pop = dl.precipitation_probability_max[i] || 0;
        const bar = h('span.wxbar', h('i', { style: 'left:' + ((dl.temperature_2m_min[i] - lo) / span * 100) + '%;width:' + Math.max(6, (dl.temperature_2m_max[i] - dl.temperature_2m_min[i]) / span * 100) + '%' }));
        days.appendChild(PMC.f(h('button.wxd', { data: { key: 'd' + i } }, h('b', { text: name }), h('span.i', { html: PMC.icon(di.icon) }), h('em', { text: pop >= 20 ? pop + '%' : '' }), h('small', { text: deg(dl.temperature_2m_min[i]) }), bar, h('b.hi', { text: deg(dl.temperature_2m_max[i]) })),
          { quiet: true, focus: () => preview(i === 0 ? now : { kind: di.kind, night: false, temp: deg(dl.temperature_2m_max[i]), label: di.label, when: name, hl: 'Low ' + deg(dl.temperature_2m_min[i]), fl: pop >= 20 ? pop + '% chance of rain' : '' }) }));
      });
      ui.appendChild(h('section.wxsec', h('h2', { text: 'This week' }), days));

      // the details
      const dir = COMPASS[Math.round((c.wind_direction_10m || 0) / 45) % 8];
      const tiles = [['thermo', 'Feels like', deg(c.apparent_temperature)], ['wind', 'Wind', Math.round(c.wind_speed_10m) + ' mph ' + dir], ['drop', 'Humidity', c.relative_humidity_2m + '%'], ['rain', 'Chance of rain', (dl.precipitation_probability_max[0] || 0) + '%'],
        ['sun', 'UV index', Math.round(dl.uv_index_max[0] || 0) + ' ' + uv(dl.uv_index_max[0] || 0)], ['cloud', 'Cloud cover', c.cloud_cover + '%'], ['sunrise', 'Sunrise', clockName(dl.sunrise[0])], ['sunset', 'Sunset', clockName(dl.sunset[0])]];
      const grid = h('div.wxtiles');
      tiles.forEach(t => grid.appendChild(PMC.f(h('div.wxtl', h('span.i', { html: PMC.icon(t[0]) }), h('small', { text: t[1] }), h('b', { text: t[2] })), { quiet: true, focus: () => preview(now) })));
      ui.appendChild(h('section.wxsec', h('h2', { text: 'Right now' }), grid));

      app.first = first[0];
      PMC.focus.set(first[0], { quiet: true, instant: true });
    }
    load();
    return { el, noFirst: true, back: PMC.backDefault, destroy() { head._stop(); scene.destroy(); }, get last() { return this._l || app.first; }, set last(v) { this._l = v; } };
  });
})();
