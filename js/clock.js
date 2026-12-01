/* Clock: the time, alarms, a timer and a stopwatch. Alarms and the timer work from anywhere in PMC TV, not just inside this app. */
(() => {
  'use strict';
  const { h } = PMC;

  // ---- the engine: runs always -------------------------------------------------------------------------------------------------------
  const E = PMC.clockApp = { timerEnd: +PMC.dev.get('timerEnd', 0) || 0, firedAt: '' };
  PMC.DEFAULTS.alarms = []; PMC.DEFAULTS.timerEnd = 0; PMC.DEFAULTS.timerTotal = 0;
  E.alarms = () => PMC.dev.get('alarms') || [];
  E.saveAlarms = a => PMC.dev.set('alarms', a);
  E.timerLeft = () => { const e = +PMC.dev.get('timerEnd') || 0; return e ? Math.max(0, e - Date.now()) : 0; };
  E.setTimer = ms => { PMC.dev.set('timerEnd', ms ? Date.now() + ms : 0); PMC.dev.set('timerTotal', ms || 0); };
  const hhmm = d => PMC.pad(d.getHours()) + ':' + PMC.pad(d.getMinutes());
  const repeats = { once: 'Once', daily: 'Every day', weekdays: 'Weekdays', weekends: 'Weekends' };
  const dueToday = (a, d) => { const w = d.getDay(); return a.rep === 'daily' || (a.rep === 'weekdays' && w > 0 && w < 6) || (a.rep === 'weekends' && (w === 0 || w === 6)) || a.rep === 'once' || !a.rep; };

  let ringing = false;
  E.ring = async (title, sub) => {
    if (ringing) return; ringing = true;
    if (PMC.resting) PMC.wake();
    const beep = () => PMC.snd('wake'); beep(); const iv = setInterval(beep, 2400);
    const r = await PMC.dialog({ title, text: sub || '', icon: 'alarm', actions: [{ label: 'Stop', value: 'stop', primary: true }, { label: 'Snooze 10 min', value: 'snooze' }], focus: 0, cancel: 'stop' });
    clearInterval(iv); ringing = false;
    return r;
  };
  setInterval(async () => {
    if (PMC.asleep || PMC.booting) return;
    const now = new Date(), key = now.toDateString() + hhmm(now);
    if (E.firedAt !== key) {
      const hit = E.alarms().filter(a => a.on && a.time === hhmm(now) && dueToday(a, now));
      if (hit.length) {
        E.firedAt = key;
        const a = hit[0]; if (a.rep === 'once' || !a.rep) { const l = E.alarms(); l.forEach(x => { if (x.id === a.id) x.on = false; }); E.saveAlarms(l); }
        const r = await E.ring(a.label || 'Alarm', PMC.fmtTime(now, PMC.dev.get('clock24')) + (PMC.dev.get('clock24') ? '' : ' ' + PMC.ampm(now)));
        if (r === 'snooze') { const l = E.alarms(), t = new Date(Date.now() + 600000); l.push({ id: 'sn' + Date.now(), time: hhmm(t), on: true, rep: 'once', label: 'Snoozed alarm' }); E.saveAlarms(l); }
      }
    }
    const e = +PMC.dev.get('timerEnd') || 0;
    if (e && Date.now() >= e) { E.setTimer(0); PMC.emit('timer'); await E.ring('Time is up', 'Your timer has finished.'); }
  }, 4000);

  const fmtMS = ms => { const s = Math.ceil(ms / 1000), hr = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (hr ? hr + ':' + PMC.pad(m) : m) + ':' + PMC.pad(x); };
  const fmtSW = ms => { const t = Math.floor(ms / 10), cs = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000); return PMC.pad(m) + ':' + PMC.pad(s) + '.' + PMC.pad(cs); };

  // ---- the app ---------------------------------------------------------------------------------------------------------------------------
  PMC.appScene('clock', (params, el) => {
    const head = PMC.appHead('Clock', 'clock');
    const tabs = h('div.chips.cdock'), body = h('div.abody', { 'data-scroll': 'v' });
    el.appendChild(h('div.app.clockapp', head, tabs, body));
    const TABS = [['time', 'Clock'], ['alarms', 'Alarms'], ['timer', 'Timer'], ['sw', 'Stopwatch']];
    let tab = 'time', iv = null, sw = { run: false, at: 0, base: 0, laps: [] };
    const stopIv = () => { clearInterval(iv); iv = null; };

    TABS.forEach(([id, label]) => tabs.appendChild(PMC.f(h('button.chip' + (id === tab ? '.on' : ''), { text: label, data: { key: 't-' + id } }), { ok: () => { tab = id; PMC.$$('.chip', tabs).forEach(c => c.classList.toggle('on', c.dataset.key === 't-' + id)); draw(); }, quiet: true })));

    function draw() {
      stopIv(); PMC.clear(body); body.scrollTop = 0;
      ({ time: drawTime, alarms: drawAlarms, timer: drawTimer, sw: drawSW })[tab]();
    }
    // the big clock drifts to a new spot every minute, so nothing sits in one place
    function drawTime() {
      const box = h('div.bigclock'), t = h('div.bt'), d = h('div.bd');
      box.appendChild(t); box.appendChild(d); body.appendChild(h('div.bcwrap', box));
      const place = () => { box.style.left = (2 + Math.random() * 18) + '%'; box.style.top = (6 + Math.random() * 40) + '%'; };
      const paint = () => { const n = PMC.now(); t.textContent = n.time + (n.ap ? ' ' + n.ap : ''); d.textContent = n.date; };
      paint(); place(); let m = new Date().getMinutes();
      iv = setInterval(() => { paint(); const x = new Date().getMinutes(); if (x !== m) { m = x; place(); } }, 1000);
    }
    function drawAlarms() {
      const list = E.alarms(), g = h('div.alist');
      g.appendChild(PMC.f(h('button.srow.addrow', { data: { key: 'add' } }, h('span.rt', h('b', { text: 'Add an alarm' })), h('span.rc', { html: PMC.icon('plus') })), { ok: async () => {
        const v = await PMC.ask({ kind: 'num', max: 4, title: 'Alarm time', hint: '24-hour, like 0730 for half past seven', done: 'Next' }); if (!v || v.length < 3) return;
        const hh = +v.slice(0, -2), mm = +v.slice(-2); if (hh > 23 || mm > 59) return PMC.toast('That is not a time', { icon: 'warn', bad: true });
        const i = await PMC.menu({ title: 'Repeat', items: Object.keys(repeats).map(k => ({ label: repeats[k] })) }); if (i < 0) return;
        E.saveAlarms(list.concat({ id: 'a' + Date.now(), time: PMC.pad(hh) + ':' + PMC.pad(mm), on: true, rep: Object.keys(repeats)[i], label: '' })); PMC.toast('Alarm set', { icon: 'alarm' }); draw(); PMC.focus.set(PMC.$$('.alarm', body).pop() || PMC.$('.addrow', body), { quiet: true });
      } }));
      list.slice().sort((a, b) => a.time.localeCompare(b.time)).forEach(a => {
        const tg = h('i.tg' + (a.on ? '.on' : ''));
        const row = PMC.f(h('button.srow.alarm', { data: { key: a.id } }, h('span.at', { text: PMC.fmtTime(new Date(2000, 0, 1, +a.time.slice(0, 2), +a.time.slice(3)), PMC.dev.get('clock24')) + (PMC.dev.get('clock24') ? '' : ' ' + (+a.time.slice(0, 2) < 12 ? 'AM' : 'PM')) }), h('span.rt', h('small', { text: (repeats[a.rep] || 'Once') + (a.label ? ' · ' + a.label : '') })), tg),
          { ok: () => { const l = E.alarms(); l.forEach(x => { if (x.id === a.id) x.on = !x.on; }); E.saveAlarms(l); a.on = !a.on; tg.classList.toggle('on', a.on); },
            opt: async () => { const i = await PMC.menu({ title: a.time, items: [{ label: 'Repeat', icon: 'refresh', value: repeats[a.rep] || 'Once' }, { label: 'Delete', icon: 'trash', danger: true }] });
              if (i === 1) { E.saveAlarms(E.alarms().filter(x => x.id !== a.id)); draw(); PMC.focus.set(PMC.$('.alarm', body) || PMC.$('.addrow', body), { quiet: true }); }
              if (i === 0) { const j = await PMC.menu({ title: 'Repeat', items: Object.keys(repeats).map(k => ({ label: repeats[k] })) }); if (j >= 0) { E.saveAlarms(E.alarms().map(x => x.id === a.id ? Object.assign(x, { rep: Object.keys(repeats)[j] }) : x)); draw(); } } } });
        g.appendChild(row);
      });
      if (!list.length) g.appendChild(h('p.empty', { text: 'No alarms. Alarms ring from anywhere in PMC TV while it is on.' }));
      body.appendChild(g); PMC.focus.set(PMC.$('.alarm', body) || PMC.$('.addrow', body), { quiet: true, instant: true });
    }
    function drawTimer() {
      const readout = h('div.tread'), wrap = h('div.timer');
      const paint = () => { const l = E.timerLeft(); readout.textContent = l ? fmtMS(l) : '0:00'; readout.classList.toggle('run', !!l); cancel.style.display = l ? '' : 'none'; };
      const presets = h('div.tpre');
      [1, 5, 10, 15, 30, 60].forEach(m => presets.appendChild(PMC.f(h('button.opt', { text: m === 60 ? '1 hour' : m + ' min', data: { key: 'p' + m } }), { ok: () => { E.setTimer(m * 60000); paint(); PMC.toast('Timer started', { icon: 'timer' }); } })));
      presets.appendChild(PMC.f(h('button.opt', { text: 'Other', data: { key: 'pc' } }), { ok: async () => { const v = await PMC.ask({ kind: 'num', max: 3, title: 'Minutes', hint: 'How many minutes?', done: 'Start' }); if (v && +v > 0) { E.setTimer(+v * 60000); paint(); } } }));
      const cancel = PMC.f(h('button.btn', { text: 'Cancel timer', data: { key: 'cancel' } }), { ok: () => { E.setTimer(0); paint(); PMC.focus.set(PMC.$('.opt', wrap), { quiet: true }); } });
      const left = h('div.tl', readout, cancel);
      wrap.append(left, presets);
      body.appendChild(wrap); paint(); iv = setInterval(paint, 250);
      PMC.focus.set(PMC.$('.opt', wrap), { quiet: true, instant: true });
    }
    function drawSW() {
      const readout = h('div.tread', { text: '00:00.00' }), laps = h('ol.laps'), wrap = h('div.timer.swm');
      const ms = () => sw.base + (sw.run ? performance.now() - sw.at : 0);
      const paint = () => { readout.textContent = fmtSW(ms()); readout.classList.toggle('run', sw.run); };
      const go = PMC.f(h('button.btn.pri', { text: sw.run ? 'Stop' : 'Start', data: { key: 'go' } }), { ok: () => { if (sw.run) { sw.base = ms(); sw.run = false; } else { sw.at = performance.now(); sw.run = true; } go.textContent = sw.run ? 'Stop' : 'Start'; paint(); } });
      const lap = PMC.f(h('button.btn', { text: 'Lap', data: { key: 'lap' } }), { ok: () => { if (!sw.run) return; sw.laps.unshift(ms()); drawLaps(); } });
      const reset = PMC.f(h('button.btn', { text: 'Reset', data: { key: 'reset' } }), { ok: () => { sw = { run: false, at: 0, base: 0, laps: [] }; go.textContent = 'Start'; drawLaps(); paint(); } });
      const drawLaps = () => { PMC.clear(laps); sw.laps.slice(0, 8).forEach((l, i) => laps.appendChild(h('li', h('small', { text: 'Lap ' + (sw.laps.length - i) }), h('b', { text: fmtSW(l) })))); };
      wrap.append(h('div.tl', readout, h('div.pacts', go, lap, reset)), laps); body.appendChild(wrap); paint(); drawLaps(); iv = setInterval(paint, 50);
      PMC.focus.set(go, { quiet: true, instant: true });
    }

    draw();
    return {
      el, last: PMC.$('.chip.on', tabs),
      key(k) {
        const F = PMC.focus, c = F.cur; if (!c) return false;
        if (k === 'up' && body.contains(c) && !F.move('up', body)) { F.set(PMC.$('.chip.on', tabs)); return true; }
        if (k === 'down' && tabs.contains(c)) { const t = PMC.$('[data-f]', body); if (t) F.set(t); return true; }
        if ((k === 'left' || k === 'right') && tabs.contains(c)) { F.move(k, tabs); return true; }
        return false;
      },
      back: PMC.backDefault, destroy() { stopIv(); head._stop(); },
    };
  });
})();
