import { describe, expect, it } from 'vitest';
import { parse, serialize } from '../src/grid';
import { grid, layout, type Recipe } from '../src/model';
import { rand, randomOp, sample, SAMPLE_TEXT } from './fixtures';

function ok(src: string): Recipe {
	const r = parse(src);
	if (!r.ok) throw new Error(`line ${r.error.line}: ${r.error.msg}`);
	return r.recipe;
}

function err(src: string) {
	const r = parse(src);
	if (r.ok) throw new Error('expected a parse error');
	return r.error;
}

/** Layout as plain text keys, so two recipes with different ids compare equal. */
function shape(s: Recipe): string[][] {
	const G = grid(layout(s));
	return G.map(row => row.map(c => (c ? `${c.kind}:${c.t}:${c.r0}:${c.c0}` : 'HOLE')));
}

describe('parse', () => {
	it('round-trips the sample text exactly', () => {
		const s = ok(SAMPLE_TEXT);
		expect(s.title).toBe('Spaghetti carbonara');
		expect(s.serves).toBe('2');
		expect(s.ings).toHaveLength(8);
		expect(s.steps).toHaveLength(7);
		expect(serialize(s)).toBe(SAMPLE_TEXT);
	});

	it('produces the same layout as the hand-built sample', () => {
		expect(shape(ok(SAMPLE_TEXT))).toEqual(shape(sample()));
	});

	it('reads header lines only at the top, and ignores blank lines', () => {
		const s = ok('\ntitle: Soup\n\nserves: 4\n\nwater | Boil\n\ntitle: x | ^\n');
		expect(s.title).toBe('Soup');
		expect(s.serves).toBe('4');
		expect(s.ings.map(g => g.t)).toEqual(['water', 'title: x']);
	});

	it('treats unknown keys as grid rows', () => {
		expect(ok('note: hi | Mix').ings[0]?.t).toBe('note: hi');
	});

	it('handles escapes', () => {
		const s = ok('a \\| b | \\^\nc | \\<');
		expect(s.ings[0]?.t).toBe('a | b');
		expect(s.steps.map(st => st.t)).toEqual(['^', '<']);
		expect(serialize(s)).toBe('title:\na \\| b | \\^\nc      | \\<');
	});

	it('reads … and empty cells as empty text, and writes … back', () => {
		const s = ok('a | …\nb |');
		expect(s.steps.map(st => st.t)).toEqual(['', '']);
		expect(serialize(s)).toBe('title:\na | …\nb | …');
	});

	it('fills short rows with <', () => {
		const s = ok('a | Mix | Serve\nb | ^ | ^\nsalt');
		const salt = layout(s).cells.find(c => c.t === 'salt');
		expect([salt?.c0, salt?.c1]).toEqual([0, 2]);
		expect(serialize(s)).toBe('title:\na    | Mix | Serve\nb    | ^   | ^\nsalt | <   | <');
	});

	it('drops columns that hold only <', () => {
		const s = ok('a | Mix | <\nb | ^ | ^');
		expect(serialize(s)).toBe('title:\na | Mix\nb | ^');
	});

	it('accepts an empty block and a block with only a title', () => {
		expect(ok('')).toEqual({ title: '', serves: '', ings: [], steps: [] });
		expect(ok('title: Toast').ings).toEqual([]);
	});

	it('keeps chips and inline markup in the text', () => {
		const s = ok('2 [[Eggs|eggs]] | **Beat** [2 min] [medium heat]');
		expect(s.ings[0]?.t).toBe('2 [[Eggs|eggs]]');
		expect(s.steps[0]?.t).toBe('**Beat** [2 min] [medium heat]');
		expect(serialize(s)).toBe('title:\n2 [[Eggs|eggs]] | **Beat** [2 min] [medium heat]');
	});

	it('accepts the escaped link pipe that Obsidian tables use', () => {
		expect(ok('2 [[Eggs\\|eggs]] | Beat').ings[0]?.t).toBe('2 [[Eggs|eggs]]');
	});

	it('splits normally when [[ is never closed', () => {
		expect(ok('a [[b | Mix').steps[0]?.t).toBe('Mix');
	});
});

describe('parse errors', () => {
	it('report the line inside the block and its raw text', () => {
		const e = err('title: X\n\na | Mix\n^ | ^');
		expect(e.line).toBe(4);
		expect(e.text).toBe('^ | ^');
		expect(e.msg).toMatch(/first column/);
	});

	it('reject < in the first column', () => {
		expect(err('< | a').msg).toMatch(/first column/);
	});

	it('reject ^ on the first row', () => {
		expect(err('a | ^').msg).toMatch(/Nothing above/);
	});

	it('reject merged cells that are not rectangles', () => {
		const e = err('a | Mix | <\nb | ^   | Boil');
		expect(e.line).toBe(2);
		expect(e.msg).toMatch(/rectangle/);
	});

	it('reject an ingredient merged across rows', () => {
		expect(err('a | <\nb | ^').msg).toMatch(/rectangle/);
	});

	it('reject partial overlaps', () => {
		const e = err('a | Mix  | <\nb | ^    | Boil\nc | Chop | ^');
		expect(e.msg).toMatch(/rectangle|overlaps/);
	});

	it('reject a step that does not line up with its parent', () => {
		// "Dice" covers rows 1 to 2 in column 1, but "Fry" covers only row 1 in column 2.
		const e = err('a | Dice | Fry | Serve\nb | ^    | <   | ^');
		expect(e.msg).toMatch(/line up|rectangle|overlaps/);
	});

	it('never throw on junk input', () => {
		const R = rand(42);
		const parts = ['a', '^', '<', '|', ' ', '\\', '…', '[x]', '\n', 'title: t', 'b'];
		for (let i = 0; i < 2000; i++) {
			let src = '';
			const len = R(40);
			for (let j = 0; j < len; j++) src += parts[R(parts.length)];
			const r = parse(src);
			if (r.ok) expect(parse(serialize(r.recipe)).ok).toBe(true);
			else expect(r.error.line).toBeGreaterThan(0);
		}
	});
});

describe('serialize', () => {
	it('pads columns so the pipes line up and trims trailing spaces', () => {
		const lines = serialize(sample()).split('\n');
		expect(lines.every(l => l === l.trimEnd())).toBe(true);
		const pipes = lines.slice(2).map(l => [...l.matchAll(/ \| /g)].map(m => m.index));
		expect(new Set(pipes.map(p => JSON.stringify(p))).size).toBe(1);
	});

	it('omits serves when empty', () => {
		expect(serialize({ title: 'T', serves: '', ings: [], steps: [] })).toBe('title: T');
	});

	it('collapses whitespace and line breaks inside cells', () => {
		const s = ok('a | Mix');
		const st = s.steps[0];
		if (st) st.t = '  stir\n  well  ';
		expect(serialize(s)).toBe('title:\na | stir well');
	});

	it('round-trips random recipes: text → model → text is stable and keeps the layout', () => {
		for (let seed = 1; seed <= 500; seed++) {
			const R = rand(seed * 31);
			let s: Recipe = { title: 'R', serves: '', ings: [], steps: [] };
			for (let i = 0; i < 20; i++) [s] = randomOp(s, R);
			const text = serialize(s);
			const back = parse(text);
			if (!back.ok) throw new Error(`seed ${seed}: line ${back.error.line}: ${back.error.msg}\n${text}`);
			expect(serialize(back.recipe)).toBe(text);
			expect(shape(back.recipe)).toEqual(shape(s));
		}
	});
});
