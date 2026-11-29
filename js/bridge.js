/* HardwareBridge: the link from PMC TV to the TV itself, through bridge.py on the Raspberry Pi.
   bridge.py turns these messages into the TV's own MQTT commands (port 36669) and sends the TV's events back.
   The address is kept in localStorage ('pmc-tv-bridge'); when the page is served by the Pi it defaults to that Pi.
   With no Pi to talk to it runs a demo, so every screen still works in a browser. */
const HardwareBridge = (() => {
  const KEY = 'pmc-tv-bridge';
  const listeners = {};
  let ws = null, retry = 0, timer = null, pingT = null;

  const DEMO_SOURCES = [
    { id: '0', name: 'TV', label: 'Freeview', signal: true },
    { id: '1', name: 'HDMI 1', label: 'PlayStation 5', signal: true },
    { id: '2', name: 'HDMI 2', label: 'Raspberry Pi', signal: true },
    { id: '3', name: 'HDMI 3', label: '', signal: false },
    { id: '4', name: 'AV', label: '', signal: false },
  ];
  const FREEVIEW = [
    [1, 'BBC One'], [2, 'BBC Two'], [3, 'ITV1'], [4, 'Channel 4'], [5, 'Channel 5'], [6, 'ITV2'], [9, 'BBC Four'],
    [10, 'ITV3'], [13, 'E4'], [14, 'Film4'], [18, 'More4'], [19, 'Dave'], [23, 'BBC Three'], [201, 'CBBC'], [202, 'CBeebies'], [231, 'BBC News'],
  ].map(([n, name]) => ({ number: n, name }));
  const DEMO_STREAMS = [{ id: 'mux-test', name: 'Test stream', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' }];

  const state = {
    online: false,          // the Pi bridge is connected
    tv: false,              // the bridge can reach the TV over MQTT
    demo: true,
    volume: 30, mute: false,
    sources: DEMO_SOURCES, source: '2',
    channels: FREEVIEW, streams: DEMO_STREAMS,
    apps: [],               // what the TV says is installed
  };

  const emit = (t, d) => (listeners[t] || []).forEach(f => { try { f(d, state); } catch (e) { console.error(e); } });
  const on = (t, f) => ((listeners[t] = listeners[t] || []).push(f), () => listeners[t] = listeners[t].filter(x => x !== f));

  function address() {
    try { const a = localStorage.getItem(KEY); if (a) return a; } catch (e) {}
    const h = location.hostname;
    if (location.protocol.startsWith('http') && h && !/(^|\.)pmcstudios\.uk$|github\.io$/.test(h)) return `ws://${h}:8765`;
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
    if (!url || window.__pmcStill) return goOffline();
    try { ws = new WebSocket(url); } catch (e) { return later(); }
    ws.onopen = () => {
      retry = 0; state.online = true; state.demo = false;
      send({ t: 'hello', app: 'pmc-tv' });
      pingT = setInterval(() => send({ t: 'ping' }), 15000);
      emit('status', state);
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } receive(m); };
    ws.onclose = () => { if (state.online) { state.online = false; state.tv = false; emit('status', state); } later(); };
    ws.onerror = () => {};
  }
  function later() { clearInterval(pingT); goOffline(); timer = setTimeout(connect, Math.min(30000, 1500 * 2 ** retry++)); }
  function goOffline() { state.demo = true; state.tv = false; emit('status', state); }
  const send = m => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; };

  function receive(m) {
    switch (m.t) {
      case 'state':
        Object.assign(state, pick(m, ['tv', 'volume', 'mute', 'source', 'power']));
        if (Array.isArray(m.sources) && m.sources.length) state.sources = m.sources;
        if (Array.isArray(m.channels) && m.channels.length) state.channels = m.channels;
        if (Array.isArray(m.streams)) state.streams = m.streams;
        if (Array.isArray(m.apps)) state.apps = m.apps;
        emit('status', state); emit('volume', state); emit('sources', state); break;
      case 'volume':    // the physical remote changed it, or the TV confirmed ours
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
      case 'error': console.warn('bridge:', m.msg); emit('error', m); break;
    }
  }
  const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

  // ---- commands (each one also updates the demo, so the screens respond without a Pi) ----
  let volT = null, volPending = null;
  function setVolume(v) {
    v = Math.max(0, Math.min(100, Math.round(v)));
    state.volume = v; if (state.mute && v > 0) state.mute = false;
    emit('volume', state);
    volPending = v;                                             // at most one command every 120 ms while the slider moves
    if (!volT) volT = setTimeout(function flush() { volT = null; if (volPending != null) { send({ t: 'volume', value: volPending }); volPending = null; } }, 120);
  }
  function toggleMute() { state.mute = !state.mute; emit('volume', state); send({ t: 'mute' }); }
  function setSource(id) {
    state.source = String(id); emit('source', state);
    const s = state.sources.find(x => String(x.id) === String(id));
    send({ t: 'source', id: String(id), name: s ? s.name : '' });
  }
  function channel(n) { state.source = '0'; emit('source', state); send({ t: 'channel', number: +n }); }
  function launch(a) { return send({ t: 'launch', id: a.id, names: a.vidaa || [a.name] }); }
  function key(k) { return send({ t: 'key', key: k }); }
  const standby = () => send({ t: 'power' });                 // KEY_POWER: Fast Boot standby
  const refresh = () => send({ t: 'refresh' });
  const ready = scene => send({ t: 'ready', scene });          // tells the watchdog PMC TV is in front

  addEventListener('online', () => connect(true));
  setTimeout(() => connect(true), 0);
  return {
    on, state, address, setAddress, connect, setVolume, toggleMute, setSource, channel, launch, key, standby, refresh, ready,
    get online() { return state.online; },
  };
})();
