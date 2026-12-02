/* Games. Six, each its own kind of game. One shared shell gives every one a start menu with modes, a pause menu, a game-over screen and a best score per person. */
(() => {
  'use strict';
  const { h } = PMC;
  const W = 1280, H = 720;
  const HF = '"PMC Header","Big Shoulders Display",Impact,sans-serif', TF = '"PMC Font","IBM Plex Mono",monospace';
  const rnd = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1)), pick = a => a[Math.floor(Math.random() * a.length)];
  const col = { green: '#337957', light: '#4E9A6E', gold: '#B49A57', red: '#B4503F', blue: '#3F6FB4', purple: '#7A55B4', teal: '#2E9AA6', pink: '#D46A8F', white: '#FAFAF7', ink: '#171717' };
  function blk(c, x, y, w, hh, f) { c.fillStyle = f; c.fillRect(x, y, w, hh); c.strokeStyle = PMC.shade(f, -.55); c.lineWidth = 3; c.strokeRect(x + 1.5, y + 1.5, w - 3, hh - 3); }
  function txt(c, s, x, y, size, f, align, font) { c.fillStyle = f; c.font = size + 'px ' + (font || HF); c.textAlign = align || 'left'; c.textBaseline = 'middle'; c.fillText(s, x, y); }
  const svg = inner => '<svg viewBox="0 0 24 24" shape-rendering="crispEdges">' + inner + '</svg>';

  // =============================================================================================================== Snake
  const snake = {
    id: 'snake', name: 'Snake', bg: '#1F5D43', desc: 'Eat, grow, do not crash.',
    art: svg('<rect x="3" y="14" width="4" height="4" fill="#FAFAF7"/><rect x="7" y="14" width="4" height="4" fill="#FAFAF7"/><rect x="11" y="14" width="4" height="4" fill="#FAFAF7"/><rect x="11" y="10" width="4" height="4" fill="#FAFAF7"/><rect x="11" y="6" width="4" height="4" fill="#FAFAF7"/><rect x="15" y="6" width="4" height="4" fill="#FAFAF7"/><rect x="18" y="14" width="3" height="3" fill="#E8C98A"/>'),
    modes: [{ id: 'classic', label: 'Classic', sub: 'Walls end the game' }, { id: 'wrap', label: 'Wrap', sub: 'Go through the edges' }, { id: 'maze', label: 'Maze', sub: 'Walls to dodge' }],
    create(mode) {
      const C = 32, R = 18, S = 40;
      let body = [{ x: 16, y: 9 }, { x: 15, y: 9 }, { x: 14, y: 9 }], dir = { x: 1, y: 0 }, q = [], t = 0, eaten = 0, bonus = null, flash = 0;
      const walls = []; if (mode === 'maze') while (walls.length < 16) { const w = { x: ri(1, C - 2), y: ri(1, R - 2) }; if (!(w.x > 10 && w.x < 21 && w.y > 6 && w.y < 12) && !walls.some(z => z.x === w.x && z.y === w.y)) walls.push(w); }
      const free = (x, y) => !body.some(b => b.x === x && b.y === y) && !walls.some(w => w.x === x && w.y === y) && !(bonus && bonus.x === x && bonus.y === y);
      const spot = () => { let p; do { p = { x: ri(0, C - 1), y: ri(0, R - 1) }; } while (!free(p.x, p.y)); return p; };
      let food = spot();
      const g = {
        score: 0, over: false, level: 1,
        key(k) { const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[k]; if (!d) return false; const last = q.length ? q[q.length - 1] : dir; if (d[0] === -last.x && d[1] === -last.y || (d[0] === last.x && d[1] === last.y)) return true; if (q.length < 2) q.push({ x: d[0], y: d[1] }); return true; },
        update(dt) {
          t += dt; flash = Math.max(0, flash - dt); if (bonus) { bonus.ttl -= dt; if (bonus.ttl <= 0) bonus = null; }
          const iv = Math.max(.06, .14 - eaten * .0022);
          if (t < iv) return; t -= iv;
          if (q.length) dir = q.shift();
          let nx = body[0].x + dir.x, ny = body[0].y + dir.y;
          if (mode === 'wrap') { nx = (nx + C) % C; ny = (ny + R) % R; } else if (nx < 0 || ny < 0 || nx >= C || ny >= R) return g.over = true;
          if (walls.some(w => w.x === nx && w.y === ny) || body.slice(0, -1).some(b => b.x === nx && b.y === ny)) return g.over = true;
          body.unshift({ x: nx, y: ny });
          if (nx === food.x && ny === food.y) { eaten++; g.score += 10; g.level = 1 + Math.floor(eaten / 8); food = spot(); flash = .15; PMC.snd('select'); if (eaten % 5 === 0) bonus = Object.assign(spot(), { ttl: 6 }); }
          else if (bonus && nx === bonus.x && ny === bonus.y) { g.score += 30; bonus = null; flash = .2; PMC.snd('select'); }
          else body.pop();
        },
        draw(c) {
          c.fillStyle = '#0E1A14'; c.fillRect(0, 0, W, H);
          c.fillStyle = '#16251D'; for (let x = 0; x < C; x++) for (let y = 0; y < R; y++) if ((x + y) % 2 === 0) c.fillRect(x * S, y * S, S, S);
          walls.forEach(w => blk(c, w.x * S, w.y * S, S, S, '#5A5A52'));
          blk(c, food.x * S + 6, food.y * S + 6, S - 12, S - 12, col.gold);
          if (bonus) { const k = Math.floor(bonus.ttl * 5) % 2; blk(c, bonus.x * S + 2, bonus.y * S + 2, S - 4, S - 4, k ? col.pink : col.white); }
          body.forEach((b, i) => blk(c, b.x * S + 1, b.y * S + 1, S - 2, S - 2, i === 0 ? (flash > 0 ? col.white : '#6FD39A') : i % 2 ? col.green : '#2C6C4E'));
          const hd = body[0]; c.fillStyle = col.ink; c.fillRect(hd.x * S + 10 + dir.x * 6, hd.y * S + 10 + dir.y * 6, 6, 6); c.fillRect(hd.x * S + 24 + dir.x * 6, hd.y * S + 24 + dir.y * 6, 6, 6);
        },
      };
      return g;
    },
  };

  // =============================================================================================================== Blocks
  const SH = { I: [4, [[0, 1], [1, 1], [2, 1], [3, 1]], col.teal], O: [2, [[0, 0], [1, 0], [0, 1], [1, 1]], col.gold], T: [3, [[1, 0], [0, 1], [1, 1], [2, 1]], col.purple], S: [3, [[1, 0], [2, 0], [0, 1], [1, 1]], col.light], Z: [3, [[0, 0], [1, 0], [1, 1], [2, 1]], col.red], J: [3, [[0, 0], [0, 1], [1, 1], [2, 1]], col.blue], L: [3, [[2, 0], [0, 1], [1, 1], [2, 1]], col.pink] };
  const blocks = {
    id: 'blocks', name: 'Blocks', bg: '#7A55B4', desc: 'Fit the falling pieces.',
    art: svg('<rect x="4" y="4" width="4" height="4" fill="#FAFAF7"/><rect x="4" y="8" width="4" height="4" fill="#FAFAF7"/><rect x="4" y="12" width="4" height="4" fill="#FAFAF7"/><rect x="8" y="12" width="4" height="4" fill="#FAFAF7"/><rect x="12" y="12" width="4" height="4" fill="#E8C98A"/><rect x="12" y="16" width="4" height="4" fill="#E8C98A"/><rect x="16" y="16" width="4" height="4" fill="#E8C98A"/><rect x="8" y="16" width="4" height="4" fill="#FAFAF7"/>'),
    modes: [{ id: 'marathon', label: 'Marathon', sub: 'It gets faster and faster' }, { id: 'sprint', label: 'Sprint', sub: 'Clear 40 lines, fast as you can' }],
    create(mode) {
      const CW = 10, CH = 20, S = 34, OX = 470, OY = 20;
      const grid = Array.from({ length: CH }, () => Array(CW).fill(null));
      let bag = [], cur, next, t = 0, lines = 0, flash = [], clearT = 0, elapsed = 0;
      const draw7 = () => { if (!bag.length) bag = Object.keys(SH).sort(() => Math.random() - .5); return bag.pop(); };
      const mk = k => ({ k, n: SH[k][0], cells: SH[k][1].map(c => c.slice()), x: 3, y: 0 });
      const cellsOf = (p, dx, dy) => p.cells.map(c => [c[0] + p.x + (dx || 0), c[1] + p.y + (dy || 0)]);
      const fits = (p, dx, dy, cells) => (cells || cellsOf(p, dx, dy)).every(c => c[0] >= 0 && c[0] < CW && c[1] < CH && (c[1] < 0 || !grid[c[1]][c[0]]));
      const spawn = () => { cur = next || mk(draw7()); next = mk(draw7()); cur.x = cur.n === 4 ? 3 : cur.n === 2 ? 4 : 3; cur.y = cur.k === 'I' ? -1 : 0; if (!fits(cur, 0, 0)) g.over = true; };
      const rot = p => { const n = p.n; return p.cells.map(c => [n - 1 - c[1], c[0]]); };
      const lock = () => {
        cellsOf(cur).forEach(c => { if (c[1] >= 0) grid[c[1]][c[0]] = SH[cur.k][2]; });
        const full = grid.map((r, i) => r.every(Boolean) ? i : -1).filter(i => i >= 0);
        if (full.length) { flash = full; clearT = .22; lines += full.length; g.score += [0, 100, 300, 500, 800][full.length] * g.level; g.level = mode === 'sprint' ? 1 : 1 + Math.floor(lines / 10); PMC.snd('select'); if (mode === 'sprint' && lines >= 40) { g.won = true; g.over = true; g.score = Math.max(0, 100000 - Math.floor(elapsed * 100)); } }
        else spawn();
      };
      const g = {
        score: 0, over: false, level: 1, won: false,
        key(k) {
          if (clearT > 0) return true;
          if (k === 'left' && fits(cur, -1, 0)) cur.x--; else if (k === 'right' && fits(cur, 1, 0)) cur.x++;
          else if (k === 'up') { const r = rot(cur); for (const dx of [0, -1, 1, -2, 2]) { const c2 = r.map(c => [c[0] + cur.x + dx, c[1] + cur.y]); if (fits(cur, 0, 0, c2)) { cur.cells = r; cur.x += dx; break; } } }
          else if (k === 'down') { if (fits(cur, 0, 1)) { cur.y++; g.score += 1; } t = 0; }
          else if (k === 'ok') { let d = 0; while (fits(cur, 0, 1)) { cur.y++; d++; } g.score += d * 2; lock(); t = 0; }
          return ['left', 'right', 'up', 'down', 'ok'].indexOf(k) >= 0;
        },
        update(dt) {
          elapsed += dt;
          if (clearT > 0) { clearT -= dt; if (clearT <= 0) { flash.sort((a, b) => a - b).forEach(i => { grid.splice(i, 1); grid.unshift(Array(CW).fill(null)); }); flash = []; spawn(); } return; }
          t += dt; const iv = Math.max(.05, .8 * Math.pow(.84, g.level - 1));
          if (t >= iv) { t = 0; if (fits(cur, 0, 1)) cur.y++; else lock(); }
        },
        draw(c) {
          c.fillStyle = '#0F0B16'; c.fillRect(0, 0, W, H);
          c.fillStyle = '#181224'; c.fillRect(OX, OY, CW * S, CH * S);
          c.strokeStyle = '#2A2140'; c.lineWidth = 1; for (let x = 1; x < CW; x++) { c.beginPath(); c.moveTo(OX + x * S, OY); c.lineTo(OX + x * S, OY + CH * S); c.stroke(); } for (let y = 1; y < CH; y++) { c.beginPath(); c.moveTo(OX, OY + y * S); c.lineTo(OX + CW * S, OY + y * S); c.stroke(); }
          grid.forEach((r, y) => r.forEach((v, x) => { if (v) blk(c, OX + x * S, OY + y * S, S, S, flash.indexOf(y) >= 0 ? col.white : v); }));
          if (cur && !g.over) {
            let gy = 0; while (fits(cur, 0, gy + 1)) gy++;
            c.strokeStyle = SH[cur.k][2]; c.lineWidth = 2; cur.cells.forEach(cc => c.strokeRect(OX + (cc[0] + cur.x) * S + 3, OY + (cc[1] + cur.y + gy) * S + 3, S - 6, S - 6));
            cellsOf(cur).forEach(cc => { if (cc[1] >= 0) blk(c, OX + cc[0] * S, OY + cc[1] * S, S, S, SH[cur.k][2]); });
          }
          c.strokeStyle = col.white; c.lineWidth = 3; c.strokeRect(OX - 2, OY - 2, CW * S + 4, CH * S + 4);
          txt(c, 'NEXT', 860, 70, 34, '#9A8DB8'); if (next) next.cells.forEach(cc => blk(c, 860 + cc[0] * S, 110 + cc[1] * S, S, S, SH[next.k][2]));
          txt(c, 'LINES', 860, 300, 34, '#9A8DB8'); txt(c, mode === 'sprint' ? lines + ' / 40' : String(lines), 860, 345, 56, col.white);
          txt(c, mode === 'sprint' ? 'TIME' : 'LEVEL', 860, 430, 34, '#9A8DB8'); txt(c, mode === 'sprint' ? elapsed.toFixed(1) + 's' : String(g.level), 860, 475, 56, col.white);
        },
      };
      spawn(); return g;
    },
  };

  // =============================================================================================================== 2048
  const TILE = { 2: ['#2C3A33', '#FAFAF7'], 4: ['#34493F', '#FAFAF7'], 8: ['#337957', '#FAFAF7'], 16: ['#3F8F6A', '#FAFAF7'], 32: ['#B49A57', '#171717'], 64: ['#C9AD5F', '#171717'], 128: ['#B4503F', '#FAFAF7'], 256: ['#C8604C', '#FAFAF7'], 512: ['#7A55B4', '#FAFAF7'], 1024: ['#3F6FB4', '#FAFAF7'], 2048: ['#FAFAF7', '#171717'] };
  const g2048 = {
    id: 'twenty48', name: '2048', bg: '#B49A57', fg: '#171717', desc: 'Slide and merge to 2048.',
    art: svg('<rect x="3" y="3" width="8" height="8" fill="#171717"/><rect x="13" y="3" width="8" height="8" fill="#337957"/><rect x="3" y="13" width="8" height="8" fill="#B4503F"/><rect x="13" y="13" width="8" height="8" fill="#FAFAF7"/>'),
    modes: [{ id: '4', label: '4 by 4', sub: 'The classic' }, { id: '5', label: '5 by 5', sub: 'More room' }, { id: '3', label: '3 by 3', sub: 'Tight. Good luck' }],
    create(mode) {
      const N = +mode, S = N === 3 ? 180 : N === 4 ? 150 : 124, GAP = 12, BW = N * S + (N + 1) * GAP, OX = (W - BW) / 2 - 150, OY = (H - BW) / 2;
      let grid = Array.from({ length: N }, () => Array(N).fill(0)), prev = null, pops = {}, won = false, moved = 0;
      // a move slides every tile from where it was to where it lands (SLIDE seconds), then merged tiles bump and the new tile pops in
      const SLIDE = .12, POP = .18;
      let anim = null;
      const key2 = (x, y) => x + ',' + y;
      const add = () => { const e = []; grid.forEach((r, y) => r.forEach((v, x) => { if (!v) e.push([x, y]); })); if (!e.length) return null; const [x, y] = pick(e); grid[y][x] = Math.random() < .9 ? 2 : 4; return key2(x, y); };
      add(); add(); for (const k in pops) delete pops[k];
      grid.forEach((r, y) => r.forEach((v, x) => { if (v) pops[key2(x, y)] = { t: POP, kind: 'spawn' }; }));
      const can = () => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (!grid[y][x]) return true; if (x < N - 1 && grid[y][x] === grid[y][x + 1]) return true; if (y < N - 1 && grid[y][x] === grid[y + 1][x]) return true; } return false; };
      const g = {
        score: 0, over: false, level: 1,
        // skip to the end of the slide so a quick next press never waits
        settle() {
          if (!anim) return;
          const A = anim; anim = null; pops = {};
          A.merged.forEach(k => { pops[k] = { t: POP, kind: 'merge' }; });
          if (A.spawn) pops[A.spawn] = { t: POP, kind: 'spawn' };
          if (A.over) g.over = true;
        },
        key(k) {
          if (k === 'ok') { g.settle(); if (prev) { grid = prev.grid; g.score = prev.score; prev = null; pops = {}; g.over = false; } return true; }
          if (['up', 'down', 'left', 'right'].indexOf(k) < 0) return false;
          g.settle();
          const snap = { grid: grid.map(r => r.slice()), score: g.score }, next = Array.from({ length: N }, () => Array(N).fill(0)), tiles = [], merged = [];
          let sc = 0, changed = false;
          for (let i = 0; i < N; i++) {
            // cell j of this line counted from the wall the tiles move toward
            const at = j => k === 'left' ? [j, i] : k === 'right' ? [N - 1 - j, i] : k === 'up' ? [i, j] : [i, N - 1 - j];
            const src = [];
            for (let j = 0; j < N; j++) { const [x, y] = at(j); if (grid[y][x]) src.push({ v: grid[y][x], x, y }); }
            for (let n = 0, t = 0; n < src.length; n++, t++) {
              const a = src[n], b = src[n + 1], [tx, ty] = at(t);
              if (b && b.v === a.v) {
                tiles.push({ v: a.v, fx: a.x, fy: a.y, tx, ty }, { v: b.v, fx: b.x, fy: b.y, tx, ty });
                next[ty][tx] = a.v * 2; sc += a.v * 2; merged.push(key2(tx, ty)); n++; changed = true;
              } else {
                tiles.push({ v: a.v, fx: a.x, fy: a.y, tx, ty }); next[ty][tx] = a.v;
                if (a.x !== tx || a.y !== ty) changed = true;
              }
            }
          }
          if (!changed) return true;
          grid = next; prev = snap; g.score += sc; if (sc) PMC.snd('select');
          const spawn = add(); moved++;
          if (!won && grid.some(r => r.indexOf(2048) >= 0)) { won = true; PMC.toast('2048! Keep going if you like', { icon: 'star' }); }
          anim = { tiles, merged, spawn, over: !can(), t: 0 };
          if (document.body.classList.contains('reduce')) g.settle();
          return true;
        },
        update(dt) {
          if (anim) { anim.t += dt / SLIDE; if (anim.t >= 1) g.settle(); }
          for (const k in pops) { pops[k].t -= dt; if (pops[k].t <= 0) delete pops[k]; }
        },
        draw(c) {
          c.fillStyle = '#14130E'; c.fillRect(0, 0, W, H);
          c.fillStyle = '#26241A'; c.fillRect(OX, OY, BW, BW);
          const cx = x => OX + GAP + x * (S + GAP), cy = y => OY + GAP + y * (S + GAP);
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { c.fillStyle = '#322F22'; c.fillRect(cx(x), cy(y), S, S); }
          const tile = (v, px, py, k) => {
            const sz = S * k, off = (S - sz) / 2, [bg, fg] = TILE[v] || ['#FAFAF7', '#171717'];
            blk(c, px + off, py + off, sz, sz, bg); txt(c, String(v), px + S / 2, py + S / 2 + 4, (v < 100 ? S * .42 : v < 1000 ? S * .34 : S * .27) * k, fg, 'center');
          };
          if (anim) {
            // sliding: the old tiles travel, the merged and new ones wait until they arrive
            const e = 1 - Math.pow(1 - Math.min(1, anim.t), 3);
            anim.tiles.forEach(t => tile(t.v, cx(t.fx + (t.tx - t.fx) * e), cy(t.fy + (t.ty - t.fy) * e), 1));
          } else {
            const top = [];
            for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
              const v = grid[y][x]; if (!v) continue;
              const p = pops[key2(x, y)];
              if (p) top.push([v, x, y, p]); else tile(v, cx(x), cy(y), 1);
            }
            // bumping and arriving tiles are drawn last so a bump is never cut off by a neighbour
            top.forEach(([v, x, y, p]) => {
              const u = 1 - p.t / POP;
              tile(v, cx(x), cy(y), p.kind === 'merge' ? 1 + .12 * Math.sin(Math.PI * u) : .7 + .3 * (1 - Math.pow(1 - u, 3)));
            });
          }
          txt(c, 'MOVES', 960, 200, 34, '#9A9378'); txt(c, String(moved), 960, 248, 60, col.white);
          txt(c, 'PRESS OK TO UNDO', 960, 470, 26, '#9A9378', 'left', TF); txt(c, prev ? 'One move back' : 'Nothing to undo', 960, 506, 24, prev ? col.gold : '#55503E', 'left', TF);
        },
      };
      return g;
    },
  };

  // =============================================================================================================== Pong
  const pong = {
    id: 'pong', name: 'Pong', bg: '#171717', desc: 'First to seven.',
    art: svg('<rect x="3" y="7" width="2.5" height="10" fill="#FAFAF7"/><rect x="18.5" y="9" width="2.5" height="10" fill="#FAFAF7"/><rect x="11" y="11" width="3" height="3" fill="#337957"/><rect x="11.5" y="2" width="1" height="2" fill="#555"/><rect x="11.5" y="6" width="1" height="2" fill="#555"/><rect x="11.5" y="16" width="1" height="2" fill="#555"/><rect x="11.5" y="20" width="1" height="2" fill="#555"/>'),
    modes: [{ id: 'easy', label: 'Easy', sub: 'A slow opponent' }, { id: 'normal', label: 'Normal', sub: 'A fair fight' }, { id: 'hard', label: 'Hard', sub: 'It rarely misses' }],
    create(mode) {
      const PH = 140, PW = 20, BS = 20, ai = { easy: 330, normal: 470, hard: 620 }[mode], err = { easy: 90, normal: 45, hard: 12 }[mode];
      const me = { y: H / 2 - PH / 2, dir: 0, until: 0 }, cpu = { y: H / 2 - PH / 2, aim: H / 2 }, ball = { x: W / 2, y: H / 2, vx: 0, vy: 0 };
      let pm = 0, cm = 0, serve = 1.0, sp = 520, now = 0, dirSign = Math.random() < .5 ? -1 : 1;
      const launch = () => { cpu.aim = null; const a = rnd(-.5, .5); sp = 520; ball.x = W / 2; ball.y = H / 2; ball.vx = Math.cos(a) * sp * dirSign; ball.vy = Math.sin(a) * sp; };
      const g = {
        score: 0, over: false, level: 1, won: false,
        key(k) { if (k === 'up') { me.dir = -1; me.until = now + .14; return true; } if (k === 'down') { me.dir = 1; me.until = now + .14; return true; } return k === 'ok' || k === 'left' || k === 'right'; },
        update(dt) {
          now += dt;
          if (now < me.until) me.y += me.dir * 700 * dt; me.y = PMC.clamp(me.y, 10, H - PH - 10);
          if (serve > 0) { serve -= dt; if (serve <= 0) launch(); } else {
            ball.x += ball.vx * dt; ball.y += ball.vy * dt;
            if (ball.y < 10) { ball.y = 10; ball.vy = Math.abs(ball.vy); } if (ball.y > H - 10 - BS) { ball.y = H - 10 - BS; ball.vy = -Math.abs(ball.vy); }
            const hit = (p, px, side) => { if (ball.y + BS > p.y && ball.y < p.y + PH && (side < 0 ? ball.x < px + PW && ball.x > px - 30 : ball.x + BS > px && ball.x + BS < px + PW + 30)) { const off = (ball.y + BS / 2 - (p.y + PH / 2)) / (PH / 2); sp = Math.min(1000, sp + 28); const a = off * .95; ball.vx = -side * Math.cos(a) * sp; ball.vy = Math.sin(a) * sp; ball.x = side < 0 ? px + PW : px - BS; PMC.snd('select'); cpu.aim = null; } };
            hit(me, 40, -1); hit(cpu, W - 40 - PW, 1);
            if (ball.x < -40) { cm++; serve = 1; dirSign = 1; PMC.snd('wrong'); } if (ball.x > W + 40) { pm++; serve = 1; dirSign = -1; g.score += 100; PMC.snd('wrong'); }
            if (pm >= 7 || cm >= 7) { g.won = pm >= 7; g.over = true; if (g.won) g.score += 500 + (7 - cm) * 100; }
          }
          if (ball.vx > 0 && cpu.aim === null) cpu.aim = ball.y + BS / 2 + rnd(-err, err);
          const target = (ball.vx > 0 && serve <= 0 ? (cpu.aim == null ? ball.y : cpu.aim) : H / 2) - PH / 2, d = target - cpu.y; cpu.y += PMC.clamp(d, -ai * dt, ai * dt); cpu.y = PMC.clamp(cpu.y, 10, H - PH - 10);
        },
        draw(c) {
          c.fillStyle = '#0B0B0B'; c.fillRect(0, 0, W, H);
          c.fillStyle = '#2A2A2A'; for (let y = 10; y < H; y += 40) c.fillRect(W / 2 - 3, y, 6, 22);
          txt(c, String(pm), W / 2 - 110, 80, 110, '#3A3A3A', 'center'); txt(c, String(cm), W / 2 + 110, 80, 110, '#3A3A3A', 'center');
          blk(c, 40, me.y, PW, PH, col.white); blk(c, W - 40 - PW, cpu.y, PW, PH, col.red);
          if (serve <= 0) blk(c, ball.x, ball.y, BS, BS, col.light);
          else txt(c, serve > .5 ? 'READY' : 'GO', W / 2, H / 2, 50, '#6a6a62', 'center');
        },
      };
      return g;
    },
  };

  // =============================================================================================================== Breakout
  const LEVELS = [
    () => { const b = []; for (let r = 0; r < 6; r++) for (let c = 0; c < 12; c++) b.push([c, r, 1]); return b; },
    () => { const b = []; for (let r = 0; r < 7; r++) for (let c = 0; c < 12; c++) if ((r + c) % 2 === 0) b.push([c, r, r < 2 ? 2 : 1]); return b; },
    () => { const b = []; for (let r = 0; r < 7; r++) for (let c = r; c < 12 - r; c++) b.push([c, r, r === 0 ? 2 : 1]); return b; },
  ];
  const RC = [col.red, '#C8604C', col.gold, col.green, col.teal, col.blue, col.purple];
  const breakout = {
    id: 'breakout', name: 'Breakout', bg: '#3F6FB4', desc: 'Clear every brick.',
    art: svg('<rect x="2" y="3" width="5" height="3" fill="#B4503F"/><rect x="9" y="3" width="5" height="3" fill="#B49A57"/><rect x="16" y="3" width="5" height="3" fill="#FAFAF7"/><rect x="2" y="8" width="5" height="3" fill="#FAFAF7"/><rect x="9" y="8" width="5" height="3" fill="#FAFAF7"/><rect x="11" y="14" width="3" height="3" fill="#E8C98A"/><rect x="7" y="20" width="10" height="2" fill="#FAFAF7"/>'),
    modes: [{ id: 'classic', label: 'Classic', sub: 'Three lives' }, { id: 'sudden', label: 'Sudden', sub: 'One life, fast ball' }],
    create(mode) {
      const BW = 96, BH = 34, OX = 64, OY = 80;
      let lvl = 0, bricks, lives = mode === 'sudden' ? 1 : 3, pw = 160, widen = 0, slow = 0, now = 0, stuck = true, drops = [];
      const pad = { x: W / 2 - 80, dir: 0, until: 0 }, ball = { x: 0, y: 0, vx: 0, vy: 0 }, R = 9, SP = mode === 'sudden' ? 640 : 520;
      const load = () => { bricks = LEVELS[lvl % LEVELS.length]().map(b => ({ c: b[0], r: b[1], hp: b[2], max: b[2] })); stuck = true; drops = []; };
      load();
      const g = {
        score: 0, over: false, level: 1, won: false,
        key(k) { if (k === 'left') { pad.dir = -1; pad.until = now + .14; return true; } if (k === 'right') { pad.dir = 1; pad.until = now + .14; return true; } if (k === 'ok') { if (stuck) { stuck = false; const a = rnd(-.4, .4); ball.vx = Math.sin(a) * SP; ball.vy = -Math.cos(a) * SP; } return true; } return k === 'up' || k === 'down'; },
        update(dt) {
          now += dt; if (widen > 0) { widen -= dt; pw = 240; } else pw = 160; if (slow > 0) slow -= dt;
          if (now < pad.until) pad.x += pad.dir * 820 * dt; pad.x = PMC.clamp(pad.x, 10, W - pw - 10);
          if (stuck) { ball.x = pad.x + pw / 2; ball.y = H - 60 - R; }
          else {
            const m = slow > 0 ? .65 : 1; ball.x += ball.vx * dt * m; ball.y += ball.vy * dt * m;
            if (ball.x < R) { ball.x = R; ball.vx = Math.abs(ball.vx); } if (ball.x > W - R) { ball.x = W - R; ball.vx = -Math.abs(ball.vx); } if (ball.y < R + 6) { ball.y = R + 6; ball.vy = Math.abs(ball.vy); }
            if (ball.vy > 0 && ball.y + R >= H - 60 && ball.y + R <= H - 36 && ball.x > pad.x - R && ball.x < pad.x + pw + R) { const off = PMC.clamp((ball.x - (pad.x + pw / 2)) / (pw / 2), -1, 1), a = off * 1.0, s = Math.min(900, Math.hypot(ball.vx, ball.vy) + 8); ball.vx = Math.sin(a) * s; ball.vy = -Math.cos(a) * s; ball.y = H - 60 - R; PMC.snd('move'); }
            for (let i = 0; i < bricks.length; i++) {
              const b = bricks[i], bx = OX + b.c * BW, by = OY + b.r * BH;
              if (ball.x + R > bx && ball.x - R < bx + BW - 4 && ball.y + R > by && ball.y - R < by + BH - 4) {
                const ox = Math.min(ball.x + R - bx, bx + BW - 4 - (ball.x - R)), oy = Math.min(ball.y + R - by, by + BH - 4 - (ball.y - R));
                if (ox < oy) ball.vx *= -1; else ball.vy *= -1;
                b.hp--; g.score += 10 * (g.level); PMC.snd('select');
                if (b.hp <= 0) { bricks.splice(i, 1); g.score += 10; if (Math.random() < .14) drops.push({ x: bx + BW / 2, y: by, k: pick(['wide', 'slow', 'life']) }); }
                break;
              }
            }
            if (ball.y > H + 20) { lives--; stuck = true; PMC.snd('wrong'); if (lives <= 0) g.over = true; }
          }
          drops.forEach(d => { d.y += 200 * dt; if (d.y > H - 70 && d.y < H - 30 && d.x > pad.x && d.x < pad.x + pw) { d.hit = true; if (d.k === 'wide') widen = 12; if (d.k === 'slow') slow = 8; if (d.k === 'life') lives = Math.min(5, lives + 1); g.score += 50; PMC.snd('select'); } });
          drops = drops.filter(d => !d.hit && d.y < H + 20);
          if (!bricks.length) { lvl++; g.level = lvl + 1; g.score += 200; if (lvl >= 3 * 2) { g.won = true; g.over = true; } else { load(); PMC.toast('Level ' + g.level, { icon: 'star', ms: 1800 }); } }
        },
        draw(c) {
          c.fillStyle = '#0A0F18'; c.fillRect(0, 0, W, H);
          bricks.forEach(b => { const f = RC[b.r % RC.length]; blk(c, OX + b.c * BW, OY + b.r * BH, BW - 4, BH - 4, b.max > 1 && b.hp === b.max ? PMC.shade(f, .3) : f); });
          drops.forEach(d => { const f = { wide: col.teal, slow: col.purple, life: col.pink }[d.k]; blk(c, d.x - 18, d.y - 14, 36, 28, f); txt(c, { wide: 'W', slow: 'S', life: '+' }[d.k], d.x, d.y + 2, 22, col.white, 'center'); });
          blk(c, pad.x, H - 60, pw, 18, widen > 0 ? col.teal : col.white);
          blk(c, ball.x - R, ball.y - R, R * 2, R * 2, col.gold);
          for (let i = 0; i < lives; i++) blk(c, 22 + i * 28, H - 30, 18, 18, col.red);
          if (stuck) txt(c, 'PRESS OK TO LAUNCH', W / 2, H / 2 + 60, 36, '#6a7a99', 'center');
        },
      };
      return g;
    },
  };

  // =============================================================================================================== Hop
  const hop = {
    id: 'hop', name: 'Hop', bg: '#B4503F', desc: 'Cross the roads. Keep moving.',
    art: svg('<rect x="9" y="12" width="6" height="6" fill="#FAFAF7"/><rect x="14" y="13" width="3" height="2" fill="#E8C98A"/><rect x="2" y="3" width="8" height="5" fill="#337957"/><rect x="14" y="3" width="8" height="5" fill="#B49A57"/><rect x="2" y="20" width="20" height="2" fill="#171717"/>'),
    modes: [{ id: 'calm', label: 'Calm', sub: 'Slow scroll, plenty of time' }, { id: 'rush', label: 'Rush', sub: 'The screen will not wait' }],
    create(mode) {
      const CW = 16, CS = 80, rows = {}; let top = 0, cam = -2, best = 0, t = 0, dead = false, hopT = 0;
      const speed = mode === 'rush' ? 70 : 38, player = { x: 8, y: 0, fx: 8, fy: 0 };
      const lane = n => {
        if (rows[n]) return rows[n];
        let L; if (n <= 2 || Math.random() < .38 && !(rows[n - 1] && rows[n - 1].t === 'grass')) { const trees = []; if (n > 2) for (let i = 0; i < CW; i++) if (Math.random() < .2 && i !== 8) trees.push(i); L = { t: 'grass', trees, coin: Math.random() < .25 ? ri(1, CW - 2) : -1 }; }
        else { const dir = Math.random() < .5 ? 1 : -1, sp = rnd(150, 330 + Math.min(200, n * 4)) * dir, gap = rnd(300, 520), cars = []; for (let x = -200; x < CW * CS + 200; x += gap + rnd(0, 140)) cars.push({ x, w: pick([110, 110, 170]), c: pick([col.red, col.blue, col.gold, col.purple, col.teal, col.white]) }); L = { t: 'road', dir, sp, cars, coin: Math.random() < .2 ? ri(1, CW - 2) : -1 }; }
        return rows[n] = L;
      };
      const g = {
        score: 0, over: false, level: 1,
        key(k) {
          if (dead) return true; const d = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] }[k]; if (!d) return k === 'ok'; if (hopT > 0) return true;
          const nx = player.x + d[0], ny = player.y + d[1];
          if (nx < 0 || nx >= CW || ny < 0) return true; const L = lane(ny); if (L.t === 'grass' && L.trees.indexOf(nx) >= 0) return true;
          player.x = nx; player.y = ny; hopT = .09; PMC.snd('move');
          if (ny > best) { best = ny; g.score = Math.max(g.score, best * 10); g.level = 1 + Math.floor(best / 20); }
          const l2 = lane(ny); if (l2.coin === nx) { l2.coin = -1; g.score += 25; PMC.snd('select'); }
          return true;
        },
        update(dt) {
          t += dt; hopT = Math.max(0, hopT - dt);
          player.fx += (player.x - player.fx) * Math.min(1, dt * 22); player.fy += (player.y - player.fy) * Math.min(1, dt * 22);
          cam = Math.max(cam, player.y - 3); cam += (speed + best * 0.9) / CS * dt;
          if (player.y <= cam - 1) { g.over = true; dead = true; PMC.snd('wrong'); return; }
          for (let n = Math.floor(cam) - 1; n < cam + 11; n++) lane(n < 0 ? 0 : n);
          for (const n in rows) { const L = rows[n]; if (L.t === 'road') L.cars.forEach(cr => { cr.x += L.sp * dt; if (L.sp > 0 && cr.x > CW * CS + 220) cr.x = -300; if (L.sp < 0 && cr.x < -300) cr.x = CW * CS + 220; }); }
          const L = rows[player.y]; if (L && L.t === 'road') { const px = player.fx * CS + 14; if (L.cars.some(cr => px + 52 > cr.x && px < cr.x + cr.w)) { g.over = true; dead = true; PMC.snd('wrong'); } }
        },
        draw(c) {
          const base = H - 40;
          for (let n = Math.floor(cam) - 1; n < cam + 11; n++) {
            const L = lane(n < 0 ? 0 : n), y = base - (n - cam + 1) * CS, nn = n < 0 ? 0 : n;
            if (L.t === 'grass') { c.fillStyle = nn % 2 ? '#2B6E4F' : '#337957'; c.fillRect(0, y, W, CS); L.trees.forEach(tx => { c.fillStyle = '#5A3F25'; c.fillRect(tx * CS + 32, y + 40, 16, 30); blk(c, tx * CS + 12, y + 6, 56, 44, '#1F5D43'); }); }
            else { c.fillStyle = '#3A3A3A'; c.fillRect(0, y, W, CS); c.fillStyle = '#55554F'; for (let x = 0; x < W; x += 90) c.fillRect(x + 20, y + CS - 5, 46, 4); L.cars.forEach(cr => { blk(c, cr.x, y + 12, cr.w, CS - 24, cr.c); c.fillStyle = col.ink; const wx = L.sp > 0 ? cr.x + cr.w - 36 : cr.x + 10; c.fillRect(wx, y + 20, 26, CS - 40); }); }
            if (L.coin >= 0) blk(c, L.coin * CS + 28, y + 28, 24, 24, col.gold);
          }
          const py = base - (player.fy - cam + 1) * CS + 8 - (hopT > 0 ? 10 : 0);
          blk(c, player.fx * CS + 16, py, 48, 52, col.white); c.fillStyle = col.red; c.fillRect(player.fx * CS + 44, py + 14, 14, 8); c.fillStyle = col.ink; c.fillRect(player.fx * CS + 40, py + 8, 6, 6);
          if (dead) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, W, H); }
        },
      };
      return g;
    },
  };

  const LIST_DEFS = [snake, blocks, g2048, pong, breakout, hop];
  const LIST = LIST_DEFS.map(d => ({ id: d.id, name: d.name, kind: 'game', bg: d.bg, fg: d.fg || '#FAFAF7', svg: d.art, route: '/games/' + d.id, desc: d.desc }));
  PMC.games = { LIST, DEFS: LIST_DEFS };
  const best = (id, mode) => PMC.me.get('hi-' + id + '-' + mode, 0) || 0;

  // =============================================================================================================== the screens
  PMC.scene('games', (params, el) => {
    if (params.game) { const d = LIST_DEFS.find(x => x.id === params.game); if (d) { const inst = play(d, el) || {}; el.appendChild(PMC.rail('home')); return inst; } }
    const rail = PMC.rail('home'); const page = h('div.page', { 'data-scroll': 'v' });
    el.appendChild(h('div.home', rail, h('div.hbody', page)));
    page.appendChild(h('div.phead', h('h1', { text: 'Games' }), h('p', { text: 'Each one remembers your best score.' })));
    const g = h('div.agrid.gg');
    LIST_DEFS.forEach(d => { const a = LIST.find(x => x.id === d.id); const hi = Math.max.apply(null, d.modes.map(m => best(d.id, m.id))); g.appendChild(PMC.f(h('button.tile', { data: { key: d.id } }, h('span.aw', PMC.apps.art(a)), h('span.lbl', { text: d.name + (hi ? '  ·  ' + hi : '') })), { ok: () => PMC.go('/games/' + d.id) })); });
    page.appendChild(g);
    return PMC.railScene(el, rail, page, { first: () => PMC.$('.tile', page) });
  });

  function play(def, el) {
    const hud = h('span.hud'), head = PMC.appHead(def.name, 'pad', hud);
    const canvas = h('canvas.gcan', { width: W, height: H }), menu = h('div.gmenu'), box = h('div.gbox', canvas, menu);
    el.appendChild(h('div.app.arcade', head, box));
    const c = canvas.getContext('2d');
    let state = 'menu', game = null, mode = def.modes[0], raf = 0, last = 0, hudKey = '';
    const hi = () => best(def.id, mode.id);
    const btn = (label, sub, ok, pri) => PMC.f(h('button.gbtn' + (pri ? '.pri' : ''), h('b', { text: label }), sub ? h('small', { text: sub }) : null), { ok });

    function showMenu(kind) {
      state = kind; PMC.clear(menu); menu.className = 'gmenu on';
      const col2 = h('div.gcol');
      if (kind === 'menu') {
        col2.appendChild(h('h2', { text: def.name })); col2.appendChild(h('p', { text: def.desc }));
        def.modes.forEach(m => col2.appendChild(btn(m.label, m.sub + (best(def.id, m.id) ? ' · best ' + best(def.id, m.id) : ''), () => start(m), m === mode)));
        col2.appendChild(btn('Back to games', '', () => PMC.go('/games')));
      } else if (kind === 'pause') {
        col2.appendChild(h('h2', { text: 'Paused' })); col2.appendChild(btn('Resume', '', resume, true)); col2.appendChild(btn('Start again', '', () => start(mode))); col2.appendChild(btn('Choose a mode', '', () => { game = null; showMenu('menu'); })); col2.appendChild(btn('Back to games', '', () => PMC.go('/games')));
      } else {
        const rec = game.score > hi() && game.score > 0; if (rec) PMC.me.set('hi-' + def.id + '-' + mode.id, game.score);
        col2.appendChild(h('h2', { text: game.won ? 'You won' : 'Game over' })); col2.appendChild(h('div.gscore', h('b', { text: String(game.score) }), h('small', { text: rec ? 'New best' : 'Best ' + hi() })));
        col2.appendChild(btn('Play again', '', () => start(mode), true)); col2.appendChild(btn('Choose a mode', '', () => { game = null; showMenu('menu'); })); col2.appendChild(btn('Back to games', '', () => PMC.go('/games')));
      }
      menu.appendChild(col2); PMC.focus.set(PMC.$('.gbtn.pri', menu) || PMC.$('.gbtn', menu), { quiet: true, instant: true });
    }
    function start(m) { mode = m; game = def.create(m.id); PMC.clear(menu); menu.className = 'gmenu'; state = 'play'; last = 0; PMC.focus.cur && PMC.focus.cur.classList.remove('f'); PMC.focus.cur = null; hudKey = ''; }
    function resume() { PMC.clear(menu); menu.className = 'gmenu'; state = 'play'; last = 0; PMC.focus.cur = null; }
    function pause() { if (state === 'play') showMenu('pause'); }

    function frame(ts) {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(.05, (ts - last) / 1000) : 0; last = ts;
      if (state === 'play' && game) {
        if (PMC.layers.count) { last = 0; } else {
          try { game.update(dt); game.draw(c); } catch (e) { console.error('game', e); state = 'menu'; showMenu('menu'); return; }
          if (game.over) { game.draw(c); showMenu('over'); }
        }
      } else if (game) { try { game.draw(c); } catch (e) {} }
      else { c.fillStyle = '#0B0B0B'; c.fillRect(0, 0, W, H); }
      const k = game ? game.score + '/' + (game.level || 1) + '/' + hi() : ''; if (k !== hudKey) { hudKey = k; PMC.clear(hud); if (game) { hud.appendChild(h('span', { text: 'Score ' })); hud.appendChild(h('b', { text: String(game.score) })); hud.appendChild(h('span', { text: '   Best ' })); hud.appendChild(h('b', { text: String(Math.max(hi(), game.score)) })); } }
    }
    PMC.keepAwake++; showMenu('menu'); raf = requestAnimationFrame(frame);
    return {
      el, noFirst: true,
      key(k) {
        if (state !== 'play') return false;
        if (k === 'options' || k === 'play' || k === 'pause') { pause(); return true; }
        if (k === 'back') return false;
        if (['up', 'down', 'left', 'right', 'ok'].indexOf(k) >= 0) return game.key(k) || true;
        return false;
      },
      back() { if (state === 'play') { pause(); return true; } if (state === 'pause') { resume(); return true; } if (state === 'over') { showMenu('menu'); return true; } PMC.snd('back'); PMC.go('/games'); return true; },
      destroy() { cancelAnimationFrame(raf); PMC.keepAwake--; head._stop(); },
    };
  }
})();
