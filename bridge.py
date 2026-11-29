#!/usr/bin/env python3
"""PMC TV bridge: links PMC TV (running on the Hisense VIDAA TV) to the TV's own controls.

PMC TV  <-- WebSocket :8765 -->  bridge.py (Raspberry Pi)  <-- MQTT :36669 -->  VIDAA TV

What it does
- volume 0-100 and mute, both ways (the physical remote's changes are sent back to PMC TV)
- the TV's real input list (with CEC device names) and input switching
- Freeview channels: switches to the TV tuner and keys in the channel number
- opens VIDAA apps by name (using the TV's own app list)
- Rest: KEY_POWER, so the TV goes into Fast Boot standby
- watchdog: if Home or a shortcut button (Rakuten TV and the like) takes the TV away from PMC TV,
  PMC TV is opened again straight away. Apps opened from PMC TV, and inputs, are left alone.
- HLS streams for Live TV, read from ~/.pmc-tv/streams.m3u

Needs: python3-paho-mqtt and python3-websockets (sudo apt install python3-paho-mqtt python3-websockets)

    python3 bridge.py setup 192.168.1.50     first time: the TV's IP address
    python3 bridge.py                        run (pmc-tv-bridge.service does this at start-up)
    python3 bridge.py test                   connect, print what the TV sends for 20 seconds, then stop
"""
import asyncio, json, os, re, socket, ssl, sys, threading, time, warnings
from pathlib import Path

try:
    import paho.mqtt.client as mqtt
except ImportError:
    sys.exit('Missing paho-mqtt: sudo apt install python3-paho-mqtt')
try:
    import websockets
except ImportError:
    sys.exit('Missing websockets: sudo apt install python3-websockets')

HOME = Path.home() / '.pmc-tv'
CONF = HOME / 'bridge.json'
DEFAULTS = {
    'tv': '',                          # the TV's IP address
    'port': 36669,
    'username': 'hisenseservice',
    'password': 'multimqttservice',
    'client_id': 'PMCTV',              # used in the topic paths; some TVs only accept the ID of a phone paired with the VIDAA app
    'certfile': '',                    # newer TVs need the VIDAA app's client certificate and key (see the setup steps)
    'keyfile': '',
    'tv_mac': '',                      # optional: for Wake-on-LAN when the TV is fully off
    'ws_port': 8765,
    'app_name': 'PMC TV',              # what PMC TV is called in the TV's app list
    'watchdog': True,
    'allow_buttons': ['Netflix', 'YouTube', 'Prime Video', 'Amazon', 'Disney+', 'BBC iPlayer', 'Freeview Play'],
    'block': ['Rakuten TV', 'Rakuten', 'VIDAA Free', 'VIDAA Store', 'Gaming', 'Amazon Alexa'],
    'streams': str(HOME / 'streams.m3u'),
}


def load_conf():
    c = dict(DEFAULTS)
    if CONF.exists():
        try:
            c.update(json.loads(CONF.read_text()))
        except ValueError:
            print('bridge.json is not valid JSON, using defaults')
    return c


def save_conf(c):
    HOME.mkdir(exist_ok=True)
    CONF.write_text(json.dumps(c, indent=2))


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def read_streams(path):
    """A simple .m3u reader: #EXTINF lines give the name (and tvg-logo), the next line is the address."""
    p = Path(os.path.expanduser(path))
    if not p.exists():
        return []
    out, name, logo = [], None, ''
    for line in p.read_text(errors='ignore').splitlines():
        line = line.strip()
        if line.startswith('#EXTINF'):
            name = line.split(',', 1)[-1].strip() or 'Stream'
            m = re.search(r'tvg-logo="([^"]*)"', line)
            logo = m.group(1) if m else ''
        elif line and not line.startswith('#'):
            out.append({'id': 's%d' % len(out), 'name': name or line.rsplit('/', 1)[-1], 'url': line, 'logo': logo})
            name, logo = None, ''
    return out


class TV:
    """The TV's MQTT service. Topic paths follow the ones the VIDAA phone app uses."""

    def __init__(self, conf, on_event):
        self.c = conf
        self.on_event = on_event
        self.id = conf['client_id']
        self.connected = False
        self.sources, self.apps = [], []
        self.volume, self.mute, self.source = None, False, None
        self.power = 'on'
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                self.m = mqtt.Client(mqtt.CallbackAPIVersion.VERSION1, client_id=self.id)
        except AttributeError:                      # paho-mqtt 1.x
            self.m = mqtt.Client(client_id=self.id)
        self.m.username_pw_set(conf['username'], conf['password'])
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE             # the TV uses its own certificate authority
        if conf.get('certfile') and conf.get('keyfile'):
            ctx.load_cert_chain(os.path.expanduser(conf['certfile']), os.path.expanduser(conf['keyfile']))
        self.m.tls_set_context(ctx)
        self.m.reconnect_delay_set(1, 20)
        self.m.on_connect = self._connected
        self.m.on_disconnect = self._disconnected
        self.m.on_message = self._message

    def start(self):
        self.m.connect_async(self.c['tv'], int(self.c['port']), keepalive=30)
        self.m.loop_start()

    # topics
    def t(self, service, action):
        return f'/remoteapp/tv/{service}/{self.id}$normal/actions/{action}'

    def pub(self, service, action, payload=''):
        if not isinstance(payload, str):
            payload = json.dumps(payload)
        if not self.connected:
            return False
        self.m.publish(self.t(service, action), payload)
        return True

    def key(self, k):
        return self.pub('remote_service', 'sendkey', k)

    def set_volume(self, v):
        return self.pub('platform_service', 'changevolume', str(int(v)))

    def ask(self):
        self.pub('platform_service', 'getvolume')
        self.pub('ui_service', 'sourcelist')
        self.pub('ui_service', 'applist')
        self.pub('ui_service', 'gettvstate')

    def change_source(self, sid, name=''):
        s = next((x for x in self.sources if str(x.get('sourceid')) == str(sid)), None)
        payload = s or {'sourceid': str(sid), 'sourcename': name, 'displayname': name}
        return self.pub('ui_service', 'changesource', payload)

    def launch(self, names):
        """Find the app in the TV's own list (exact names differ between models), then open it."""
        want = [n.lower() for n in names]
        app = next((a for a in self.apps if str(a.get('name', '')).lower() in want), None)
        if not app:
            app = next((a for a in self.apps if any(w in str(a.get('name', '')).lower() for w in want)), None)
        if not app:
            n = names[0]
            app = {'name': n, 'urlType': 37, 'storeType': 0, 'url': re.sub(r'[^a-z0-9]', '', n.lower())}
        log('open app', app.get('name'))
        return self.pub('ui_service', 'launchapp', app)

    # MQTT callbacks (these run on paho's thread)
    def _connected(self, client, userdata, flags, rc, *a):
        if rc != 0:
            log('TV refused the connection, code', rc, '(a newer TV may need the VIDAA app certificate)')
            return
        self.connected = True
        log('connected to the TV')
        client.subscribe('/remoteapp/mobile/#')
        self.ask()
        self.on_event({'t': 'tv', 'value': True})

    def _disconnected(self, client, userdata, rc, *a):
        if self.connected:
            log('lost the TV')
        self.connected = False
        self.on_event({'t': 'tv', 'value': False})

    def _message(self, client, userdata, msg):
        topic = msg.topic
        try:
            data = json.loads(msg.payload.decode('utf-8', 'ignore') or 'null')
        except ValueError:
            data = msg.payload.decode('utf-8', 'ignore')
        if topic.endswith('/volumechange') or topic.endswith('/getvolume'):
            if isinstance(data, dict) and 'volume_value' in data:
                v = int(data['volume_value'])
                if data.get('volume_type') == 2:      # some models report mute this way
                    self.mute = True
                elif v != self.volume:
                    self.mute = False if v > 0 else self.mute
                self.volume = v
                self.on_event({'t': 'volume', 'value': v, 'mute': self.mute, 'remote': True})
        elif topic.endswith('/sourcelist'):
            if isinstance(data, list):
                self.sources = data
                self.on_event({'t': 'sources', 'list': [tidy_source(s) for s in data]})
        elif topic.endswith('/applist'):
            if isinstance(data, list):
                self.apps = data
                self.on_event({'t': 'apps', 'list': [{'name': a.get('name'), 'id': a.get('appId') or a.get('url')} for a in data]})
        elif topic.endswith('/ui_service/state') or topic.endswith('/gettvstate'):
            if isinstance(data, dict):
                self.on_event({'t': 'tvstate', 'data': data})
        elif 'sleep' in topic or topic.endswith('/tvsleep'):
            self.power = 'standby'
            self.on_event({'t': 'power', 'value': 'standby'})


def tidy_source(s):
    name = s.get('sourcename') or s.get('displayname') or 'Input'
    label = s.get('displayname') if s.get('displayname') and s.get('displayname') != name else ''
    return {'id': str(s.get('sourceid')), 'name': name, 'label': label or s.get('cec_name', '') or '',
            'signal': str(s.get('is_signal', '1')) not in ('0', 'false', 'False')}


class Bridge:
    def __init__(self, conf):
        self.c = conf
        self.clients = set()
        self.loop = None
        self.tv = TV(conf, self.from_tv)
        self.expect = None          # (app name, until): an app PMC TV just opened, so the watchdog leaves it alone
        self.front = True           # PMC TV is believed to be in front
        self.last_relaunch = 0
        self.streams = read_streams(conf['streams'])

    # TV -> PMC TV
    def from_tv(self, ev):
        if ev['t'] == 'tvstate':
            return self.watchdog(ev['data'])
        if ev['t'] == 'sources':
            pass
        self.broadcast(ev)

    def watchdog(self, st):
        kind = str(st.get('statetype', '')).lower()
        name = str(st.get('name') or st.get('appname') or '')
        if kind == 'sourceswitch':
            self.tv.source = str(st.get('sourceid'))
            self.broadcast({'t': 'source', 'id': self.tv.source})
            return
        if 'sleep' in kind:
            self.tv.power = 'standby'
            return self.broadcast({'t': 'power', 'value': 'standby'})
        if not self.c.get('watchdog'):
            return
        ours = self.c['app_name'].lower()
        if kind == 'app' and name.lower() == ours:
            self.front = True
            return
        if kind == 'remote_launcher' or kind in ('launcher', 'home'):
            log('VIDAA home came up')
            return self.relaunch()
        if kind == 'app':
            self.front = False
            exp = self.expect
            if exp and time.time() < exp[1] and any(w in name.lower() for w in exp[0]):
                return                                   # we opened it
            if any(b.lower() in name.lower() for b in self.c.get('block', [])):
                log('blocked', name)
                return self.relaunch()
            if any(a.lower() in name.lower() for a in self.c.get('allow_buttons', [])):
                return                                   # a shortcut button that's allowed
            log('unexpected app', name)
            return self.relaunch()

    def relaunch(self):
        if time.time() - self.last_relaunch < 1.5:
            return
        self.last_relaunch = time.time()
        self.front = True
        self.tv.launch([self.c['app_name']])

    def broadcast(self, msg):
        if not self.loop:
            return
        data = json.dumps(msg)
        for ws in list(self.clients):
            asyncio.run_coroutine_threadsafe(safe_send(ws, data), self.loop)

    def state(self):
        t = self.tv
        return {'t': 'state', 'tv': t.connected, 'volume': t.volume if t.volume is not None else 30, 'mute': t.mute,
                'source': t.source, 'power': t.power, 'sources': [tidy_source(s) for s in t.sources],
                'streams': self.streams, 'apps': [{'name': a.get('name')} for a in t.apps]}

    # PMC TV -> TV
    async def handle(self, ws, path=None):
        self.clients.add(ws)
        log('PMC TV connected', getattr(ws, 'remote_address', ''))
        try:
            await ws.send(json.dumps(self.state()))
            async for raw in ws:
                try:
                    m = json.loads(raw)
                except ValueError:
                    continue
                reply = await self.command(m)
                if reply:
                    await ws.send(json.dumps(reply))
        except websockets.ConnectionClosed:
            pass
        finally:
            self.clients.discard(ws)

    async def command(self, m):
        tv, t = self.tv, m.get('t')
        if t == 'ping':
            return {'t': 'pong'}
        if t == 'hello' or t == 'refresh':
            tv.ask()
            self.streams = read_streams(self.c['streams'])
            return self.state()
        if t == 'ready':
            self.front = True
            return None
        if t == 'volume':
            tv.volume = max(0, min(100, int(m.get('value', 0))))
            tv.mute = False if tv.volume > 0 else tv.mute
            tv.set_volume(tv.volume)
            return None
        if t == 'mute':
            tv.mute = not tv.mute
            tv.key('KEY_MUTE')
            return {'t': 'volume', 'value': tv.volume or 0, 'mute': tv.mute}
        if t == 'source':
            tv.change_source(m.get('id'), m.get('name', ''))
            tv.source = str(m.get('id'))
            self.expect = (['tv', 'hdmi', 'av'], time.time() + 6)
            return None
        if t == 'channel':
            await self.tune(int(m.get('number', 1)))
            return None
        if t == 'launch':
            names = m.get('names') or [m.get('id', '')]
            self.expect = ([n.lower() for n in names], time.time() + 15)
            self.front = False
            tv.launch(names)
            return None
        if t == 'key':
            k = str(m.get('key', ''))
            if re.fullmatch(r'KEY_[A-Z0-9_]+', k):
                tv.key(k)
            return None
        if t == 'power':
            log('standby')
            tv.key('KEY_POWER')
            tv.power = 'standby'
            return None
        if t == 'wake':
            wake_on_lan(self.c.get('tv_mac'))
            tv.key('KEY_POWER')
            return None
        return {'t': 'error', 'msg': 'unknown command %s' % t}

    async def tune(self, n):
        """Switch to the TV's own tuner, then key in the Freeview channel number."""
        tv = self.tv
        tuner = next((s for s in tv.sources if str(s.get('sourcename', '')).upper() in ('TV', 'DTV', 'ANTENNA')), None)
        if str(tv.source) != str(tuner.get('sourceid') if tuner else '0'):
            tv.change_source(tuner.get('sourceid') if tuner else '0', 'TV')
            self.expect = (['tv'], time.time() + 8)
            await asyncio.sleep(1.6)
        for d in str(n):
            tv.key('KEY_' + d)
            await asyncio.sleep(.18)
        await asyncio.sleep(.4)
        tv.key('KEY_OK')

    async def main(self):
        self.loop = asyncio.get_running_loop()
        self.tv.start()
        log('PMC TV bridge on port', self.c['ws_port'], 'for TV', self.c['tv'])
        async with websockets.serve(self.handle, '0.0.0.0', int(self.c['ws_port']), ping_interval=20):
            while True:
                await asyncio.sleep(30)
                if self.tv.connected:
                    self.tv.pub('ui_service', 'gettvstate')     # keeps the TV's state fresh for the watchdog


async def safe_send(ws, data):
    try:
        await ws.send(data)
    except Exception:
        pass


def wake_on_lan(mac):
    if not mac:
        return
    raw = bytes.fromhex(re.sub(r'[^0-9a-fA-F]', '', mac))
    if len(raw) != 6:
        return
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
    s.sendto(b'\xff' * 6 + raw * 16, ('255.255.255.255', 9))
    s.close()


def test(conf):
    seen = threading.Event()
    def ev(e):
        print(json.dumps(e)[:300])
        if e.get('t') == 'tv' and e.get('value'):
            seen.set()
    tv = TV(conf, ev)
    tv.start()
    if not seen.wait(10):
        print('Could not connect to the TV at %s:%s.' % (conf['tv'], conf['port']))
        print('Check the IP, that the TV is on, and whether it needs the VIDAA app certificate (certfile/keyfile).')
        return
    time.sleep(20)


if __name__ == '__main__':
    conf = load_conf()
    args = sys.argv[1:]
    if args and args[0] == 'setup':
        if len(args) < 2:
            sys.exit('Usage: python3 bridge.py setup <TV IP address> [client id]')
        conf['tv'] = args[1]
        if len(args) > 2:
            conf['client_id'] = args[2]
        save_conf(conf)
        print('Saved', CONF)
        sys.exit(0)
    if not conf['tv']:
        sys.exit('No TV address yet. Run: python3 bridge.py setup <TV IP address>')
    if args and args[0] == 'test':
        test(conf)
        sys.exit(0)
    try:
        asyncio.run(Bridge(conf).main())
    except KeyboardInterrupt:
        pass
