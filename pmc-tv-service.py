#!/usr/bin/env python3
"""PMC TV service. The only program on the Pi besides the browser it feeds.

- serves the PMC TV interface at http://<pi>:7171/ (the VIDAA TV loads it from there); powering the Pi off only works from the Pi itself
- keeps profiles in ~/.pmc-tv/profiles.json; PINs are stored only as salted hashes and checked here
- powers the Pi off / restarts it
- talks to the TV over HDMI-CEC: standby when resting, on when waking

Adding profiles from the Pi's terminal:
  python3 pmc-tv-service.py add "Phoenix" "#337957"
  python3 pmc-tv-service.py add "Jamie" "#B4503F" --pin 1234
  python3 pmc-tv-service.py list
  python3 pmc-tv-service.py remove jamie
"""
import hashlib, hmac, json, os, re, secrets, subprocess, sys, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = Path.home() / '.pmc-tv'
PROFILES = DATA / 'profiles.json'
CEC = ['cec-ctl', '-d', '/dev/cec0']


# ---- profile storage --------------------------------------------------------------------
def load():
    try:
        return json.loads(PROFILES.read_text())
    except (FileNotFoundError, ValueError):
        return {'profiles': [], 'last': None}


def save(db):
    DATA.mkdir(parents=True, exist_ok=True)
    tmp = PROFILES.with_suffix('.tmp')
    tmp.write_text(json.dumps(db, indent=2))
    os.replace(tmp, PROFILES)          # never leaves a half-written file if the power goes


def hash_pin(pin, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt, hashlib.pbkdf2_hmac('sha256', pin.encode(), bytes.fromhex(salt), 200_000).hex()


def public(p):
    return {'id': p['id'], 'name': p['name'], 'colour': p['colour'], 'hasPin': 'pin' in p, 'apps': p.get('apps')}


NAME_OK = re.compile(r"[A-Za-z0-9 '\-]{1,16}")
COLOUR_OK = re.compile(r"#[0-9a-fA-F]{6}")
MAX_PROFILES = 8


def clean_name(name):
    name = ' '.join(str(name or '').split())
    return name if NAME_OK.fullmatch(name) else None


def new_id(db, name):
    base = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-') or 'profile'
    pid, n = base, 2
    while any(p['id'] == pid for p in db['profiles']):
        pid, n = f'{base}-{n}', n + 1
    return pid


def create(body):
    db = load()
    name, colour, pin = clean_name(body.get('name')), body.get('colour', ''), body.get('pin')
    if not name:
        return {'ok': False, 'error': 'name'}
    if any(p['name'].lower() == name.lower() for p in db['profiles']):
        return {'ok': False, 'error': 'taken'}
    if not COLOUR_OK.fullmatch(colour):
        return {'ok': False, 'error': 'colour'}
    if len(db['profiles']) >= MAX_PROFILES:
        return {'ok': False, 'error': 'full'}
    p = {'id': new_id(db, name), 'name': name, 'colour': colour}
    if pin is not None:
        if not re.fullmatch(r'\d{4}', str(pin)):
            return {'ok': False, 'error': 'pin'}
        salt, h = hash_pin(str(pin))
        p['pin'] = {'salt': salt, 'hash': h}
    db['profiles'].append(p)
    save(db)
    return {'ok': True, 'id': p['id']}


def update(body):
    db = load()
    p = next((x for x in db['profiles'] if x['id'] == body.get('id')), None)
    if not p:
        return {'ok': False, 'error': 'missing'}
    if 'pin' in p and not unlock(p['id'], body.get('auth', '')):      # a PIN profile can only be changed with its PIN
        return {'ok': False, 'error': 'auth'}
    if 'name' in body:
        name = clean_name(body['name'])
        if not name:
            return {'ok': False, 'error': 'name'}
        if any(x is not p and x['name'].lower() == name.lower() for x in db['profiles']):
            return {'ok': False, 'error': 'taken'}
        p['name'] = name
    if 'colour' in body:
        if not COLOUR_OK.fullmatch(str(body['colour'])):
            return {'ok': False, 'error': 'colour'}
        p['colour'] = body['colour']
    if 'pin' in body:
        if body['pin'] is None:
            p.pop('pin', None)
        elif re.fullmatch(r'\d{4}', str(body['pin'])):
            salt, h = hash_pin(str(body['pin']))
            p['pin'] = {'salt': salt, 'hash': h}
        else:
            return {'ok': False, 'error': 'pin'}
    save(db)
    return {'ok': True}


def delete(body):
    db = load()
    p = next((x for x in db['profiles'] if x['id'] == body.get('id')), None)
    if not p:
        return {'ok': False, 'error': 'missing'}
    if 'pin' in p and not unlock(p['id'], body.get('auth', '')):
        return {'ok': False, 'error': 'auth'}
    db['profiles'] = [x for x in db['profiles'] if x is not p]
    if db.get('last') == p['id']:
        db['last'] = None
    save(db)
    return {'ok': True}


# ---- system settings: setup, TV power, volume ------------------------------------------------
SYSTEM = DATA / 'system.json'
APP_IDS = {'youtube', 'netflix', 'iplayer', 'itvx', 'spotify', 'applemusic', 'photos', 'browser'}


def system():
    try:
        return {'setupDone': False, 'cecPower': True, 'volume': 45, **json.loads(SYSTEM.read_text())}
    except (FileNotFoundError, ValueError):
        return {'setupDone': False, 'cecPower': True, 'volume': 45}


def save_system(changes):
    s = system()
    s.update({k: v for k, v in changes.items() if k in ('setupDone', 'cecPower', 'volume')})
    DATA.mkdir(parents=True, exist_ok=True)
    tmp = SYSTEM.with_suffix('.tmp'); tmp.write_text(json.dumps(s, indent=2)); os.replace(tmp, SYSTEM)
    return s


def set_volume(level):
    level = max(0, min(100, int(level)))
    for cmd in (['wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', f'{level}%'], ['amixer', 'sset', 'Master', f'{level}%']):
        try:
            if subprocess.run(cmd, capture_output=True, timeout=5).returncode == 0:
                break
        except (FileNotFoundError, subprocess.TimeoutExpired):
            continue
    return save_system({'volume': level})


# ---- network (NetworkManager, as on Raspberry Pi OS) ------------------------------------------
def nm(*args, timeout=20):
    try:
        r = subprocess.run(['nmcli', '-t', *args], capture_output=True, text=True, timeout=timeout)
        return r.returncode, r.stdout
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return 1, ''


def split_nm(line):
    out, cur, esc = [], '', False                    # nmcli -t escapes ':' inside fields as '\:'
    for ch in line:
        if esc: cur += ch; esc = False
        elif ch == '\\': esc = True
        elif ch == ':': out.append(cur); cur = ''
        else: cur += ch
    out.append(cur)
    return out


def net_state():
    code, out = nm('-f', 'TYPE,STATE', 'device')
    if code:
        return {'ethernet': False, 'online': False, 'managed': False}
    rows = [split_nm(l) for l in out.splitlines() if l]
    eth = any(r[0] == 'ethernet' and r[1] == 'connected' for r in rows if len(r) > 1)
    wifi = any(r[0] == 'wifi' and r[1] == 'connected' for r in rows if len(r) > 1)
    return {'ethernet': eth, 'online': eth or wifi, 'managed': True}


def wifi_list():
    nm('device', 'wifi', 'rescan', timeout=10)
    code, out = nm('-f', 'SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list')
    seen, nets = set(), []
    for line in out.splitlines():
        f = split_nm(line)
        if len(f) < 3 or not f[0] or f[0] in seen:
            continue
        seen.add(f[0])
        nets.append({'ssid': f[0], 'signal': int(f[1] or 0), 'secure': f[2] not in ('', '--')})
    return sorted(nets, key=lambda n: -n['signal'])[:12]


def wifi_connect(ssid, password):
    args = ['device', 'wifi', 'connect', str(ssid)] + (['password', str(password)] if password else [])
    code, _ = nm(*args, timeout=45)
    return {'ok': code == 0}


link_code = None


# a wrong PIN slows down further tries for that profile
attempts = {}


def unlock(pid, pin):
    db = load()
    p = next((x for x in db['profiles'] if x['id'] == pid), None)
    if not p:
        return False
    if 'pin' not in p:
        return True
    fails, until = attempts.get(pid, (0, 0))
    if time.time() < until:
        return False
    ok = hmac.compare_digest(hash_pin(str(pin), p['pin']['salt'])[1], p['pin']['hash'])
    attempts[pid] = (0, 0) if ok else (fails + 1, time.time() + (30 if fails + 1 >= 5 else 0))
    return ok


def tv_on():
    """Wake the TV and make it switch to the Pi's HDMI input (HDMI-CEC 'one touch play')."""
    try:
        info = subprocess.run(CEC, capture_output=True, text=True, timeout=5).stdout
        addr = re.search(r'Physical Address\s*:\s*([0-9a-f]\.[0-9a-f]\.[0-9a-f]\.[0-9a-f])', info)
        subprocess.run(CEC + ['--to', '0', '--image-view-on'], capture_output=True, timeout=5)
        if addr:
            subprocess.run(CEC + ['--to', '15', '--active-source', f'phys-addr={addr.group(1)}'], capture_output=True, timeout=5)
    except (FileNotFoundError, subprocess.TimeoutExpired):
        pass


def run(cmd):
    try:
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except FileNotFoundError:
        pass


# ---- web ----------------------------------------------------------------------------------
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(HERE), **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def reply(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        global link_code
        if self.path == '/api/profiles':
            db = load()
            return self.reply({'profiles': [public(p) for p in db['profiles']], 'last': db.get('last')})
        if self.path == '/api/system':
            return self.reply(system())
        if self.path == '/api/net':
            return self.reply(net_state())
        if self.path == '/api/wifi':
            return self.reply({'networks': wifi_list()})
        if self.path == '/api/pmcid/code':
            link_code = link_code or ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(6))
            return self.reply({'code': link_code})
        if self.path.startswith('/api/'):
            return self.reply({'error': 'not found'}, 404)
        if self.path.endswith('.py'):
            return self.reply({'error': 'not found'}, 404)
        return super().do_GET()

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        try:
            body = json.loads(self.rfile.read(n) or b'{}')
        except ValueError:
            body = {}
        path = self.path
        local = self.client_address[0] in ('127.0.0.1', '::1')
        if path.startswith('/api/power/') and not local:      # the TV can't turn the Pi off; it turns itself off through the bridge
            return self.reply({'ok': False, 'error': 'local only'}, 403)
        if path == '/api/profiles/unlock':
            ok = unlock(body.get('id'), body.get('pin', ''))
            wait = max(0, int(attempts.get(body.get('id'), (0, 0))[1] - time.time() + .99)) if not ok else 0
            return self.reply({'ok': ok, **({'wait': wait} if wait else {})})
        if path == '/api/profiles/create':
            return self.reply(create(body))
        if path == '/api/profiles/update':
            return self.reply(update(body))
        if path == '/api/profiles/delete':
            return self.reply(delete(body))
        if path == '/api/system':
            return self.reply(save_system(body))
        if path == '/api/volume':
            return self.reply(set_volume(body.get('level', 45)))
        if path == '/api/wifi/connect':
            return self.reply(wifi_connect(body.get('ssid', ''), body.get('password', '')))
        if path == '/api/profiles/apps':
            db = load()
            p = next((x for x in db['profiles'] if x['id'] == body.get('id')), None)
            if not p:
                return self.reply({'ok': False})
            p['apps'] = [a for a in body.get('apps', []) if a in APP_IDS]
            save(db)
            return self.reply({'ok': True})
        if path == '/api/profiles/last':
            db = load()
            if any(p['id'] == body.get('id') for p in db['profiles']):
                db['last'] = body['id']
                save(db)
            return self.reply({'ok': True})
        if path == '/api/power/off':
            self.reply({'ok': True})
            return run(['sudo', 'systemctl', 'poweroff'])
        if path == '/api/power/restart':
            self.reply({'ok': True})
            return run(['sudo', 'systemctl', 'reboot'])
        if path == '/api/tv/standby':
            self.reply({'ok': True})
            return run(CEC + ['--to', '0', '--standby'])
        if path == '/api/tv/on':
            self.reply({'ok': True})
            return tv_on()
        return self.reply({'error': 'not found'}, 404)

    def log_message(self, *a):
        pass


# ---- terminal commands ----------------------------------------------------------------------
def cli(args):
    db = load()
    if args[0] == 'add' and len(args) >= 3:
        name, colour = args[1], args[2]
        if not re.fullmatch(r'#[0-9a-fA-F]{6}', colour):
            sys.exit('Colour must look like #337957')
        pid = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-') or secrets.token_hex(3)
        if any(p['id'] == pid for p in db['profiles']):
            sys.exit(f'There is already a profile called {name}')
        p = {'id': pid, 'name': name, 'colour': colour}
        if '--pin' in args:
            pin = args[args.index('--pin') + 1]
            if not re.fullmatch(r'\d{4}', pin):
                sys.exit('PIN must be 4 digits')
            salt, h = hash_pin(pin)
            p['pin'] = {'salt': salt, 'hash': h}
        db['profiles'].append(p)
        save(db)
        print(f'Added {name}')
    elif args[0] == 'remove' and len(args) == 2:
        db['profiles'] = [p for p in db['profiles'] if p['id'] != args[1]]
        save(db)
        print(f'Removed {args[1]}')
    elif args[0] == 'list':
        for p in db['profiles']:
            print(p['id'], p['name'], p['colour'], 'PIN' if 'pin' in p else '')
    else:
        print(__doc__)


if __name__ == '__main__':
    if len(sys.argv) > 1:
        cli(sys.argv[1:])
    else:
        try:   # tell the TV we're a player, so its remote drives PMC TV, then switch the TV to us
            subprocess.run(CEC + ['--playback', '--osd-name', 'PMC TV'], capture_output=True, timeout=10)
        except (FileNotFoundError, subprocess.TimeoutExpired):
            pass
        tv_on()
        ThreadingHTTPServer((os.environ.get('PMC_TV_HOST', '0.0.0.0'), 7171), Handler).serve_forever()
