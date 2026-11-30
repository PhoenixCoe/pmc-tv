/* PMC TV halftone renderer, built for a Raspberry Pi 4B.
   Every halftone dot is its own tiny square, sized to the dot (instanced drawing). The GPU works each dot's size
   out once in the vertex shader, instead of every pixel searching for nearby dots, and dots that are off cost nothing.
   The canvas draws at most 1080p and drops resolution by itself if frames ever run slow. */
const HT = (() => {
  const VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec4 aDot;          // x, y (css px, unzoomed), near the logo, soft logo mask
  uniform vec2 uRes; uniform float uS, uBand, uRin, uRlogo, uRout, uAmpIn, uAmpOut, uOut, uStarted, uZoom, uLogo, uTime, uAmbient, uLayer, uPx;
  uniform vec3 uTint;
  out vec2 vLocal; out float vR; out vec3 vCol; out vec2 vUV; out float vA;
  const vec3 GREEN = vec3(.200,.475,.341), GOLD = vec3(.706,.604,.341), WHITE = vec3(.980,.980,.969);
  float sm(float v){ v = clamp(v, 0., 1.); return v * v * v * (v * (v * 6. - 15.) + 10.); }
  void main(){
    vec2 corner = vec2((gl_VertexID == 1 || gl_VertexID == 4 || gl_VertexID == 5) ? 1. : -1., (gl_VertexID >= 2 && gl_VertexID != 4) ? 1. : -1.);
    vec2 c = uRes * .5, p = aDot.xy;
    float d = length(p - c), r = 0., a = 1.;
    vec3 col = WHITE;
    if (uLayer < .5) {                         // the ripple
      float r0 = uOut > .5 ? uRout : uRin, amp = uOut > .5 ? uAmpOut : uAmpIn;
      float k = (d - r0) / uBand, e = (d - r0 * .7) / (uBand * 1.5), mn = exp(-k * k);
      r = max(mn, .45 * exp(-e * e)) * amp * uS * .5 * (1. - aDot.w);
      col = mix(GREEN, GOLD, sm((k + .1) / .9) * mn);
    } else if (uLayer < 1.5) {                 // the logo, built from dots
      float L = 0.;
      if (uStarted > .5) { L = sm((uRlogo - d) / (uBand * 2.6)); if (uOut > .5) L *= 1. - sm((uRout - d) / (uBand * 2.2)); }
      r = L * uS * .82; a = uLogo;
    } else {                                   // rest / picker waves (60in scale grid)
      float S2 = uS * .82;
      vec2 s1 = c + vec2(sin(uTime * .07), cos(uTime * .05)) * uRes * vec2(.34, .3);
      vec2 s2 = c + vec2(cos(uTime * .043 + 1.7), sin(uTime * .061 + .4)) * uRes * .32;
      float w = .5 + .25 * sin(length(p - s1) / (S2 * 7.) - uTime * .8) + .25 * sin(length(p - s2) / (S2 * 11.) - uTime * .55 + 1.3);
      w = sm((w - .3) / .65);
      r = w * S2 * .4 * uAmbient;
      col = mix(uTint * .8, mix(uTint, vec3(1.), .4), sm((w - .88) / .12) * .6);
    }
    if (r < uPx * .15 || a < .002) { gl_Position = vec4(2., 2., 2., 1.); return; }   // dot is off: nothing to draw
    float half_ = r + uPx * 1.5;
    vec2 screen = c + (p - c) * uZoom + corner * half_ * uZoom;
    vLocal = corner * half_ * uZoom; vR = r * uZoom; vCol = col; vA = a;
    vUV = (p + corner * half_) / uRes;
    gl_Position = vec4(screen.x / uRes.x * 2. - 1., 1. - screen.y / uRes.y * 2., 0., 1.);
  }`;

  const FS = `#version 300 es
  precision mediump float;
  in vec2 vLocal; in float vR; in vec3 vCol; in vec2 vUV; in float vA;
  uniform sampler2D uCrisp; uniform highp float uLayer, uPx;
  out vec4 o;
  void main(){
    float dist = length(vLocal);
    float a = clamp((vR - dist) / uPx + .5, 0., 1.) * clamp(vR / uPx * 2., 0., 1.) * vA;
    if (uLayer > .5 && uLayer < 1.5) a *= texture(uCrisp, vUV).a;     // logo dots are cut to the exact outline
    if (a < .003) discard;
    o = vec4(vCol * a, a);
  }`;

  let gl, prog, U = {}, crisp, mark, canvas, W, H, scale = 1, quality = 1;
  const G = {}, buf = {};
  let frames = [], lastDraw = 0;

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function upload(name, data) {
    const b = buf[name] || (buf[name] = { vao: gl.createVertexArray(), vbo: gl.createBuffer() });
    gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(0, 1);
    b.count = data.length / 4;
  }

  // 45 degree print screen of dot centres covering the screen
  function grid(S, fn) {
    const out = [], cx = W / 2, cy = H / 2, A = Math.SQRT1_2, n = Math.ceil(Math.hypot(W, H) / 2 / S) + 2;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = cx + (i * A - j * A) * S, y = cy + (i * A + j * A) * S;
      if (x < -S || y < -S || x > W + S || y > H + S) continue;
      fn(out, x, y);
    }
    return new Float32Array(out);
  }

  function size() {
    const dpr = window.devicePixelRatio || 1;
    W = innerWidth; H = innerHeight;
    scale = Math.min(dpr, 1920 / W, 1080 / H) * quality;       // never more than 1080p of pixels
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function build() {
    size();
    G.W = W; G.H = H;
    G.S = Math.max(6, H / 104);
    G.band = G.S * 11;
    G.reach = Math.hypot(W, H) / 2 + G.band * 2.5;
    const lw = Math.min(W * .22, H * .22 * 2582 / 1454), lh = lw * 1454 / 2582;   // intro logo: 50in scale
    const L = { x: W / 2 - lw / 2, y: H / 2 - lh / 2, w: lw, h: lh };

    // exact outline for cutting the logo dots (at drawing resolution)
    const cv = document.createElement('canvas'); cv.width = canvas.width; cv.height = canvas.height;
    const g = cv.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); g.drawImage(mark, L.x, L.y, L.w, L.h);
    crisp = crisp || gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, crisp);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // which dots belong to the logo, and a soft mask that keeps ripple dots off the letters: worked out once, on the CPU
    const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
    const mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(mark, L.x, L.y, L.w, L.h);
    const md = mg.getImageData(0, 0, W, H).data, at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0 : md[((y | 0) * W + (x | 0)) * 4 + 3] / 255;
    const S = G.S, q = S * .8, r = S * .35, OFF = [[0,0],[q,0],[-q,0],[0,q],[0,-q],[q*.7,q*.7],[-q*.7,q*.7],[q*.7,-q*.7],[-q*.7,-q*.7]];
    const logoDots = [];
    upload('intro', grid(S, (o, x, y) => {
      const soft = (at(x, y) * 2 + at(x - r, y) + at(x + r, y) + at(x, y - r) + at(x, y + r)) / 6;
      let near = 0; for (const [ox, oy] of OFF) near = Math.max(near, at(x + ox, y + oy));
      o.push(x, y, near, soft);
      if (near > .02) logoDots.push(x, y, 1, soft);
    }));
    upload('logo', new Float32Array(logoDots));
    upload('waves', grid(S * .82, (o, x, y) => o.push(x, y, 0, 0)));
  }

  function setup(cv, markImg) {
    canvas = cv; mark = markImg;
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    for (const n of ['uRes','uS','uBand','uRin','uRlogo','uRout','uAmpIn','uAmpOut','uOut','uStarted','uZoom','uLogo','uTime','uAmbient','uLayer','uPx','uTint','uCrisp'])
      U[n] = gl.getUniformLocation(prog, n);
    gl.uniform1i(U.uCrisp, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);   // dots are premultiplied
    build();
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(build, 150); });
  }

  // if frames run slow for a second, quietly draw at a lower resolution
  // ignores the first two seconds (loading), and only steps down after two slow seconds in a row
  let started = 0, slow = 0;
  function watch() {
    const now = performance.now(), dt = now - lastDraw; lastDraw = now;
    if (!started) started = now;
    if (now - started < 2000) return;
    if (dt > 0 && dt < 250) frames.push(dt);
    if (frames.length >= 60) {
      const avg = frames.reduce((a, b) => a + b) / frames.length; frames = [];
      slow = avg > 21 ? slow + 1 : 0;
      if (slow >= 2 && quality > .55) { quality = Math.max(.55, quality * .85); slow = 0; size(); }
    }
  }

  function layer(name, n) { const b = buf[name]; if (!b.count) return; gl.uniform1f(U.uLayer, n); gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, b.count); }

  function draw(p) {
    if (!window.__pmcStill) watch();
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uS, G.S); gl.uniform1f(U.uBand, G.band); gl.uniform1f(U.uPx, 1 / scale);
    gl.uniform1f(U.uRin, p.rIn || 0); gl.uniform1f(U.uRlogo, p.rLogo ?? (p.rIn || 0)); gl.uniform1f(U.uRout, p.rOut || 0);
    gl.uniform1f(U.uAmpIn, p.ampIn || 0); gl.uniform1f(U.uAmpOut, p.ampOut || 0);
    gl.uniform1f(U.uOut, p.out ? 1 : 0); gl.uniform1f(U.uStarted, p.started ? 1 : 0);
    gl.uniform1f(U.uZoom, p.zoom || 1); gl.uniform1f(U.uLogo, p.logo ?? 1);
    gl.uniform1f(U.uTime, p.time || 0); gl.uniform1f(U.uAmbient, p.ambient || 0);
    const tint = p.tint || [.2, .475, .341]; gl.uniform3f(U.uTint, tint[0], tint[1], tint[2]);
    if (p.mode === 1) layer('waves', 2);
    else { layer('intro', 0); if (p.started) layer('logo', 1); }
  }

  function clear() { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }

  return { setup, draw, clear, G, get quality() { return quality; } };
})();
