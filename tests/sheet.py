import sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from tv import *
from PIL import Image
srv = serve()
paths = sys.argv[2:]
with sync_playwright() as p:
    b, pg = start(p)
    ims = []
    for i, path in enumerate(paths):
        open_at(pg, path); pg.wait_for_timeout(500)
        f = '/tmp/sh%d.png' % i; pg.screenshot(path=f); ims.append(Image.open(f).resize((960, 540)))
    print('errors', pg.errs)
    b.close()
cols = 2; rows = (len(ims) + 1) // 2
sheet = Image.new('RGB', (960 * cols, 540 * rows))
for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * 960, (i // cols) * 540))
sheet.save(sys.argv[1])
