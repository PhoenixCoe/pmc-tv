/* PMC TV's link to the Raspberry Pi bridge (bridge.py, WebSocket on port 8765), which talks to the TV itself.
   Nothing here is invented: until the Pi and the TV answer, lists stay empty and the screens say so. */
(() => {
  'use strict';
  const KEY = 'pmc-bridge';
  const listeners = {}, waiting = {};
  let ws = null, retry = 0, timer = null, pingT = null, seq = 0, volT = null, volWant = null;

  const S = {
    online: false,            // the Pi's bridge answers
    tv: false,                // the Pi can talk to the TV
    link: { status: 'unknown', why: '' },
    volume: null, mute: false, source: null, power: 'on',
    sources: [], apps: [], channels: [], streams: [],
    version: '',
    menus: { picture: { status: 'wait', items: [] }, sound: { status: 'wait', items: [] } },   // the TV's own lists; status wait | ok | none
  };
  const B = PMC.bridge = { state: S };
  const emit = (t, d) => (listeners[t] || []).slice().forEach(f => { try { f(d, S); } catch (e) { console.error(e); } });
  B.on = (t, f) => { (listeners[t] = listeners[t] || []).push(f); return () => { listeners[t] = listeners[t].filter(x => x !== f); }; };

  B.address = () => {
    try { const a = localStorage.getItem(KEY); if (a) return a; } catch (e) {}
    return PMC.onPi ? 'ws://' + location.hostname + ':8765' : '';
  };
  B.setAddress = a => {
    a = (a || '').trim();
    if (a && !/^wss?:\/\//.test(a)) a = 'ws://' + a + (/:\d+$/.test(a) ? '' : ':8765');
    try { a ? localStorage.setItem(KEY, a) : localStorage.removeItem(KEY); } catch (e) {}
    B.connect(true);
  };

  function send(m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; }
  B.send = send;

  B.connect = fresh => {
    clearTimeout(timer); clearInterval(pingT);
    if (ws) { ws.onclose = null; try { ws.close(); } catch (e) {} ws = null; }
    if (fresh) retry = 0;
    const url = B.address();
    if (!url) return setOnline(false);
    try { ws = new WebSocket(url); } catch (e) { return later(); }
    ws.onopen = () => { retry = 0; setOnline(true); send({ t: 'hello', app: 'pmc-tv', front: !document.hidden }); pingT = setInterval(() => send({ t: 'ping' }), 15000); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } receive(m); };
    ws.onclose = () => { setOnline(false); later(); };
    ws.onerror = () => {};
  };
  function later() { clearInterval(pingT); timer = setTimeout(B.connect, Math.min(20000, 1500 * Math.pow(2, retry++))); }
  function setOnline(v) {
    const was = S.online; S.online = v;
    if (!v) { S.tv = false; S.link = { status: 'nobridge', why: 'PMC TV cannot reach the bridge on the Raspberry Pi.' }; }
    if (was !== v) emit('status', S);
  }

  // a request that waits for its answer (pages for the browser)
  B.request = (m, ms) => new Promise((res, rej) => {
    const id = 'r' + (++seq);
    if (!send(Object.assign({}, m, { id }))) return rej(new Error('offline'));
    const t = setTimeout(() => { delete waiting[id]; rej(new Error('timeout')); }, ms || 20000);
    waiting[id] = v => { clearTimeout(t); res(v); };
  });

  function receive(m) {
    if (m.id && waiting[m.id]) { const w = waiting[m.id]; delete waiting[m.id]; return w(m); }
    switch (m.t) {
      case 'state':
        ['tv', 'volume', 'mute', 'source', 'power', 'link', 'version'].forEach(k => { if (m[k] !== undefined) S[k] = m[k]; });
        if (m.menus) Object.keys(m.menus).forEach(k => { S.menus[k] = { status: m.menus[k].status, items: m.menus[k].items || [] }; });
        ['sources', 'channels', 'streams', 'apps'].forEach(k => { if (Array.isArray(m[k])) S[k] = m[k]; });
        emit('status', S); emit('volume', S); emit('sources', S); emit('apps', S); emit('channels', S); break;
      case 'volume':
        if (typeof m.value === 'number') S.volume = m.value;
        if (typeof m.mute === 'boolean') S.mute = m.mute;
        emit('volume', Object.assign({}, S, { fromTV: !!m.remote })); break;
      case 'menu': if (m.kind && S.menus[m.kind]) { S.menus[m.kind] = { status: m.status, items: m.items || [] }; emit('menu', m); } break;
      case 'sources': if (Array.isArray(m.list)) { S.sources = m.list; emit('sources', S); } break;
      case 'source': S.source = String(m.id); emit('source', S); emit('sources', S); break;
      case 'channels': if (Array.isArray(m.list)) { S.channels = m.list; emit('channels', S); } break;
      case 'apps': if (Array.isArray(m.list)) { S.apps = m.list; emit('apps', S); } break;
      case 'power': S.power = m.value; emit('power', S); break;
      case 'tv': S.tv = !!m.value; emit('status', S); break;
      case 'link': S.link = m; emit('link', S); emit('status', S); break;
      case 'pair': emit('pair', m); break;
      case 'type': PMC.emit('remote-type', m); break;
      case 'rkey': if (m.key) PMC.press(m.key, m.ch); break;
      case 'nav': PMC.emit('remote-nav', m); break;
      case 'launched': emit('launched', m); break;
      case 'error': console.warn('bridge:', m.msg); break;
    }
  }

  // ---- commands. Each says false when the TV can't be reached, so the screen can say so. ----------------------------
  B.setVolume = v => {
    if (!S.tv) return false;
    v = PMC.clamp(Math.round(v), 0, 100);
    S.volume = v; if (S.mute && v > 0) S.mute = false;
    emit('volume', S);
    volWant = v;
    if (!volT) volT = setTimeout(() => { volT = null; if (volWant != null) { send({ t: 'volume', value: volWant }); volWant = null; } }, 120);
    return true;
  };
  B.toggleMute = () => { if (!S.tv) return false; S.mute = !S.mute; emit('volume', S); return send({ t: 'mute' }); };
  B.setSource = s => { if (!S.tv) return false; S.source = String(s.id); emit('source', S); return send({ t: 'source', id: String(s.id), name: s.name || '' }); };
  B.channel = n => S.tv && send({ t: 'channel', number: +n });
  B.launch = (names, pick) => S.tv && send({ t: 'launch', names, pick: pick || 0 });
  B.key = k => S.tv && send({ t: 'key', key: k });
  B.standby = () => S.tv && send({ t: 'power' });
  B.leave = () => send({ t: 'leave' });
  B.ready = scene => send({ t: 'ready', scene });
  B.front = v => send({ t: 'front', value: !!v });
  B.refresh = () => send({ t: 'refresh' });
  B.check = () => send({ t: 'link_check' });
  B.pairStart = () => send({ t: 'pair_start' });
  B.pairPin = pin => send({ t: 'pair_pin', pin });
  B.browse = o => B.request(Object.assign({ t: 'browse' }, o), 25000);
  // the TV's picture and sound lists. Ask (the TV answers in a moment, or the status becomes 'none'); change one setting.
  B.menuGet = kind => { S.menus[kind] = { status: 'wait', items: [] }; return send({ t: 'menu_get', kind }); };
  B.menuSet = (kind, item, value) => {
    if (!S.tv) return false;
    const it = S.menus[kind].items.find(x => String(x.id) === String(item.id)); if (it) it.value = String(value);
    emit('menu', { kind });
    return send({ t: 'menu_set', kind, id: item.id, value: String(value) });
  };
  B.iconFor = names => { const l = (names || []).map(n => n.toLowerCase()); const x = S.apps.find(a => l.indexOf(String(a.name || '').toLowerCase()) >= 0); return x && x.icon || ''; };

  document.addEventListener('visibilitychange', () => B.front(!document.hidden));
  addEventListener('online', () => B.connect(true));
  setTimeout(() => B.connect(true), 0);
})();
