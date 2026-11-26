// Read-only table DOM. No Obsidian imports: icons come in through `icon`, and the
// createEl helpers Obsidian adds to HTMLElement are shimmed in tests.

import type { ParseError } from './grid';
import { appendInline, chipsOf, isTemp, QTY } from './inline';
import type { Cell, Layout } from './model';

export type IconFn = (el: HTMLElement, name: string) => void;

export interface TableOpts {
	editing: boolean;
	selected: ReadonlySet<string>;
	/** The cell being typed in. It shows raw text. */
	typing: string | null;
	/** A cell that just appeared, for the scale-in. */
	born: string | null;
	icon: IconFn;
}

/** Cell keys in reading order (top to bottom, then left to right), for Tab. */
export function readingOrder(L: Layout): string[] {
	return [...L.cells].sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0).map(c => c.k);
}

/**
 * What hovering a cell highlights. A step: itself and every cell feeding it.
 * An ingredient: itself and its path of steps to the final one.
 */
export function related(L: Layout, k: string): Set<string> {
	const byKey = new Map(L.cells.map(c => [c.k, c]));
	const c = byKey.get(k);
	const out = new Set<string>();
	if (!c) return out;
	out.add(k);
	if (c.kind === 's') {
		for (const x of L.cells) if (x.r0 >= c.r0 && x.r1 <= c.r1 && x.c0 < c.c0) out.add(x.k);
	} else {
		for (let p = c.parent; p; p = byKey.get(p)?.parent ?? null) out.add(p);
	}
	return out;
}

function fillCell(td: HTMLElement, c: Cell, o: TableOpts): void {
	if (o.editing && c.kind === 'i') {
		const grip = td.createSpan({ cls: 'rf-grip', attr: { 'aria-label': 'Reorder' } });
		o.icon(grip, 'grip-vertical');
	}
	if (o.typing === c.k) {
		td.createSpan({ cls: 'rf-txt', text: c.t });
		return;
	}
	if (c.kind === 'i') {
		const txt = td.createSpan({ cls: 'rf-txt' });
		const m = QTY.exec(c.t);
		if (m) {
			txt.createSpan({ cls: 'rf-q', text: m[1] ?? '' });
			appendInline(txt, m[2] ?? '');
		} else if (c.t) appendInline(txt, c.t);
		else txt.createSpan({ cls: 'rf-ph', text: 'Ingredient' });
		return;
	}
	const { t, chips } = chipsOf(c.t);
	const txt = td.createSpan({ cls: 'rf-txt' });
	if (t) appendInline(txt, t);
	else txt.createSpan({ cls: 'rf-ph', text: 'Step' });
	if (!chips.length) return;
	const box = td.createSpan({ cls: 'rf-chips' });
	for (const chip of chips) {
		const temp = isTemp(chip);
		const el = box.createSpan({ cls: temp ? 'rf-chip rf-temp' : 'rf-chip' });
		o.icon(el, temp ? 'thermometer' : 'clock');
		el.appendText(chip);
	}
}

/** The table, inside its horizontal scroller. Returns the scroller. */
export function renderTable(parent: HTMLElement, L: Layout, G: (Cell | null)[][], o: TableOpts): HTMLElement {
	const scroll = parent.createDiv({ cls: 'rf-scroll' });
	const wrap = scroll.createDiv({ cls: 'rf-wrap' });
	const body = wrap.createEl('table', { cls: 'rf-t' }).createEl('tbody');
	wrap.createDiv({ cls: 'rf-layer' });
	if (!L.n) {
		const td = body.createEl('tr').createEl('td', { cls: 'rf-empty rf-l0 rf-top0', attr: { 'data-act': 'first' } });
		const span = td.createSpan();
		o.icon(span, 'plus');
		span.appendText('Add an ingredient');
		return scroll;
	}
	for (let r = 0; r < L.n; r++) {
		const tr = body.createEl('tr', { attr: { 'data-r': r } });
		const row = G[r] ?? [];
		for (let k = 0; k <= L.maxCol; k++) {
			const c = row[k];
			if (!c || c.r0 !== r || c.c0 !== k) continue;
			const cls = ['rf-c', c.kind === 'i' ? 'rf-i' : 'rf-s'];
			if (c.final) cls.push('rf-final');
			if (r === 0) cls.push('rf-top0');
			if (k === 0) cls.push('rf-l0');
			if (o.selected.has(c.k) && o.typing !== c.k) cls.push('rf-sel');
			if (o.typing === c.k) cls.push('rf-ed');
			if (o.born === c.k) cls.push('rf-born');
			const td = tr.createEl('td', { cls, attr: { 'data-k': c.k } });
			const rs = c.r1 - c.r0 + 1;
			const cs = c.c1 - c.c0 + 1;
			if (rs > 1) td.rowSpan = rs;
			if (cs > 1) td.colSpan = cs;
			if (o.editing) td.tabIndex = 0;
			fillCell(td, c, o);
		}
		// The lane: drag down it to combine rows into a new final step.
		if (o.editing && r === 0) {
			const lane = tr.createEl('td', { cls: 'rf-ghost rf-top0', attr: { 'aria-label': 'Drag down to combine rows' } });
			lane.rowSpan = L.n;
			const span = lane.createSpan();
			o.icon(span, 'move-vertical');
			span.createEl('em', { text: 'Drag to combine' });
		}
	}
	if (o.editing) {
		const td = body.createEl('tr', { cls: 'rf-addrow' }).createEl('td', { cls: 'rf-l0' });
		td.colSpan = L.maxCol + 2;
		const add = td.createEl('button', { cls: 'rf-add', attr: { 'data-act': 'add' } });
		o.icon(add, 'plus');
		add.appendText('Add ingredient');
	}
	return scroll;
}

export interface HeadOpts {
	title: string;
	serves: string;
	editing: boolean;
	readOnly: boolean;
	icon: IconFn;
}

/** The block header. Returns the status element. */
export function renderHead(parent: HTMLElement, o: HeadOpts): HTMLElement {
	const head = parent.createDiv({ cls: 'rf-head' });
	const title = head.createDiv({ cls: 'rf-title', text: o.title || (o.editing ? '' : 'Untitled recipe') });
	if (o.editing) {
		title.contentEditable = 'true';
		title.spellcheck = false;
		title.setAttribute('data-title', '');
		title.setAttribute('aria-label', 'Recipe title');
	}
	head.createSpan({ cls: 'rf-meta', text: o.serves ? 'Serves ' + o.serves : '' });
	const status = head.createSpan({ cls: 'rf-status' });
	// Shown by CSS in embeds and canvas, and when the block can't be located.
	head.createSpan({ cls: 'rf-hint', text: 'Open note to edit' });
	if (!o.readOnly) {
		const btn = head.createEl('button', {
			cls: 'rf-icon',
			attr: { 'data-act': 'toggle', 'aria-label': o.editing ? 'Done editing' : 'Edit recipe' },
		});
		o.icon(btn, o.editing ? 'check' : 'pencil');
	}
	return status;
}

/** A block that doesn't parse: the message, the line number and the raw line. Never blank. */
export function renderError(parent: HTMLElement, e: ParseError, noteLine: number | null): void {
	const box = parent.createDiv({ cls: 'rf-err' });
	const where = noteLine === null ? `Line ${e.line} of the recipe` : `Line ${noteLine}`;
	box.createDiv({ cls: 'rf-err-msg', text: `${where}: ${e.msg}` });
	box.createEl('code', { cls: 'rf-err-src', text: e.text });
}
