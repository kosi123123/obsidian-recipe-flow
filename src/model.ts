// The recipe tree and every operation on it. A typed port of docs/prototype/model.js.
// No Obsidian imports, so Vitest runs it directly.

export interface Ingredient {
	id: string;
	t: string;
}

export interface Step {
	id: string;
	t: string;
	col: number;
	/** Ingredient ids. */
	set: string[];
}

export interface Recipe {
	title: string;
	serves: string;
	ings: Ingredient[];
	steps: Step[];
}

/** A rendered cell. `k` is `i:<id>` for an ingredient, `s:<id>` for a step. */
export interface Cell {
	k: string;
	kind: 'i' | 's';
	t: string;
	r0: number;
	r1: number;
	c0: number;
	c1: number;
	parent: string | null;
	final: boolean;
}

export interface Layout {
	n: number;
	maxCol: number;
	cells: Cell[];
}

export type Grid = Cell[][];

let counter = 0;
export const uid = (p: string): string => p + (++counter).toString(36);

export function clone(s: Recipe): Recipe {
	return {
		title: s.title,
		serves: s.serves,
		ings: s.ings.map(g => ({ id: g.id, t: g.t })),
		steps: s.steps.map(st => ({ id: st.id, t: st.t, col: st.col, set: [...st.set] })),
	};
}

export function empty(title = ''): Recipe {
	return { title, serves: '', ings: [], steps: [] };
}

function idx(s: Recipe): Map<string, number> {
	const m = new Map<string, number>();
	s.ings.forEach((g, i) => m.set(g.id, i));
	return m;
}

function rng(st: Step, ix: Map<string, number>): [number, number] {
	let a = Infinity;
	let b = -1;
	for (const id of st.set) {
		const i = ix.get(id);
		if (i === undefined) return [NaN, NaN];
		if (i < a) a = i;
		if (i > b) b = i;
	}
	return [a, b];
}

/** The first step that breaks the tree rule, or null when the recipe is valid. */
export function invalidStep(s: Recipe): Step | null {
	const ix = idx(s);
	const R = s.steps.map(st => rng(st, ix));
	for (let i = 0; i < s.steps.length; i++) {
		const st = s.steps[i];
		const r = R[i];
		if (!st || !r) continue;
		const [a, b] = r;
		const n = st.set.length;
		if (!n || Number.isNaN(a) || b - a + 1 !== n || new Set(st.set).size !== n) return st;
	}
	for (let i = 0; i < s.steps.length; i++) {
		for (let j = i + 1; j < s.steps.length; j++) {
			const si = s.steps[i];
			const sj = s.steps[j];
			const ri = R[i];
			const rj = R[j];
			if (!si || !sj || !ri || !rj) continue;
			const [a, b] = ri;
			const [c, d] = rj;
			if (b < c || d < a) continue;
			const iIn = a >= c && b <= d;
			const jIn = c >= a && d <= b;
			if (!iIn && !jIn) return sj;
			if (si.col === sj.col) return sj;
			if (iIn && jIn) continue;
			if (iIn && si.col > sj.col) return si;
			if (jIn && sj.col > si.col) return sj;
		}
	}
	return null;
}

/** The tree rule: adjacent rows per step; steps disjoint or nested; outer steps sit further right. */
export function valid(s: Recipe): boolean {
	return invalidStep(s) === null;
}

/** Drop empty steps and renumber columns to 1..n, keeping their order. */
export function compact(s: Recipe): void {
	s.steps = s.steps.filter(st => st.set.length);
	const cols = [...new Set(s.steps.map(st => st.col))].sort((a, b) => a - b);
	const map = new Map(cols.map((c, i) => [c, i + 1]));
	for (const st of s.steps) st.col = map.get(st.col) ?? st.col;
}

export function layout(s: Recipe): Layout {
	const ix = idx(s);
	const n = s.ings.length;
	const steps = s.steps.map(st => ({ st, r: rng(st, ix) }));
	const maxCol = steps.reduce((m, x) => Math.max(m, x.st.col), 0);
	const has = (y: { r: [number, number] }, r0: number, r1: number) => y.r[0] <= r0 && y.r[1] >= r1;
	const cells: Cell[] = [];
	for (const x of steps) {
		let p: (typeof steps)[number] | null = null;
		for (const y of steps) {
			if (y !== x && y.st.col > x.st.col && has(y, x.r[0], x.r[1]) && (!p || y.st.col < p.st.col)) p = y;
		}
		cells.push({
			k: 's:' + x.st.id,
			kind: 's',
			t: x.st.t,
			r0: x.r[0],
			r1: x.r[1],
			c0: x.st.col,
			c1: p ? p.st.col - 1 : maxCol,
			parent: p ? 's:' + p.st.id : null,
			final: false,
		});
	}
	s.ings.forEach((g, i) => {
		let p: (typeof steps)[number] | null = null;
		for (const y of steps) if (has(y, i, i) && (!p || y.st.col < p.st.col)) p = y;
		cells.push({ k: 'i:' + g.id, kind: 'i', t: g.t, r0: i, r1: i, c0: 0, c1: p ? p.st.col - 1 : maxCol, parent: p ? 's:' + p.st.id : null, final: false });
	});
	for (const c of cells) c.final = c.kind === 's' && !c.parent && c.c0 === maxCol;
	return { n, maxCol, cells };
}

/** Rows × columns, each slot pointing at the cell that covers it. A valid recipe leaves no slot empty. */
export function grid(L: Layout): (Cell | null)[][] {
	const g: (Cell | null)[][] = Array.from({ length: L.n }, () => Array<Cell | null>(L.maxCol + 1).fill(null));
	for (const c of L.cells) {
		for (let r = c.r0; r <= c.r1; r++) {
			const row = g[r];
			if (!row) continue;
			for (let k = c.c0; k <= c.c1; k++) row[k] = c;
		}
	}
	return g;
}

/** Insert an empty ingredient after row `after` (-1 for the top). It joins every step that holds both neighbours. */
export function addIng(s: Recipe, after: number, t = ''): string {
	const g = { id: uid('i'), t };
	const a = s.ings[after];
	const b = s.ings[after + 1];
	s.ings.splice(after + 1, 0, g);
	if (a && b) for (const st of s.steps) if (st.set.includes(a.id) && st.set.includes(b.id)) st.set.push(g.id);
	return g.id;
}

/** Remove cells by key, drop steps left empty, compact. */
export function del(s: Recipe, keys: string[]): void {
	for (const k of keys) {
		const id = k.slice(2);
		if (k.startsWith('i:')) {
			s.ings = s.ings.filter(g => g.id !== id);
			for (const st of s.steps) st.set = st.set.filter(x => x !== id);
		} else s.steps = s.steps.filter(st => st.id !== id);
	}
	compact(s);
}

/** Grow a row range until no step overlaps it only in part. */
export function expand(s: Recipe, r0: number, r1: number): [number, number] {
	const ix = idx(s);
	let ch = true;
	while (ch) {
		ch = false;
		for (const st of s.steps) {
			const [a, b] = rng(st, ix);
			if (b < r0 || a > r1) continue;
			if (!(a >= r0 && b <= r1) && !(a <= r0 && b >= r1)) {
				r0 = Math.min(r0, a);
				r1 = Math.max(r1, b);
				ch = true;
			}
		}
	}
	return [r0, r1];
}

/**
 * Combine rows r0..r1 into a new step and return its id. Steps inside the range become
 * children. A step with exactly the same range counts as a child when its column is below
 * `dc`, otherwise as a parent. Collisions shift only the ancestor chain to the right.
 */
export function combine(s: Recipe, r0: number, r1: number, dc = 1): string {
	[r0, r1] = expand(s, r0, r1);
	const ix = idx(s);
	let mc = 0;
	const anc: Step[] = [];
	for (const st of s.steps) {
		const [a, b] = rng(st, ix);
		if (b < r0 || a > r1) continue;
		const eq = a === r0 && b === r1;
		const sub = a >= r0 && b <= r1;
		if (sub && (!eq || st.col < dc)) mc = Math.max(mc, st.col);
		else anc.push(st);
	}
	anc.sort((a, b) => a.col - b.col);
	let c = Math.max(mc + 1, dc, 1);
	const first = anc[0];
	if (first && first.col < c) c = first.col;
	let need = c + 1;
	for (const a of anc) {
		if (a.col >= need) break;
		a.col = need;
		need = a.col + 1;
	}
	const st: Step = { id: uid('s'), t: '', col: c, set: s.ings.slice(r0, r1 + 1).map(g => g.id) };
	s.steps.push(st);
	compact(s);
	return st.id;
}

/** A copy with step `id` moved to rows r0..r1, or null when that is impossible. Keeps id and text. */
export function resize(s: Recipe, id: string, r0: number, r1: number): Recipe | null {
	const c = clone(s);
	const i = c.steps.findIndex(x => x.id === id);
	const old = c.steps[i];
	if (!old) return null;
	c.steps.splice(i, 1);
	const nid = combine(c, r0, r1, old.col);
	const st = c.steps.find(x => x.id === nid);
	if (!st) return null;
	st.id = old.id;
	st.t = old.t;
	return valid(c) ? c : null;
}

/** Steps other than `id` that rows r0..r1 would split. */
export function conflicts(s: Recipe, id: string, r0: number, r1: number): Step[] {
	const ix = idx(s);
	const out: Step[] = [];
	for (const st of s.steps) {
		if (st.id === id) continue;
		const [a, b] = rng(st, ix);
		if (b < r0 || a > r1) continue;
		if (!(a >= r0 && b <= r1) && !(a <= r0 && b >= r1)) out.push(st);
	}
	return out;
}

export function rangeOf(s: Recipe, id: string): [number, number] | null {
	const st = s.steps.find(x => x.id === id);
	return st ? rng(st, idx(s)) : null;
}

/** A copy with ingredient `id` moved to row `to`, or null when a step would no longer sit in adjacent rows. */
export function move(s: Recipe, id: string, to: number): Recipe | null {
	const c = clone(s);
	const i = c.ings.findIndex(g => g.id === id);
	const [g] = i < 0 ? [] : c.ings.splice(i, 1);
	if (!g) return null;
	c.ings.splice(to, 0, g);
	return valid(c) ? c : null;
}
