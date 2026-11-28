import { describe, expect, it } from 'vitest';
import { addIng, clone, combine, compact, conflicts, del, grid, layout, move, rangeOf, resize, valid, type Recipe } from '../src/model';
import { rand, randomOp, sample } from './fixtures';

/** valid(), plus a grid with no holes and no overlaps. */
function checkTree(s: Recipe): string | null {
	if (!valid(s)) return 'invalid tree';
	const L = layout(s);
	const seen = Array.from({ length: L.n }, () => Array<number>(L.maxCol + 1).fill(0));
	for (const c of L.cells) {
		if (c.c1 < c.c0) return `cell ${c.k} has no width`;
		for (let r = c.r0; r <= c.r1; r++) {
			for (let k = c.c0; k <= c.c1; k++) {
				const row = seen[r];
				const v = row?.[k];
				if (!row || v === undefined) return `cell ${c.k} outside the grid`;
				row[k] = v + 1;
			}
		}
	}
	for (let r = 0; r < L.n; r++) {
		for (let k = 0; k <= L.maxCol; k++) {
			const v = seen[r]?.[k];
			if (v === 0) return `hole at ${r},${k}`;
			if (v !== 1) return `overlap at ${r},${k}`;
		}
	}
	const cols = [...new Set(s.steps.map(st => st.col))].sort((a, b) => a - b);
	if (cols.some((c, i) => c !== i + 1)) return 'columns not compact';
	const finals = L.cells.filter(c => c.final);
	if (s.steps.length && finals.length === 0) return 'no final step';
	return null;
}

const keyOf = (s: Recipe, name: string) => 's:' + (s.steps.find(st => st.t === name)?.id ?? '');

describe('layout', () => {
	it('fills the sample grid with no holes and marks the final step', () => {
		const s = sample();
		expect(checkTree(s)).toBeNull();
		const L = layout(s);
		expect(L.maxCol).toBe(4);
		const fin = L.cells.filter(c => c.final);
		expect(fin.map(c => c.t)).toEqual(['Fold in off the heat [1 min]']);
		const spaghetti = L.cells.find(c => c.t === '320 g spaghetti');
		expect([spaghetti?.c0, spaghetti?.c1]).toEqual([0, 1]);
		const whisk = L.cells.find(c => c.t === 'Whisk');
		expect([whisk?.c0, whisk?.c1, whisk?.r0, whisk?.r1]).toEqual([1, 3, 4, 7]);
	});

	it('handles an empty recipe and one with no steps', () => {
		expect(layout({ title: '', serves: '', ings: [], steps: [] })).toEqual({ n: 0, maxCol: 0, cells: [] });
		const s: Recipe = { title: '', serves: '', ings: [{ id: 'a', t: 'salt' }], steps: [] };
		expect(grid(layout(s))).toEqual([[expect.objectContaining({ k: 'i:a', c0: 0, c1: 0 })]]);
	});
});

describe('valid', () => {
	const base = (): Recipe => ({
		title: '',
		serves: '',
		ings: ['a', 'b', 'c'].map(id => ({ id, t: id })),
		steps: [],
	});
	it('rejects steps in non-adjacent rows', () => {
		const s = base();
		s.steps.push({ id: 'x', t: '', col: 1, set: ['a', 'c'] });
		expect(valid(s)).toBe(false);
	});
	it('rejects partial overlaps', () => {
		const s = base();
		s.steps.push({ id: 'x', t: '', col: 1, set: ['a', 'b'] }, { id: 'y', t: '', col: 2, set: ['b', 'c'] });
		expect(valid(s)).toBe(false);
	});
	it('rejects an inner step to the right of its parent', () => {
		const s = base();
		s.steps.push({ id: 'x', t: '', col: 2, set: ['a'] }, { id: 'y', t: '', col: 1, set: ['a', 'b'] });
		expect(valid(s)).toBe(false);
	});
	it('allows a chain of equal ranges in different columns', () => {
		const s = base();
		s.steps.push({ id: 'x', t: '', col: 1, set: ['a', 'b'] }, { id: 'y', t: '', col: 2, set: ['a', 'b'] });
		expect(valid(s)).toBe(true);
	});
	it('rejects equal ranges in the same column, and unknown ids', () => {
		const s = base();
		s.steps.push({ id: 'x', t: '', col: 1, set: ['a'] }, { id: 'y', t: '', col: 1, set: ['a'] });
		expect(valid(s)).toBe(false);
		const t = base();
		t.steps.push({ id: 'x', t: '', col: 1, set: ['zz'] });
		expect(valid(t)).toBe(false);
	});
});

describe('combine', () => {
	it('expands the range until no step overlaps it in part', () => {
		const s = sample();
		const id = combine(s, 2, 4, 1);
		expect(rangeOf(s, id)).toEqual([0, 7]);
		expect(checkTree(s)).toBeNull();
	});

	it('puts the new step right of its children and shifts only ancestors', () => {
		const s = sample();
		// Same rows as "Cook al dente" (column 2), dragged from column 3: Cook becomes a child.
		const id = combine(s, 1, 3, 3);
		const st = s.steps.find(x => x.id === id);
		const cook = s.steps.find(x => x.t === 'Cook al dente [9 min]');
		const toss = s.steps.find(x => x.t === 'Toss together');
		expect(st && cook && st.col > cook.col).toBe(true);
		expect(st && toss && toss.col > st.col).toBe(true);
		expect(checkTree(s)).toBeNull();
	});

	it('treats an equal range as child below dragCol and parent above', () => {
		const s = sample();
		const whisk = s.steps.find(x => x.t === 'Whisk');
		const a = clone(s);
		const childId = combine(a, 4, 7, 2);
		expect(a.steps.find(x => x.id === childId)?.col).toBeGreaterThan(a.steps.find(x => x.id === whisk?.id)?.col ?? 99);
		const b = clone(s);
		const parentId = combine(b, 4, 7, 1);
		expect(b.steps.find(x => x.id === parentId)?.col).toBeLessThan(b.steps.find(x => x.id === whisk?.id)?.col ?? -1);
		expect(checkTree(a)).toBeNull();
		expect(checkTree(b)).toBeNull();
	});

	it('the lane (dragCol = maxCol + 1) adds a new final step', () => {
		const s = sample();
		const id = combine(s, 0, 7, 5);
		const L = layout(s);
		expect(L.cells.find(c => c.final)?.k).toBe('s:' + id);
		expect(checkTree(s)).toBeNull();
	});
});

describe('addIng, del, move', () => {
	it('a new row joins every step that holds both neighbours', () => {
		const s = sample();
		const id = addIng(s, 1, 'pinch of salt');
		for (const st of s.steps) {
			const holds = st.set.includes(id);
			const both = st.set.includes(s.ings[1]?.id ?? '') && st.set.includes(s.ings[3]?.id ?? '');
			expect(holds).toBe(both);
		}
		expect(checkTree(s)).toBeNull();
	});

	it('adds at the top and bottom without joining steps', () => {
		const s = sample();
		const top = addIng(s, -1);
		const bottom = addIng(s, s.ings.length - 1);
		expect(s.steps.some(st => st.set.includes(top) || st.set.includes(bottom))).toBe(false);
		expect(checkTree(s)).toBeNull();
	});

	it('deleting drops steps left empty and compacts', () => {
		const s = sample();
		del(s, ['i:' + (s.ings[0]?.id ?? '')]);
		expect(s.steps.some(st => st.t === 'Dice')).toBe(false);
		expect(checkTree(s)).toBeNull();
		del(s, [keyOf(s, 'Toss together')]);
		expect(checkTree(s)).toBeNull();
	});

	it('moves only when steps stay in adjacent rows', () => {
		const s = sample();
		expect(move(s, s.ings[2]?.id ?? '', 1)).not.toBeNull();
		expect(move(s, s.ings[0]?.id ?? '', 5)).toBeNull();
		expect(move(s, s.ings[7]?.id ?? '', 4)).not.toBeNull();
	});

	it('compact keeps column order', () => {
		const s: Recipe = { title: '', serves: '', ings: [{ id: 'a', t: '' }], steps: [
			{ id: 'x', t: '', col: 3, set: ['a'] },
			{ id: 'y', t: '', col: 7, set: ['a'] },
		] };
		compact(s);
		expect(s.steps.map(st => st.col)).toEqual([1, 2]);
	});
});

/** Every step, every target range: land exactly on the target unless another step would be split. */
function resizeAll(s: Recipe): string | null {
	const n = s.ings.length;
	for (const st of s.steps) {
		for (let r0 = 0; r0 < n; r0++) {
			for (let r1 = r0; r1 < n; r1++) {
				const out = resize(s, st.id, r0, r1);
				const split = conflicts(s, st.id, r0, r1).length > 0;
				if (split) continue;
				if (!out) return `resize ${st.t || st.id} to ${r0}..${r1} refused`;
				const got = rangeOf(out, st.id);
				if (!got || got[0] !== r0 || got[1] !== r1) return `resize ${st.t || st.id} to ${r0}..${r1} landed on ${String(got)}`;
				const err = checkTree(out);
				if (err) return `resize ${st.t || st.id} to ${r0}..${r1}: ${err}`;
				if (out.steps.find(x => x.id === st.id)?.t !== st.t) return 'resize lost the step text';
			}
		}
	}
	return null;
}

describe('resize', () => {
	it('lands exactly on every target range in the sample', () => {
		expect(resizeAll(sample())).toBeNull();
	});

	it('names the steps a range would split', () => {
		const s = sample();
		const toss = s.steps.find(x => x.t === 'Toss together');
		const hit = conflicts(s, toss?.id ?? '', 0, 2).map(x => x.t);
		expect(hit).toContain('Cook al dente [9 min]');
	});

	it('lands exactly on every target range in random recipes', () => {
		for (let seed = 1; seed <= 150; seed++) {
			const R = rand(seed);
			let s: Recipe = { title: '', serves: '', ings: [], steps: [] };
			for (let i = 0; i < 25; i++) [s] = randomOp(s, R);
			const err = resizeAll(s);
			if (err) throw new Error(`seed ${seed}: ${err}`);
		}
	});
});

describe('fuzz', () => {
	it('3,000 random sequences keep the tree valid, with no holes and no overlaps', () => {
		for (let seed = 1; seed <= 3000; seed++) {
			const R = rand(seed * 7919);
			let s: Recipe = { title: '', serves: '', ings: [], steps: [] };
			const log: string[] = [];
			const len = 5 + R(30);
			for (let i = 0; i < len; i++) {
				let label: string;
				[s, label] = randomOp(s, R);
				log.push(label);
				const err = checkTree(s);
				if (err) throw new Error(`seed ${seed}: ${err} after\n${log.join('\n')}`);
			}
		}
	});
});
