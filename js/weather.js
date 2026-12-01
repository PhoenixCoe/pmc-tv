/* Weather: now, the next hours and the week, from Open-Meteo (free, no account). */
(() => {
  'use strict';
  const { h } = PMC;
  const WMO = c => c === 0 ? ['Clear', 'sun'] : c === 1 ? ['Mostly clear', 'sun'] : c === 2 ? ['Partly cloudy', 'cloud'] : c === 3 ? ['Overcast', 'cloud'] : c === 45 || c === 48 ? ['Fog', 'cloud']
    : c >= 51 && c <= 57 ? ['Drizzle', 'rain'] : c >= 61 && c <= 67 ? ['Rain', 'rain'] : c >= 71 && c <= 77 ? ['Snow', 'snow'] : c >= 80 && c <= 82 ? ['Showers', 'rain'] : c === 85 || c === 86 ? ['Snow showers', 'snow'] : c >= 95 ? ['Thunderstorm', 'bolt'] : ['Cloudy', 'cloud'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  PMC.appScene('weather', (params, el) => {
    const place = () => PMC.dev.get('weatherPlace');
    const change = PMC.f(h('button.abtn', { data: { key: 'place' } }, h('span', { html: PMC.icon('globe') }), h('b', { text: 'Change place' })), { ok: pickPlace });
    const head = PMC.appHead('Weather', 'sun', change);
    const body = h('div.abody.wx', { 'data-scroll': 'v' });
    el.appendChild(h('div.app', head, body));
    let token = 0;

    async function pickPlace() {
      const q = await PMC.ask({ title: 'Where?', hint: 'A town or city', max: 40, done: 'Find' }); if (!q || !q.trim()) return;
      let r; try { r = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(q.trim()))).json(); } catch (e) { return PMC.toast('Could not look that up. Is the TV online?', { icon: 'warn', bad: true }); }
      const res = (r && r.results) || [];
      if (!res.length) return PMC.toast('No place called “' + q.trim() + '”', { icon: 'warn', bad: true });
      let pick = res[0];
      if (res.length > 1) { const i = await PMC.menu({ title: 'Which one?', items: res.map(x => ({ label: x.name, value: [x.admin1, x.country_code].filter(Boolean).join(', ') })) }); if (i < 0) return; pick = res[i]; }
      PMC.dev.set('weatherPlace', { name: pick.name, lat: pick.latitude, lon: pick.longitude }); load();
    }

    async function load() {
      const p = place(), mine = ++token;
      PMC.clear(body);
      change.style.display = p ? '' : 'none';
      if (!p) {
        body.appendChild(h('div.pmsg', h('h2', { text: 'Where are you?' }), h('p', { text: 'Pick a town or city for the forecast.' }), h('div.pacts', PMC.f(h('button.btn.pri', { text: 'Choose a place' }), { ok: pickPlace }))));
        return PMC.focus.set(PMC.$('.btn', body), { quiet: true, instant: true });
      }
      body.appendChild(h('div.loading', h('i.spin'), h('b', { text: 'Getting the weather for ' + p.name })));
      let d;
      try { d = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + p.lat + '&longitude=' + p.lon + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&wind_speed_unit=mph&forecast_days=7')).json(); }
      catch (e) { d = null; }
      if (mine !== token) return;
      PMC.clear(body);
      if (!d || !d.current) { body.appendChild(h('div.pmsg', h('h2', { text: 'The weather did not load' }), h('p', { text: 'Check the TV is online.' }), h('div.pacts', PMC.f(h('button.btn.pri', { text: 'Try again' }), { ok: load })))); return PMC.focus.set(PMC.$('.btn', body), { quiet: true, instant: true }); }
      const c = d.current, [cond, ic] = WMO(c.weather_code), t = v => Math.round(v) + '°';
      const nowBox = h('div.wxnow', h('span.wxic', { html: PMC.icon(ic) }), h('div', h('div.wxt', { text: t(c.temperature_2m) }), h('div.wxc', { text: cond }), h('div.wxp', { text: p.name })),
        h('ul.wxs', [['Feels like', t(c.apparent_temperature)], ['Wind', Math.round(c.wind_speed_10m) + ' mph'], ['Humidity', c.relative_humidity_2m + '%'], ['Rain today', (d.daily.precipitation_probability_max[0] || 0) + '%']].map(([a, b]) => h('li', h('small', { text: a }), h('b', { text: b })))));
      body.appendChild(nowBox);
      // the next twelve hours
      const idx = Math.max(0, d.hourly.time.findIndex(x => new Date(x) >= new Date(Date.now() - 1800000)));
      const hrs = h('div.wxh');
      for (let i = idx; i < idx + 12 && i < d.hourly.time.length; i++) {
        const dt = new Date(d.hourly.time[i]);
        hrs.appendChild(h('div.hr', h('small', { text: i === idx ? 'Now' : PMC.fmtTime(dt, PMC.dev.get('clock24')).replace(':00', '') + (PMC.dev.get('clock24') ? '' : ' ' + PMC.ampm(dt)) }), h('span', { html: PMC.icon(WMO(d.hourly.weather_code[i])[1]) }), h('b', { text: t(d.hourly.temperature_2m[i]) }), h('small', { text: (d.hourly.precipitation_probability[i] || 0) + '%' })));
      }
      body.appendChild(h('h2.sh2', { text: 'Next hours' })); body.appendChild(hrs);
      const days = h('div.wxd');
      d.daily.time.forEach((day, i) => { const dt = new Date(day + 'T12:00'); days.appendChild(h('div.dy', h('b', { text: i === 0 ? 'Today' : DAYS[dt.getDay()] }), h('span', { html: PMC.icon(WMO(d.daily.weather_code[i])[1]) }), h('small', { text: WMO(d.daily.weather_code[i])[0] }), h('small.rn', { text: (d.daily.precipitation_probability_max[i] || 0) + '%' }), h('span.rg', h('b', { text: t(d.daily.temperature_2m_max[i]) }), h('i', { text: ' ' + t(d.daily.temperature_2m_min[i]) })))); });
      body.appendChild(h('h2.sh2', { text: 'This week' })); body.appendChild(days);
      PMC.focus.set(change, { quiet: true, instant: true });
    }
    load();
    return { el, noFirst: true, back: PMC.backDefault, destroy() { head._stop(); }, get last() { return this._l || (place() ? change : PMC.$('.btn', body)); }, set last(v) { this._l = v; }, key(k) { if (k === 'up' || k === 'down') { const b = body; const step = (b.clientHeight || 400) * .45; b.scrollTop += k === 'down' ? step : -step; return true; } return false; } };
  });
})();
