import sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from tv import *
srv = serve()
with sync_playwright() as p:
    b, pg = start(p); open_at(pg, '/apps/clock'); pg.wait_for_timeout(500)
    key(pg, 'ArrowUp', 2); pg.wait_for_timeout(500); print(where(pg)); pg.screenshot(path='/tmp/dock.png')
    key(pg, 'ArrowRight', 3); pg.screenshot(path='/tmp/dock2.png'); print(where(pg))
    key(pg, 'Backspace'); pg.wait_for_timeout(400); print('closed', pg.evaluate("!document.querySelector('.ov.dock') || document.querySelector('.ov.dock').classList.contains('off')"))
    key(pg, 'ArrowUp', 3); key(pg, 'ArrowDown'); pg.wait_for_timeout(400); print('down closes', pg.evaluate("!document.querySelector('.ov.dock') || document.querySelector('.ov.dock').classList.contains('off')"))
    key(pg, 'ArrowUp', 3); key(pg, 'ArrowRight', 3); key(pg, 'Enter'); pg.wait_for_timeout(500); print(pg.evaluate('location.pathname'))
    print('errors', pg.errs); b.close()
