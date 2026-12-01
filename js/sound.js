/* PMC TV sounds. All made in code, never recorded: soft rounded chimes in a calm, glassy style,
   heard through a gentle filter so nothing is sharp. System sounds (boot, shutdown, rest, wake) are a small
   rising or falling phrase over a warm pad. Interface sounds (move, select, back, digit, wrong) are short taps.
   They are loud enough to hear across a room without ever being harsh. */
const PMCSound = (() => {
  let live = null, lastTap = 0, level = 1;   // level: the menu-sound setting; 0 while the TV is muted
  const SYS_LEVEL = 5.5, UI_LEVEL = 12, MAKEUP = 1.9;

  function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }

  // one chain for everything: a warm low-pass (the muffle) into a small room, then a gentle limiter
  function bus(c) {
    const out = c.createGain(); out.gain.value = level;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = .003; comp.release.value = .25;
    const make = c.createGain(); make.gain.value = MAKEUP;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .08;
    out.connect(comp).connect(make).connect(lim).connect(c.destination);
    const len = Math.floor(c.sampleRate * 1.6), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch), r = rng(7 + ch);
      for (let i = 0; i < len; i++) d[i] = r() * Math.pow(1 - i / len, 4); }
    const rev = c.createConvolver(); rev.buffer = ir;
    const wet = c.createGain(); wet.gain.value = .35; rev.connect(wet).connect(out);
    const lp = f => { const x = c.createBiquadFilter(); x.type = 'lowpass'; x.frequency.value = f; x.Q.value = .5; return x; };
    const sys = { out: lp(1500), rev: lp(1200) }, ui = { out: lp(1700), rev: lp(1300) };
    // loudness: set here, then a makeup gain and a limiter at the end keep it full but never clipped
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
    for (const [m, g] of [[1, 1], [2, .1], [3, .02]]) {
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

  // notes: a calm major pentatonic, mid register, so every sound sits together
  const E4 = 329.63, D3 = 146.83, A3 = 220, D4 = 293.66, FS4 = 369.99, A4 = 440, B4 = 493.88, D5 = 587.33, E5 = 659.25, FS5 = 739.99, A5 = 880, B5 = 987.77, D6 = 1174.66;
  const RECIPES = {
    // all of it low and round: nothing above the middle of the keyboard
    boot(c, b, t)     { pad(c, b.sys, [D3, A3], t, 5, .03); bell(c, b.sys, D4, t, .12, 2.6, .12, .8); },          // the first ripple
    bootend(c, b, t)  { [[D3, 0], [A3, .2], [D4, .4], [FS4, .62]].forEach(([f, d], i) => bell(c, b.sys, f, t + d, .12 - i * .01, 2.6, .12, .8)); },
    shutdown(c, b, t) { pad(c, b.sys, [D3, A3], t, 2.2, .03); [[D4, 0], [A3, .22], [FS4 / 2, .46], [D3, .72]].forEach(([f, d], i) => bell(c, b.sys, f, t + d, .12 - i * .008, 1.8, .08)); },
    rest(c, b, t)     { [[D4, 0], [A3, .24], [D3, .5]].forEach(([f, d]) => bell(c, b.sys, f, t + d, .11, 1.5, .08)); },
    wake(c, b, t)     { [[D3, 0], [A3, .18], [D4, .36]].forEach(([f, d]) => bell(c, b.sys, f, t + d, .11, 1.5, .08)); },
    // interface taps: short, round and soft, low in the range
    move(c, b, t)   { bell(c, b.ui, D4, t, .06, .12, .006, .25); },
    digit(c, b, t)  { bell(c, b.ui, E4, t, .06, .13, .006, .25); },
    select(c, b, t) { bell(c, b.ui, D4, t, .07, .22, .008, .35); bell(c, b.ui, A4, t + .08, .06, .3, .008, .35); },
    back(c, b, t)   { bell(c, b.ui, A4, t, .06, .2, .008, .35); bell(c, b.ui, D4, t + .08, .06, .28, .008, .35); },
    wrong(c, b, t)  { bell(c, b.ui, D3, t, .1, .22, .006, .2); bell(c, b.ui, D3 * .89, t + .14, .1, .28, .006, .2); },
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
// a top-level const is not a property of window, and the rest of the OS looks for it there
window.PMCSound = PMCSound;
