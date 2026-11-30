/* PMC TV's own store, for when it isn't loaded from the Pi (the TV normally loads it from the Pi, which keeps
   people and PINs itself). Same requests as the Pi service, kept in this browser. PINs are stored only as
   salted PBKDF2 hashes, and wrong guesses are slowed down. */
const PMCStore = (() => {
  const KEY = 'pmc-tv-store';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} };
  const data = () => { const d = load(); d.profiles = d.profiles || []; d.system = d.system || {}; return d; };
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const NAME = /^[A-Za-z0-9 '\-]{1,16}$/;
  let fails = 0, lockUntil = 0;

  async function hash(pin, salt) {
    if (window.crypto && crypto.subtle) {
      const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
      return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120000, hash: 'SHA-256' }, k, 256));
    }
    let h = 2166136261; for (const c of salt + pin) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16);
  }
  const pub = p => ({ id: p.id, name: p.name, colour: p.colour, hasPin: !!p.pin, apps: p.apps || null });
  const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'person';

  async function api(path, body) {
    const d = data();
    switch (path) {
      case '/system': if (body) { Object.assign(d.system, body); save(d); } return { ok: true, ...d.system };
      case '/profiles': return { profiles: d.profiles.map(pub), last: d.last || null };
      case '/profiles/last': d.last = body.id; save(d); return { ok: true };
      case '/profiles/apps': { const p = d.profiles.find(x => x.id === body.id); if (p) { p.apps = body.apps; save(d); } return { ok: !!p }; }
      case '/profiles/create': {
        const name = String(body.name || '').trim();
        if (!NAME.test(name)) return { ok: false, error: 'name' };
        if (d.profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'taken' };
        let id = slug(name), n = 2; while (d.profiles.some(p => p.id === id)) id = slug(name) + '-' + n++;
        const p = { id, name, colour: body.colour || '#337957' };
        if (body.pin) { p.salt = hex(crypto.getRandomValues(new Uint8Array(16))); p.pin = await hash(String(body.pin), p.salt); }
        d.profiles.push(p); save(d); return { ok: true, id };
      }
      case '/profiles/unlock': {
        const p = d.profiles.find(x => x.id === body.id); if (!p) return { ok: false };
        if (!p.pin) return { ok: true };
        if (Date.now() < lockUntil) return { ok: false, wait: Math.ceil((lockUntil - Date.now()) / 1000) };
        const ok = (await hash(String(body.pin || ''), p.salt)) === p.pin;
        if (ok) fails = 0; else if (++fails >= 5) { lockUntil = Date.now() + 30000; fails = 0; }
        return { ok };
      }
      case '/profiles/update': {
        const p = d.profiles.find(x => x.id === body.id); if (!p) return { ok: false, error: 'missing' };
        if (p.pin && (await hash(String(body.auth || ''), p.salt)) !== p.pin) return { ok: false, error: 'auth' };
        if ('name' in body) {
          const name = String(body.name || '').trim();
          if (!NAME.test(name)) return { ok: false, error: 'name' };
          if (d.profiles.some(x => x !== p && x.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'taken' };
          p.name = name;
        }
        if ('colour' in body) p.colour = body.colour;
        if ('pin' in body) { if (body.pin === null) { delete p.pin; delete p.salt; } else if (/^\d{4}$/.test(String(body.pin))) { p.salt = hex(crypto.getRandomValues(new Uint8Array(16))); p.pin = await hash(String(body.pin), p.salt); } else return { ok: false, error: 'pin' }; }
        save(d); return { ok: true };
      }
      case '/profiles/delete': {
        const p = d.profiles.find(x => x.id === body.id); if (!p) return { ok: false, error: 'missing' };
        if (p.pin && (await hash(String(body.auth || ''), p.salt)) !== p.pin) return { ok: false, error: 'auth' };
        d.profiles = d.profiles.filter(x => x.id !== body.id); if (d.last === body.id) d.last = null; save(d); return { ok: true };
      }
      default: return null;
    }
  }
  return { api };
})();
