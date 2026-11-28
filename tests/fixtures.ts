import { addIng, combine, del, move, resize, uid, type Recipe } from '../src/model';

export const SAMPLE_TEXT = [
	'title: Spaghetti carbonara',
	'serves: 2',
	'150 g guanciale          | Dice            | Render until crisp [8 min] [medium heat] | Toss together | Fold in off the heat [1 min]',
	'2 l water                | Bring to a boil | Cook al dente [9 min]                    | ^             | ^',
	'20 g salt                | ^               | ^                                        | ^             | ^',
	'320 g spaghetti          | <               | ^                                        | ^             | ^',
	'3 egg yolks              | Whisk           | <                                        | <             | ^',
	'1 egg                    | ^               | ^                                        | ^             | ^',
	'50 g [[Pecorino Romano]] | ^               | ^                                        | ^             | ^',
	'Black pepper, coarse     | ^               | ^                                        | ^             | ^',
].join('\n');

export function sample(): Recipe {
	const t = ['150 g guanciale', '2 l water', '20 g salt', '320 g spaghetti', '3 egg yolks', '1 egg', '50 g [[Pecorino Romano]]', 'Black pepper, coarse'];
	const ings = t.map(x => ({ id: uid('i'), t: x }));
	const S = (t: string, col: number, k: number[]) => ({ id: uid('s'), t, col, set: k.map(i => ings[i]?.id ?? '') });
	return {
		title: 'Spaghetti carbonara',
		serves: '2',
		ings,
		steps: [
			S('Dice', 1, [0]),
			S('Render until crisp [8 min] [medium heat]', 2, [0]),
			S('Bring to a boil', 1, [1, 2]),
			S('Cook al dente [9 min]', 2, [1, 2, 3]),
			S('Whisk', 1, [4, 5, 6, 7]),
			S('Toss together', 3, [0, 1, 2, 3]),
			S('Fold in off the heat [1 min]', 4, [0, 1, 2, 3, 4, 5, 6, 7]),
		],
	};
}

/** Small seeded PRNG so failures reproduce. */
export function rand(seed: number): (n: number) => number {
	let x = seed >>> 0 || 1;
	return n => {
		x ^= x << 13;
		x ^= x >>> 17;
		x ^= x << 5;
		return (x >>> 0) % n;
	};
}

export type Op = 'combine' | 'add' | 'del' | 'resize' | 'move';

/** Apply one random operation. Returns the new recipe and a label for failure messages. */
export function randomOp(s: Recipe, R: (n: number) => number): [Recipe, string] {
	const ops: Op[] = ['combine', 'combine', 'add', 'add', 'del', 'resize', 'move'];
	const op = ops[R(ops.length)] ?? 'add';
	const n = s.ings.length;
	if (op === 'add' || n === 0) {
		const after = n ? R(n + 1) - 1 : -1;
		addIng(s, after, 'ing' + R(1000));
		return [s, `add after ${after}`];
	}
	if (op === 'combine') {
		const a = R(n);
		const b = a + R(n - a);
		const dc = 1 + R(s.steps.length + 2);
		const id = combine(s, a, b, dc);
		const st = s.steps.find(x => x.id === id);
		if (st) st.t = 'step' + R(1000);
		return [s, `combine ${a}..${b} dc=${dc}`];
	}
	if (op === 'del') {
		const pickStep = s.steps.length && R(2) === 0;
		const key = pickStep ? 's:' + (s.steps[R(s.steps.length)]?.id ?? '') : 'i:' + (s.ings[R(n)]?.id ?? '');
		del(s, [key]);
		return [s, `del ${key}`];
	}
	if (op === 'resize' && s.steps.length) {
		const st = s.steps[R(s.steps.length)];
		const a = R(n);
		const b = a + R(n - a);
		const out = st ? resize(s, st.id, a, b) : null;
		return [out ?? s, `resize ${st?.id ?? '?'} to ${a}..${b}${out ? '' : ' (refused)'}`];
	}
	const g = s.ings[R(n)];
	const to = R(n);
	const out = g ? move(s, g.id, to) : null;
	return [out ?? s, `move ${g?.id ?? '?'} to ${to}${out ? '' : ' (refused)'}`];
}
