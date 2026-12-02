/* Apps (choose what Home shows, add websites) and Search. */
(() => {
  'use strict';
  const { h } = PMC;
  const A = () => PMC.apps;

  // ---- Library: every app in rows. OK opens it, Options pins it to Home or hides it.
  PMC.scene('manage', (params, el) => {
    const rail = PMC.rail('manage'), page = h('div.page.lib', { 'data-scroll': 'v' });
    el.appendChild(h('div.home', rail, h('div.hbody', page)));
    const on = a => A().shown().some(x => x.id === a.id);

    function appTile(a) {
      const t = PMC.f(h('button.tile' + (on(a) ? '.on' : ''), { data: { key: a.id } }, h('span.aw', A().art(a)), h('span.lbl', { text: a.name })), {
        ok: () => A().open(a),
        opt: async () => {
          const items = [{ label: on(a) ? 'Hide from Home' : 'Pin to Home', icon: on(a) ? 'x' : 'check' }];
          if (a.kind === 'web') items.push({ label: 'Remove website', icon: 'trash', danger: true });
          const i = await PMC.menu({ title: a.name, items });
          if (i === 0) { A().setVisible(a, !on(a)); PMC.toast(a.name + (on(a) ? ' is on Home' : ' hidden from Home'), { icon: 'check' }); render(); }
          if (i === 1) { A().removeWeb(a.id); render(); }
        },
      });
      return t;
    }
    async function addSite() {
      const url = await PMC.ask({ title: 'Website address', kind: 'url', hint: 'For example: bbc.co.uk/weather', max: 200 }); if (!url || !url.trim()) return;
      const host = url.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
      const name = await PMC.ask({ title: 'Name it', value: host.split('.')[0].replace(/^./, c => c.toUpperCase()), max: 16 }); if (!name || !name.trim()) return;
      A().addWeb(name.trim(), url.trim()); PMC.toast(name.trim() + ' added to Home', { icon: 'check' }); render(true);
    }
    function row(title, list, extra) {
      if (!list.length && !extra) return;
      const s = h('section.sec'), r = h('div.agrid.lrow', { 'data-scroll': 'h' });
      s.appendChild(h('h2', { text: title }));
      if (extra) r.appendChild(extra);
      list.forEach(a => r.appendChild(appTile(a)));
      s.appendChild(r); page.appendChild(s);
    }
    function render(focusNew) {
      const key = PMC.focus.cur && PMC.focus.cur.dataset ? PMC.focus.cur.dataset.key : null, top = page.scrollTop;
      PMC.clear(page);
      page.appendChild(h('div.phead', h('h1', { text: 'Library' }), h('p', { text: 'OK opens. Options pins to Home or hides.' })));
      const tvApps = A().TV, webs = A().web();
      const add = PMC.f(h('button.tile.addweb', { data: { key: 'add' } }, h('span.aw', h('span.art', { style: 'background:#171717;color:#FAFAF7' }, h('span.bi', { html: PMC.icon('plus') }))), h('span.lbl', { text: 'Add a website' })), { ok: addSite });
      row('Streaming and TV', tvApps.filter(a => !/music|spotify|tiktok/i.test(a.id)));
      row('Music and video', tvApps.filter(a => /music|spotify|tiktok/i.test(a.id)));
      row('Built in', A().BUILTIN);
      row('Your websites', webs, add);
      page.scrollTop = top;
      const t = key && PMC.$('[data-key="' + key + '"]', page);
      if (focusNew && webs.length) { const w = PMC.$('[data-key="' + webs[webs.length - 1].id + '"]', page); if (w) PMC.focus.set(w, { quiet: true }); }
      else if (t) PMC.focus.set(t, { quiet: true, instant: true });
    }
    render();
    return railScene(el, rail, page, { first: () => PMC.$('.tile', page) });
  });

  // the keys every "rail + page" screen shares: Left goes to the rail, Right comes back
  function railScene(el, rail, page, o) {
    return {
      el, last: o.first && o.first(),
      key(k) {
        const F = PMC.focus, cur = F.cur;
        if (!cur) return false;
        if (k === 'left' && page.contains(cur)) { if (!F.move('left', page)) F.set(PMC.$('.ri.cur', rail) || PMC.$('.ri', rail)); return true; }
        if (k === 'right' && rail.contains(cur)) { const t = o.first && o.first(); if (t) F.set(t); return true; }
        return false;
      },
      back() { return PMC.backDefault(); },
      destroy() { if (rail._off) rail._off(); },
    };
  }
  PMC.railScene = railScene;

  // ---- Search: type, and apps, games and the web come up
  PMC.scene('search', (params, el) => {
    const rail = PMC.rail('search'), page = h('div.page', { 'data-scroll': 'v' });
    el.appendChild(h('div.home', rail, h('div.hbody', page)));
    let query = '';
    const bar = PMC.f(h('button.sbar', { data: { key: 'q' } }, h('span', { html: PMC.icon('search') }), h('b', { text: 'Search apps, games and the web' })), { ok: ask, quiet: true });

    async function ask() {
      const v = await PMC.ask({ title: 'Search', value: query, hint: 'Apps, games, or anything on the web', max: 80, done: 'Search' });
      if (v == null) return; query = v.trim(); render(); PMC.focus.set(PMC.$('.res .tile', page) || bar, { quiet: true });
    }
    function render() {
      PMC.clear(page);
      bar.querySelector('b').textContent = query || 'Search apps, games and the web';
      page.appendChild(h('div.phead', bar));
      const ql = query.toLowerCase();
      const all = A().ALL.concat(A().web(), PMC.games ? PMC.games.LIST : []);
      const hits = ql ? all.filter(a => a.name.toLowerCase().indexOf(ql) >= 0) : A().shown().filter(a => (PMC.me.get('recent', []) || []).indexOf(a.id) >= 0).slice(0, 5);
      const sec = h('section.sec.res'); sec.appendChild(h('h2', { text: ql ? 'Apps and games' : 'Recent' }));
      const g = h('div.agrid');
      hits.forEach(a => g.appendChild(PMC.f(h('button.tile', { data: { key: a.id } }, A().art(a), h('span.lbl', { text: a.name })), { ok: () => A().open(a) })));
      if (!hits.length) g.appendChild(h('p.empty', { text: ql ? 'No apps or games match.' : 'Nothing opened yet.' }));
      sec.appendChild(g); page.appendChild(sec);
      if (ql) {
        const w = h('section.sec'); w.appendChild(h('h2', { text: 'On the web' }));
        w.appendChild(PMC.f(h('button.srcn.wide.websrch', { data: { key: 'web' } }, h('span.sic', { html: PMC.icon('globe') }), h('span.stx', h('b', { text: 'Search the web for “' + query + '”' }), h('small', { text: 'Opens in the Browser' }))), { ok: () => PMC.go('/apps/browser?q=' + encodeURIComponent(query)) }));
        page.appendChild(w);
      }
    }
    render();
    setTimeout(ask, 350);              // ready to type as soon as you arrive
    const inst = railScene(el, rail, page, { first: () => bar });
    inst.noFirst = false;
    return inst;
  });
})();
