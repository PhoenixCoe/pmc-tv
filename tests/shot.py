import sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from tv import *
srv = serve()
with sync_playwright() as p:
    b, pg = start(p)
    open_at(pg, sys.argv[1] if len(sys.argv) > 1 else '/')
    for k in sys.argv[3:]:
        key(pg, k)
    pg.wait_for_timeout(600)
    pg.screenshot(path=sys.argv[2] if len(sys.argv) > 2 else '/tmp/tv.png')
    print('errors', pg.errs, '\nfocus', where(pg))
    b.close()
