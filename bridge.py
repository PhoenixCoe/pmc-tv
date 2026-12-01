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
    python3 bridge.py set coe_server <url>   change a setting (coe_server, guide_nid, certfile, keyfile, client_id, app_name...)
"""
import asyncio, datetime, html, html.parser, json, os, re, socket, ssl, sys, threading, time, urllib.error, urllib.parse, urllib.request, warnings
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
    'autostart': True,                 # open PMC TV on the TV every time it switches on
    'leave_minutes': 10,               # how long Leave PMC TV lets the TV's own screens stay
    'allow_buttons': ['Netflix', 'YouTube', 'Prime Video', 'Amazon', 'Disney+', 'BBC iPlayer', 'Freeview Play'],
    'block': ['Rakuten TV', 'Rakuten', 'VIDAA Free', 'VIDAA Store', 'Gaming', 'Amazon Alexa'],
    'streams': str(HOME / 'streams.m3u'),
    'guide_nid': 64865,                # the TV guide region (see the setup steps)
    'coe_server': '',                  # your Coe server address, the same one Coe's site uses
    'coe_code': '',                    # only if your Coe server has an access code
    'pick_delay': 7,                   # seconds an app takes to reach its "Who's watching?" screen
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



# ---------------------------------------------------------------- Freeview channels and the TV guide
# Channel numbers are the Freeview ones. The guide comes from Freely's public TV guide (the same data as freeview.co.uk),
# matched by channel name. guide_nid picks the region (64865 is London; see the setup steps for yours).
CHANNELS = [
    (1, 'BBC One', ['bbc one']), (2, 'BBC Two', ['bbc two']), (3, 'ITV1', ['itv1', 'stv']), (4, 'Channel 4', ['channel 4']),
    (5, 'Channel 5', ['channel 5', '5']), (6, 'ITV2', ['itv2']), (7, 'BBC Three', ['bbc three']), (9, 'BBC Four', ['bbc four']),
    (10, 'ITV3', ['itv3']), (11, 'Sky Mix', ['sky mix']), (12, 'Quest', ['quest']), (13, 'E4', ['e4']), (14, 'Film4', ['film4']),
    (15, 'Channel 4 +1', ['channel 4+1', 'channel 4 +1']), (17, 'Really', ['really']), (18, 'More4', ['more4']),
    (19, 'U&Dave', ['u&dave', 'dave']), (20, 'Drama', ['u&drama', 'drama']), (23, 'Yesterday', ['u&yesterday', 'yesterday']),
    (26, 'ITV4', ['itv4']), (201, 'CBBC', ['cbbc']), (202, 'CBeebies', ['cbeebies']), (231, 'BBC News', ['bbc news']), (232, 'BBC Parliament', ['bbc parliament']),
]
UA = 'Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 PMC-TV'


def norm(s):
    return re.sub(r'\s+', ' ', str(s).lower().replace('hd', '').strip())


def http_get(url, limit=4_000_000, timeout=12, headers=None):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-GB,en;q=0.9', **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(limit), r.geturl(), r.headers.get_content_charset() or 'utf-8'


class Guide:
    def __init__(self, nid):
        self.nid = nid
        self.events = {}        # channel number -> [(start, end, title, sub, image)]
        self.got = 0

    def fetch(self):
        now = datetime.datetime.now(datetime.timezone.utc)
        days = [now.replace(hour=0, minute=0, second=0, microsecond=0)]
        if now.hour >= 20:
            days.append(days[0] + datetime.timedelta(days=1))
        found = {}
        for d in days:
            raw, _, _ = http_get(f'https://www.freely.co.uk/api/tv-guide?nid={self.nid}&start={int(d.timestamp())}', limit=12_000_000)
            for svc in json.loads(raw).get('data', {}).get('programs', []):
                num = self.match(svc.get('title', ''))
                if num is None:
                    continue
                for e in svc.get('events', []):
                    try:
                        st = datetime.datetime.strptime(e['start_time'], '%Y-%m-%dT%H:%M:%S%z')
                    except (KeyError, ValueError):
                        continue
                    found.setdefault(num, []).append((st.timestamp(), st.timestamp() + iso_dur(e.get('duration', 'PT0M')),
                                                      e.get('main_title', ''), e.get('secondary_title', ''), e.get('image_url', '')))
        for v in found.values():
            v.sort()
        if found:
            self.events, self.got = found, time.time()
        return bool(found)

    @staticmethod
    def match(title):
        t = norm(title)
        best = None
        regional = ('bbc one', 'bbc two', 'itv1', 'stv')   # these carry a region after the name: "BBC One London"
        for num, name, alias in CHANNELS:
            for a in alias:
                if t == a or (a in regional and t.startswith(a + ' ')):
                    if not best or len(a) > best[1]:
                        best = (num, len(a))
        return best[0] if best else None

    def now_next(self):
        now = time.time()
        out = []
        for num, name, _ in CHANNELS:
            ev = [e for e in self.events.get(num, []) if e[1] > now][:2]
            pack = lambda e: {'title': e[2], 'sub': e[3], 'start': int(e[0]), 'end': int(e[1]), 'image': e[4]} if e else None
            out.append({'number': num, 'name': name, 'now': pack(ev[0] if ev and ev[0][0] <= now else None),
                        'next': pack(ev[1] if len(ev) > 1 and ev[0][0] <= now else (ev[0] if ev else None))})
        return out


def iso_dur(s):
    m = re.fullmatch(r'P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?', s or '')
    return (int(m.group(1) or 0) * 3600 + int(m.group(2) or 0) * 60 + int(m.group(3) or 0)) if m else 0


# ---------------------------------------------------------------- the PMC TV browser
# Web pages can't be shown inside another page (most sites forbid it), so the Pi reads the page and sends PMC TV
# its words, headings, pictures and links, which PMC TV lays out in its own style. Search uses DuckDuckGo.
class Reader(html.parser.HTMLParser):
    SKIP = {'title', 'script', 'style', 'noscript', 'svg', 'nav', 'footer', 'header', 'aside', 'form', 'button', 'iframe', 'template', 'select'}
    BLOCK = {'p', 'div', 'section', 'article', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre', 'td', 'figcaption', 'dd', 'dt', 'br', 'tr'}

    def __init__(self, base):
        super().__init__(convert_charrefs=True)
        self.base, self.title, self.blocks, self.skip, self.cur, self.kind, self.link, self.in_title = base, '', [], 0, [], 'p', None, False

    def flush(self):
        parts = [p for p in self.cur if p[1].strip()]
        self.cur = []
        if not parts:
            return
        text = re.sub(r'\s+', ' ', ''.join(p[1] for p in parts)).strip()
        if len(text) < 2:
            return
        spans = []
        for href, t in parts:
            t = re.sub(r'\s+', ' ', t)
            if spans and spans[-1][0] == href:
                spans[-1][1] += t
            else:
                spans.append([href, t])
        self.blocks.append({'t': self.kind, 'spans': [{'x': t, 'href': h} if h else {'x': t} for h, t in spans if t]})

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'title':
            self.in_title = True
        if tag in self.SKIP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag in self.BLOCK:
            self.flush()
            self.kind = 'h' if tag in ('h1', 'h2') else 'h3' if tag in ('h3', 'h4') else 'li' if tag == 'li' else 'p'
        if tag == 'a' and a.get('href') and not a['href'].startswith(('javascript:', '#', 'mailto:', 'tel:')):
            self.link = urllib.parse.urljoin(self.base, a['href'])
        if tag == 'img':
            src = a.get('src') or a.get('data-src') or ''
            if src.startswith('data:') or not src:
                return
            w = a.get('width', '')
            if w.isdigit() and int(w) < 120:
                return
            self.flush()
            self.blocks.append({'t': 'img', 'src': urllib.parse.urljoin(self.base, src), 'alt': a.get('alt', '')[:140]})

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False
        if tag in self.SKIP:
            self.skip = max(0, self.skip - 1)
            return
        if tag == 'a':
            self.link = None
        if tag in self.BLOCK:
            self.flush()
            self.kind = 'p'

    def handle_data(self, d):
        if self.in_title:
            self.title += d
        if not self.skip:
            self.cur.append((self.link, d))


def browse(url=None, q=None):
    if q:
        raw, final, cs = http_get('https://html.duckduckgo.com/html/?' + urllib.parse.urlencode({'q': q, 'kl': 'uk-en'}))
        page = raw.decode(cs, 'ignore')
        results = []
        for m in re.finditer(r'<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>(.*?)</a>.*?(?:class="result__snippet"[^>]*>(.*?)</a>)?', page, re.S):
            href = html.unescape(m.group(1))
            if 'uddg=' in href:
                href = urllib.parse.unquote(re.search(r'uddg=([^&]+)', href).group(1))
            if 'duckduckgo.com/y.js' in href:
                continue                                   # adverts
            strip = lambda s: html.unescape(re.sub(r'<[^>]+>', '', s or '')).strip()
            results.append({'title': strip(m.group(2)), 'url': href, 'snippet': strip(m.group(3))[:220]})
        return {'kind': 'search', 'q': q, 'title': q, 'results': results[:12]}
    if not re.match(r'^https?://', url or ''):
        url = 'https://' + (url or '').lstrip('/')
    raw, final, cs = http_get(url)
    r = Reader(final)
    r.feed(raw.decode(cs, 'ignore'))
    r.flush()
    blocks, words = [], 0
    for b in r.blocks:                                     # drop the tiny menu scraps that survive
        if b['t'] == 'img' or len(''.join(s['x'] for s in b['spans'])) > 24 or any(s.get('href') for s in b['spans']):
            blocks.append(b)
        if len(blocks) > 400:
            break
    return {'kind': 'page', 'url': final, 'title': html.unescape(r.title.strip())[:140] or final, 'blocks': blocks}


# ---------------------------------------------------------------- Coe
def coe_stream(conf, messages, on_text):
    """Ask the Coe server, the same way coe.pmcstudios.uk does, and pass the words back as they arrive."""
    server = (conf.get('coe_server') or '').rstrip('/')
    if not server:
        raise RuntimeError('Coe needs its server address on the Pi (coe_server in bridge.json).')
    system = ('You are Coe, the assistant built into PMC TV. You are speaking on a television, so answer in one to three short, '
              'plain sentences with no lists, tables, code or links.')
    body = json.dumps({'model': 'swift', 'stream': True, 'stream_options': {'include_usage': True}, 'max_completion_tokens': 400,
                       'messages': [{'role': 'system', 'content': system}] + messages[-12:]}).encode()
    head = {'content-type': 'application/json', 'Origin': 'https://coe.pmcstudios.uk', 'User-Agent': UA}
    if conf.get('coe_code'):
        head['x-coe-code'] = conf['coe_code']
    req = urllib.request.Request(server + '/', data=body, headers=head, method='POST')
    try:
        res = urllib.request.urlopen(req, timeout=40)
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read()).get('error')
        except Exception:
            msg = None
        raise RuntimeError(msg if isinstance(msg, str) else 'Coe could not answer (%s).' % e.code)
    text = ''
    for line in res:
        line = line.decode('utf-8', 'ignore').strip()
        if not line.startswith('data:'):
            continue
        d = line[5:].strip()
        if d == '[DONE]':
            break
        try:
            j = json.loads(d)
        except ValueError:
            continue
        if j.get('error'):
            raise RuntimeError(j['error'].get('message', 'Coe stopped.') if isinstance(j['error'], dict) else str(j['error']))
        t = ((j.get('choices') or [{}])[0].get('delta') or {}).get('content')
        if t:
            text += t
            on_text(text)
    return text


def tv_mac(conf):
    """The TV's network (MAC) address. Newer VIDAA TVs build the pairing login from it.
    Taken from settings if saved, otherwise read from the Pi's network table after a ping."""
    if conf.get('tv_mac'):
        return conf['tv_mac']
    import subprocess
    subprocess.run(['ping', '-c', '2', '-W', '1', conf['tv']], capture_output=True)
    out = subprocess.run(['ip', 'neigh', 'show', conf['tv']], capture_output=True, text=True).stdout
    m = re.search(r'([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}', out)
    return m.group(0) if m else ''


def vidaa_client(conf, mac):
    from pyvidaa.client import VidaaTV
    from pyvidaa.protocol import auth_mode_kwargs
    return VidaaTV(host=conf['tv'], port=int(conf['port']), mac_address=mac, brand='his', **auth_mode_kwargs('auto'))


def vidaa_login(conf, refresh=False):
    """The login a paired TV expects, from the pairing saved by 'bridge.py pair' (the pyvidaa library).
    Newer VIDAA TVs only accept a client they have paired with a PIN, using a token that is renewed every few days.
    Returns None when this TV has not been paired, so the old fixed login is used instead."""
    try:
        from pyvidaa.config.storage import get_token
    except Exception:
        return None
    host, port = conf['tv'], int(conf['port'])
    tok = get_token(host=host, port=port)
    if tok and (refresh or tok.get('needs_refresh')) and tok.get('refresh_token'):
        try:                                         # renew the token: the library connects with the refresh token and saves a new one
            tv = vidaa_client(conf, conf.get('tv_mac') or tok.get('uuid') or tv_mac(conf))
            if tv.connect(timeout=10):
                tv.refresh_token()
                tv.disconnect()
        except Exception as e:
            log('Could not renew the TV pairing:', e)
        tok = get_token(host=host, port=port)
    if not tok or not tok.get('client_id'):
        return None
    if not tok.get('access_token'):                  # an older TV paired without a token: it trusts the client id itself
        return {'mqtt_id': tok['client_id'] + '_pmc', 'topic_id': tok['client_id'],
                'username': DEFAULTS['username'], 'password': DEFAULTS['password']}
    return {'mqtt_id': tok['client_id'], 'topic_id': tok['client_id'],
            'username': tok.get('mqtt_username') or DEFAULTS['username'], 'password': tok['access_token']}


class TV:
    """The TV's MQTT service. Topic paths follow the ones the VIDAA phone app uses."""

    def __init__(self, conf, on_event):
        self.c = conf
        self.on_event = on_event
        self.login = vidaa_login(conf)
        self.id = self.login['mqtt_id'] if self.login else conf['client_id']
        self.topic_id = self.login['topic_id'] if self.login else conf['client_id'] + '$normal'
        self.renewing = False
        self.connected = False
        self.sources, self.apps = [], []
        self.volume, self.mute, self.source = None, False, None
        self.power = 'on'
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                # paho-mqtt 2 (Raspberry Pi OS Trixie) needs the callback version; paho-mqtt 1 (Bookworm) doesn't have it
                self.m = mqtt.Client(mqtt.CallbackAPIVersion.VERSION1, client_id=self.id) if hasattr(mqtt, 'CallbackAPIVersion') else mqtt.Client(client_id=self.id)
        except AttributeError:                      # paho-mqtt 1.x
            self.m = mqtt.Client(client_id=self.id)
        if self.login:
            self.m.username_pw_set(self.login['username'], self.login['password'])
        else:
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
        return f'/remoteapp/tv/{service}/{self.topic_id}/actions/{action}'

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
            if self.login and rc in (4, 5) and not self.renewing:
                self.renewing = True                 # the pairing token has run out: renew it once, then try again with the new one
                def renew():
                    log('The TV pairing token has run out; renewing it')
                    client.disconnect()
                    new = vidaa_login(self.c, refresh=True)
                    if new:
                        self.login = new
                        client.username_pw_set(new['username'], new['password'])
                    client.reconnect()
                    time.sleep(30)
                    self.renewing = False
                threading.Thread(target=renew, daemon=True).start()
                return
            why = {4: 'it did not accept the login', 5: 'it did not accept the login'}.get(rc, 'code %s' % rc)
            if rc in (4, 5) and not self.login:
                why += '. This TV needs pairing: run  python3 ~/pmc-tv/bridge.py pair'
            elif rc in (4, 5):
                why += '. The pairing has expired: run  python3 ~/pmc-tv/bridge.py pair'
            log('The TV refused the connection:', why)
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
                self.on_event({'t': 'apps', 'list': [app_info(a) for a in data]})
        elif topic.endswith('/ui_service/state') or topic.endswith('/gettvstate'):
            if isinstance(data, dict):
                self.on_event({'t': 'tvstate', 'data': data})
        elif 'sleep' in topic or topic.endswith('/tvsleep'):
            self.power = 'standby'
            self.on_event({'t': 'power', 'value': 'standby'})


def app_info(a):
    return {'name': a.get('name'), 'id': a.get('appId') or a.get('url'), 'icon': a.get('appIcon') or a.get('icon') or a.get('iconUrl') or ''}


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
        self.paused = 0             # until this time the watchdog stands down (someone chose Leave PMC TV)
        self.ready = False          # the PMC TV page has loaded on the TV
        self.starts = 0
        self.streams = read_streams(conf['streams'])
        self.guide = Guide(conf.get('guide_nid', 64865))

    # TV -> PMC TV
    def from_tv(self, ev):
        if ev['t'] == 'tvstate':
            return self.watchdog(ev['data'])
        if ev['t'] == 'tv' and ev.get('value') and self.c.get('autostart', True):
            self.ready = False                           # the TV just came on (or the Pi just started): take it over
            self.starts = 0
            if self.loop:
                self.loop.call_soon_threadsafe(lambda: self.loop.create_task(self.take_over()))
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
        if not self.c.get('watchdog') or time.time() < self.paused:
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

    async def take_over(self):
        """The TV has just come on: open PMC TV as soon as the TV is ready, and keep trying until its page has loaded."""
        for wait in (5, 8, 12):
            await asyncio.sleep(wait)
            if self.ready or time.time() < self.paused or not self.tv.connected or not self.c.get('watchdog'):
                return
            log('opening PMC TV on the TV')
            self.last_relaunch = 0
            self.relaunch()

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
                'streams': self.streams, 'apps': [app_info(a) for a in t.apps], 'channels': self.guide.now_next()}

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
        if t == 'leave':                                    # Leave PMC TV: stand down for a while so VIDAA's home can stay
            self.paused = time.time() + int(self.c.get('leave_minutes', 10)) * 60
            self.front = False
            log('left PMC TV on purpose; watchdog paused')
            return None
        if t == 'hello' or t == 'refresh':
            tv.ask()
            self.streams = read_streams(self.c['streams'])
            return self.state()
        if t == 'ready':
            self.front = True
            self.ready = True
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
            pick = int(m.get('pick') or 0)
            if 0 < pick <= 6:                               # choose the app's own profile for you: move to it and press OK
                asyncio.get_running_loop().create_task(self.pick_profile(pick))
            return None
        if t == 'guide':
            return {'t': 'channels', 'list': self.guide.now_next()}
        if t == 'browse':
            rid = m.get('id')
            try:
                page = await asyncio.get_running_loop().run_in_executor(None, browse, m.get('url'), m.get('q'))
                return {'t': 'page', 'id': rid, **page}
            except Exception as e:
                log('browse failed', e)
                return {'t': 'page', 'id': rid, 'kind': 'error', 'url': m.get('url') or '', 'title': "This page didn't load"}
        if t == 'coe':
            rid, loop = m.get('id'), asyncio.get_running_loop()
            send = lambda x: self.broadcast({'t': 'coe', 'id': rid, 'text': x})
            try:
                text = await loop.run_in_executor(None, coe_stream, self.c, m.get('messages') or [], send)
                return {'t': 'coe', 'id': rid, 'text': text, 'done': True}
            except Exception as e:
                return {'t': 'coe', 'id': rid, 'error': str(e), 'done': True}
        if t == 'key':
            k = str(m.get('key', ''))
            if re.fullmatch(r'KEY_[A-Z0-9_]+', k):
                tv.key(k)
            return None
        if t == 'type':                                     # text typed on the phone remote: PMC TV puts it in whatever is open
            self.broadcast({'t': 'type', 'value': str(m.get('value', ''))[:200], 'submit': bool(m.get('submit'))})
            return None
        if t == 'nav':                                      # the remote's Home button: PMC TV's own home, never VIDAA's
            if m.get('to') in ('home', 'livetv', 'search', 'apps', 'coe', 'settings'):
                self.broadcast({'t': 'nav', 'to': m['to']})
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

    async def pick_profile(self, n):
        await asyncio.sleep(float(self.c.get('pick_delay', 7)))
        for _ in range(n - 1):
            self.tv.key('KEY_RIGHT')
            await asyncio.sleep(.35)
        self.tv.key('KEY_OK')

    async def guide_loop(self):
        while True:
            try:
                ok = await asyncio.get_running_loop().run_in_executor(None, self.guide.fetch)
                if ok:
                    log('TV guide updated')
            except Exception as e:
                log('TV guide failed:', e)
            for _ in range(30):                             # every minute: what's on now; every 30 minutes: a fresh guide
                self.broadcast({'t': 'channels', 'list': self.guide.now_next()})
                await asyncio.sleep(60 if self.guide.got else 20)
                if not self.guide.got:
                    break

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
        asyncio.get_running_loop().create_task(self.guide_loop())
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
    # a paired TV allows one connection per pairing, so pause the background bridge while testing
    os.system('systemctl --user stop pmc-tv-bridge.service >/dev/null 2>&1')
    try:
        _test(conf, seen, ev)
    finally:
        os.system('systemctl --user start pmc-tv-bridge.service >/dev/null 2>&1')


def _test(conf, seen, ev):
    tv = TV(conf, ev)
    tv.start()
    if not seen.wait(10):
        print()
        print('NOT CONNECTED to the TV at %s:%s.' % (conf['tv'], conf['port']))
        if not conf.get('certfile'):
            print('This TV needs a certificate. Run:  python3 ~/pmc-tv/bridge.py keys   then run the test again.')
        elif not vidaa_login(conf):
            print('This TV needs pairing. Run:  python3 ~/pmc-tv/bridge.py pair')
        else:
            print('Check the TV is switched on (not in standby) and the IP address is right.')
        return
    print()
    print('CONNECTED to the TV.')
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
    if args and args[0] == 'keys':                   # newer Hisense TVs only talk to apps that show the VIDAA remote's certificate
        import io, zipfile
        url = 'https://raw.githubusercontent.com/d3nd3/Hisense-mqtt-keyfiles/main/hi_keys.zip'
        try:
            data = urllib.request.urlopen(url, timeout=30).read()
            z = zipfile.ZipFile(io.BytesIO(data))
        except Exception as e:
            sys.exit('Could not download the TV certificate (%s). Check the Pi is online and try again.' % e)
        kd = HOME / 'keys'
        kd.mkdir(parents=True, exist_ok=True)
        for n in ('rcm_certchain_pem.cer', 'rcm_pem_privkey.pkcs8'):
            (kd / n).write_bytes(z.read(n))
        conf['certfile'] = str(kd / 'rcm_certchain_pem.cer')
        conf['keyfile'] = str(kd / 'rcm_pem_privkey.pkcs8')
        save_conf(conf)
        print('TV certificate saved. Now run:  python3 ~/pmc-tv/bridge.py test')
        sys.exit(0)
    if args and args[0] == 'pair':                   # newer TVs: show a PIN on the TV and pair with it, like the VIDAA phone app
        if not conf['tv']:
            sys.exit('No TV address yet. Run: python3 ~/pmc-tv/bridge.py setup <TV IP address>')
        try:
            import pyvidaa  # noqa: F401
        except Exception:
            sys.exit('The pairing library is missing. Run:  bash ~/pmc-tv/pmc-tv-update.sh  then try again.')
        if not conf.get('certfile'):
            sys.exit('Get the TV certificate first:  python3 ~/pmc-tv/bridge.py keys')
        cd = Path.home() / '.config' / 'pyvidaa' / 'certs'     # where the pairing library looks for the certificate
        cd.mkdir(parents=True, exist_ok=True)
        (cd / 'vidaa_client.pem').write_bytes(Path(conf['certfile']).read_bytes())
        (cd / 'vidaa_client.key').write_bytes(Path(conf['keyfile']).read_bytes())
        os.system('systemctl --user stop pmc-tv-bridge.service >/dev/null 2>&1')   # one connection at a time while pairing
        mac = tv_mac(conf)
        if not mac:
            os.system('systemctl --user start pmc-tv-bridge.service >/dev/null 2>&1')
            sys.exit('Could not find the TV on the network. Check it is switched on and the address %s is right.' % conf['tv'])
        print('Connecting to the TV at %s (%s) ...' % (conf['tv'], mac))
        tv = None
        for m in (mac.upper(), mac.lower()):         # the login is built from the MAC, and VIDAA is fussy about its letter case
            t = vidaa_client(conf, m)
            if t.connect(timeout=15):
                tv, mac = t, m
                break
            t.disconnect()
        if not tv:
            os.system('systemctl --user start pmc-tv-bridge.service >/dev/null 2>&1')
            sys.exit('The TV did not accept the connection. Check the TV is on (not standby), and that the date and time\n'
                     'are right on both the TV (Settings > System > Time) and the Pi, then try again.')
        conf['tv_mac'] = mac
        save_conf(conf)
        tv.start_pairing()
        print()
        print('A 4-digit PIN should now be on the TV screen.')
        pin = input('Type the PIN here and press Enter: ').strip()
        if not tv.authenticate(pin):
            tv.disconnect()
            sys.exit('That PIN did not work. Run the pair command again to get a new PIN.')
        tv.disconnect()
        print('Paired with the TV.')
        os.system('systemctl --user restart pmc-tv-bridge.service >/dev/null 2>&1')
        print('Now run:  python3 ~/pmc-tv/bridge.py test')
        sys.exit(0)
    if args and args[0] == 'set':                    # e.g. python3 bridge.py set coe_server https://...
        if len(args) != 3 or args[1] not in DEFAULTS:
            sys.exit('Usage: python3 bridge.py set <%s> <value>' % '|'.join(k for k in DEFAULTS))
        v = args[2]
        conf[args[1]] = int(v) if isinstance(DEFAULTS[args[1]], int) and v.isdigit() else (v.lower() in ('1', 'yes', 'true', 'on') if isinstance(DEFAULTS[args[1]], bool) else v)
        save_conf(conf)
        print('Saved', args[1])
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
