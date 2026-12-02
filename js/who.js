/* Who's watching: everyone on the TV, with a PIN card for the ones that have one. */
(() => {
  'use strict';
  const { h } = PMC;

  PMC.scene('who', (params, el) => {
    const people = PMC.profiles.slice();
    const cards = people.map((p, i) => {
      const c = PMC.f(h('button.pcard', { data: { key: p.id } }, h('span.pav', PMC.avatar(p, 'big')), h('b', { text: p.name }), p.pin ? h('span.plock', { html: PMC.icon('lock') }) : null),
        { ok: () => choose(p, c) });
      return c;
    });
    const add = PMC.f(h('button.pcard.padd', h('span.pav', h('span.av.big.addav', { html: PMC.icon('plus') })), h('b', { text: 'Add' })), { ok: () => PMC.go('/setup?add') });
    if (people.length < 6) cards.push(add);
    const time = h('div.wtime');
    const tick = () => { const n = PMC.now(); time.textContent = n.time + (n.ap ? ' ' + n.ap : ''); };
    tick(); const clock = setInterval(tick, 15000), offPref = PMC.on('pref', e => { if (e.key === 'clock24') tick(); });
    const power = PMC.f(h('button.cornerbtn', { html: PMC.icon('power') + '<b>Power</b>' }), { ok: () => PMC.overlays.power() });

    el.appendChild(h('div.who', h('img.wmark', { src: '/logos/pmc-mark-white.svg', alt: 'PMC' }), time,
      h('div.wcentre', h('h1', { text: 'Who’s watching?' }), h('div.pcards', cards)), power));

    async function choose(p, card) {
      if (!p.pin) return PMC.signIn(p);
      let tries = 0;
      for (;;) {
        const pin = await PMC.ask({ kind: 'pin', title: p.name + '’s PIN', secret: true, hint: tries ? 'That was not right. Try again.' : 'Type your 4-digit PIN' });
        if (pin == null) { PMC.focus.set(card, { quiet: true }); return; }
        const r = await PMC.api('/profiles/unlock', { id: p.id, pin });
        if (r && r.ok) return PMC.signIn(p);
        PMC.snd('wrong'); tries++;
        if (r && r.wait) { await PMC.notice('Too many tries', 'Wait ' + r.wait + ' seconds, then try again.', 'lock'); PMC.focus.set(card, { quiet: true }); return; }
      }
    }

    const last = people.findIndex(p => p.id === PMC.lastId);
    const start = cards[last >= 0 ? last : 0];
    return {
      last: start,
      key(k, ch) {
        if (k === 'digit' && +ch >= 1 && +ch <= people.length) { PMC.focus.set(cards[+ch - 1]); return true; }
        if (k === 'down') { if (PMC.focus.cur !== power) { PMC.focus.set(power); return true; } }
        if (k === 'up' && PMC.focus.cur === power) { PMC.focus.set(start); return true; }
        return false;
      },
      back() { return true; },
      destroy() { clearInterval(clock); offPref(); },
    };
  });
})();
