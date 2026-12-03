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

    python3 bridge.py doctor                 why will the TV not link? checks each step, finds the TV, says what to do
    python3 bridge.py pair                   link the TV with the 4-digit code from here (Settings > TV link does the same)
    python3 bridge.py setup 192.168.1.50     only if the TV cannot be found by itself: its IP address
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
    'clock_shift': 0,                  # seconds to add to the Pi's clock when logging in (the TV's clock may differ); found by the checker
    'auth_method': '',                 # modern, middle, legacy or static (older sets): which kind of login this TV accepts; found by the checker
    'client_uuid': '',                 # the name this Pi logs in as; made from the Pi's network address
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
                        'next': pack(ev[1] if len(ev) > 1 and ev[0][0] <= now else (ev[0] if ev else None)),
                        'later': [pack(e) for e in self.events.get(num, []) if e[1] > now and e[0] < now + 4 * 3600][:12]})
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


class _Shifted:
    """Stands in for the time module inside the login maker, so the login can carry the TV's idea of the time."""

    def __init__(self, shift):
        self.shift = shift

    def time(self):
        return time.time() + self.shift

    def __getattr__(self, n):
        return getattr(time, n)


def own_mac():
    """This Pi's own network address. The login is built from a steady name, and this is one."""
    try:
        for d in sorted(Path('/sys/class/net').iterdir()):
            if d.name == 'lo':
                continue
            a = (d / 'address').read_text().strip().lower()
            if re.fullmatch(r'([0-9a-f]{2}:){5}[0-9a-f]{2}', a) and a != '00:00:00:00:00:00':
                return a
    except Exception:
        pass
    return 'b8:27:eb:5a:17:c3'


def client_uuid(conf):
    return conf.get('client_uuid') or own_mac()


def tv_mac(conf):
    """The TV's own network address, for waking it. Taken from settings if saved, otherwise from the Pi's network table."""
    if conf.get('tv_mac'):
        return conf['tv_mac']
    if not conf.get('tv'):
        return ''
    import subprocess
    try:
        subprocess.run(['ping', '-c', '1', '-W', '1', conf['tv']], capture_output=True, timeout=4)
        out = subprocess.run(['ip', 'neigh', 'show', conf['tv']], capture_output=True, text=True, timeout=4).stdout
    except Exception:
        return ''
    m = re.search(r'([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}', out)
    return m.group(0).lower() if m else ''


def port_open(host, port, t=3.0):
    try:
        with socket.create_connection((host, int(port)), timeout=t):
            return True
    except OSError:
        return False


def find_tv(port=36669):
    """Looks for the TV on the Pi's own network: the TV is the machine with its remote-control port open."""
    import ipaddress, subprocess
    from concurrent.futures import ThreadPoolExecutor
    try:
        out = subprocess.run(['ip', '-4', '-o', 'addr', 'show', 'scope', 'global'], capture_output=True, text=True, timeout=4).stdout
    except Exception:
        return []
    found = []
    for m in re.finditer(r'inet (\d+\.\d+\.\d+\.\d+)/(\d+)', out):
        me = ipaddress.ip_interface('%s/%s' % (m.group(1), max(int(m.group(2)), 24)))
        hosts = [str(h) for h in me.network.hosts() if str(h) != m.group(1)]
        with ThreadPoolExecutor(64) as ex:
            found += [h for h, ok in zip(hosts, ex.map(lambda h: port_open(h, port, .4), hosts)) if ok]
    return found


def cert_files(conf):
    """The VIDAA remote's certificate and key, from settings or from where the pairing library keeps them."""
    for cf, kf in ((os.path.expanduser(conf.get('certfile') or ''), os.path.expanduser(conf.get('keyfile') or '')),
                   (str(Path.home() / '.config/pyvidaa/certs/vidaa_client.pem'), str(Path.home() / '.config/pyvidaa/certs/vidaa_client.key'))):
        if cf and kf and os.path.isfile(cf) and os.path.isfile(kf):
            return cf, kf
    return None, None


def ensure_certs(conf):
    """The pairing library looks for the certificate in its own folder: put a copy there."""
    cf, kf = cert_files(conf)
    if not cf:
        return False
    cd = Path.home() / '.config' / 'pyvidaa' / 'certs'
    cd.mkdir(parents=True, exist_ok=True)
    for src, name in ((cf, 'vidaa_client.pem'), (kf, 'vidaa_client.key')):
        dst = cd / name
        if not dst.exists() or dst.read_bytes() != Path(src).read_bytes():
            dst.write_bytes(Path(src).read_bytes())
    return True


def new_mqtt(client_id):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            return mqtt.Client(mqtt.CallbackAPIVersion.VERSION1, client_id=client_id) if hasattr(mqtt, 'CallbackAPIVersion') else mqtt.Client(client_id=client_id)
    except AttributeError:
        return mqtt.Client(client_id=client_id)


def mqtt_probe(conf, shift, method, timeout=4.0):
    """One login attempt, then straight off again. Says the TV's answer: 0 let us in, 4 or 5 refused the login,
    None no answer, or a short sentence when the connection itself failed."""
    from pyvidaa.credentials import generate_credentials
    from pyvidaa.protocol import AuthMethod
    cr = generate_credentials(client_uuid(conf), brand='his', timestamp=int(time.time() + shift), auth_method=AuthMethod(method))
    got, out = threading.Event(), {}
    c = new_mqtt(cr.client_id)
    c.username_pw_set(cr.username, cr.password)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    cf, kf = cert_files(conf)
    try:
        if cf:
            ctx.load_cert_chain(cf, kf)
        c.tls_set_context(ctx)

        def on_connect(cl, ud, fl, rc, *a):
            out['rc'] = rc if isinstance(rc, int) else getattr(rc, 'value', 0)
            got.set()
        c.on_connect = on_connect
        c.connect(conf['tv'], int(conf['port']), keepalive=10)
    except ssl.SSLError as e:
        return 'tls: %s' % str(e)[:100]
    except OSError as e:
        return 'net: %s' % str(e)[:100]
    c.loop_start()
    got.wait(timeout)
    try:
        c.disconnect()
        c.loop_stop()
    except Exception:
        pass
    return out.get('rc')


def tv_clock_shift(host):
    """What the TV's own clock says, read from the 'Date' line of its web server. Seconds ahead (+) or behind (-) of the Pi, or None."""
    from email.utils import parsedate_to_datetime
    for port in (38400, 18400):
        try:
            r = urllib.request.urlopen('http://%s:%s/MediaServer/rendererdevicedesc.xml' % (host, port), timeout=1.5)
            d = r.headers.get('Date')
            if d:
                return int(parsedate_to_datetime(d).timestamp() - time.time())
        except urllib.error.HTTPError as e:
            d = e.headers.get('Date') if e.headers else None
            if d:
                return int(parsedate_to_datetime(d).timestamp() - time.time())
        except Exception:
            pass
    return None


_scan_t = 0
SHIFTS = [0, 60, -60, 300, -300] + [k * h for h in (900, 1800, 3600, 7200, 10800, 14400, 18000, 21600, 25200, 28800, 32400, 36000, 39600, 43200, 46800, 50400) for k in (1, -1)]


def diagnose(conf, say=None, deep=True):
    """Works out why the TV will not link, in plain words. Returns {status, why, fix, steps, shift, method};
    status is one of: ok (a login the TV accepts was found), notv, tvoff, cert, tls, auth.
    A login that works is saved in settings so the bridge uses it from now on."""
    say = say or (lambda *a: None)
    steps = []

    def step(name, ok, detail=''):
        steps.append({'name': name, 'ok': ok, 'detail': detail})
        say(('  OK   ' if ok else '  FAIL ') + name + (' - ' + detail if detail else ''))
        return ok

    def out(status, why, fix, shift=None, method=None):
        return {'status': status, 'why': why, 'fix': fix, 'steps': steps, 'shift': shift, 'method': method}

    global _scan_t
    port = int(conf['port'])
    if not conf.get('tv') or not port_open(conf['tv'], port, 2.5):
        hits = []
        if deep or not conf.get('tv') or time.time() - _scan_t > 600:     # looking through the whole network is slow: not every few seconds
            say('Looking for the TV on your network ...')
            _scan_t = time.time()
            hits = find_tv(port)
        if len(hits) >= 1:
            conf['tv'] = hits[0]
            save_conf(conf)
            step('Found the TV', True, '%s%s' % (hits[0], ' (more than one found, using the first)' if len(hits) > 1 else ''))
    if not conf.get('tv'):
        step('The TV is on the network', False, 'nothing answered on port %s' % port)
        return out('notv', 'PMC TV could not find the TV on your network.',
                   ['Switch the TV fully on (not standby)', 'Check the TV and the Pi are on the same Wi-Fi or router', 'On the Pi: python3 ~/pmc-tv/bridge.py setup <the TV\'s IP address>'])
    step('The TV answers on the network', port_open(conf['tv'], port, 3), '%s port %s' % (conf['tv'], port))
    if not steps[-1]['ok']:
        return out('tvoff', 'The TV is not answering. It is probably off or in standby.',
                   ['Switch the TV fully on with its own remote', 'Wait for its home screen, then try again', 'If it still fails, check its IP address in the TV\'s network settings'])

    cf, kf = cert_files(conf)
    if not step('The VIDAA certificate is on the Pi', bool(cf), '' if cf else 'missing'):
        return out('cert', 'The Pi has no certificate for the TV yet.', ['On the Pi: python3 ~/pmc-tv/bridge.py keys', 'Then check the link again'])

    first = mqtt_probe(conf, 0, 'modern', 4)
    if isinstance(first, str):
        step('Secure connection to the TV', False, first)
        return out('tls', 'The TV closed the secure connection. The certificate is probably wrong or out of date.',
                   ['On the Pi: python3 ~/pmc-tv/bridge.py keys', 'Switch the TV off and on, then check again'])
    step('Secure connection to the TV', True)
    if first is None:
        step('The TV answers the login', False, 'no reply')

    order = [(conf.get('clock_shift') or 0, conf.get('auth_method') or 'modern')] if conf.get('auth_method') else []
    order += [(0, 'modern'), (0, 'middle'), (0, 'legacy'), (0, 'static')]
    seen_shift = tv_clock_shift(conf['tv'])
    if seen_shift is not None:
        step('The TV\'s clock', True, 'differs from the Pi by %d seconds' % seen_shift if abs(seen_shift) > 5 else 'agrees with the Pi')
        if abs(seen_shift) > 5:
            order += [(seen_shift, m) for m in ('modern', 'middle', 'legacy')]
    done = set()
    tried = 0
    rcs = []

    def attempt(shift, method):
        nonlocal tried
        if (shift, method) in done:
            return None
        done.add((shift, method))
        tried += 1
        rc = mqtt_probe(conf, shift, method, 3)
        rcs.append(rc)
        return rc

    def win(shift, method):
        conf['clock_shift'], conf['auth_method'], conf['client_uuid'] = shift, method, client_uuid(conf)
        save_conf(conf)
        step('A login the TV accepts', True, '%s login%s' % (method, ', clock %+d s' % shift if shift else ''))
        return out('ok', 'The TV accepts the login.', [], shift, method)

    for shift, method in order:
        if attempt(shift, method) == 0:
            return win(shift, method)
    if deep:
        for method in ('modern', 'middle', 'legacy', 'static'):
            for shift in SHIFTS:
                if attempt(shift, method) == 0:
                    return win(shift, method)
                if len(rcs) >= 6 and all(r is None for r in rcs[-6:]):
                    break
    refused = [r for r in rcs if r in (4, 5)]
    step('A login the TV accepts', False, '%d tries, %s' % (tried, 'the TV refused every one (code %s)' % refused[0] if refused else 'no answer'))
    if refused:
        return out('auth', 'The TV refused every login the Pi could make. Newer VIDAA TVs only accept a Pi that has been paired with the PIN shown on the TV. Otherwise the TV\'s clock or date is wrong.',
                   ['Pair the Pi with the TV: on the Pi run  python3 ~/pmc-tv/bridge.py pair  and type the 4-digit PIN the TV shows', 'On the TV: Settings > System > Time, set the date and time to automatic (or correct)', 'Switch the TV off and on again', 'On the Pi: run  timedatectl  and check the time is right', 'Then link the TV again'])
    return out('tvoff', 'The TV did not answer the login. It may be asleep.', ['Switch the TV fully on with its own remote', 'Then link the TV again'])


def vidaa_client(conf, shift=None, method=None):
    """The pairing library's TV client, set up the way diagnose() found works: no waiting on the TV's slow web
    descriptor, a fixed login kind, and the clock shift."""
    import pyvidaa.credentials as cr
    from pyvidaa.client import VidaaTV
    from pyvidaa.protocol import AuthMethod
    ensure_certs(conf)
    cr.time = _Shifted(conf.get('clock_shift', 0) if shift is None else shift)
    return VidaaTV(host=conf['tv'], port=int(conf['port']), mac_address=client_uuid(conf), brand='his', use_dynamic_auth=True,
                   auth_method=AuthMethod(method or conf.get('auth_method') or 'modern'), auto_detect_protocol=False)


def pair_client(conf, say=None):
    """A connected client to start PIN pairing with. Tries the kind of login the TV last used, then the others, because an
    older or newer VIDAA set may only talk to one of them. Returns the client, or None when the TV took none of them."""
    first = conf.get('auth_method') or 'modern'
    for m in [first] + [x for x in ('modern', 'middle', 'legacy', 'static') if x != first]:
        try:
            t = vidaa_client(conf, method=m)
            if t.connect(timeout=10, try_fallback=False):
                if m != conf.get('auth_method'):
                    conf['auth_method'] = m
                    save_conf(conf)
                return t
        except Exception as e:
            if say:
                say('pairing with the %s login did not work:' % m, e)
    return None


def vidaa_login(conf, refresh=False):
    """The login a paired TV expects, from the pairing saved by 'bridge.py pair' (the pyvidaa library).
    Newer VIDAA TVs only accept a client they have paired with a PIN, using a token that is renewed every few days.
    Returns None when this TV has not been paired, so the old fixed login is used instead."""
    try:
        from pyvidaa.config.storage import get_token
    except Exception:
        return None
    host, port = conf['tv'], int(conf['port'])
    if not host:
        return None
    tok = get_token(host=host, port=port)
    if tok and (refresh or tok.get('needs_refresh')) and tok.get('refresh_token'):
        try:                                         # renew the token: the library connects with the refresh token and saves a new one
            tv = vidaa_client(conf)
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



# ---- the TV's own picture and sound lists --------------------------------------------------------------------------------
# VIDAA TVs answer {"action":"get_menu_info"} on .../actions/picturesetting and .../actions/soundsetting with the list of settings they have,
# and take {"action":"notify_value_changed","menu_id":N,"menu_value":"..."} to change one. Nothing is invented here: what the TV sends is what PMC TV shows.
MENU_KINDS = {'picture': 'picturesetting', 'sound': 'soundsetting'}


def menu_items_in(data):
    """Every settings entry in a reply, wherever the TV nests it: any object with a menu_id."""
    found, seen = [], set()

    def walk(x):
        if isinstance(x, list):
            for i in x:
                walk(i)
        elif isinstance(x, dict):
            if 'menu_id' in x and str(x['menu_id']) not in seen:
                seen.add(str(x['menu_id']))
                found.append(x)
            for v in x.values():
                if isinstance(v, (list, dict)):
                    walk(v)
    walk(data)
    return found


def _num(v):
    try:
        f = float(v)
        return int(f) if f == int(f) else f
    except (TypeError, ValueError):
        return None


def tidy_menu_item(i):
    """One setting as PMC TV shows it: a slider, a choice or an on/off switch, depending on what the TV says it can take."""
    g = lambda *ks: next((i[k] for k in ks if i.get(k) not in (None, '')), None)
    name = str(g('name', 'menu_name', 'title', 'menu_title') or ('Setting %s' % i.get('menu_id')))
    value = g('value', 'menu_value', 'current', 'current_value')
    raw = g('options', 'menu_options', 'values', 'menu_values', 'value_list', 'list') or []
    opts = []
    if isinstance(raw, list):
        for o in raw:
            if isinstance(o, dict):
                v = o.get('value', o.get('menu_value', o.get('id', o.get('name'))))
                opts.append({'v': str(v), 'n': str(o.get('name', o.get('title', v)))})
            else:
                opts.append({'v': str(o), 'n': str(o)})
    lo, hi, step = _num(g('min', 'menu_min', 'minimum')), _num(g('max', 'menu_max', 'maximum')), _num(g('step', 'menu_step', 'interval'))
    out = {'id': i['menu_id'], 'name': name, 'value': None if value is None else str(value), 'kind': 'info', 'options': opts}
    if opts:
        names = [o['n'].strip().lower() for o in opts]
        out['kind'] = 'switch' if len(opts) == 2 and set(names) <= {'on', 'off', 'yes', 'no', 'enable', 'disable', 'enabled', 'disabled', '1', '0'} else 'choice'
    elif lo is not None and hi is not None and hi > lo:
        out.update(kind='range', min=lo, max=hi, step=step or 1)
    elif value is not None:
        out['kind'] = 'info'
    return out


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
        self.dead = False                           # stopped on purpose: its callbacks say nothing any more
        self.rc = None                              # the TV's last refusal, if it refused
        self.sources, self.apps = [], []
        self.volume, self.mute, self.source = None, False, None
        self.power = 'on'
        self.menus = {'picture': None, 'sound': None}     # what the TV said it has; None until it answers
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
        cf, kf = cert_files(conf)
        if cf:
            try:
                ctx.load_cert_chain(cf, kf)
            except Exception as e:
                log('The TV certificate could not be read:', e)
        self.m.tls_set_context(ctx)
        self.m.reconnect_delay_set(1, 20)
        self.m.on_connect = self._connected
        self.m.on_disconnect = self._disconnected
        self.m.on_message = self._message

    def start(self):
        if not self.c.get('tv'):
            return
        self.m.connect_async(self.c['tv'], int(self.c['port']), keepalive=30)
        self.m.loop_start()

    def stop(self):
        self.dead = True
        self.connected = False
        try:
            self.m.disconnect()
            self.m.loop_stop()
        except Exception:
            pass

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

    def menu_get(self, kind):
        return self.pub('platform_service', MENU_KINDS[kind], {'action': 'get_menu_info'})

    def menu_set(self, kind, menu_id, value):
        return self.pub('platform_service', MENU_KINDS[kind], {'action': 'notify_value_changed', 'menu_id': menu_id, 'menu_value': str(value)})

    def menu_msg(self, kind):
        items = self.menus.get(kind)
        return {'t': 'menu', 'kind': kind, 'status': 'ok' if items else ('wait' if items is None else 'none'), 'items': list(items.values()) if items else []}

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
            log('The TV refused the connection:', why)
            self.rc = rc
            try:
                client.disconnect()                  # stop retrying: the bridge decides what to do next
            except Exception:
                pass
            if not self.dead:
                self.on_event({'t': 'tvfail', 'rc': rc, 'paired': bool(self.login)})
            return
        if self.dead:
            return
        self.connected = True
        self.rc = None
        log('connected to the TV')
        client.subscribe('/remoteapp/mobile/#')
        self.ask()
        self.on_event({'t': 'tv', 'value': True})

    def _disconnected(self, client, userdata, rc, *a):
        if self.dead:
            return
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
        elif topic.endswith('/data/picturesetting') or topic.endswith('/data/soundsetting'):
            kind = 'picture' if topic.endswith('picturesetting') else 'sound'
            got = [tidy_menu_item(i) for i in menu_items_in(data)]
            if got:
                have = self.menus.get(kind) or {}
                for it in got:                                   # a reply can be the whole list or just the one that changed
                    have[str(it['id'])] = it
                self.menus[kind] = have
                self.on_event(self.menu_msg(kind))
        elif 'sleep' in topic or topic.endswith('/tvsleep'):
            self.power = 'standby'
            self.on_event({'t': 'power', 'value': 'standby'})


REMOTE_KEYS = {'up': 'KEY_UP', 'down': 'KEY_DOWN', 'left': 'KEY_LEFT', 'right': 'KEY_RIGHT', 'ok': 'KEY_OK', 'back': 'KEY_BACK',
               'home': 'KEY_HOME', 'options': 'KEY_MENU', 'quick': 'KEY_MENU', 'play': 'KEY_PLAY', 'pause': 'KEY_PAUSE', 'stop': 'KEY_STOP',
               'ff': 'KEY_FF', 'rw': 'KEY_RW', 'next': 'KEY_NEXT', 'prev': 'KEY_PREV'}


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
        self.roles = {}             # connection -> 'os' (the PMC TV page on the TV) or 'remote' (the phone)
        self.shown = {}             # connection -> is its page on screen
        self.osapps = []            # the apps PMC TV is showing this person, so the phone remote can show and open the same ones
        self.link = {'status': 'wait', 'why': '', 'fix': []}
        self.pairing = None         # the pairing session while the TV is showing a code
        self.pairing_t0 = 0
        self.checking = False

    # the state of the link to the TV, in words the screen can show
    def set_link(self, status, why='', fix=None):
        new = {'status': status, 'why': why, 'fix': fix or []}
        if new != self.link:
            self.link = new
            self.broadcast(dict(new, t='link'))

    def os_front(self):
        mine = [w for w, r in self.roles.items() if r == 'os']
        return any(self.shown.get(w, True) for w in mine) if mine else False

    def restart_tv(self):
        try:
            self.tv.stop()
        except Exception:
            pass
        self.tv = TV(self.c, self.from_tv)
        self.tv.start()

    async def check_link(self, deep=False):
        """Is the TV linked? If not, find out why and say so. deep=True also sweeps the clock and login kinds."""
        if self.checking or self.pairing:
            return
        self.checking = True
        loop = asyncio.get_running_loop()
        try:
            if self.tv.connected:
                return self.set_link('ok')
            self.set_link('wait', 'Checking the link…')
            host = self.c.get('tv')
            if not host or not await loop.run_in_executor(None, port_open, host, self.c['port'], 2.5):
                d = await loop.run_in_executor(None, lambda: diagnose(self.c, log, deep=False))
                if self.c.get('tv') and self.c['tv'] != host:
                    self.restart_tv()
                if d['status'] != 'ok':
                    return self.set_link(d['status'], d['why'], d['fix'])
            if not self.tv.connected:
                self.restart_tv()
                for _ in range(60):
                    await asyncio.sleep(.1)
                    if self.tv.connected or self.tv.rc is not None:
                        break
            if self.tv.connected:
                return self.set_link('ok')
            if self.tv.rc is not None and self.tv.login and not deep:
                return self.set_link('auth', 'The link to the TV has run out or was removed.',
                                     ['Open Settings > TV link', 'Choose Link the TV', 'Type the 4 digits the TV shows'])
            d = await loop.run_in_executor(None, lambda: diagnose(self.c, log, deep=deep))
            if d['status'] == 'ok':                          # the TV accepts our login: it only needs the code
                return self.set_link('auth', 'The TV is ready to link.',
                                     ['Open Settings > TV link', 'Choose Link the TV', 'Type the 4 digits the TV shows'])
            self.set_link(d['status'], d['why'], d['fix'])
        finally:
            self.checking = False

    async def link_loop(self):
        await asyncio.sleep(1.5)
        while True:
            try:
                if self.tv.connected:
                    self.set_link('ok')
                elif not (self.checking or self.pairing):
                    await self.check_link()
            except Exception as e:
                log('link check failed:', e)
            await asyncio.sleep(8 if self.link['status'] == 'ok' else 20 if self.link['status'] in ('tvoff', 'wait') else 60)

    def say_pair(self, step, why=''):
        self.broadcast({'t': 'pair', 'step': step, 'why': why})

    async def pair_start(self):
        if self.checking or (self.pairing and time.time() - self.pairing_t0 < 170):
            return self.say_pair('fail', 'Still busy. Wait a moment and try again.')
        self.pairing = None
        self.checking = True
        self.set_link('wait', 'Linking…')
        try:
            await asyncio.get_running_loop().run_in_executor(None, self._pair_begin)
        finally:
            self.checking = False

    def _pair_begin(self):
        self.tv.stop()                                       # one connection at a time while pairing
        # Pairing must be allowed before a normal MQTT login succeeds. Unpaired
        # VIDAA TVs can reject that login (CONNACK 5); requiring doctor() to pass
        # here creates a dead end where the user can never reach PIN pairing.
        try:
            t = pair_client(self.c, log)
            if not t:
                raise RuntimeError('The TV refused the pairing connection. Make sure its PIN-pairing screen is open and try again.')
            t.start_pairing(wait_for_pin=6)
        except Exception as e:
            log('pairing failed to start:', e)
            self.say_pair('fail', 'Could not start linking: %s' % e)
            return self.restart_tv()
        self.pairing, self.pairing_t0 = t, time.time()
        self.set_link('pin', 'Type the 4 digits the TV is showing.')
        self.say_pair('pin')

    async def pair_pin(self, pin):
        t = self.pairing
        if not t:
            return self.say_pair('fail', 'Press Link the TV again to get a new code.')
        ok = await asyncio.get_running_loop().run_in_executor(None, lambda: bool(t.authenticate(str(pin))))
        try:
            t.disconnect()
        except Exception:
            pass
        self.pairing = None
        if ok:
            log('paired with the TV')
            self.say_pair('done')
            self.set_link('wait', 'Connecting…')
        else:
            self.say_pair('fail', 'The TV did not accept that code. Press Link the TV for a new one.')
            self.set_link('auth', 'The TV did not accept that code.', ['Open Settings > TV link', 'Choose Link the TV', 'Type the 4 digits the TV shows'])
        self.restart_tv()

    # TV -> PMC TV
    def from_tv(self, ev):
        if ev['t'] == 'tvfail':
            return
        if ev['t'] == 'tvstate':
            return self.watchdog(ev['data'])
        if ev['t'] == 'tv' and ev.get('value'):
            self.set_link('ok')
        if ev['t'] == 'tv' and ev.get('value') and self.c.get('autostart', True):
            self.ready = False                           # the TV just came on (or the Pi just started): take it over
            self.starts = 0
            if self.loop:
                self.loop.call_soon_threadsafe(lambda: self.loop.create_task(self.take_over()))
        if ev['t'] == 'tv' and ev.get('value') and self.loop:
            self.loop.call_soon_threadsafe(lambda: self.loop.create_task(self.probe_menus()))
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

    def broadcast(self, msg, role=None):
        if not self.loop:
            return
        data = json.dumps(msg)
        for ws in list(self.clients):
            if role and self.roles.get(ws, 'os') != role:
                continue
            asyncio.run_coroutine_threadsafe(safe_send(ws, data), self.loop)

    def state(self):
        t = self.tv
        return {'t': 'state', 'tv': t.connected, 'volume': t.volume if t.volume is not None else 30, 'mute': t.mute,
                'source': t.source, 'power': t.power, 'sources': [tidy_source(s) for s in t.sources],
                'streams': self.streams, 'apps': [app_info(a) for a in t.apps], 'channels': self.guide.now_next(),
                'link': self.link, 'os': self.os_front(), 'osapps': self.osapps, 'menus': {k: t.menu_msg(k) for k in MENU_KINDS}}

    # PMC TV -> TV
    async def handle(self, ws, path=None):
        self.clients.add(ws)
        self.roles[ws] = 'os'
        log('connected', getattr(ws, 'remote_address', ''))
        try:
            await ws.send(json.dumps(self.state()))
            async for raw in ws:
                try:
                    m = json.loads(raw)
                except ValueError:
                    continue
                reply = await self.command(m, ws)
                if reply:
                    await ws.send(json.dumps(reply))
        except websockets.ConnectionClosed:
            pass
        finally:
            self.clients.discard(ws)
            self.roles.pop(ws, None)
            self.shown.pop(ws, None)
            self.broadcast({'t': 'who', 'os': self.os_front()}, 'remote')

    async def command(self, m, ws=None):
        tv, t = self.tv, m.get('t')
        if t == 'ping':
            return {'t': 'pong'}
        if t == 'leave':                                    # Leave PMC TV: stand down for a while so VIDAA's home can stay
            self.paused = time.time() + int(self.c.get('leave_minutes', 10)) * 60
            self.front = False
            log('left PMC TV on purpose; watchdog paused')
            return None
        if t == 'hello' or t == 'refresh':
            if t == 'hello' and ws is not None:
                self.roles[ws] = 'remote' if m.get('app') == 'remote' else 'os'
                self.shown[ws] = bool(m.get('front', True))
                self.broadcast({'t': 'who', 'os': self.os_front()}, 'remote')
            tv.ask()
            self.streams = read_streams(self.c['streams'])
            return self.state()
        if t == 'front':                                    # the PMC TV page says whether it is on screen
            if ws is not None:
                self.shown[ws] = bool(m.get('value'))
                self.broadcast({'t': 'who', 'os': self.os_front()}, 'remote')
            return None
        if t == 'link_check':
            asyncio.get_running_loop().create_task(self.check_link(deep=True))
            return None
        if t == 'pair_start':
            asyncio.get_running_loop().create_task(self.pair_start())
            return None
        if t == 'pair_pin':
            asyncio.get_running_loop().create_task(self.pair_pin(m.get('pin', '')))
            return None
        if t == 'rkey':                                     # a key from the phone remote: PMC TV takes it if it is on screen, otherwise the TV does
            k = str(m.get('key', ''))
            if self.os_front():
                self.broadcast({'t': 'rkey', 'key': k, 'ch': m.get('ch')}, 'os')
            elif k in REMOTE_KEYS and tv.connected:
                tv.key(REMOTE_KEYS[k])
            return None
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
        if t == 'menu_get':                                 # the TV's own picture or sound list (asks the TV again; says "none" if it does not answer)
            kind = m.get('kind')
            if kind in MENU_KINDS:
                asyncio.get_running_loop().create_task(self.probe_menus([kind]))
                return tv.menu_msg(kind)
            return None
        if t == 'menu_set':                                 # change one setting on the TV itself
            kind, mid, val = m.get('kind'), m.get('id'), str(m.get('value', ''))[:60]
            if kind in MENU_KINDS and isinstance(mid, (int, str)) and re.fullmatch(r'[0-9A-Za-z_.-]{1,24}', str(mid)):
                if tv.menus.get(kind) and str(mid) in tv.menus[kind]:
                    tv.menus[kind][str(mid)]['value'] = val
                tv.menu_set(kind, mid, val)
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
        if t == 'osapps':                                   # PMC TV says which apps it is showing; the phone remote lists the same ones
            if ws is not None and self.roles.get(ws) == 'os':
                keep = ('id', 'name', 'kind', 'bg', 'fg', 'logo', 'fit', 'icon', 'letter')
                out = []
                for a in (m.get('list') or [])[:90]:
                    if not isinstance(a, dict):
                        continue
                    o = {k: str(a[k])[:200] for k in keep if a.get(k) is not None}
                    o['names'] = [str(x)[:60] for x in (a.get('names') or [])[:6]]
                    out.append(o)
                self.osapps = out
                self.broadcast({'t': 'osapps', 'list': out}, 'remote')
            return None
        if t == 'nav':                                      # the remote's Home button: PMC TV's own home, never VIDAA's
            if m.get('to') in ('home', 'livetv', 'search', 'apps', 'settings', 'photos', 'weather', 'radio', 'clock', 'games', 'browser'):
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

    async def probe_menus(self, kinds=None):
        """Ask the TV for its picture and sound lists. If it says nothing after two tries, tell PMC TV so, instead of showing made-up settings."""
        tv = self.tv
        for kind in (kinds or list(MENU_KINDS)):
            tv.menus[kind] = tv.menus.get(kind) or None
        for attempt in range(2):
            pending = [k for k in (kinds or list(MENU_KINDS)) if not tv.menus.get(k)]
            if not pending or not tv.connected:
                break
            for k in pending:
                tv.menu_get(k)
            await asyncio.sleep(4)
        for k in (kinds or list(MENU_KINDS)):
            if not tv.menus.get(k):
                tv.menus[k] = {}
                self.broadcast(tv.menu_msg(k))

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
        asyncio.get_running_loop().create_task(self.link_loop())
        log('PMC TV bridge on port', self.c['ws_port'], 'for TV', self.c['tv'] or '(not found yet)')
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
        print('Run:  python3 ~/pmc-tv/bridge.py doctor   (it checks each step and says what to do)')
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
    if args and args[0] == 'doctor':                 # why will the TV not link? checks each step and says what to do
        os.system('systemctl --user stop pmc-tv-bridge.service >/dev/null 2>&1')
        try:
            print('PMC TV doctor')
            print('The Pi says it is', time.strftime('%Y-%m-%d %H:%M:%S %Z'))
            d = diagnose(conf, print, deep=True)
            print()
            print('RESULT:', 'the TV accepts the login' if d['status'] == 'ok' else d['why'])
            for i, f in enumerate(d['fix'], 1):
                print('  %d. %s' % (i, f))
            if d['status'] == 'ok':
                print('Next: link the TV from PMC TV (Settings > TV link), or run  python3 ~/pmc-tv/bridge.py pair')
        finally:
            os.system('systemctl --user start pmc-tv-bridge.service >/dev/null 2>&1')
        sys.exit(0)
    if args and args[0] == 'pair':                   # link the TV with the 4-digit code, from this terminal (PMC TV's Settings does the same)
        try:
            import pyvidaa  # noqa: F401
        except Exception:
            sys.exit('The pairing library is missing. Run:  bash ~/pmc-tv/pmc-tv-update.sh  then try again.')
        os.system('systemctl --user stop pmc-tv-bridge.service >/dev/null 2>&1')   # one connection at a time while pairing
        try:
            # Do not gate PIN pairing on a successful ordinary MQTT login:
            # that login may be refused precisely because this client is not paired.
            tv = pair_client(conf, print)
            if not tv:
                sys.exit('The TV did not accept the connection. Make sure the TV is fully on, then run:  python3 ~/pmc-tv/bridge.py doctor')
            tv.start_pairing(wait_for_pin=6)
            print()
            print('A 4-digit code should now be on the TV screen.')
            pin = input('Type the code here and press Enter: ').strip()
            ok = tv.authenticate(pin)
            tv.disconnect()
            if not ok:
                sys.exit('That code did not work. Run the pair command again for a new one.')
            print('The TV is linked.')
        finally:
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
    if args and args[0] == 'test':
        if not conf['tv']:
            sys.exit('No TV address yet. Run: python3 bridge.py doctor   (it looks for the TV)')
        test(conf)
        sys.exit(0)
    try:
        asyncio.run(Bridge(conf).main())
    except KeyboardInterrupt:
        pass
