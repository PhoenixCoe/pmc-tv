/* PMC TV sounds. All generated in code, all low, muffled, soft and short.
   System sounds (boot, shutdown, rest, wake) are a few low bell notes heard through a warm filter.
   Interface sounds (move, select, back, digit, wrong) are tiny muted taps. */
const PMCSound = (() => {
  let live = null, lastTap = 0, level = 1;   // level: the menu-sound setting; 0 while the TV is muted
  const SYS_LEVEL = 3.5, UI_LEVEL = 9;

  function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }

  // one chain for everything: a warm low-pass (the muffle) into a small room, then a gentle limiter
  function bus(c) {
    const out = c.createGain(); out.gain.value = level;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -8; comp.knee.value = 6; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2;
    out.connect(comp).connect(c.destination);
    const len = Math.floor(c.sampleRate * 1.6), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch), r = rng(7 + ch);
      for (let i = 0; i < len; i++) d[i] = r() * Math.pow(1 - i / len, 4); }
    const rev = c.createConvolver(); rev.buffer = ir;
    const wet = c.createGain(); wet.gain.value = .35; rev.connect(wet).connect(out);
    const lp = f => { const x = c.createBiquadFilter(); x.type = 'lowpass'; x.frequency.value = f; x.Q.value = .5; return x; };
    const sys = { out: lp(900), rev: lp(900) }, ui = { out: lp(1300), rev: lp(1300) };
    // loudness: system sounds about 3.5 times, interface taps about 9 times what they were
    const lvl = (g, to) => { const x = c.createGain(); x.gain.value = g; x.connect(to); return x; };
    sys.out.connect(lvl(SYS_LEVEL, out)); sys.rev.connect(lvl(SYS_LEVEL, rev)); ui.out.connect(lvl(UI_LEVEL, out)); ui.rev.connect(lvl(UI_LEVEL, rev));
    return { sys, ui, out };
  }

  // a soft bell: gentle attack, short decay, almost no overtones
  function bell(c, b, f, at, gain, decay, attack = .08, send = .7) {
    const env = c.createGain(); env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + attack);
    env.gain.exponentialRampToValueAtTime(.0001, at + decay);
    const s = c.createGain(); s.gain.value = send;
    env.connect(b.out); env.connect(s).connect(b.rev);
    for (const [m, g] of [[1, 1], [2, .1]]) {
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine'; o.frequency.value = f * m; og.gain.value = g;
      o.connect(og).connect(env); o.start(at); o.stop(at + decay + .05);
    }
  }

  function pad(c, b, freqs, at, dur, gain) {
    const env = c.createGain();
    env.gain.setValueAtTime(0, at); env.gain.linearRampToValueAtTime(gain, at + .35);
    env.gain.exponentialRampToValueAtTime(.0001, at + dur);
    env.connect(b.out); env.connect(b.rev);
    for (const f of freqs) for (const det of [-6, 6]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = det;
      o.connect(env); o.start(at); o.stop(at + dur + .05);
    }
  }

  // notes, all in a low register
  const E2 = 82.41, B2 = 123.47, E3 = 164.81, GS3 = 207.65, B3 = 246.94, E4 = 329.63, GS4 = 415.3, B4 = 493.88;
  const RECIPES = {
    boot(c, b, t) {
      pad(c, b.sys, [E2, B2, E3], t, 2.4, .02);
      [[E3, 0], [B3, .16], [GS3, .32], [E4, .5]].forEach(([f, d], i) => bell(c, b.sys, f, t + d, .07 - i * .006, 1.6, i ? .06 : .025));   // first note lands with the ripple
    },
    shutdown(c, b, t) {
      pad(c, b.sys, [E2, B2], t, 1.8, .016);
      [[E4, 0], [GS3, .16], [B3, .32], [E3, .5]].forEach(([f, d], i) => bell(c, b.sys, f, t + d, .055 - i * .005, 1.3, .08));
    },
    rest(c, b, t)  { [[B3, 0], [E3, .16]].forEach(([f, d]) => bell(c, b.sys, f, t + d, .05, 1.1, .06)); },
    wake(c, b, t)  { [[E3, 0], [B3, .13]].forEach(([f, d]) => bell(c, b.sys, f, t + d, .05, 1, .05)); },
    // interface taps: very short, very quiet
    move(c, b, t)   { bell(c, b.ui, B4, t, .022, .09, .004, .25); },
    digit(c, b, t)  { bell(c, b.ui, GS4, t, .024, .09, .004, .25); },
    select(c, b, t) { bell(c, b.ui, GS4, t, .03, .16, .006, .3); bell(c, b.ui, B4, t + .055, .03, .2, .006, .3); },
    back(c, b, t)   { bell(c, b.ui, B4, t, .026, .14, .006, .3); bell(c, b.ui, GS4, t + .055, .026, .18, .006, .3); },
    wrong(c, b, t)  { bell(c, b.ui, B2 * 2, t, .05, .16, .004, .2); bell(c, b.ui, B2 * 2, t + .12, .05, .2, .004, .2); },
  };
  const TAPS = new Set(['move', 'digit']);

  // wake the audio system before it's needed, so the first sound isn't late. Returns the speaker delay in seconds.
  async function prime() {
    try {
      if (!live) { const c = new AudioContext({ latencyHint: 'interactive' }); live = { c, b: bus(c) }; }
      if (live.c.state === 'suspended') await Promise.race([live.c.resume(), new Promise(r => setTimeout(r, 400))]);
      return live.c.state === 'running' ? (live.c.baseLatency || 0) + (live.c.outputLatency || 0) : 0;
    } catch (e) { return 0; }
  }

  function setLevel(v) { level = v; if (live) live.b.out.gain.setTargetAtTime(v, live.c.currentTime, .02); }
  function play(kind, delay = 0) {
    if (level === 0 && kind !== 'boot') return;
    try {
      if (TAPS.has(kind)) { const n = performance.now(); if (n - lastTap < 45) return; lastTap = n; }   // holding a key never machine-guns
      if (!live) { const c = new AudioContext({ latencyHint: 'interactive' }); live = { c, b: bus(c) }; }
      if (live.c.state === 'suspended') live.c.resume();   // the kiosk starts Chromium with autoplay allowed
      RECIPES[kind](live.c, live.b, live.c.currentTime + .005 + delay);
    } catch (e) { /* no audio device: carry on silently */ }
  }

  async function renderWav(kind, seconds, offset = 0) {
    const sr = 48000, c = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
    const kinds = Array.isArray(kind) ? kind : [[kind, offset]];
    const b = bus(c); kinds.forEach(([k, o]) => RECIPES[k](c, b, o));
    const buf = await c.startRendering(), n = buf.length, data = new DataView(new ArrayBuffer(44 + n * 4));
    const str = (o, s) => [...s].forEach((ch, i) => data.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF'); data.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); data.setUint32(16, 16, true);
    data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, sr, true); data.setUint32(28, sr * 4, true);
    data.setUint16(32, 4, true); data.setUint16(34, 16, true); str(36, 'data'); data.setUint32(40, n * 4, true);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let i = 0; i < n; i++) { data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
                                  data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
    let bin = ''; const u8 = new Uint8Array(data.buffer);
    for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return btoa(bin);
  }

  return { play, prime, renderWav, setLevel, get level() { return level; } };
})();
