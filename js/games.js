/* PMC TV games: Snake, Blocks, 2048 and Pong. Played with the remote: arrows to move, OK to rotate or start,
   Back to pause and leave. Each person keeps their own best scores. Drawn on one canvas, and only while a game is open. */
const PMCGames = (() => {
  const LIST = [
    { id: 'snake', name: 'Snake', how: 'Arrows steer. Eat to grow. Don’t hit yourself or the walls.' },
    { id: 'blocks', name: 'Blocks', how: 'Left and Right move. OK or Up turns. Down drops faster.' },
    { id: '2048', name: '2048', how: 'Arrows slide every tile. Two of the same join. Reach 2048.' },
    { id: 'pong', name: 'Pong', how: 'Up and Down move your bat. Player 2 uses Channel + and −.' },
  ];
  const MARKS = {
    snake: '<svg viewBox="0 0 60 40"><path d="M8 30h16V14h14v10h14" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="square"/><rect x="48" y="6" width="6" height="6" fill="#4E9A6E"/></svg>',
    blocks: '<svg viewBox="0 0 60 40"><g fill="#fff"><rect x="14" y="6" width="9" height="9"/><rect x="24" y="6" width="9" height="9"/><rect x="24" y="16" width="9" height="9"/><rect x="34" y="16" width="9" height="9"/></g><g fill="#4E9A6E"><rect x="14" y="26" width="9" height="9"/><rect x="24" y="26" width="9" height="9"/><rect x="34" y="26" width="9" height="9"/><rect x="44" y="26" width="9" height="9"/></g></svg>',
    '2048': '<svg viewBox="0 0 60 40"><g fill="#262626"><rect x="15" y="3" width="14" height="14"/><rect x="31" y="23" width="14" height="14"/></g><rect x="31" y="3" width="14" height="14" fill="#337957"/><rect x="15" y="23" width="14" height="14" fill="#fff"/></svg>',
    pong: '<svg viewBox="0 0 60 40"><g fill="#fff"><rect x="6" y="10" width="4" height="16"/><rect x="50" y="16" width="4" height="16"/></g><rect x="28" y="18" width="5" height="5" fill="#4E9A6E"/><path d="M30 2v36" stroke="#fff" stroke-width="1.5" stroke-dasharray="3 3" opacity=".5"/></svg>',
  };
  const ACC = '#337957', ACC2 = '#4E9A6E', WHITE = '#FAFAF7';
  let el, cv, ctx, hud, ov, game = null, id = null, on = false, paused = false, over = false, raf = 0, last = 0, W = 0, H = 0;
  const snd = n => { try { PMCSound.play(n); } catch (e) {} };
  const who = () => (window.PMCSYS && PMCSYS.current && PMCSYS.current()?.id) || 'all';
  const bestKey = () => 'pmc-tv-best-' + who() + '-' + id;
  const best = () => +localStorage.getItem(bestKey()) || 0;
  const saveBest = s => { if (s > best()) try { localStorage.setItem(bestKey(), String(s)); } catch (e) {} };

  function mount() {
    if (el) return;
    el = document.createElement('div'); el.id = 'games';
    el.innerHTML = '<div class="g-top"><span class="g-name"></span><span class="g-score"></span></div><canvas></canvas><div class="g-ov"></div><div class="g-how"></div>';
    document.body.appendChild(el);
    cv = el.querySelector('canvas'); ctx = cv.getContext('2d'); hud = el.querySelector('.g-score'); ov = el.querySelector('.g-ov');
    const st = document.createElement('style');
    st.textContent = `#games{position:fixed;inset:0;z-index:60;background:#050505;display:none;color:${WHITE};font-family:var(--t)}
#games.on{display:block}
#games .g-top{position:absolute;left:5vh;right:5vh;top:3.6vh;display:flex;justify-content:space-between;align-items:baseline}
#games .g-name{font-family:var(--d);font-size:5.4vh;text-transform:uppercase;line-height:1}
#games .g-score{font-size:2.6vh;opacity:.85}
#games canvas{position:absolute;left:50%;top:53%;transform:translate(-50%,-50%);border:3px solid #222;background:#000}
#games .g-how{position:absolute;left:5vh;bottom:3.4vh;font-size:2vh;opacity:.6}
#games .g-ov{position:absolute;inset:0;display:none;place-items:center;background:rgba(0,0,0,.72)}
#games .g-ov.on{display:grid}
#games .g-card{background:#0b0b0b;border:3px solid ${WHITE};box-shadow:8px 8px 0 ${ACC};padding:4vh 5vh;min-width:52vh;text-align:center}
#games .g-card h2{font-family:var(--d);font-size:6vh;text-transform:uppercase;margin:0 0 1.4vh;font-weight:400}
#games .g-card p{font-size:2.3vh;opacity:.8;margin:0 0 3vh}
#games .g-btns{display:flex;gap:2vh;justify-content:center}
#games .g-btn{font-family:var(--d);font-size:2.8vh;text-transform:uppercase;padding:1.3vh 3vh 1vh;border:3px solid #333;background:#141414;color:${WHITE};transition:transform .12s,box-shadow .12s}
#games .g-btn.f{background:${WHITE};color:#171717;border-color:${WHITE};transform:translate(-3px,-3px);box-shadow:6px 6px 0 ${ACC}}`;
    document.head.appendChild(st);
  }

  // ---- the card shown at the start, on pause and at game over ---------------------------------
  let btns = [], bi = 0;
  function card(title, text, choices) {
    ov.innerHTML = `<div class="g-card"><h2>${title}</h2><p>${text}</p><div class="g-btns">${choices.map((c, i) => `<button class="g-btn" data-i="${i}">${c[0]}</button>`).join('')}</div></div>`;
    btns = choices; bi = 0; ov.classList.add('on'); paintBtns();
    ov.querySelectorAll('.g-btn').forEach(b => b.onclick = () => { bi = +b.dataset.i; btns[bi][1](); });
  }
  function paintBtns() { ov.querySelectorAll('.g-btn').forEach((b, i) => b.classList.toggle('f', i === bi)); }
  const hideCard = () => { ov.classList.remove('on'); btns = []; };

  function size(w, h) {          // fit the board into the screen, in whole pixels
    const maxH = innerHeight * .74, maxW = innerWidth * .86, k = Math.min(maxW / w, maxH / h);
    W = cv.width = Math.round(w * k); H = cv.height = Math.round(h * k);
  }
  function score(s) { hud.textContent = `Score ${s}   ·   Best ${Math.max(best(), s)}`; }

  // ================================================================ Snake
  function Snake() {
    const C = 32, R = 18; size(C, R);
    const u = W / C;
    let body = [[8, 9], [7, 9], [6, 9]], dir = [1, 0], next = [1, 0], food = place(), s = 0, t = 0, step = 120;
    function place() { let f; do f = [Math.floor(Math.random() * C), Math.floor(Math.random() * R)]; while (body && body.some(b => b[0] === f[0] && b[1] === f[1])); return f; }
    return {
      key(k) {
        const m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
        if (m && !(m[0] === -dir[0] && m[1] === -dir[1])) next = m;
      },
      tick(dt) {
        t += dt; if (t < step) return; t = 0; dir = next;
        const h = [body[0][0] + dir[0], body[0][1] + dir[1]];
        if (h[0] < 0 || h[1] < 0 || h[0] >= C || h[1] >= R || body.some(b => b[0] === h[0] && b[1] === h[1])) return end(s);
        body.unshift(h);
        if (h[0] === food[0] && h[1] === food[1]) { s += 10; score(s); snd('select'); food = place(); step = Math.max(60, step - 2); } else body.pop();
      },
      draw() {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#0d0d0d'; for (let x = 0; x < C; x++) for (let y = 0; y < R; y++) if ((x + y) % 2) ctx.fillRect(x * u, y * u, u, u);
        ctx.fillStyle = ACC2; ctx.fillRect(food[0] * u + u * .2, food[1] * u + u * .2, u * .6, u * .6);
        body.forEach((b, i) => { ctx.fillStyle = i ? WHITE : WHITE; ctx.globalAlpha = i ? .85 : 1; ctx.fillRect(b[0] * u + 1, b[1] * u + 1, u - 2, u - 2); });
        ctx.globalAlpha = 1;
      },
      score: () => s,
    };
  }

  // ================================================================ Blocks
  function Blocks() {
    const C = 10, R = 20; size(C + 6, R);
    const u = H / R;
    const SH = [[[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]], [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]], [[1, 1, 0], [0, 1, 1]], [[0, 1, 1], [1, 1, 0]]];
    const COL = ['#FAFAF7', '#4E9A6E', '#B49A57', '#3E7BFA', '#E85AA3', '#FF7A45', '#12B5CB'];
    const grid = Array.from({ length: R }, () => Array(C).fill(0));
    let p = null, nxt = Math.floor(Math.random() * 7), s = 0, lines = 0, t = 0, fall = 600, soft = false;
    const fits = (m, x, y) => m.every((row, j) => row.every((v, i) => !v || (x + i >= 0 && x + i < C && y + j < R && (y + j < 0 || !grid[y + j][x + i]))));
    const rot = m => m[0].map((_, i) => m.map(r => r[i]).reverse());
    function spawn() { const k = nxt; nxt = Math.floor(Math.random() * 7); p = { m: SH[k], k, x: 3, y: -1 }; if (!fits(p.m, p.x, p.y + 1)) { end(s); return false; } return true; }
    function lock() {
      p.m.forEach((row, j) => row.forEach((v, i) => { if (v && p.y + j >= 0) grid[p.y + j][p.x + i] = p.k + 1; }));
      let n = 0; for (let y = R - 1; y >= 0; y--) if (grid[y].every(Boolean)) { grid.splice(y, 1); grid.unshift(Array(C).fill(0)); n++; y++; }
      if (n) { lines += n; s += [0, 100, 300, 500, 800][n]; fall = Math.max(120, 600 - lines * 18); snd('select'); score(s); }
      spawn();
    }
    spawn();
    return {
      key(k) {
        if (!p) return;
        if (k === 'ArrowLeft' && fits(p.m, p.x - 1, p.y)) p.x--;
        else if (k === 'ArrowRight' && fits(p.m, p.x + 1, p.y)) p.x++;
        else if (k === 'ArrowUp' || k === 'Enter') { const r = rot(p.m); for (const dx of [0, -1, 1, -2, 2]) if (fits(r, p.x + dx, p.y)) { p.m = r; p.x += dx; break; } }
        else if (k === 'ArrowDown') soft = true;
      },
      keyUp(k) { if (k === 'ArrowDown') soft = false; },
      tick(dt) { t += dt; if (t < (soft ? 45 : fall)) return; t = 0; if (fits(p.m, p.x, p.y + 1)) p.y++; else lock(); },
      draw() {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#151515'; for (let x = 0; x <= C; x++) { ctx.beginPath(); ctx.moveTo(x * u, 0); ctx.lineTo(x * u, H); ctx.stroke(); }
        const cell = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(x * u + 1, y * u + 1, u - 2, u - 2); };
        grid.forEach((row, y) => row.forEach((v, x) => v && cell(x, y, COL[v - 1])));
        if (p) { let gy = p.y; while (fits(p.m, p.x, gy + 1)) gy++; ctx.globalAlpha = .18; p.m.forEach((row, j) => row.forEach((v, i) => v && cell(p.x + i, gy + j, COL[p.k]))); ctx.globalAlpha = 1;
          p.m.forEach((row, j) => row.forEach((v, i) => v && p.y + j >= 0 && cell(p.x + i, p.y + j, COL[p.k]))); }
        ctx.fillStyle = '#0b0b0b'; ctx.fillRect(C * u, 0, 6 * u, H); ctx.fillStyle = '#222'; ctx.fillRect(C * u, 0, 3, H);
        ctx.fillStyle = WHITE; ctx.font = `${u * .7}px "PMC Header",Impact,sans-serif`; ctx.fillText('NEXT', C * u + u * .8, u * 1.4);
        SH[nxt].forEach((row, j) => row.forEach((v, i) => v && cell(C + 1 + i, 2 + j, COL[nxt])));
        ctx.fillStyle = WHITE; ctx.fillText('LINES', C * u + u * .8, u * 7); ctx.font = `${u * 1.1}px "PMC Header",Impact,sans-serif`; ctx.fillText(String(lines), C * u + u * .8, u * 8.4);
      },
      score: () => s,
    };
  }

  // ================================================================ 2048
  function T2048() {
    size(4, 4);
    const u = W / 4, g = Array.from({ length: 4 }, () => Array(4).fill(0));
    let s = 0, won = false;
    const add = () => { const e = []; g.forEach((r, y) => r.forEach((v, x) => !v && e.push([x, y]))); if (e.length) { const [x, y] = e[Math.floor(Math.random() * e.length)]; g[y][x] = Math.random() < .9 ? 2 : 4; } };
    add(); add();
    function slide(row) { const a = row.filter(Boolean); for (let i = 0; i < a.length - 1; i++) if (a[i] === a[i + 1]) { a[i] *= 2; s += a[i]; if (a[i] === 2048) won = true; a.splice(i + 1, 1); } while (a.length < 4) a.push(0); return a; }
    function moves() { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { if (!g[y][x]) return true; if (x < 3 && g[y][x] === g[y][x + 1]) return true; if (y < 3 && g[y][x] === g[y + 1][x]) return true; } return false; }
    const COL = { 2: '#1c1c1c', 4: '#262626', 8: '#1A4934', 16: '#245c43', 32: '#337957', 64: '#4E9A6E', 128: '#B49A57', 256: '#c9a44f', 512: '#d99a3a', 1024: '#E85AA3', 2048: '#FAFAF7' };
    return {
      key(k) {
        const d = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3 }[k]; if (d == null) return;
        const before = JSON.stringify(g);
        for (let i = 0; i < 4; i++) {
          let line = d < 2 ? g[i].slice() : g.map(r => r[i]);
          if (d === 1 || d === 3) line.reverse();
          line = slide(line); if (d === 1 || d === 3) line.reverse();
          line.forEach((v, j) => { if (d < 2) g[i][j] = v; else g[j][i] = v; });
        }
        if (JSON.stringify(g) !== before) { add(); snd('move'); score(s); }
        if (won) { won = false; card('2048!', 'You made it. Keep going for a bigger score?', [['Keep going', resume], ['Leave', close]]); paused = true; }
        else if (!moves()) end(s);
      },
      tick() {},
      draw() {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        g.forEach((r, y) => r.forEach((v, x) => {
          ctx.fillStyle = v ? COL[v] || '#FAFAF7' : '#0c0c0c'; ctx.fillRect(x * u + 6, y * u + 6, u - 12, u - 12);
          if (v) { ctx.fillStyle = v >= 2048 ? '#171717' : WHITE; ctx.font = `${u * (v < 100 ? .42 : v < 1000 ? .34 : .27)}px "PMC Header",Impact,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(v), x * u + u / 2, y * u + u / 2 + u * .03); }
        }));
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      },
      score: () => s,
    };
  }

  // ================================================================ Pong
  function Pong(two) {
    size(16, 9);
    const ph = H * .2, pw = W * .014, held = {};
    let a = H / 2, b = H / 2, bx, by, vx, vy, sa = 0, sb = 0;
    const serve = dirn => { bx = W / 2; by = H / 2; const sp = W * .00055; vx = sp * dirn; vy = sp * (Math.random() - .5) * 1.2; };
    serve(1);
    return {
      key(k) { held[k] = true; },
      keyUp(k) { held[k] = false; },
      tick(dt) {
        const sp = H * .0011 * dt;
        if (held.ArrowUp) a -= sp; if (held.ArrowDown) a += sp;
        if (two) { if (held.ChannelUp || held.w || held.W) b -= sp; if (held.ChannelDown || held.s || held.S) b += sp; }
        else b += Math.max(-sp * .78, Math.min(sp * .78, by - b));                 // the TV is good but beatable
        a = Math.max(ph / 2, Math.min(H - ph / 2, a)); b = Math.max(ph / 2, Math.min(H - ph / 2, b));
        bx += vx * dt; by += vy * dt;
        if (by < 0 || by > H) { vy = -vy; by = Math.max(0, Math.min(H, by)); }
        const hit = (py, side) => { vx = -vx * 1.05; vy = ((by - py) / (ph / 2)) * Math.abs(vx) * .9; bx = side; snd('move'); };
        if (vx < 0 && bx < pw * 3 && Math.abs(by - a) < ph / 2 + 6) hit(a, pw * 3);
        if (vx > 0 && bx > W - pw * 3 && Math.abs(by - b) < ph / 2 + 6) hit(b, W - pw * 3);
        if (bx < -20) { sb++; snd('wrong'); serve(1); } if (bx > W + 20) { sa++; snd('select'); serve(-1); }
        hud.textContent = two ? `Player 1  ${sa}  —  ${sb}  Player 2` : `You ${sa}  —  ${sb} TV   ·   First to 7`;
        if (sa >= 7 || sb >= 7) end(two ? null : sa * 10, two ? (sa > sb ? 'Player 1 wins' : 'Player 2 wins') : sa > sb ? 'You win' : 'The TV wins');
      },
      draw() {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#222'; for (let y = 0; y < H; y += 24) ctx.fillRect(W / 2 - 2, y, 4, 12);
        ctx.fillStyle = WHITE; ctx.fillRect(pw, a - ph / 2, pw, ph); ctx.fillRect(W - pw * 2, b - ph / 2, pw, ph);
        ctx.fillStyle = ACC2; ctx.fillRect(bx - pw / 2, by - pw / 2, pw, pw);
      },
      score: () => sa * 10,
    };
  }

  // ================================================================ running a game
  function loop(t) {
    if (!on) return;
    const dt = Math.min(50, t - (last || t)); last = t;
    if (game && !paused && !over) game.tick(dt);
    if (game) game.draw();
    raf = requestAnimationFrame(loop);
  }
  function start(two) {
    hideCard(); over = false; paused = false; last = 0;
    game = id === 'snake' ? Snake() : id === 'blocks' ? Blocks() : id === '2048' ? T2048() : Pong(two);
    if (id !== 'pong') score(0);
    snd('select');
  }
  function end(s, title) {
    over = true; if (s != null) saveBest(s); snd('back');
    const b = best();
    card(title || 'Game over', s != null ? `Score ${s}. Your best is ${b}.` : 'Good game.', [['Play again', () => start(two2)], ['Leave', close]]);
  }
  let two2 = false;
  function resume() { hideCard(); paused = false; last = 0; }
  function pause() { if (over || paused) return; paused = true; card('Paused', LIST.find(x => x.id === id).how, [['Carry on', resume], ['Restart', () => start(two2)], ['Leave', close]]); }

  function open(gid) {
    mount(); id = gid; const g = LIST.find(x => x.id === gid); if (!g) return;
    el.querySelector('.g-name').textContent = g.name; el.querySelector('.g-how').textContent = g.how + '  Back pauses.';
    el.classList.add('on'); on = true; hud.textContent = `Best ${best()}`;
    game = null; over = false; paused = true;
    if (gid === 'snake') size(32, 18); else if (gid === 'blocks') size(16, 20); else if (gid === '2048') size(4, 4); else size(16, 9);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    card(g.name, g.how, gid === 'pong' ? [['1 player', () => { two2 = false; start(false); }], ['2 players', () => { two2 = true; start(true); }], ['Leave', close]] : [['Play', () => start(false)], ['Leave', close]]);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close() { on = false; cancelAnimationFrame(raf); if (game) saveBest(game.score()); game = null; hideCard(); if (el) el.classList.remove('on'); snd('back'); }

  function key(e, k, back) {
    if (e && e.preventDefault) e.preventDefault();
    if (btns.length) {
      if (k === 'ArrowLeft' || k === 'ArrowUp') { bi = Math.max(0, bi - 1); snd('move'); return paintBtns(); }
      if (k === 'ArrowRight' || k === 'ArrowDown') { bi = Math.min(btns.length - 1, bi + 1); snd('move'); return paintBtns(); }
      if (k === 'Enter' || k === ' ') return btns[bi][1]();
      if (back) { if (paused && game && !over) return resume(); return close(); }
      return;
    }
    if (back) return pause();
    if (game) game.key(k);
  }
  function keyUp(k) { if (on && game && game.keyUp) game.keyUp(k); }
  addEventListener('keyup', e => keyUp(e.key));
  // while a game is open it takes every key first, so nothing reaches the home screen underneath
  addEventListener('keydown', e => {
    if (!on) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (e.repeat && btns.length) return;
    key(e, e.key, ['Escape', 'Backspace', 'BrowserBack', 'GoBack'].includes(e.key));
  }, true);

  return { LIST, MARKS, open, close, key, get on() { return on; } };
})();
