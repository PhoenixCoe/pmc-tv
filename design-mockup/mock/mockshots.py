import sys,time
from playwright.sync_api import sync_playwright
names=sys.argv[1:] or ['foundations','light','controls','home','homeburg','quick','picture','picture2','sound','looks','unsupported']
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080})
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    for n in names:
        pg.goto('file:///tmp/mock/index.html#'+n); pg.reload(); time.sleep(.9)
        pg.screenshot(path='/tmp/shots/mock-%s.png'%n); print(n,pg.evaluate('window.__ready'))
    print('errors',errs); b.close()
