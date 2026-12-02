import sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from tv import *
from PIL import Image
srv = serve(); fails = []; ims = []
def check(n, c, extra=''):
    if not c: fails.append(n); print('FAIL', n, extra)
ROUTES = ['/home', '/search', '/manage', '/settings', '/settings/display', '/settings/tv', '/settings/network', '/settings/accounts', '/settings/remote', '/settings/power', '/settings/about', '/settings/home', '/settings/apps', '/settings/rest', '/tv/picture', '/tv/sound', '/games', '/apps/live', '/apps/weather', '/apps/clock', '/apps/photos', '/apps/radio', '/apps/browser', '/who']
def run(p, prefs, tag, routes):
    b, pg = start(p, prefs=prefs)
    for r in routes:
        open_at(pg, r); pg.wait_for_timeout(450)
        w = where(pg)
        if r not in ('/apps/weather', '/apps/clock', '/apps/photos', '/apps/browser'): check(tag + r + ' has focus', w is not None, str(w))
        for k in ['ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowLeft']: key(pg, k, 1, 90)
        key(pg, 'Backspace', 1, 300)
        check(tag + r + ' no errors', not pg.errs, str(pg.errs)); pg.errs.clear()
    # overlays
    open_at(pg, '/apps/clock')
    for ov in ['quick', 'power']:
        pg.evaluate("(k) => PMC.press(k)", ov); pg.wait_for_timeout(500)
        f = '/tmp/ov_%s_%s.png' % (tag, ov); pg.screenshot(path=f); ims.append(Image.open(f).resize((960, 540)))
        w = where(pg); check(tag + ov + ' overlay has focus', w is not None)
        key(pg, 'Backspace', 1, 300)
    check(tag + ' overlays no errors', not pg.errs, str(pg.errs))
    b.close()
with sync_playwright() as p:
    run(p, None, 'green', ROUTES)
    run(p, {'accentMode': 'burgundy'}, 'burg', ['/home', '/settings/display', '/tv/picture', '/apps/live'])
sheet = Image.new('RGB', (1920, 540 * ((len(ims) + 1) // 2)))
for i, im in enumerate(ims): sheet.paste(im, ((i % 2) * 960, (i // 2) * 540))
sheet.save('/tmp/ov.png'); print('FAILS', fails)
