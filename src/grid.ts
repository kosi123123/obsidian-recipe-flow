// Text ⇄ Recipe. The text grid mirrors the rendered table:
// `^` merges with the cell above, `<` with the cell to the left.
// No Obsidian imports, so Vitest runs it directly.

import { compact, grid, invalidStep, layout, uid, type Recipe, type Step } from './model';

export interface ParseError {
	/** 1-based line inside the block body. */
	line: number;
	msg: string;
	/** The raw text of that line. */
	text: string;
}

export type ParseResult = { ok: true; recipe: Recipe } | { ok: false; error: ParseError };

const HEAD = /^(title|serves):[ \t]*(.*)$/;
const EMPTY = '…';

type Tok = { kind: 't'; t: string } | { kind: '^' } | { kind: '<' };

/**
 * Split on `|` that isn't escaped and isn't inside a `[[link|alias]]`.
 * Escapes stay in place for `token`.
 */
function split(line: string): string[] {
	const out: string[] = [];
	let cur = '';
	let link = false;
	for (let i = 0; i < line.length; i++) {
		const ch = line.charAt(i);
		const two = line.slice(i, i + 2);
		if (two === '[[' && !link) {
			link = line.indexOf(']]', i + 2) > 0;
			cur += two;
			i++;
		} else if (two === ']]' && link) {
			link = false;
			cur += two;
			i++;
		} else if (ch === '\\' && line.charAt(i + 1) === '|') {
			cur += '\\|';
			i++;
		} else if (ch === '|' && !link) {
			out.push(cur.trim());
			cur = '';
		} else cur += ch;
	}
	out.push(cur.trim());
	return out;
}

function token(raw: string): Tok {
	if (raw === '^') return { kind: '^' };
	if (raw === '<') return { kind: '<' };
	let t = raw === EMPTY ? '' : raw;
	if (t === '\\^' || t === '\\<') t = t.slice(1);
	return { kind: 't', t: t.replace(/\\\|/g, '|') };
}

class Fail extends Error {
	constructor(
		readonly row: number,
		msg: string,
	) {
		super(msg);
	}
}

const quote = (t: string): string => '“' + (t.length > 40 ? t.slice(0, 39) + '…' : t) + '”';

export function parse(src: string): ParseResult {
	const lines = src.split(/\r?\n/);
	const rec: Recipe = { title: '', serves: '', ings: [], steps: [] };
	const rowLine: number[] = [];
	const raw: string[][] = [];
	let inHead = true;
	lines.forEach((line, i) => {
		const trimmed = line.trim();
		if (!trimmed) return;
		const h = inHead ? HEAD.exec(trimmed) : null;
		if (h) {
			if (h[1] === 'title') rec.title = (h[2] ?? '').trim();
			else rec.serves = (h[2] ?? '').trim();
			return;
		}
		inHead = false;
		rowLine.push(i);
		raw.push(split(trimmed));
	});
	try {
		build(rec, raw);
		return { ok: true, recipe: rec };
	} catch (e) {
		if (!(e instanceof Fail)) throw e;
		const li = rowLine[e.row] ?? 0;
		return { ok: false, error: { line: li + 1, msg: e.message, text: lines[li] ?? '' } };
	}
}

interface Anchor {
	r: number;
	k: number;
	t: string;
	id: string;
}

function build(rec: Recipe, raw: string[][]): void {
	const width = raw.reduce((w, r) => Math.max(w, r.length), 0);
	const n = raw.length;
	// A short row gets `<` for its missing trailing cells.
	const T: Tok[][] = raw.map(r => Array.from({ length: width }, (_, k) => token(r[k] ?? '<')));
	const at: Anchor[][] = [];
	const anchors: Anchor[] = [];

	for (let r = 0; r < n; r++) {
		const row: Anchor[] = [];
		at.push(row);
		for (let k = 0; k < width; k++) {
			const tk = T[r]?.[k] ?? { kind: '<' };
			if (tk.kind === 't') {
				const a = { r, k, t: tk.t, id: uid(k === 0 ? 'i' : 's') };
				anchors.push(a);
				row.push(a);
				continue;
			}
			if (k === 0) throw new Fail(r, `The first column needs an ingredient on every row, found “${tk.kind}”`);
			if (tk.kind === '<') {
				const left = row[k - 1];
				if (!left) throw new Fail(r, 'Nothing to the left to merge with');
				row.push(left);
			} else {
				const up = at[r - 1]?.[k];
				if (!up) throw new Fail(r, 'Nothing above “^” to merge with');
				row.push(up);
			}
		}
	}

	// Every merged region must be a rectangle.
	const box = new Map<Anchor, { r1: number; c1: number; count: number }>();
	for (let r = 0; r < n; r++) {
		for (let k = 0; k < width; k++) {
			const a = at[r]?.[k];
			if (!a) continue;
			const b = box.get(a) ?? { r1: a.r, c1: a.k, count: 0 };
			b.r1 = Math.max(b.r1, r);
			b.c1 = Math.max(b.c1, k);
			b.count++;
			box.set(a, b);
		}
	}
	for (const a of anchors) {
		const b = box.get(a);
		if (!b || b.count === (b.r1 - a.r + 1) * (b.c1 - a.k + 1)) continue;
		for (let r = a.r; r <= b.r1; r++) {
			for (let k = a.k; k <= b.c1; k++) {
				if (at[r]?.[k] !== a) throw new Fail(r, `The cells of ${quote(a.t || EMPTY)} don't form a rectangle`);
			}
		}
	}

	const stepOf = new Map<Step, Anchor>();
	for (const a of anchors) {
		if (a.k === 0) rec.ings.push({ id: a.id, t: a.t });
	}
	for (const a of anchors) {
		if (a.k === 0) continue;
		const b = box.get(a);
		const set = rec.ings.slice(a.r, (b?.r1 ?? a.r) + 1).map(g => g.id);
		const st: Step = { id: a.id, t: a.t, col: a.k, set };
		rec.steps.push(st);
		stepOf.set(st, a);
	}

	const bad = invalidStep(rec);
	if (bad) throw new Fail(stepOf.get(bad)?.r ?? 0, `${quote(bad.t || EMPTY)} overlaps another step without containing it`);

	// The layout the model derives must match the grid as written. Columns that hold
	// no step's first cell carry only `<` and disappear when columns are compacted.
	const kept = [0, ...[...new Set(rec.steps.map(st => st.col))].sort((x, y) => x - y)];
	compact(rec);
	const G = grid(layout(rec));
	for (let r = 0; r < n; r++) {
		for (let j = 0; j < kept.length; j++) {
			const a = at[r]?.[kept[j] ?? 0];
			const c = G[r]?.[j];
			if (!a || !c || c.k.slice(2) !== a.id) {
				throw new Fail(r, `${quote(a?.t || EMPTY)} doesn't line up with the steps around it`);
			}
		}
	}
}

/** Escape `|` outside `[[links]]`, where the splitter already leaves it alone. */
function escapePipes(t: string): string {
	return t.replace(/\[\[[^\]]*\]\]|\|/g, m => (m === '|' ? '\\|' : m));
}

function escape(t: string): string {
	let v = escapePipes(t.replace(/\s+/g, ' ').trim());
	if (!v) return EMPTY;
	if (v === '^' || v === '<') v = '\\' + v;
	return v;
}

/** The block body for a recipe: header lines, then the grid with its pipes lined up. */
export function serialize(s: Recipe): string {
	const G = grid(layout(s));
	const rows = G.map((row, r) =>
		row.map((c, k) => {
			if (!c) return '';
			if (c.r0 === r && c.c0 === k) return escape(c.t);
			return c.r0 === r ? '<' : '^';
		}),
	);
	const w: number[] = [];
	for (const row of rows) row.forEach((v, k) => (w[k] = Math.max(w[k] ?? 0, [...v].length)));
	const lines = rows.map(row =>
		row
			.map((v, k) => (k === row.length - 1 ? v : v + ' '.repeat(Math.max(0, (w[k] ?? 0) - [...v].length))))
			.join(' | ')
			.trimEnd(),
	);
	const head = [('title: ' + s.title.trim()).trimEnd()];
	if (s.serves.trim()) head.push('serves: ' + s.serves.trim());
	return [...head, ...lines].join('\n');
}
