/* Weather, from Open-Meteo (free, no account). A big reading on a colour plate that follows the weather,
   hours and days as slanted tiles along the bottom. Move along them and the reading changes to match. */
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


  // the colour a kind of weather wears: [plate, ink]
  const COL = { clear: ['#E5B53C', '#1A1A1A'], partly: ['#8DB2D8', '#14202D'], cloud: ['#6E7C8C', '#FAFAF7'], fog: ['#8A8F94', '#FAFAF7'], drizzle: ['#4C8CB5', '#FAFAF7'], rain: ['#2F5F9E', '#FAFAF7'], snow: ['#CFE3EE', '#14202D'], storm: ['#5B3E8C', '#FAFAF7'] };
  const NIGHT = { clear: ['#2B3A6B', '#FAFAF7'], partly: ['#3C4F7A', '#FAFAF7'] };
  const tint = (kind, night) => (night && NIGHT[kind]) || COL[kind] || COL.cloud;

  PMC.appScene('weather', (params, el) => {
    const place = () => PMC.dev.get('weatherPlace');
    const head = PMC.appHead('Weather', 'cloudsun');
    const plate = h('div.wxplate'), when = h('small.wxwhen'), big = h('div.wxbig'), cond = h('h2.wxcond'), l1 = h('p'), l2 = h('p'), ic = h('span.wxic');
    plate.appendChild(h('span.dots'));
    plate.appendChild(h('div.wxin', ic, h('div.wxtx', when, big, cond, l1, l2)));
    const info = h('div.wxinfo'), hours = h('div.wxtr.hrs', { 'data-scroll': 'h' }), days = h('div.wxtr.dys', { 'data-scroll': 'h' });
    const hl = h('h3.wxl.l1', { text: 'Next hours' }), dl_ = h('h3.wxl.l2', { text: 'This week' });
    const root = h('div.app.wx', head, plate, info, hl, hours, dl_, days);
    el.appendChild(root);
    let token = 0, now = null, first = null;

    function preview(v) {
      const c = tint(v.kind, v.night);
      plate.style.setProperty('--pb', c[0]); plate.style.setProperty('--pf', c[1]);
      when.textContent = v.when; big.textContent = v.temp; cond.textContent = v.label; ic.innerHTML = PMC.icon(v.icon);
      l1.textContent = v.l1 || ''; l2.textContent = v.l2 || '';
    }
    const hourName = iso => { const hh = +iso.slice(11, 13); return PMC.dev.get('clock24') ? String(hh).padStart(2, '0') + ':00' : (hh % 12 || 12) + (hh < 12 ? ' am' : ' pm'); };
    const clockName = iso => { const hh = +iso.slice(11, 13), mm = iso.slice(14, 16); return PMC.dev.get('clock24') ? String(hh).padStart(2, '0') + ':' + mm : (hh % 12 || 12) + ':' + mm + (hh < 12 ? ' am' : ' pm'); };
    const show = on => { [plate, info, hl, hours, dl_, days].forEach(x => x.style.display = on ? '' : 'none'); };
    let msgEl = null;
    const msg = (title, text, label, ok) => {
      show(false); if (msgEl) msgEl.remove();
      const b = ok ? PMC.f(h('button.btn.pri', { text: label }), { ok }) : null;
      msgEl = h('div.wxmsg', h('h2', { text: title }), h('p', { text }), b ? h('div.pacts', b) : null); root.appendChild(msgEl);
      if (b) PMC.focus.set(b, { quiet: true, instant: true });
    };
    const tile = (key, label, v, sub, onFocus) => {
      const c = tint(v.kind, v.night);
      return PMC.f(h('button.wxt', { data: { key }, style: '--bg:' + c[0] + ';--fg:' + c[1] }, h('span.fc', h('span.pl', h('span.dots'), h('span.in', h('small', { text: label }), h('span.ti', { html: PMC.icon(v.icon) }), h('b', { text: v.temp }), h('em', { text: sub || '' }))))), { quiet: true, focus: onFocus });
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
      PMC.focus.set(first, { quiet: true, instant: true });
    }
    load();
    return { el, noFirst: true, back: PMC.backDefault, destroy() { head._stop(); }, get last() { return this._l || first; }, set last(v) { this._l = v; } };
  });
})();
