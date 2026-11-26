const M = (() => {
  let n = 0;
  const uid = p => p + (++n).toString(36) + Math.random().toString(36).slice(2, 5);
  const clone = s => JSON.parse(JSON.stringify(s));
  const idx = s => { const m = new Map(); s.ings.forEach((g, i) => m.set(g.id, i)); return m; };
  const rng = (st, ix) => { let a = 1e9, b = -1; for (const id of st.set) { const i = ix.get(id); if (i < a) a = i; if (i > b) b = i; } return [a, b]; };

  function valid(s) {
    const ix = idx(s), R = s.steps.map(st => rng(st, ix));
    for (let i = 0; i < s.steps.length; i++) {
      const [a, b] = R[i];
      if (!s.steps[i].set.length || b - a + 1 !== s.steps[i].set.length) return false;
    }
    for (let i = 0; i < s.steps.length; i++) for (let j = i + 1; j < s.steps.length; j++) {
      const [a, b] = R[i], [c, d] = R[j];
      if (b < c || d < a) continue;
      const iIn = a >= c && b <= d, jIn = c >= a && d <= b, ci = s.steps[i].col, cj = s.steps[j].col;
      if (!iIn && !jIn) return false;
      if (ci === cj) return false;
      if (iIn && jIn) continue;
      if (iIn && ci > cj) return false;
      if (jIn && cj > ci) return false;
    }
    return true;
  }

  function compact(s) {
    s.steps = s.steps.filter(st => st.set.length);
    const cols = [...new Set(s.steps.map(st => st.col))].sort((a, b) => a - b);
    const map = new Map(cols.map((c, i) => [c, i + 1]));
    s.steps.forEach(st => { st.col = map.get(st.col); });
  }

  function layout(s) {
    const ix = idx(s), n = s.ings.length;
    const steps = s.steps.map(st => ({ st, r: rng(st, ix) }));
    const maxCol = steps.reduce((m, x) => Math.max(m, x.st.col), 0);
    const has = (y, r0, r1) => y.r[0] <= r0 && y.r[1] >= r1;
    const cells = [];
    for (const x of steps) {
      let p = null;
      for (const y of steps) if (y !== x && y.st.col > x.st.col && has(y, x.r[0], x.r[1]) && (!p || y.st.col < p.st.col)) p = y;
      cells.push({ k: 's:' + x.st.id, kind: 's', t: x.st.t, r0: x.r[0], r1: x.r[1], c0: x.st.col, c1: p ? p.st.col - 1 : maxCol, parent: p ? 's:' + p.st.id : null });
    }
    s.ings.forEach((g, i) => {
      let p = null;
      for (const y of steps) if (has(y, i, i) && (!p || y.st.col < p.st.col)) p = y;
      cells.push({ k: 'i:' + g.id, kind: 'i', t: g.t, r0: i, r1: i, c0: 0, c1: p ? p.st.col - 1 : maxCol, parent: p ? 's:' + p.st.id : null });
    });
    for (const c of cells) c.final = c.kind === 's' && !c.parent && c.c0 === maxCol;
    return { n, maxCol, cells };
  }

  function grid(L) {
    const g = [...Array(L.n)].map(() => Array(L.maxCol + 1).fill(null));
    for (const c of L.cells) for (let r = c.r0; r <= c.r1; r++) for (let k = c.c0; k <= c.c1; k++) g[r][k] = c;
    return g;
  }

  function toText(s) {
    const L = layout(s), G = grid(L);
    const rows = G.map((row, r) => row.map((c, k) => {
      if (!c) return '';
      if (c.r0 === r && c.c0 === k) {
        let v = (c.t || '').replace(/\|/g, '\\|').trim() || '…';
        if (v === '^' || v === '<') v = '\\' + v;
        return v;
      }
      return c.r0 === r ? '<' : '^';
    }));
    const w = [];
    rows.forEach(row => row.forEach((v, k) => { w[k] = Math.max(w[k] || 0, [...v].length); }));
    const pad = (v, k) => v + ' '.repeat(Math.max(0, w[k] - [...v].length));
    const lines = rows.map(row => row.map((v, k) => k === row.length - 1 ? v : pad(v, k)).join(' | ').trimEnd());
    return ['```recipe', 'title: ' + (s.title || ''), ...(s.serves ? ['serves: ' + s.serves] : []), ...lines, '```'].join('\n');
  }

  function addIng(s, after, t = '') {
    const g = { id: uid('i'), t };
    const a = s.ings[after], b = s.ings[after + 1];
    s.ings.splice(after + 1, 0, g);
    if (a && b) for (const st of s.steps) if (st.set.includes(a.id) && st.set.includes(b.id)) st.set.push(g.id);
    return g.id;
  }

  function del(s, keys) {
    for (const k of keys) {
      const id = k.slice(2);
      if (k[0] === 'i') { s.ings = s.ings.filter(g => g.id !== id); s.steps.forEach(st => { st.set = st.set.filter(x => x !== id); }); }
      else s.steps = s.steps.filter(st => st.id !== id);
    }
    compact(s);
  }

  function expand(s, r0, r1) {
    const ix = idx(s);
    let ch = true;
    while (ch) {
      ch = false;
      for (const st of s.steps) {
        const [a, b] = rng(st, ix);
        if (b < r0 || a > r1) continue;
        if (!(a >= r0 && b <= r1) && !(a <= r0 && b >= r1)) { r0 = Math.min(r0, a); r1 = Math.max(r1, b); ch = true; }
      }
    }
    return [r0, r1];
  }

  function combine(s, r0, r1, dc = 1) {
    [r0, r1] = expand(s, r0, r1);
    const ix = idx(s);
    let mc = 0;
    const anc = [];
    for (const st of s.steps) {
      const [a, b] = rng(st, ix);
      if (b < r0 || a > r1) continue;
      const eq = a === r0 && b === r1, sub = a >= r0 && b <= r1;
      if (sub && (!eq || st.col < dc)) mc = Math.max(mc, st.col);
      else anc.push(st);
    }
    anc.sort((a, b) => a.col - b.col);
    let c = Math.max(mc + 1, dc, 1);
    if (anc.length && anc[0].col < c) c = anc[0].col;
    let need = c + 1;
    for (const a of anc) { if (a.col >= need) break; a.col = need; need = a.col + 1; }
    const st = { id: uid('s'), t: '', col: c, set: s.ings.slice(r0, r1 + 1).map(g => g.id) };
    s.steps.push(st);
    compact(s);
    return st.id;
  }

  function resize(s, id, r0, r1) {
    const c = clone(s), i = c.steps.findIndex(x => x.id === id);
    if (i < 0) return null;
    const [old] = c.steps.splice(i, 1);
    const nid = combine(c, r0, r1, old.col);
    const st = c.steps.find(x => x.id === nid);
    st.id = old.id; st.t = old.t;
    return valid(c) ? c : null;
  }

  function conflicts(s, id, r0, r1) {
    const ix = idx(s), out = [];
    for (const st of s.steps) {
      if (st.id === id) continue;
      const [a, b] = rng(st, ix);
      if (b < r0 || a > r1) continue;
      if (!(a >= r0 && b <= r1) && !(a <= r0 && b >= r1)) out.push(st);
    }
    return out;
  }

  function rangeOf(s, id) { const st = s.steps.find(x => x.id === id); return st ? rng(st, idx(s)) : null; }

  function move(s, id, to) {
    const c = clone(s), i = c.ings.findIndex(g => g.id === id);
    if (i < 0) return null;
    const [g] = c.ings.splice(i, 1);
    c.ings.splice(to, 0, g);
    return valid(c) ? c : null;
  }

  function sample() {
    const t = ['150 g guanciale', '2 l water', '20 g salt', '320 g spaghetti', '3 egg yolks', '1 egg', '50 g [[Pecorino Romano]]', 'Black pepper, coarse'];
    const ings = t.map(x => ({ id: uid('i'), t: x }));
    const S = (t, col, k) => ({ id: uid('s'), t, col, set: k.map(i => ings[i].id) });
    return {
      title: 'Spaghetti carbonara', serves: '2', ings,
      steps: [
        S('Dice', 1, [0]), S('Render until crisp [8 min] [medium heat]', 2, [0]),
        S('Bring to a boil', 1, [1, 2]), S('Cook al dente [9 min]', 2, [1, 2, 3]),
        S('Whisk', 1, [4, 5, 6, 7]), S('Toss together', 3, [0, 1, 2, 3]),
        S('Fold in off the heat [1 min]', 4, [0, 1, 2, 3, 4, 5, 6, 7])
      ]
    };
  }

  return { valid, compact, layout, grid, toText, addIng, del, expand, combine, resize, move, rangeOf, conflicts, sample, clone };
})();
if (typeof module !== 'undefined') module.exports = M;
