/* PMC TV keyboard: one on-screen keyboard for setup, search, the browser, Coe and the Pi address.
   Real QWERTY with a number row, Shift (once, or twice for caps), a symbols page, and capitals that start sentences.
   It works with the D-pad, number keys, a mouse or pointer remote, and a physical or phone keyboard (typed text goes straight in). */
const PMCKB = (() => {
  const L = {
    text:  { lower: [[...'1234567890'], [...'qwertyuiop'], [...'asdfghjkl'], ['shift', ...'zxcvbnm', 'del'], ['sym', ',', 'space', '.', 'done']],
             sym:   [[...'1234567890'], [...'-/:;()£&@"'], [...'#+=', ...".,?!'", 'del'], ['abc', 'space', 'done']] },
    name:  { lower: [[...'1234567890'], [...'QWERTYUIOP'], [...'ASDFGHJKL'], [...'ZXCVBNM', 'del'], ['space', 'done']] },
    web:   { lower: [[...'1234567890'], [...'qwertyuiop'], [...'asdfghjkl'], [...'zxcvbnm', 'del'], ['.', '/', '-', ':', '.com', 'done']],
             sym:   null },
    ip:    { lower: [[...'123'], [...'456'], [...'789'], ['.', '0', 'del'], ['done']] },
  };
  const LABEL = { del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><path d="M9 5h12v14H9l-6-7z"/><path d="M12 9l6 6M18 9l-6 6"/></svg>',
    shift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><path d="M12 4l8 9h-5v7H9v-7H4z"/></svg>', space: 'Space', sym: '123', abc: 'abc', '#+=': '#+=' };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function make(o) {
    const type = L[o.type] ? o.type : 'text', lay = L[type];
    const el = document.createElement('div'); el.className = 'pk pk-' + type + (o.cls ? ' ' + o.cls : '');
    let page = 'lower', shift = 0, grid = [], r = 0, c = 0, active = true, doneLabel = o.doneLabel || 'Done';
    const snd = k => window.PMCSound && PMCSound.play(k);
    const caps = () => { if (type !== 'text') return false; if (shift) return true; const v = o.getValue ? o.getValue() : ''; return o.autocap !== false && (!v || /[.?!]\s$/.test(v)); };

    function build() {
      const rows = lay[page] || lay.lower;
      el.innerHTML = rows.map(row => `<div class="kr">${row.map(k => {
        const tok = LABEL[k] !== undefined || k === 'done' || k.length > 1 && k !== '.com';
        const cls = 'k' + (tok ? ' t t-' + (k === '#+=' ? 'sym2' : k) : '') + (k === 'done' ? ' go' : '');
        const lab = k === 'done' ? esc(doneLabel) : LABEL[k] !== undefined ? LABEL[k] : esc(k);
        return `<button class="${cls}" data-k="${esc(k)}">${lab}</button>`;
      }).join('')}</div>`).join('');
      grid = [...el.querySelectorAll(".kr")].map(row => [...row.querySelectorAll('.k')]);
      case_();
      paint();
    }
    function case_() {
      const up = caps() || (type === 'name');
      el.classList.toggle('up', up); el.classList.toggle('lock', shift === 2);
      const sh = el.querySelector('.t-shift'); if (sh) sh.classList.toggle('on', up);
    }
    function paint() {
      el.querySelectorAll('.f').forEach(x => x.classList.remove('f'));
      if (active && grid[r] && grid[r][c]) grid[r][c].classList.add('f');
    }
    function emit(k, btn) {
      if (btn) { btn.classList.add('press'); setTimeout(() => btn.classList.remove('press'), 130); }
      if (k === 'done') { snd('select'); return o.onDone && o.onDone(); }
      if (k === 'del') { snd('digit'); return o.onDel && o.onDel(); }
      if (k === 'shift') { snd('move'); shift = shift === 0 ? 1 : shift === 1 ? 2 : 0; return case_(); }
      if (k === 'sym' || k === '#+=' ) { snd('move'); if (k === 'sym') page = 'sym'; return build(); }
      if (k === 'abc') { snd('move'); page = 'lower'; return build(); }
      if (k === 'space') k = ' ';
      let ch = k;
      if (type === 'text' && /^[a-z]$/.test(k)) ch = caps() ? k.toUpperCase() : k;
      if (type === 'text' && shift === 1) { shift = 0; }
      snd('digit'); o.onType && o.onType(ch); case_();
    }
    function locate(btn) { for (let i = 0; i < grid.length; i++) { const j = grid[i].indexOf(btn); if (j >= 0) return [i, j]; } return null; }
    el.addEventListener('mouseover', e => { const b = e.target.closest('.k'); if (!b || !active) return; const p = locate(b); if (p && (p[0] !== r || p[1] !== c)) { [r, c] = p; paint(); } });
    el.addEventListener('click', e => { const b = e.target.closest('.k'); if (!b) return; const p = locate(b); if (p) { [r, c] = p; paint(); } emit(b.dataset.k, b); });

    function key(e, k) {
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const to = r + (k === 'ArrowUp' ? -1 : 1);
        if (to < 0 || to >= grid.length) return false;           // off the top or bottom: let the page take it
        const q = grid[r][c].getBoundingClientRect(), cx = q.left + q.width / 2; let b = 0, bd = 1e9;
        grid[to].forEach((kk, i) => { const w = kk.getBoundingClientRect(), d = Math.abs(w.left + w.width / 2 - cx); if (d < bd) { bd = d; b = i; } });
        r = to; c = b; snd('move'); paint(); return true;
      }
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const to = c + (k === 'ArrowLeft' ? -1 : 1);
        if (to < 0 || to >= grid[r].length) return false;
        c = to; snd('move'); paint(); return true;
      }
      if (k === 'Enter') { const b = grid[r][c]; emit(b.dataset.k, b); return true; }
      return false;
    }
    build();
    return {
      el, key, build, paint,
      setActive(v) { active = v; paint(); },
      focusDone() { r = grid.length - 1; c = grid[r].length - 1; paint(); },
      focusFirst() { r = 1; c = 0; paint(); },
      setDoneLabel(t) { doneLabel = t; const d = el.querySelector('.go'); if (d) d.textContent = t; },
      refresh: case_,
      type: ch => emit(ch),
    };
  }
  return { make };
})();
