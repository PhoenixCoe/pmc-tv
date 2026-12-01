/* Apps open as full screens at /apps/<id>. This file has the way into them, the shared header, and the Browser.
   The Browser reads a page through the Pi (so it works on any site, fast, with big text) and can hand over to the TV's own browser for the full site. */
(() => {
  'use strict';
  const { h } = PMC;
  PMC.appScenes = {};
  PMC.appScene = (id, f) => { PMC.appScenes[id] = f; };
  PMC.scene('app', (params, el) => {
    const f = PMC.appScenes[params.app];
    if (!f) { el.appendChild(h('div.crash', { text: 'That app is not here. Press Back.' })); return { el, back: PMC.backDefault }; }
    const inst = f(params, el) || {};
    el.appendChild(PMC.rail(null));
    const d0 = inst.destroy; inst.destroy = () => { d0 && d0.call(inst); };
    return inst;
  });

  // the header every app has: a name on the left, a clock on the right
  PMC.appHead = (name, icon, extra) => {
    const t = h('span.ahtime'), paint = () => { const n = PMC.now(); t.textContent = n.time + (n.ap ? ' ' + n.ap : ''); };
    paint(); const iv = setInterval(paint, 15000);
    const el = h('header.ahead', h('span.ahic', { html: PMC.icon(icon) }), h('h1', { text: name }), extra || null, t);
    el._stop = () => clearInterval(iv);
    return el;
  };

  // leave PMC TV for a real website in the TV's own browser; its Back button returns here
  PMC.browser = {
    open(url, name) {
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      PMC.bridge.leave(); PMC.toast('Opening ' + (name || url.replace(/^https?:\/\//, '').split('/')[0]), { icon: 'globe', ms: 3000 });
      setTimeout(() => location.assign(url), 350);
    },
  };

  const DEFAULT_MARKS = [
    { name: 'Wikipedia', url: 'https://en.wikipedia.org', colour: '#3F6FB4' }, { name: 'BBC News', url: 'https://www.bbc.co.uk/news', colour: '#B80000' },
    { name: 'The Guardian', url: 'https://www.theguardian.com/uk', colour: '#1F4E8C' }, { name: 'Met Office', url: 'https://weather.metoffice.gov.uk', colour: '#2E9AA6' },
    { name: 'GOV.UK', url: 'https://www.gov.uk', colour: '#171717' }, { name: 'NASA', url: 'https://www.nasa.gov', colour: '#B4503F' },
  ];
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };

  PMC.appScene('browser', (params, el) => {
    const B = PMC.bridge;
    const head = PMC.appHead('Browser', 'globe');
    const addr = PMC.f(h('button.abtn.grow', { data: { key: 'addr' } }, h('span', { html: PMC.icon('search') }), h('b', { text: 'Search or type an address' })), { ok: askAddr, quiet: true });
    const bm = PMC.f(h('button.abtn', { data: { key: 'bm' }, title: 'Bookmark' }, h('span', { html: PMC.icon('bookmark') })), { ok: toggleMark });
    const full = PMC.f(h('button.abtn', { data: { key: 'full' }, title: 'Open the full site' }, h('span', { html: PMC.icon('globe') }), h('b', { text: 'Full site' })), { ok: () => cur && cur.url && PMC.browser.open(cur.url) });
    const homeB = PMC.f(h('button.abtn', { data: { key: 'start' }, title: 'Start page' }, h('span', { html: PMC.icon('home') })), { ok: () => { stack.length = 0; showStart(); } });
    const bar = h('div.abar', homeB, addr, bm, full);
    const body = h('div.abody', { 'data-scroll': 'v' });
    el.appendChild(h('div.app.brw', head, bar, body));

    const stack = [];           // pages behind this one
    let cur = null, token = 0;

    const marks = () => PMC.me.get('bookmarks', null) || DEFAULT_MARKS;
    const isMarked = u => marks().some(m => m.url === u);
    function toggleMark() {
      if (!cur || !cur.url) return PMC.toast('Open a page first', { icon: 'bookmark' });
      let m = marks().slice();
      if (isMarked(cur.url)) { m = m.filter(x => x.url !== cur.url); PMC.toast('Bookmark removed', { icon: 'bookmark' }); }
      else { m.push({ name: (cur.title || host(cur.url)).slice(0, 18), url: cur.url, colour: PMC.COLOURS[m.length % 7] }); PMC.toast('Bookmarked', { icon: 'bookmark' }); }
      PMC.me.set('bookmarks', m); bm.classList.toggle('on', isMarked(cur.url));
    }
    async function askAddr() {
      const v = await PMC.ask({ title: 'Browser', kind: 'url', value: cur && cur.url ? cur.url : '', hint: 'Type a web address, or words to search for', max: 200, done: 'Go' });
      if (v == null || !v.trim()) return; go(v.trim());
    }
    function go(text) {
      const url = /^https?:\/\//i.test(text) ? text : (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? 'https://' + text : null);
      load(url ? { url } : { q: text });
    }
    function remember(p) { if (p.kind !== 'page') return; const hs = (PMC.me.get('history', []) || []).filter(x => x.url !== p.url); hs.unshift({ url: p.url, title: p.title }); PMC.me.set('history', hs.slice(0, 12)); }

    // ---- start page
    function showStart() {
      token++; cur = null; PMC.clear(body); addr.querySelector('b').textContent = 'Search or type an address'; bm.classList.remove('on');
      const s1 = h('section.sec'); s1.appendChild(h('h2', { text: 'Bookmarks' }));
      const g = h('div.bmgrid');
      marks().forEach(m => {
        const ink = PMC.lum(m.colour) > .62 ? '#171717' : '#FAFAF7';
        g.appendChild(PMC.f(h('button.bmk', { data: { key: 'm' + m.url } }, h('span.bmi', { style: 'background:' + m.colour + ';color:' + ink, text: m.name[0].toUpperCase() }), h('span.bmx', h('b', { text: m.name }), h('small', { text: host(m.url) }))),
          { ok: () => load({ url: m.url }), opt: async () => { const i = await PMC.menu({ title: m.name, items: [{ label: 'Open the full site', icon: 'globe' }, { label: 'Remove bookmark', icon: 'trash', danger: true }] }); if (i === 0) PMC.browser.open(m.url); if (i === 1) { PMC.me.set('bookmarks', marks().filter(x => x.url !== m.url)); showStart(); } } }));
      });
      s1.appendChild(g); body.appendChild(s1);
      const hs = PMC.me.get('history', []) || [];
      if (hs.length) {
        const s2 = h('section.sec'); s2.appendChild(h('h2', { text: 'Recent' }));
        const l = h('div.rlist.two'); hs.slice(0, 6).forEach(x => l.appendChild(PMC.f(h('button.ritem', { data: { key: 'h' + x.url } }, h('b', { text: x.title || host(x.url) }), h('small', { text: host(x.url) })), { ok: () => load({ url: x.url }) })));
        s2.appendChild(l); body.appendChild(s2);
      }
      PMC.focus.set(PMC.$('.bmk', body) || addr, { quiet: true, instant: true });
      if (params.q || /[?&]q=/.test(PMC.path)) { const q = decodeURIComponent((/[?&]q=([^&]*)/.exec(PMC.path) || [])[1] || ''); if (q) load({ q }); }
    }

    // ---- loading and drawing a page
    async function load(req, back) {
      const mine = ++token;
      if (cur && !back) stack.push(cur);
      PMC.clear(body); body.scrollTop = 0;
      body.appendChild(h('div.loading', h('i.spin'), h('b', { text: req.q ? 'Searching for “' + req.q + '”' : 'Opening ' + host(req.url) })));
      addr.querySelector('b').textContent = req.q || req.url;
      let page;
      if (!B.state.online) page = { kind: 'error', title: 'PMC TV cannot reach the Raspberry Pi', why: 'The Browser reads pages through the Pi. Settings › TV link shows what is wrong.', url: req.url };
      else { try { page = await B.browse(req); } catch (e) { page = { kind: 'error', title: 'That took too long', url: req.url, why: 'The page did not answer.' }; } }
      if (mine !== token) return;
      page.req = req; cur = page; draw(page);
    }
    function draw(p) {
      PMC.clear(body); body.scrollTop = 0;
      addr.querySelector('b').textContent = p.kind === 'search' ? p.q : (p.url || '');
      bm.classList.toggle('on', !!p.url && isMarked(p.url));
      if (p.kind === 'error') {
        body.appendChild(h('div.pmsg', h('h2', { text: p.title || 'This page did not load' }), p.why ? h('p', { text: p.why }) : null,
          h('div.pacts', PMC.f(h('button.btn', { text: 'Try again' }), { ok: () => { stack.pop(); cur = stack.pop() || null; load(p.req || { url: p.url }); } }), p.url ? PMC.f(h('button.btn.pri', { text: 'Open the full site' }), { ok: () => PMC.browser.open(p.url) }) : null)));
        return PMC.focus.set(PMC.$('.btn', body), { quiet: true, instant: true });
      }
      if (p.kind === 'search') {
        body.appendChild(h('h2.rtitle', { text: 'Results for “' + p.q + '”' }));
        if (!p.results.length) body.appendChild(h('p.empty', { text: 'Nothing came back. Try different words.' }));
        const l = h('div.rlist.big'); p.results.forEach(r => l.appendChild(PMC.f(h('button.ritem', { data: { key: 'r' + r.url } }, h('b', { text: r.title }), h('small', { text: host(r.url) }), r.snippet ? h('span', { text: r.snippet }) : null), { ok: () => load({ url: r.url }) })));
        body.appendChild(l); PMC.focus.set(PMC.$('.ritem', body) || addr, { quiet: true, instant: true });
        return;
      }
      remember(p);
      body.appendChild(h('h2.rtitle', { text: p.title }));
      body.appendChild(h('small.rhost', { text: host(p.url) }));
      const art = h('article.reader');
      (p.blocks || []).forEach(b => {
        if (b.t === 'img') { art.appendChild(h('div.rimg', { 'data-f': '' }, h('img', { src: b.src, alt: b.alt || '', loading: 'lazy' }), b.alt ? h('small', { text: b.alt }) : null)); return; }
        const links = [];
        const node = h('div.rb.' + b.t);
        b.spans.forEach(s => { if (s.href) { const a = h('a', { text: s.x }); links.push({ a, href: s.href }); node.appendChild(a); } else node.appendChild(document.createTextNode(s.x)); });
        let li = 0;
        const mark = () => links.forEach((l, i) => l.a.classList.toggle('on', i === li && node.classList.contains('f')));
        PMC.f(node, {
          ok: () => { if (links.length) load({ url: links[li].href }); },
          key: k => { if (links.length > 1 && (k === 'left' || k === 'right')) { li = PMC.clamp(li + (k === 'right' ? 1 : -1), 0, links.length - 1); mark(); return true; } return false; },
          focus: mark,
        });
        if (links.length) node.classList.add('hasl');
        art.appendChild(node);
      });
      body.appendChild(art);
      PMC.focus.set(PMC.$('.rb', art) || addr, { quiet: true, instant: true });
    }

    showStart();
    return {
      el, noFirst: true,
      key(k) {
        const F = PMC.focus, cur2 = F.cur;
        if (k === 'up' && cur2 && body.contains(cur2) && !F.move('up', body)) { F.set(addr); return true; }
        if (k === 'down' && cur2 && bar.contains(cur2)) { F.set(PMC.$('[data-f]', body)); return true; }
        if ((k === 'left' || k === 'right') && cur2 && bar.contains(cur2)) { F.move(k, bar); return true; }
        if (k === 'up' || k === 'down') { if (cur2 && body.contains(cur2)) { F.move(k, body); return true; } }
        return false;
      },
      back() { if (stack.length) { const p = stack.pop(); cur = p; token++; if (p.kind) draw(p); else showStart(); return true; } if (cur) { showStart(); return true; } return PMC.backDefault(); },
      destroy() { head._stop(); },
    };
  });
})();
