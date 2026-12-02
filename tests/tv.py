"""Test harness: opens PMC TV in a real browser with a pretend TV bridge, so screens can be driven with D-pad keys and photographed.
   The page is loaded as tvos.pmcstudios.uk (mapped to a local server) so it runs in its browser-only demo mode, with the same code as on the TV."""
import json, subprocess, sys, time, threading, http.server, socketserver, functools, os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 4179

def serve():
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def send_head(self):
            import os
            path = self.translate_path(self.path)
            if not os.path.exists(path) and '.' not in os.path.basename(self.path.split('?')[0]): self.path = '/index.html'
            return super().send_head()
        def end_headers(self):
            self.send_header('Cache-Control', 'no-store'); super().end_headers()
    handler = functools.partial(Q, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def _ch(n, nm, t):
    now = time.time(); st = now - 900 * (n % 3 + 1); titles = [t, 'News at Ten', 'Match of the Day', 'The One Show', 'Gardeners World', 'Newsnight']
    ev, cur = [], st
    for i, ti in enumerate(titles):
        d = 1800 + 900 * ((n + i) % 3); ev.append({'title': ti, 'sub': 'Series 4. Episode %d' % (i + 1), 'start': int(cur), 'end': int(cur + d), 'image': ''}); cur += d
    return {'number': n, 'name': nm, 'now': ev[0], 'next': ev[1], 'later': ev}
CHANNELS = [_ch(n, nm, t) for n, nm, t in
            [(1, 'BBC One', 'The Apprentice'), (2, 'BBC Two', 'Mastermind'), (3, 'ITV1', 'Coronation Street'), (4, 'Channel 4', 'The Great British Bake Off'), (5, 'Channel 5', 'All Creatures Great and Small'), (6, 'ITV2', 'Love Island')]]
SOURCES = [{'id': '0', 'name': 'TV', 'label': '', 'signal': True}, {'id': '1', 'name': 'HDMI 1', 'label': 'PlayStation', 'signal': True},
           {'id': '2', 'name': 'HDMI 2', 'label': 'Fire Stick', 'signal': True}, {'id': '3', 'name': 'HDMI 3', 'label': '', 'signal': False}]
APPS = [{'name': n} for n in ['YouTube', 'Netflix', 'Prime Video', 'BBC iPlayer', 'ITVX', 'Disney+', 'Spotify']]

def picture_items():
    return [
        {'id': 91, 'name': 'Picture mode', 'value': '2', 'kind': 'choice', 'options': [{'v': v, 'n': n} for v, n in [('0', 'Standard'), ('1', 'Cinema Day'), ('2', 'Cinema Night'), ('3', 'Dynamic'), ('4', 'Sports'), ('5', 'Game')]]},
        {'id': 92, 'name': 'Backlight', 'value': '78', 'kind': 'range', 'min': 0, 'max': 100, 'step': 1, 'options': []},
        {'id': 93, 'name': 'Brightness', 'value': '50', 'kind': 'range', 'min': 0, 'max': 100, 'step': 1, 'options': []},
        {'id': 94, 'name': 'Contrast', 'value': '85', 'kind': 'range', 'min': 0, 'max': 100, 'step': 1, 'options': []},
        {'id': 95, 'name': 'Colour', 'value': '52', 'kind': 'range', 'min': 0, 'max': 100, 'step': 1, 'options': []},
        {'id': 96, 'name': 'Sharpness', 'value': '20', 'kind': 'range', 'min': 0, 'max': 100, 'step': 1, 'options': []},
        {'id': 97, 'name': 'Noise reduction', 'value': '0', 'kind': 'choice', 'options': [{'v': '0', 'n': 'Off'}, {'v': '1', 'n': 'Low'}, {'v': '2', 'n': 'High'}]},
        {'id': 98, 'name': 'Motion smoothing', 'value': '0', 'kind': 'switch', 'options': [{'v': '0', 'n': 'Off'}, {'v': '1', 'n': 'On'}]},
        {'id': 99, 'name': 'Colour temperature', 'value': '1', 'kind': 'choice', 'options': [{'v': '0', 'n': 'Cool'}, {'v': '1', 'n': 'Standard'}, {'v': '2', 'n': 'Warm'}]},
        {'id': 100, 'name': 'HDR mode', 'value': '1', 'kind': 'choice', 'options': [{'v': '0', 'n': 'Off'}, {'v': '1', 'n': 'Auto'}]},
    ]
def sound_items():
    return [
        {'id': 1, 'name': 'Sound mode', 'value': '0', 'kind': 'choice', 'options': [{'v': '0', 'n': 'Standard'}, {'v': '1', 'n': 'Theatre'}, {'v': '2', 'n': 'Music'}, {'v': '3', 'n': 'Speech'}]},
        {'id': 2, 'name': 'Bass', 'value': '50', 'kind': 'range', 'min': 0, 'max': 100, 'step': 1, 'options': []},
        {'id': 3, 'name': 'Treble', 'value': '50', 'kind': 'range', 'min': 0, 'max': 100, 'step': 1, 'options': []},
        {'id': 4, 'name': 'Balance', 'value': '0', 'kind': 'range', 'min': -10, 'max': 10, 'step': 1, 'options': []},
        {'id': 5, 'name': 'Dialogue boost', 'value': '0', 'kind': 'switch', 'options': [{'v': '0', 'n': 'Off'}, {'v': '1', 'n': 'On'}]},
    ]

# the pretend bridge: replaces WebSocket in the page. `mode` picks what the pretend TV shares.
FAKE_WS = r'''
(() => {
  const cfg = %s;
  window.__sent = [];
  class FakeWS {
    constructor(url) { this.readyState = 0; this.url = url; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); this._push(this._state()); }, 30); }
    _push(m) { setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(m) }), 10); }
    _menus() { const o = {}; for (const k of ['picture', 'sound']) { const l = cfg.menus[k]; o[k] = l === null ? { status: 'none', items: [] } : { status: 'ok', items: l }; } return o; }
    _state() { return { t: 'state', tv: cfg.tv, volume: 32, mute: false, source: '0', power: 'on', sources: cfg.sources, apps: cfg.apps, channels: cfg.channels, streams: [], link: { status: cfg.tv ? 'ok' : 'notv', why: '', fix: [] }, menus: this._menus() }; }
    send(raw) {
      const m = JSON.parse(raw); window.__sent.push(m);
      if (m.t === 'menu_get') { const l = cfg.menus[m.kind]; this._push({ t: 'menu', kind: m.kind, status: l === null ? 'none' : 'ok', items: l || [] }); }
      if (m.t === 'menu_set') { const l = cfg.menus[m.kind]; const it = l && l.find(x => String(x.id) === String(m.id)); if (it) it.value = String(m.value); }
      if (m.t === 'volume') { this._push({ t: 'volume', value: m.value, mute: false }); }
      if (m.t === 'hello' || m.t === 'refresh') this._push(this._state());
    }
    close() { this.readyState = 3; }
  }
  window.WebSocket = FakeWS;
  localStorage.setItem('pmc-bridge', 'ws://pretend:8765');
  const db = { profiles: [{ id: 'phoenix', name: 'Phoenix', colour: (cfg.prefs && cfg.prefs._colour) || '#337957', pin: '' }], last: 'phoenix', system: { setupDone: true, setupV: 2 }, prefs: cfg.prefs || {} };
  if (cfg.prefs && Object.keys(cfg.prefs).length) localStorage.setItem('pmc-s-dev', JSON.stringify(cfg.prefs));
  if (!localStorage.getItem('pmc-demo')) localStorage.setItem('pmc-demo', JSON.stringify(db));
})();
'''

def start(p, tv=True, picture=True, sound=True, prefs=None, size=(1920, 1080), people=None):
    b = p.chromium.launch(args=['--host-resolver-rules=MAP tvos.pmcstudios.uk 127.0.0.1:%d' % PORT, '--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    cfg = {'tv': tv, 'sources': SOURCES, 'apps': APPS, 'channels': CHANNELS, 'prefs': prefs or {}, 'menus': {'picture': picture_items() if picture else None, 'sound': sound_items() if sound else None}}
    ctx = b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1)
    ctx.add_init_script(FAKE_WS % json.dumps(cfg))
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('page: ' + str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' and 'favicon' not in m.text and '404' not in m.text else None)
    pg.errs = errs
    return b, pg

def open_at(pg, path='/'):
    pg.goto('http://tvos.pmcstudios.uk' + path + ('&' if '?' in path else '?') + 'still')
    pg.wait_for_function('window.__pmcReady === true', timeout=20000)
    pg.wait_for_timeout(700)

def key(pg, k, n=1, wait=140):
    for _ in range(n):
        pg.keyboard.press(k); pg.wait_for_timeout(wait)

def where(pg):
    return pg.evaluate("() => { const f = PMC.focus.cur; if (!f) return null; const r = f.getBoundingClientRect(); return { cls: f.className, key: f.dataset && f.dataset.key || null, text: (f.textContent || '').trim().slice(0, 40), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }")
