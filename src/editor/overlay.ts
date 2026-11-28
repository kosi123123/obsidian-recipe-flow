// Drag feedback drawn in the table's overlay layer: the range overlay with its pill,
// the insertion line for reordering, and the resize handles. No Obsidian imports.
// Positions go through setCssStyles; everything else is CSS classes.

export function rows(root: HTMLElement): HTMLElement[] {
	return [...root.querySelectorAll<HTMLElement>('tr[data-r]')];
}

/** The row under a viewport y, clamped to the first and last row. */
export function rowAt(root: HTMLElement, y: number): number {
	const rs = rows(root);
	for (let i = 0; i < rs.length; i++) if (y < (rs[i]?.getBoundingClientRect().bottom ?? 0)) return i;
	return rs.length - 1;
}

function layer(root: HTMLElement): { layer: HTMLElement; box: DOMRect } | null {
	const l = root.querySelector<HTMLElement>('.rf-layer');
	const wrap = root.querySelector<HTMLElement>('.rf-wrap');
	return l && wrap ? { layer: l, box: wrap.getBoundingClientRect() } : null;
}

export function clearOverlay(root: HTMLElement): void {
	root.querySelectorAll('.rf-layer .rf-ov, .rf-layer .rf-ins').forEach(x => x.remove());
	root.querySelectorAll('.rf-pend').forEach(x => x.removeClass('rf-pend'));
}

/**
 * Outline rows r0..r1 with a label. `x` limits it to one column ([left, width] in
 * wrapper coordinates). `pending` lists the cells to tint inside the range.
 */
export function showOverlay(root: HTMLElement, r0: number, r1: number, x: [number, number] | null, label: string, bad: boolean, pending: HTMLElement[]): void {
	const L = layer(root);
	const rs = rows(root);
	const a = rs[r0]?.getBoundingClientRect();
	const b = rs[r1]?.getBoundingClientRect();
	if (!L || !a || !b) return;
	let o = L.layer.querySelector<HTMLElement>('.rf-ov');
	if (!o) {
		o = L.layer.createDiv({ cls: 'rf-ov' });
		o.createSpan({ cls: 'rf-ovl' });
	}
	o.setCssStyles({
		top: `${a.top - L.box.top + 1}px`,
		height: `${b.bottom - a.top - 2}px`,
		left: `${x ? x[0] : 2}px`,
		width: `${x ? x[1] : L.box.width - 4}px`,
	});
	o.toggleClass('bad', bad);
	const pill = o.firstElementChild;
	if (pill) pill.textContent = label;
	root.querySelectorAll('.rf-pend').forEach(e => e.removeClass('rf-pend'));
	if (!bad) for (const e of pending) e.addClass('rf-pend');
}

/** The insertion line for reordering, above row `i` (or below the last row). */
export function showInsertion(root: HTMLElement, i: number, bad: boolean): void {
	const L = layer(root);
	const rs = rows(root);
	if (!L || !rs.length) return;
	const y = i < rs.length ? rs[i]?.getBoundingClientRect().top : rs[rs.length - 1]?.getBoundingClientRect().bottom;
	let ln = L.layer.querySelector<HTMLElement>('.rf-ins');
	if (!ln) ln = L.layer.createDiv({ cls: 'rf-ins' });
	ln.setCssStyles({ top: `${(y ?? 0) - L.box.top}px` });
	ln.toggleClass('bad', bad);
}

/** Top and bottom resize handles inside a step's edges. Returns the bottom handle. */
export function placeHandles(root: HTMLElement, td: HTMLElement | null, key: string): HTMLElement | null {
	const L = layer(root);
	if (!L) return null;
	L.layer.querySelectorAll('.rf-h').forEach(x => x.remove());
	if (!td) return null;
	const r = td.getBoundingClientRect();
	let bottom: HTMLElement | null = null;
	for (const side of ['top', 'bottom'] as const) {
		const h = L.layer.createDiv({
			cls: 'rf-h',
			attr: { 'data-h': side, 'data-k': key, 'aria-label': side === 'top' ? 'Drag to extend upward' : 'Drag to extend downward' },
		});
		const y = side === 'top' ? r.top - L.box.top + 4 : r.bottom - L.box.top - h.offsetHeight - 4;
		h.setCssStyles({ left: `${r.left - L.box.left + r.width / 2}px`, top: `${y}px` });
		if (side === 'bottom') bottom = h;
	}
	return bottom;
}
