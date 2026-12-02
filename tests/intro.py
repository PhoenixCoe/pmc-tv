import sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from tv import *
from PIL import Image
srv = serve()
with sync_playwright() as p:
    b, pg = start(p)
    pg.goto('http://tvos.pmcstudios.uk/home')
    ims = []
    for i, t in enumerate([300, 700, 700, 800, 900, 1000, 1200, 1500]):
        pg.wait_for_timeout(t); f = '/tmp/in%d.png' % i; pg.screenshot(path=f); ims.append(Image.open(f).resize((640, 360)))
    print('errors', pg.errs, pg.evaluate('window.__pmcReady'))
    b.close()
sheet = Image.new('RGB', (640 * 3, 360 * 3))
for i, im in enumerate(ims): sheet.paste(im, ((i % 3) * 640, (i // 3) * 360))
sheet.save('/tmp/intro.png')
