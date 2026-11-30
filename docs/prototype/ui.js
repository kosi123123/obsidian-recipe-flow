{
const root = document.getElementById('rf');
const src = document.getElementById('src');
const ic = p => `<svg class="rf-ic" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  pencil: ic('<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>'),
  check: ic('<path d="M20 6 9 17l-5-5"/>'),
  plus: ic('<path d="M5 12h14"/><path d="M12 5v14"/>'),
  merge: ic('<path d="m8 6 4-4 4 4"/><path d="M12 2v10.3a4 4 0 0 1-1.17 2.87L4 22"/><path d="m20 22-5-5"/>'),
  type: ic('<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>'),
  clock: ic('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
  temp: ic('<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>'),
  trash: ic('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'),
  undo: ic('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: ic('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  grip: ic('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>'),
  lane: ic('<path d="M12 2v20"/><path d="m8 18 4 4 4-4"/><path d="m8 6 4-4 4 4"/>')
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inl = t => esc(t)
  .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => `<a class="internal-link" href="#" data-href="${a}">${b || a}</a>`)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const QTY = /^((?:\d+(?:[.,]\d+)?(?:\s*[-–/]\s*\d+(?:[.,]\d+)?)?|[½¼¾⅓⅔⅛])\s*(?:kg|g|mg|l|dl|cl|ml|tsp|tbsp|TL|EL|cups?|oz|lb|pinch(?:es)?|cloves?|Prise)?\.?)\s+(.+)$/i;
const chipsOf = t => { const cs = []; let m; while ((m = t.match(/^(.*?)\s*\[([^\[\]]*)\]\s*$/)) && !m[1].endsWith('[')) { cs.unshift(m[2].trim()); t = m[1]; } return { t, cs }; };
const isTemp = c => /°|\b\d+\s*[CF]\b|heat|\b(low|medium|high|hot)\b/i.test(c);
const EMPTY_CHIP = /\s*\[\s*(min|°C)?\s*\]/g;

let S = M.sample(), hist = [], fut = [], editing = false, sel = new Set(), ed = null, edBefore = null, edOrig = null;
let L = null, G = null, born = null, caretAt = null, rendering = false, P = null, T = null, hlK = null, saveT = null, pending = false, titleBefore = null;

const cellOf = k => L.cells.find(c => c.k === k);
const obj = k => k[0] === 'i' ? S.ings.find(g => g.id === k.slice(2)) : S.steps.find(s => s.id === k.slice(2));
const exists = k => !!obj(k);
const order = () => L.cells.slice().sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0).map(c => c.k);
const trs = () => [...root.querySelectorAll('tr[data-r]')];
const td = k => root.querySelector(`td[data-k="${k}"]`);

function cellHTML(c) {
  if (editing && ed === c.k) return `<span class="rf-txt">${esc(c.t)}</span>`;
  if (c.kind === 'i') {
    const m = c.t.match(QTY);
    const body = m ? `<span class="rf-q">${esc(m[1])}</span>${inl(m[2])}` : c.t ? inl(c.t) : '<span class="rf-ph">Ingredient</span>';
    return `<span class="rf-txt">${body}</span>`;
  }
  const m = chipsOf(c.t);
  let h = `<span class="rf-txt">${m.t ? inl(m.t) : '<span class="rf-ph">Step</span>'}</span>`;
  if (m.cs.length) h += '<span class="rf-chips">' + m.cs.map(x => isTemp(x) ? `<span class="rf-chip rf-temp">${I.temp}${esc(x)}</span>` : `<span class="rf-chip">${I.clock}${esc(x)}</span>`).join('') + '</span>';
  return h;
}

function render() {
  L = M.layout(S); G = M.grid(L);
  const cols = L.maxCol + 1, n = L.n;
  let h = `<div class="rf-head"><div class="rf-title"${editing ? ' contenteditable="true" spellcheck="false" data-title' : ''}>${esc(S.title || 'Untitled recipe')}</div>`;
  h += `<span class="rf-meta">${S.serves ? 'Serves ' + esc(S.serves) : ''}</span><span class="rf-status${pending ? ' on' : ''}" id="rf-status">${pending ? 'Editing' : ''}</span>`;
  h += `<button class="rf-icon" data-act="toggle" aria-label="${editing ? 'Done editing' : 'Edit recipe'}" title="${editing ? 'Done' : 'Edit'}">${editing ? I.check : I.pencil}</button></div>`;
  h += '<div class="rf-scroll"><div class="rf-wrap"><table class="rf-t"><tbody>';
  if (!n) h += `<tr><td class="rf-empty rf-l0 rf-top0" data-act="first"><span>${I.plus}Add an ingredient</span></td></tr>`;
  for (let r = 0; r < n; r++) {
    h += `<tr data-r="${r}">`;
    for (let k = 0; k < cols; k++) {
      const c = G[r][k];
      if (c.r0 !== r || c.c0 !== k) continue;
      const cl = ['rf-c', c.kind === 'i' ? 'rf-i' : 'rf-s'];
      if (c.final) cl.push('rf-final');
      if (r === 0) cl.push('rf-top0');
      if (k === 0) cl.push('rf-l0');
      if (sel.has(c.k) && ed !== c.k) cl.push('rf-sel');
      if (ed === c.k) cl.push('rf-ed');
      if (born === c.k) cl.push('rf-born');
      const grip = editing && c.kind === 'i' ? `<span class="rf-grip" aria-label="Reorder">${I.grip}</span>` : '';
      h += `<td class="${cl.join(' ')}" data-k="${c.k}" rowspan="${c.r1 - c.r0 + 1}" colspan="${c.c1 - c.c0 + 1}"${editing ? ' tabindex="0"' : ''}>${grip}${cellHTML(c)}</td>`;
    }
    if (editing && r === 0) h += `<td class="rf-ghost rf-top0" rowspan="${n}" title="Drag down to combine rows"><span>${I.lane}<em>Drag to combine</em></span></td>`;
    h += '</tr>';
  }
  if (editing && n) h += `<tr class="rf-addrow"><td class="rf-l0" colspan="${cols + 1}"><button class="rf-add" data-act="add">${I.plus}Add ingredient</button></td></tr>`;
  h += '</tbody></table><div class="rf-layer"></div></div></div>';
  if (editing) h += `<div class="rf-bar" role="toolbar" aria-label="Edit recipe">
    <button data-act="add" title="Add ingredient">${I.plus}<span>Ingredient</span></button>
    <button data-act="combine" title="Combine selected rows into a step">${I.merge}<span>Combine</span><span class="rf-n"></span></button>
    <button data-act="edit" title="Edit text">${I.type}<span>Edit text</span></button>
    <button data-act="time" title="Add a time">${I.clock}<span>Time</span></button>
    <button data-act="temp" title="Add a temperature">${I.temp}<span>Temp</span></button>
    <button data-act="del" title="Delete">${I.trash}<span>Delete</span></button>
    <span class="rf-sp"></span>
    <button data-act="undo" title="Undo" aria-label="Undo">${I.undo}</button>
    <button data-act="redo" title="Redo" aria-label="Redo">${I.redo}</button>
    <button class="rf-done" data-act="toggle">${I.check}<span>Done</span></button></div>`;
  const oldScroll = root.querySelector('.rf-scroll'), sx = oldScroll ? oldScroll.scrollLeft : 0;
  rendering = true;
  root.innerHTML = h;
  rendering = false;
  if (sx) root.querySelector('.rf-scroll').scrollLeft = sx;
  root.classList.toggle('rf-editing', editing);
  hlK = null;
  if (ed) focusEd();
  placeHandles();
  updBar();
  born = null;
}

function updBar() {
  if (!editing) return;
  const q = a => root.querySelector(`.rf-bar [data-act=${a}]`);
  const one = sel.size === 1 ? [...sel][0] : null;
  q('combine').disabled = !sel.size;
  q('combine').querySelector('.rf-n').textContent = sel.size > 1 ? sel.size : '';
  q('edit').disabled = !one;
  q('time').disabled = q('temp').disabled = !(one && one[0] === 's');
  q('del').disabled = !sel.size;
  q('undo').disabled = !hist.length;
  q('redo').disabled = !fut.length;
}

function focusEd() {
  const el = root.querySelector(`td[data-k="${ed}"] .rf-txt`);
  if (!el) return;
  try { el.contentEditable = 'plaintext-only'; } catch (e) { el.contentEditable = 'true'; }
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.spellcheck = false;
  el.focus({ preventScroll: true });
  const t = el.firstChild, len = t ? t.length : 0, pos = caretAt == null ? len : Math.min(caretAt, len);
  const r = document.createRange(), s = getSelection();
  if (t) r.setStart(t, pos); else r.setStart(el, 0);
  r.collapse(true); s.removeAllRanges(); s.addRange(r);
  caretAt = null;
  el.closest('td').scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function dirty() {
  pending = true;
  const st = document.getElementById('rf-status');
  if (st) { st.textContent = 'Editing'; st.className = 'rf-status on'; }
  clearTimeout(saveT);
  saveT = setTimeout(save, 1000);
}
function save() {
  clearTimeout(saveT);
  const was = pending;
  pending = false;
  src.textContent = M.toText(S);
  const st = document.getElementById('rf-status');
  if (st && was) {
    st.textContent = 'Saved'; st.className = 'rf-status saved';
    setTimeout(() => { if (st.isConnected && st.classList.contains('saved')) st.className = 'rf-status'; }, 1600);
  }
}
function flash(msg) {
  const st = document.getElementById('rf-status');
  if (!st) return;
  st.textContent = msg; st.className = 'rf-status saved';
  setTimeout(() => { if (st.isConnected && st.textContent === msg) st.className = 'rf-status'; }, 1800);
}

function push(before) { hist.push(before); if (hist.length > 100) hist.shift(); fut = []; }
function changed() { render(); dirty(); }

function startEdit(k) {
  if (ed) finishEdit();
  if (!exists(k)) return;
  edBefore = JSON.stringify(S); edOrig = obj(k).t; ed = k; sel = new Set([k]);
  render();
}
function finishEdit() {
  if (!ed) return;
  const o = obj(ed), k = ed;
  ed = null;
  if (o) {
    o.t = o.t.replace(EMPTY_CHIP, '').replace(/\s+/g, ' ').trim();
    if (o.t !== edOrig) { push(edBefore); dirty(); }
  }
  sel = new Set(exists(k) ? [k] : []);
}

function undo() {
  if (ed) finishEdit();
  if (!hist.length) return;
  fut.push(JSON.stringify(S)); S = JSON.parse(hist.pop());
  sel = new Set([...sel].filter(exists)); changed();
}
function redo() {
  if (ed) finishEdit();
  if (!fut.length) return;
  hist.push(JSON.stringify(S)); S = JSON.parse(fut.pop());
  sel = new Set([...sel].filter(exists)); changed();
}

function toggleMode() {
  if (editing) { if (ed) finishEdit(); editing = false; sel.clear(); render(); save(); }
  else { editing = true; render(); }
}

function combineRange(r0, r1, dc) {
  const before = JSON.stringify(S);
  const id = M.combine(S, r0, r1, dc);
  push(before); born = 's:' + id; dirty();
  startEdit('s:' + id);
}

function act(a) {
  if (a === 'toggle') return toggleMode();
  if (a === 'undo') return undo();
  if (a === 'redo') return redo();
  if (a === 'first') { if (!editing) editing = true; return act('add'); }
  if (ed) { finishEdit(); }
  const one = sel.size === 1 ? [...sel][0] : null;
  if (a === 'add') {
    const rows = [...sel].filter(k => k[0] === 'i').map(k => S.ings.findIndex(g => 'i:' + g.id === k));
    const after = rows.length ? Math.max(...rows) : S.ings.length - 1;
    const before = JSON.stringify(S);
    const id = M.addIng(S, after);
    push(before); born = 'i:' + id; dirty(); startEdit('i:' + id);
  } else if (a === 'combine' && sel.size) {
    const cs = [...sel].map(cellOf).filter(Boolean);
    combineRange(Math.min(...cs.map(c => c.r0)), Math.max(...cs.map(c => c.r1)), Math.max(...cs.map(c => c.c0)) + 1);
  } else if (a === 'edit' && one) {
    startEdit(one);
  } else if ((a === 'time' || a === 'temp') && one && one[0] === 's') {
    const o = obj(one), has = chipsOf(o.t).cs.some(x => isTemp(x) === (a === 'temp'));
    if (!has) { push(JSON.stringify(S)); o.t = o.t.trim() + (a === 'temp' ? ' [ °C]' : ' [ min]'); dirty(); caretAt = o.t.lastIndexOf('[') + 1; }
    startEdit(one);
    caretAt = null;
  } else if (a === 'del' && sel.size) {
    const before = JSON.stringify(S);
    M.del(S, [...sel]); push(before); sel.clear(); changed();
  } else render();
}

/* ---------- overlay ---------- */
const layer = () => root.querySelector('.rf-layer');
const wrapTop = () => root.querySelector('.rf-wrap').getBoundingClientRect();
function rowAt(y) {
  const rs = trs();
  for (let i = 0; i < rs.length; i++) if (y < rs[i].getBoundingClientRect().bottom) return i;
  return rs.length - 1;
}
function clearOv() {
  const l = layer(); if (l) l.querySelectorAll('.rf-ov,.rf-ins').forEach(x => x.remove());
  root.querySelectorAll('.rf-pend').forEach(x => x.classList.remove('rf-pend'));
}
function showOv(r0, r1, x, label, bad) {
  const l = layer(), w = wrapTop(), rs = trs();
  let o = l.querySelector('.rf-ov');
  if (!o) { o = document.createElement('div'); o.className = 'rf-ov'; o.innerHTML = '<span class="rf-ovl"></span>'; l.appendChild(o); }
  const a = rs[r0].getBoundingClientRect(), b = rs[r1].getBoundingClientRect();
  o.style.top = (a.top - w.top + 1) + 'px';
  o.style.height = (b.bottom - a.top - 2) + 'px';
  o.style.left = (x ? x[0] : 2) + 'px';
  o.style.width = (x ? x[1] : w.width - 4) + 'px';
  o.classList.toggle('bad', !!bad);
  o.firstChild.textContent = label;
  root.querySelectorAll('.rf-pend').forEach(e => e.classList.remove('rf-pend'));
  if (!bad) for (const c of L.cells) if (c.r0 >= r0 && c.r1 <= r1) td(c.k)?.classList.add('rf-pend');
}
function placeHandles() {
  const l = layer(); if (!l) return;
  l.querySelectorAll('.rf-h').forEach(x => x.remove());
  if (!editing || sel.size !== 1) return;
  const k = [...sel][0];
  if (k[0] !== 's' || (ed && ed !== k)) return;
  const e = td(k); if (!e) return;
  const w = wrapTop(), r = e.getBoundingClientRect();
  for (const side of ['top', 'bottom']) {
    const h = document.createElement('div');
    h.className = 'rf-h'; h.dataset.h = side; h.dataset.k = k;
    h.setAttribute('aria-label', side === 'top' ? 'Drag to extend upward' : 'Drag to extend downward');
    l.appendChild(h);
    h.style.left = (r.left - w.left + r.width / 2) + 'px';
    h.style.top = (side === 'top' ? r.top - w.top + 4 : r.bottom - w.top - h.offsetHeight - 4) + 'px';
  }
  const bar = root.querySelector('.rf-bar'), lo = l.querySelector('.rf-h[data-h=bottom]');
  if (bar && lo) {
    const over = lo.getBoundingClientRect().bottom + 16 - bar.getBoundingClientRect().top;
    if (over > 0 && bar.getBoundingClientRect().bottom >= innerHeight - 2) scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

/* ---------- gestures ---------- */
function updCombine(y) {
  const r = rowAt(y);
  const [r0, r1] = M.expand(S, Math.min(P.span[0], r), Math.max(P.span[1], r));
  P.r = [r0, r1];
  const k = r1 - r0 + 1;
  showOv(r0, r1, null, `Combine ${k} ${k > 1 ? 'rows' : 'row'}`);
}
function endCombine() {
  const g = P; P = null; clearOv();
  if (g && g.r) combineRange(g.r[0], g.r[1], g.col);
}
function updGrip(y) {
  const rs = trs(), n = rs.length, from = S.ings.findIndex(g => 'i:' + g.id === P.k);
  let i = n;
  for (let j = 0; j < n; j++) { const b = rs[j].getBoundingClientRect(); if (y < b.top + b.height / 2) { i = j; break; } }
  const to = i > from ? i - 1 : i;
  P.to = to; P.from = from;
  P.cand = to === from ? null : M.move(S, P.k.slice(2), to);
  const l = layer(), w = wrapTop();
  let ln = l.querySelector('.rf-ins');
  if (!ln) { ln = document.createElement('div'); ln.className = 'rf-ins'; l.appendChild(ln); }
  const yy = i < n ? rs[i].getBoundingClientRect().top : rs[n - 1].getBoundingClientRect().bottom;
  ln.style.top = (yy - w.top) + 'px';
  ln.classList.toggle('bad', to !== from && !P.cand);
}
function updRes(y) {
  const c = cellOf(P.k), r = rowAt(y), id = P.k.slice(2);
  const r0 = P.side === 'top' ? Math.min(r, c.r1) : c.r0, r1 = P.side === 'bottom' ? Math.max(r, c.r0) : c.r1;
  const same = r0 === c.r0 && r1 === c.r1;
  const cand = same ? null : M.resize(S, id, r0, r1);
  const R = cand ? M.rangeOf(cand, id) : [r0, r1];
  P.cand = cand && (R[0] !== c.r0 || R[1] !== c.r1) ? cand : null;
  const hit = same ? [] : M.conflicts(S, id, r0, r1), name = st => '“' + (chipsOf(st.t).t || 'Step') + '”';
  const snapped = !same && !P.cand;
  P.bad = snapped;
  const e = td(P.k).getBoundingClientRect(), w = wrapTop(), k = R[1] - R[0] + 1;
  let label = `${k} ${k > 1 ? 'rows' : 'row'}`;
  if (snapped) label = hit.length ? `Would split ${name(hit[0])}` : 'Not possible';
  else if (hit.length) label += `, pulls in ${name(hit[0])}${hit.length > 1 ? ' +' + (hit.length - 1) : ''}`;
  showOv(snapped ? r0 : R[0], snapped ? r1 : R[1], [e.left - w.left, e.width], label, P.bad);
}

root.addEventListener('pointerdown', e => {
  if (!editing) return;
  const h = e.target.closest('.rf-h');
  if (h) {
    e.preventDefault();
    if (ed) { finishEdit(); render(); }
    P = { res: true, k: h.dataset.k, side: h.dataset.h, id: e.pointerId };
    root.setPointerCapture(e.pointerId); updRes(e.clientY); return;
  }
  const gr = e.target.closest('.rf-grip');
  if (gr) {
    e.preventDefault();
    const k = gr.closest('td').dataset.k;
    if (ed) { finishEdit(); render(); }
    P = { grip: true, k, id: e.pointerId };
    root.setPointerCapture(e.pointerId); updGrip(e.clientY); return;
  }
  if (e.target.closest('.rf-ghost')) {
    e.preventDefault();
    if (ed) { finishEdit(); render(); }
    const r = rowAt(e.clientY);
    P = { drag: true, span: [r, r], col: L.maxCol + 1, id: e.pointerId };
    root.setPointerCapture(e.pointerId); updCombine(e.clientY); return;
  }
  if (e.pointerType === 'touch' || e.button !== 0) return;
  const cell = e.target.closest('td.rf-c');
  if (!cell || cell.dataset.k === ed) return;
  const c = cellOf(cell.dataset.k);
  P = { k: c.k, x: e.clientX, y: e.clientY, id: e.pointerId, drag: false, mods: e.shiftKey || e.metaKey || e.ctrlKey, col: c.c0 + 1, span: [c.r0, c.r1] };
});
root.addEventListener('pointermove', e => {
  if (!P || (P.id !== undefined && P.id !== e.pointerId)) return;
  if (P.res) return updRes(e.clientY);
  if (P.grip) return updGrip(e.clientY);
  if (!P.drag && P.x !== undefined && Math.hypot(e.clientX - P.x, e.clientY - P.y) > 6) {
    P.drag = true; root.setPointerCapture(e.pointerId);
    if (ed) { finishEdit(); render(); }
  }
  if (P.drag) updCombine(e.clientY);
});
root.addEventListener('pointerup', e => {
  if (!P || P.id !== e.pointerId) return;
  if (P.res) {
    const g = P; P = null; clearOv();
    if (g.cand) { push(JSON.stringify(S)); S = g.cand; sel = new Set([g.k]); changed(); } else placeHandles();
    return;
  }
  if (P.grip) {
    const g = P; P = null; clearOv();
    if (g.cand) { push(JSON.stringify(S)); S = g.cand; sel = new Set([g.k]); born = g.k; changed(); }
    return;
  }
  if (P.drag) return endCombine();
  const g = P; P = null;
  if (g.mods) {
    if (ed) finishEdit();
    sel.has(g.k) ? sel.delete(g.k) : sel.add(g.k);
    render();
  } else startEdit(g.k);
});
root.addEventListener('pointercancel', () => { if (P) { P = null; clearOv(); } });

root.addEventListener('touchstart', e => {
  if (!editing || e.touches.length > 1) return;
  if (e.target.closest('.rf-grip,.rf-h,.rf-ghost')) return;
  const cell = e.target.closest('td.rf-c');
  if (!cell || cell.dataset.k === ed) return;
  const p = e.touches[0], k = cell.dataset.k;
  T = { k, x: p.clientX, y: p.clientY, moved: false, drag: false };
  T.timer = setTimeout(() => {
    if (!T || T.moved) return;
    T.drag = true;
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (_) {}
    if (ed) { finishEdit(); render(); }
    const c = cellOf(k);
    P = { drag: true, span: [c.r0, c.r1], col: c.c0 + 1 };
    updCombine(T.y);
  }, 380);
}, { passive: true });
root.addEventListener('touchmove', e => {
  if (!T) return;
  const p = e.touches[0];
  if (T.drag) { e.preventDefault(); T.y = p.clientY; updCombine(p.clientY); return; }
  if (Math.hypot(p.clientX - T.x, p.clientY - T.y) > 8) { T.moved = true; clearTimeout(T.timer); }
}, { passive: false });
root.addEventListener('touchend', e => {
  if (!T) return;
  clearTimeout(T.timer);
  const g = T; T = null;
  if (g.drag) { e.preventDefault(); endCombine(); return; }
  if (g.moved) return;
  e.preventDefault();
  if (sel.size === 1 && sel.has(g.k)) return startEdit(g.k);
  if (ed) finishEdit();
  sel.has(g.k) ? sel.delete(g.k) : sel.add(g.k);
  render();
});
root.addEventListener('touchcancel', () => { if (T) clearTimeout(T.timer); T = null; if (P && P.drag) { P = null; clearOv(); } });

root.addEventListener('mousedown', e => { if (e.target.closest('.rf-bar button,.rf-icon,.rf-add,.rf-h')) e.preventDefault(); });
root.addEventListener('click', e => {
  const a = e.target.closest('a.internal-link');
  if (a) { e.preventDefault(); if (!editing) flash('Opens note: ' + a.dataset.href); return; }
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) act(b.dataset.act);
});
root.addEventListener('dblclick', e => {
  const cell = e.target.closest('td.rf-c');
  if (!editing && cell) { editing = true; startEdit(cell.dataset.k); }
});

root.addEventListener('input', e => {
  if (e.target.hasAttribute('data-title')) { S.title = e.target.textContent.trim(); dirty(); return; }
  if (ed && e.target.classList.contains('rf-txt')) { obj(ed).t = e.target.textContent; dirty(); }
});
root.addEventListener('focusin', e => { if (e.target.hasAttribute('data-title')) titleBefore = JSON.stringify(S); });
root.addEventListener('focusout', e => {
  if (rendering) return;
  if (e.target.hasAttribute && e.target.hasAttribute('data-title')) {
    if (titleBefore && JSON.parse(titleBefore).title !== S.title) push(titleBefore);
    titleBefore = null; updBar(); return;
  }
  if (ed && e.target.classList.contains('rf-txt')) {
    const k = ed;
    setTimeout(() => { if (ed === k && !root.contains(document.activeElement?.closest('.rf-ed'))) { finishEdit(); render(); } }, 0);
  }
});

root.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey, key = e.key;
  if (mod && key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (mod && key.toLowerCase() === 'y') { e.preventDefault(); return redo(); }
  if (e.target.hasAttribute('data-title')) {
    if (key === 'Enter' || key === 'Escape') { e.preventDefault(); e.target.blur(); }
    return;
  }
  if (ed) {
    if (key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      const k = ed; finishEdit();
      if (k[0] === 'i') {
        const i = S.ings.findIndex(g => 'i:' + g.id === k), before = JSON.stringify(S);
        const id = M.addIng(S, i); push(before); born = 'i:' + id; dirty(); startEdit('i:' + id);
      } else { render(); td(k)?.focus(); }
      return;
    }
    if (key === 'Escape') { e.preventDefault(); const k = ed; finishEdit(); render(); td(k)?.focus(); return; }
    if (key === 'Tab') {
      e.preventDefault();
      const k = ed; finishEdit(); render();
      const o = order(), i = o.indexOf(k);
      return startEdit(o[(i + (e.shiftKey ? -1 : 1) + o.length) % o.length]);
    }
    if (key === 'Backspace' && ed[0] === 'i' && !e.target.textContent) {
      e.preventDefault();
      const k = ed, i = S.ings.findIndex(g => 'i:' + g.id === k);
      ed = null; push(edBefore); M.del(S, [k]); dirty();
      const p = S.ings[Math.max(0, i - 1)];
      if (p) { caretAt = null; startEdit('i:' + p.id); } else { sel.clear(); render(); }
    }
    return;
  }
  if (!editing) return;
  if (key === 'Escape') { e.preventDefault(); if (sel.size) { sel.clear(); render(); } else toggleMode(); return; }
  if ((key === 'Delete' || key === 'Backspace') && sel.size) { e.preventDefault(); return act('del'); }
  if (key === 'Enter' && sel.size === 1) { e.preventDefault(); return startEdit([...sel][0]); }
  if (/^Arrow/.test(key) && sel.size === 1) {
    e.preventDefault();
    const c = cellOf([...sel][0]); let t = null;
    if (key === 'ArrowUp' && c.r0 > 0) t = G[c.r0 - 1][c.c0];
    if (key === 'ArrowDown' && c.r1 < L.n - 1) t = G[c.r1 + 1][c.c0];
    if (key === 'ArrowLeft' && c.c0 > 0) t = G[c.r0][c.c0 - 1];
    if (key === 'ArrowRight' && c.c1 < L.maxCol) t = G[c.r0][c.c1 + 1];
    if (t) { sel = new Set([t.k]); render(); td(t.k)?.focus(); }
  }
});

/* hover tracing: mouse hover, or tap in reading mode */
function hl(k) {
  if (k === hlK) return;
  hlK = k;
  root.querySelectorAll('.rf-hl').forEach(x => x.classList.remove('rf-hl'));
  if (!k) return;
  const c = cellOf(k); if (!c) return;
  const set = new Set([k]);
  if (c.kind === 's') { for (const x of L.cells) if (x.r0 >= c.r0 && x.r1 <= c.r1 && x.c0 < c.c0) set.add(x.k); }
  else { let p = c.parent; while (p) { set.add(p); p = cellOf(p).parent; } }
  set.forEach(x => td(x)?.classList.add('rf-hl'));
}
root.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse' || P) return;
  const c = e.target.closest('td.rf-c'); hl(c ? c.dataset.k : null);
});
root.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hl(null); });
root.addEventListener('pointerup', e => {
  if (editing || e.pointerType === 'mouse' || e.target.closest('a,button')) return;
  const c = e.target.closest('td.rf-c'); hl(c && hlK !== c.dataset.k ? c.dataset.k : null);
});

new ResizeObserver(() => { if (editing) placeHandles(); }).observe(root);

window.RF = {
  load(s) { S = s; hist = []; fut = []; sel.clear(); ed = null; editing = !s.ings.length ? false : editing; pending = false; render(); save(); },
  sample: () => M.sample(),
  state: () => S
};
render(); save();
}
