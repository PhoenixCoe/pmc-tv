/* PMC TV core: helpers, events, saved settings (kept on the Pi so a cleared TV browser loses nothing), the Pi's service API. */
(() => {
  'use strict';
  const PMC = window.PMC = {};

  // ---- tiny DOM helpers -----------------------------------------------------------------------
  PMC.$ = (s, r) => (r || document).querySelector(s);
  PMC.$$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  // h('div.card#id', { text, html, on: { click }, data: { k: v }, style: {…} | 'css', title: '…' }, child, [children]…)
  PMC.h = (sel, props, ...kids) => {
    if (props != null && (typeof props !== 'object' || props.nodeType || Array.isArray(props))) { kids.unshift(props); props = null; }
    const m = /^([a-z0-9]*)((?:[.#][\w-]+)*)$/i.exec(sel || 'div') || [0, 'div', ''];
    const el = document.createElement(m[1] || 'div');
    (m[2].match(/[.#][\w-]+/g) || []).forEach(p => p[0] === '#' ? (el.id = p.slice(1)) : el.classList.add(p.slice(1)));
    if (props) for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'on') for (const e in v) el.addEventListener(e, v[e]);
      else if (k === 'data') for (const d in v) el.dataset[d] = v[d];
      else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else for (const s in v) el.style.setProperty(s, v[s]); }
      else if (k === 'class') v.split(' ').forEach(c => c && el.classList.add(c));
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = k => { if (k == null || k === false) return; if (Array.isArray(k)) k.forEach(add); else el.appendChild(k.nodeType ? k : document.createTextNode(String(k))); };
    kids.forEach(add);
    return el;
  };
  PMC.clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  // ---- events ---------------------------------------------------------------------------------
  const L = {};
  PMC.on = (t, f) => { (L[t] = L[t] || []).push(f); return () => PMC.off(t, f); };
  PMC.off = (t, f) => { L[t] = (L[t] || []).filter(x => x !== f); };
  PMC.emit = (t, d) => (L[t] || []).slice().forEach(f => { try { f(d); } catch (e) { console.error('[' + t + ']', e); } });

  // ---- small maths and colour helpers ---------------------------------------------------------
  PMC.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  PMC.ease = t => 1 - Math.pow(1 - PMC.clamp(t, 0, 1), 3);
  PMC.pad = n => (n < 10 ? '0' : '') + n;
  PMC.rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  PMC.lum = hex => { const n = parseInt(hex.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; };
  PMC.shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255];
    return '#' + c.map(v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0')).join(''); };
  PMC.fmtTime = (d, h24) => {
    const m = PMC.pad(d.getMinutes());
    if (h24) return PMC.pad(d.getHours()) + ':' + m;
    const h = d.getHours() % 12 || 12; return h + ':' + m;
  };
  PMC.ampm = d => d.getHours() < 12 ? 'AM' : 'PM';
  PMC.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  PMC.wait = ms => new Promise(r => setTimeout(r, ms));
  PMC.debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

  // ---- where are we running? The Pi serves the OS to the TV; anywhere else it is a demo kept in the browser ----
  PMC.onPi = /^https?:$/.test(location.protocol) && !!location.hostname && !/(^|\.)pmcstudios\.uk$|github\.io$/.test(location.hostname);

  // the browser-only stand-in for the Pi's service, so the public demo site and tests behave the same way
  const DK = 'pmc-demo';
  const ddb = () => { try { return Object.assign({ profiles: [], last: null, system: { setupDone: false }, prefs: {} }, JSON.parse(localStorage.getItem(DK))); } catch (e) { return { profiles: [], last: null, system: { setupDone: false }, prefs: {} }; } };
  const dsave = d => { try { localStorage.setItem(DK, JSON.stringify(d)); } catch (e) {} };
  const pub = p => ({ id: p.id, name: p.name, colour: p.colour, pin: !!p.pin, apps: p.apps || [] });
  function demoApi(path, body) {
    const d = ddb(), q = path.split('?')[1] || '', p0 = path.split('?')[0];
    const out = v => { dsave(d); return Promise.resolve(v); };
    if (p0 === '/profiles') return Promise.resolve({ profiles: d.profiles.map(pub), last: d.last });
    if (p0 === '/system') return body === undefined ? Promise.resolve(d.system) : (Object.assign(d.system, body), out(d.system));
    if (p0 === '/profiles/create') {
      const n = String(body.name || '').trim().slice(0, 16);
      if (!n) return Promise.resolve({ ok: false, error: 'name' });
      if (d.profiles.some(x => x.name.toLowerCase() === n.toLowerCase())) return Promise.resolve({ ok: false, error: 'taken' });
      const id = n.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'p' + Date.now();
      d.profiles.push({ id, name: n, colour: body.colour, pin: body.pin ? String(body.pin) : '' });
      return out({ ok: true, id });
    }
    if (p0 === '/profiles/unlock') { const p = d.profiles.find(x => x.id === body.id); return Promise.resolve({ ok: !!p && (!p.pin || p.pin === String(body.pin)) }); }
    if (p0 === '/profiles/update') {
      const p = d.profiles.find(x => x.id === body.id); if (!p) return Promise.resolve({ ok: false });
      if (p.pin && String(body.auth || '') !== p.pin) return Promise.resolve({ ok: false, error: 'auth' });
      if ('name' in body) p.name = String(body.name).trim().slice(0, 16) || p.name;
      if ('colour' in body) p.colour = body.colour;
      if ('pin' in body) p.pin = body.pin ? String(body.pin) : '';
      return out({ ok: true });
    }
    if (p0 === '/profiles/delete') { d.profiles = d.profiles.filter(x => x.id !== body.id); if (d.last === body.id) d.last = null; return out({ ok: true }); }
    if (p0 === '/profiles/last') { d.last = body.id; return out({ ok: true }); }
    if (p0 === '/prefs') {
      if (body === undefined) { const s = (/scope=([\w-]+)/.exec(q) || [])[1]; return Promise.resolve({ data: d.prefs[s] || {} }); }
      d.prefs[body.scope] = body.data; return out({ ok: true });
    }
    if (p0 === '/net') return Promise.resolve({ ethernet: false, online: navigator.onLine, managed: false });
    if (p0 === '/wifi') return Promise.resolve({ networks: [] });
    if (p0 === '/photos') return Promise.resolve({ photos: [] });
    if (p0 === '/version') return Promise.resolve({ version: 'demo' });
    return Promise.resolve(null);
  }
  PMC.api = (path, body) => {
    if (!PMC.onPi) return demoApi(path, body);
    const opts = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    return fetch('/api' + path, opts).then(r => r.json()).catch(() => null);
  };

  // ---- saved settings --------------------------------------------------------------------------
  // Two scopes: "dev" (this TV: look, sound, screensaver) and one per person (their apps, bookmarks, scores).
  // Written to the browser at once and to the Pi a moment later; read back from the Pi when the OS starts.
  const scopes = {};
  PMC.scope = name => {
    if (scopes[name]) return scopes[name];
    let data = {};
    try { data = JSON.parse(localStorage.getItem('pmc-s-' + name)) || {}; } catch (e) {}
    const push = PMC.debounce(() => PMC.api('/prefs', { scope: name, data }), 700);
    const s = scopes[name] = {
      name,
      get: (k, d) => (k in data ? data[k] : d),
      set(k, v) { data[k] = v; try { localStorage.setItem('pmc-s-' + name, JSON.stringify(data)); } catch (e) {} push(); PMC.emit('pref', { scope: name, key: k, value: v }); return v; },
      all: () => data,
      del(k) { delete data[k]; try { localStorage.setItem('pmc-s-' + name, JSON.stringify(data)); } catch (e) {} push(); },
      sync: async () => { const r = await PMC.api('/prefs?scope=' + name); if (r && r.data && Object.keys(r.data).length) { data = Object.assign({}, data, r.data); try { localStorage.setItem('pmc-s-' + name, JSON.stringify(data)); } catch (e) {} } },
    };
    return s;
  };
  PMC.DEFAULTS = {
    theme: 'dark', bg: 'waves', tile: 6, text: 1, labels: 'auto', reduce: false, clock24: true,
    sounds: true, soundLevel: 1, bootSound: true, shift: true, rest: 10, standby: 15, saver: 'clock',
    secSources: true, secGames: true, secShortcuts: false, recentFirst: true, weatherPlace: null,
  };
  PMC.dev = { get: k => { const v = PMC.scope('dev').get(k); return v === undefined ? PMC.DEFAULTS[k] : v; }, set: (k, v) => PMC.scope('dev').set(k, v) };
  let meId = null;
  PMC.me = {
    get id() { return meId; },
    get: (k, d) => meId ? PMC.scope('p-' + meId).get(k, d) : d,
    set: (k, v) => meId ? PMC.scope('p-' + meId).set(k, v) : v,
    async use(id) { meId = id; if (id) await PMC.scope('p-' + id).sync(); },
  };

  // ---- the two accents. Green or burgundy for the whole TV, or each person picks theirs. "plate" is the hard coloured block behind a focused thing,
  // "hi" is the lighter one for thin lines and small words, "tint" is what the waves take.
  PMC.ACCENTS = {
    green: { name: 'Green', plate: '#337957', hi: '#4FA57C', soft: '#9BD3B0', panel: '#1E3A2D', tint: '#337957' },
    burgundy: { name: 'Burgundy', plate: '#7E2A3E', hi: '#BC566F', soft: '#E8A9B8', panel: '#3A1C26', tint: '#8E3249' },
  };
  // the highlight colour is the colour the signed-in person picked (green until someone is signed in)
  PMC.accent = () => {
    const c = (PMC.person && PMC.person.colour) || '#337957', up = c.toUpperCase();
    if (up === '#337957') return PMC.ACCENTS.green;
    if (up === '#7E2A3E') return PMC.ACCENTS.burgundy;
    if (PMC.lum(c) > .6) return { name: 'White', plate: '#8A8A84', hi: '#D8D8D0', soft: '#EDEDE6', panel: '#2A2A28', tint: '#8A8A84' };
    return { name: 'Custom', plate: c, hi: PMC.shade(c, .3), soft: PMC.shade(c, .6), panel: PMC.shade(c, -.7), tint: c };
  };

  // apply a look setting to the page: accent colour, sizes
  PMC.applyLook = () => {
    const r = document.documentElement, a = PMC.accent();
    r.style.setProperty('--accent', a.plate);
    r.style.setProperty('--accent-hi', a.hi);
    r.style.setProperty('--accent-soft', a.soft);
    r.style.setProperty('--accent-panel', a.panel);
    r.style.setProperty('--accent-dim', PMC.shade(a.plate, -.55));
    r.style.setProperty('--accent-ink', '#FBF6EC');
        r.style.fontSize = (1.6 * PMC.dev.get('text')) + 'vh';
    document.body.classList.toggle('reduce', !!PMC.dev.get('reduce'));
    document.body.classList.toggle('plate', PMC.dev.get('theme') === 'colour');
    if (PMC.stage && PMC.stage.tint) PMC.stage.tint(a.tint);
    PMC.emit('look');
  };
  PMC.on('pref', e => { if (e.key === 'theme') PMC.applyLook(); });
  PMC.on('signin', () => PMC.applyLook());

  // the version this page was loaded as
  PMC.version = '';
  fetch('/VERSION', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => { t = (t || '').trim(); PMC.version = /^[0-9A-Za-z._-]{1,32}$/.test(t) ? t : ''; PMC.emit('version', PMC.version); }).catch(() => {});

  window.__pmcErrors = [];
  addEventListener('error', e => window.__pmcErrors.push(String(e.message)));
  addEventListener('unhandledrejection', e => window.__pmcErrors.push('promise: ' + (e.reason && e.reason.message || e.reason)));
})();
