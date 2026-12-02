"""Checks the bridge's picture/sound handling with replies shaped the ways VIDAA TVs may send them. Run: python3 tests/bridge_menus.py"""
import asyncio, json, sys, types
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import bridge as B

def check(name, ok):
    print(('ok   ' if ok else 'FAIL ') + name)
    if not ok:
        check.bad += 1
check.bad = 0

# 1. different reply shapes all give the same list
flat = [{'menu_id': 91, 'name': 'Picture mode', 'value': '2', 'options': [{'name': 'Standard', 'value': '0'}, {'name': 'Cinema', 'value': '2'}]},
        {'menu_id': 92, 'name': 'Backlight', 'value': '78', 'min': 0, 'max': 100, 'step': 1},
        {'menu_id': 95, 'menu_name': 'Noise reduction', 'menu_value': 'Off', 'menu_options': ['Off', 'Low', 'High']},
        {'menu_id': 96, 'name': 'Motion smoothing', 'value': 'Off', 'options': ['Off', 'On']}]
for label, data in [('flat list', flat), ('wrapped in a dict', {'menu_info': flat}), ('deep', {'data': {'menu': [{'group': 'x', 'items': flat}]}})]:
    items = [B.tidy_menu_item(i) for i in B.menu_items_in(data)]
    check(label + ': found 4', len(items) == 4)
by = {str(i['id']): i for i in items}
check('mode is a choice with 2 options', by['91']['kind'] == 'choice' and len(by['91']['options']) == 2 and by['91']['options'][1]['v'] == '2')
check('backlight is a 0..100 slider', by['92']['kind'] == 'range' and (by['92']['min'], by['92']['max'], by['92']['step']) == (0, 100, 1) and by['92']['value'] == '78')
check('other name keys work', by['95']['name'] == 'Noise reduction' and by['95']['value'] == 'Off' and by['95']['kind'] == 'choice')
check('Off/On is a switch', by['96']['kind'] == 'switch')
check('no menu_id -> nothing', B.menu_items_in({'x': [{'name': 'a'}]}) == [])
check('garbage does not crash', B.menu_items_in('hello') == [] and B.menu_items_in(None) == [])

# 2. the TV object takes replies, merges single changes, and sends what we ask
events, sent = [], []
tv = B.TV.__new__(B.TV)
tv.menus = {'picture': None, 'sound': None}; tv.on_event = events.append; tv.connected = True; tv.topic_id = 'X'
tv.m = types.SimpleNamespace(publish=lambda t, p: sent.append((t, p)))
class Msg: pass
def reply(topic, data):
    m = Msg(); m.topic = topic; m.payload = json.dumps(data).encode(); tv._message(None, None, m)
reply('/remoteapp/mobile/X/platform_service/data/picturesetting', flat)
check('picture list stored and announced', len(tv.menus['picture']) == 4 and events[-1]['t'] == 'menu' and events[-1]['kind'] == 'picture' and events[-1]['status'] == 'ok')
reply('/remoteapp/mobile/X/platform_service/data/picturesetting', {'menu_id': 92, 'name': 'Backlight', 'value': '60', 'min': 0, 'max': 100, 'step': 1})
check('a single change merges, list stays 4', len(tv.menus['picture']) == 4 and tv.menus['picture']['92']['value'] == '60')
check('sound is separate', tv.menus['sound'] is None and tv.menu_msg('sound')['status'] == 'wait')
tv.menu_set('picture', 92, 55)
t, p = sent[-1]
check('set goes to the right topic', t == '/remoteapp/tv/platform_service/X/actions/picturesetting')
check('set payload is notify_value_changed', json.loads(p) == {'action': 'notify_value_changed', 'menu_id': 92, 'menu_value': '55'})
tv.menu_get('sound')
check('get payload is get_menu_info', json.loads(sent[-1][1]) == {'action': 'get_menu_info'} and sent[-1][0].endswith('/actions/soundsetting'))

# 3. the bridge: says "none" when the TV stays quiet, rejects bad commands
async def run():
    b = B.Bridge.__new__(B.Bridge)
    b.tv = tv; out = []; b.broadcast = lambda m, role=None: out.append(m); b.c = {}
    tv.menus = {'picture': None, 'sound': None}
    orig = asyncio.sleep
    async def fast(x): await orig(0)
    B.asyncio.sleep = fast
    await b.probe_menus()
    B.asyncio.sleep = orig
    check('quiet TV -> both reported none', sorted((m['kind'], m['status']) for m in out) == [('picture', 'none'), ('sound', 'none')])
    check('asked each twice', sum(1 for t, p in sent if 'get_menu_info' in p) >= 4)
    n = len(sent)
    await b.command({'t': 'menu_set', 'kind': 'picture', 'id': '9; drop', 'value': '1'})
    await b.command({'t': 'menu_set', 'kind': 'network', 'id': 5, 'value': '1'})
    check('bad id and bad kind are ignored', len(sent) == n)
    await b.command({'t': 'menu_set', 'kind': 'sound', 'id': 3, 'value': '7'})
    check('good command is sent', len(sent) == n + 1 and json.loads(sent[-1][1])['menu_value'] == '7')
    tv.volume, tv.mute, tv.source, tv.power, tv.sources, tv.apps = 30, False, None, 'on', [], []
    b.streams, b.link, b.osapps = [], {}, []
    b.guide = types.SimpleNamespace(now_next=lambda: [])
    b.roles, b.shown = {}, {}
    st = b.state()
    check('state carries both menus', set(st['menus']) == {'picture', 'sound'} and st['menus']['picture']['status'] == 'none')
asyncio.run(run())
print('\nfailed:', check.bad)
sys.exit(1 if check.bad else 0)
