/* HardwareBridge: PMC TV's link to the TV itself, through bridge.py on the Raspberry Pi.
   bridge.py turns these messages into the TV's own MQTT commands (port 36669) and sends the TV's events back.
   The TV loads PMC TV from the Pi, so the bridge is on the same machine; another address can be set in Settings.
   Nothing here is made up: until the Pi and the TV answer, the lists stay empty and the screens say so. */
const HardwareBridge = (() => {
  const KEY = 'pmc-tv-bridge';
  const listeners = {}, waiting = new Map();
  let ws = null, retry = 0, timer = null, pingT = null, seq = 0;

  const state = {
    online: false,          // the Pi bridge is connected
    tv: false,              // the Pi can reach the TV
    volume: null, mute: false,
    sources: [], source: null,
    channels: [], streams: [], apps: [],
    power: 'on',
  };

  const emit = (t, d) => (listeners[t] || []).forEach(f => { try { f(d, state); } catch (e) { console.error(e); } });
  const on = (t, f) => ((listeners[t] = listeners[t] || []).push(f), () => listeners[t] = listeners[t].filter(x => x !== f));

  function address() {
    try { const a = localStorage.getItem(KEY); if (a) return a; } catch (e) {}
    const h = location.hostname;
    if (location.protocol === 'http:' && h) return `ws://${h}:8765`;     // loaded from the Pi: the bridge is right there
    return '';
  }
  function setAddress(a) {
    a = (a || '').trim();
    if (a && !/^wss?:\/\//.test(a)) a = 'ws://' + a + (/:\d+$/.test(a) ? '' : ':8765');
    try { a ? localStorage.setItem(KEY, a) : localStorage.removeItem(KEY); } catch (e) {}
    connect(true);
    return a;
  }

  function connect(fresh) {
    clearTimeout(timer); clearInterval(pingT);
    if (ws) { ws.onclose = null; try { ws.close(); } catch (e) {} ws = null; }
    if (fresh) retry = 0;
    const url = address();
    if (!url || window.__pmcStill) return offline();
    try { ws = new WebSocket(url); } catch (e) { return later(); }
    ws.onopen = () => {
      retry = 0; state.online = true;
      send({ t: 'hello', app: 'pmc-tv' });
      pingT = setInterval(() => send({ t: 'ping' }), 15000);
      emit('status', state);
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } receive(m); };
    ws.onclose = () => { const was = state.online; offline(); if (was) emit('status', state); later(); };
    ws.onerror = () => {};
  }
  function later() { clearInterval(pingT); timer = setTimeout(connect, Math.min(20000, 1500 * 2 ** retry++)); }
  function offline() { state.online = false; state.tv = false; emit('status', state); }
  const send = m => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; };

  // a request that waits for its answer (pages for the browser, Coe's replies)
  function request(m, ms = 20000) {
    const id = 'r' + (++seq);
    return new Promise((res, rej) => {
      if (!send({ ...m, id })) return rej(new Error('offline'));
      const t = setTimeout(() => { waiting.delete(id); rej(new Error('timeout')); }, ms);
      waiting.set(id, { res: v => { clearTimeout(t); res(v); }, part: m.onPart });
    });
  }

  function receive(m) {
    if (m.id && waiting.has(m.id)) {
      const w = waiting.get(m.id);
      if (m.t === 'coe' && !m.done) { w.part && w.part(m.text || ''); return; }
      waiting.delete(m.id); w.res(m); return;
    }
    switch (m.t) {
      case 'state':
        ['tv', 'volume', 'mute', 'source', 'power'].forEach(k => { if (m[k] !== undefined) state[k] = m[k]; });
        ['sources', 'channels', 'streams', 'apps'].forEach(k => { if (Array.isArray(m[k])) state[k] = m[k]; });
        emit('status', state); emit('volume', state); emit('sources', state); emit('channels', state); emit('apps', state); break;
      case 'volume':
        if (typeof m.value === 'number') state.volume = m.value;
        if (typeof m.mute === 'boolean') state.mute = m.mute;
        emit('volume', { ...state, fromRemote: !!m.remote }); break;
      case 'sources': if (Array.isArray(m.list)) { state.sources = m.list; emit('sources', state); } break;
      case 'source': state.source = String(m.id); emit('source', state); break;
      case 'channels': if (Array.isArray(m.list)) { state.channels = m.list; emit('channels', state); } break;
      case 'streams': if (Array.isArray(m.list)) { state.streams = m.list; emit('channels', state); } break;
      case 'apps': if (Array.isArray(m.list)) { state.apps = m.list; emit('apps', state); } break;
      case 'power': state.power = m.value; emit('power', state); break;
      case 'tv': state.tv = !!m.value; emit('status', state); break;
      case 'type': emit('type', m); break;          // text typed on the phone remote
      case 'nav': emit('nav', m); break;            // the phone remote's Home, Search and Coe buttons
      case 'error': console.warn('bridge:', m.msg); break;
    }
  }

  // ---- commands. Each returns false when the TV can't be reached, so the screen can say so. ----
  let volT = null, volPending = null;
  function setVolume(v) {
    if (!state.tv) return false;
    v = Math.max(0, Math.min(100, Math.round(v)));
    state.volume = v; if (state.mute && v > 0) state.mute = false;
    emit('volume', state);
    volPending = v;                                            // at most one command every 120 ms while the slider moves
    if (!volT) volT = setTimeout(() => { volT = null; if (volPending != null) { send({ t: 'volume', value: volPending }); volPending = null; } }, 120);
    return true;
  }
  function toggleMute() { if (!state.tv) return false; state.mute = !state.mute; emit('volume', state); return send({ t: 'mute' }); }
  function setSource(id) {
    if (!state.tv) return false;
    state.source = String(id); emit('source', state);
    const s = state.sources.find(x => String(x.id) === String(id));
    return send({ t: 'source', id: String(id), name: s ? s.name : '' });
  }
  function channel(n) { if (!state.tv) return false; return send({ t: 'channel', number: +n }); }
  function launch(a, pick) { if (!state.tv) return false; return send({ t: 'launch', id: a.id, names: a.vidaa || [a.name], pick: pick || 0 }); }
  const key = k => state.tv && send({ t: 'key', key: k });
  const leave = () => send({ t: 'leave' });
  const standby = () => state.tv && send({ t: 'power' });     // KEY_POWER: Fast Boot standby
  const ready = scene => send({ t: 'ready', scene });          // tells the watchdog PMC TV is in front
  const browse = o => request({ t: 'browse', ...o });
  const coe = (messages, onPart) => request({ t: 'coe', messages, onPart }, 60000);

  // the TV's own icon for an app, if the TV listed it
  function iconFor(a) {
    const names = (a.vidaa || [a.name]).map(n => n.toLowerCase());
    const x = state.apps.find(t => names.includes(String(t.name || '').toLowerCase()));
    return x && x.icon || '';
  }

  addEventListener('online', () => connect(true));
  setTimeout(() => connect(true), 0);
  return {
    on, state, address, setAddress, connect, setVolume, toggleMute, setSource, channel, launch, key, leave, standby, ready, browse, coe, iconFor,
    get online() { return state.online; },
  };
})();
