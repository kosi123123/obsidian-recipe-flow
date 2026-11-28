import './obsidian-shim';
import { describe, expect, it } from 'vitest';
import { parse } from '../src/grid';
import { appendInline, chipsOf, isTemp, QTY } from '../src/inline';
import { grid, layout, type Recipe } from '../src/model';
import { readingOrder, related, renderError, renderHead, renderTable, type TableOpts } from '../src/render';
import { SAMPLE_TEXT } from './fixtures';

const icons: string[] = [];
const opts = (o: Partial<TableOpts> = {}): TableOpts => ({
	editing: false,
	selected: new Set(),
	typing: null,
	born: null,
	icon: (el, name) => {
		icons.push(name);
		el.setAttribute('data-icon', name);
	},
	...o,
});

function recipe(src: string): Recipe {
	const r = parse(src);
	if (!r.ok) throw new Error(r.error.msg);
	return r.recipe;
}

function draw(src: string, o: Partial<TableOpts> = {}) {
	const host = document.body.createDiv();
	const s = recipe(src);
	const L = layout(s);
	renderTable(host, L, grid(L), opts(o));
	const tds = [...host.querySelectorAll<HTMLTableCellElement>('td')];
	const byText = (t: string) => tds.find(td => td.textContent === t);
	return { host, s, L, tds, byText };
}

describe('renderTable', () => {
	it('draws the sample with the prototype spans', () => {
		const { host, byText } = draw(SAMPLE_TEXT);
		expect(host.querySelectorAll('tr')).toHaveLength(8);
		const span = (t: string) => {
			const td = byText(t);
			return [td?.rowSpan ?? 1, td?.colSpan ?? 1];
		};
		expect(span('Bring to a boil')).toEqual([2, 1]);
		expect(span('Whisk')).toEqual([4, 3]);
		expect(span('Toss together')).toEqual([4, 1]);
		const fin = host.querySelector('.rf-final');
		expect(fin?.getAttribute('rowspan')).toBe('8');
		expect(host.querySelectorAll('.rf-i')).toHaveLength(8);
		expect(host.querySelectorAll('.rf-top0')).toHaveLength(5);
	});

	it('renders quantities muted, chips with icons, and links as internal links', () => {
		icons.length = 0;
		const { host } = draw(SAMPLE_TEXT);
		const q = [...host.querySelectorAll('.rf-q')].map(x => x.textContent);
		expect(q).toEqual(['150 g', '2 l', '20 g', '320 g', '3', '1', '50 g']);
		const chips = [...host.querySelectorAll('.rf-chip')].map(x => [x.textContent, x.classList.contains('rf-temp')]);
		expect(chips).toEqual([
			['8 min', false],
			['medium heat', true],
			['1 min', false],
			['9 min', false],
		]);
		expect(icons.filter(i => i === 'clock')).toHaveLength(3);
		expect(icons.filter(i => i === 'thermometer')).toHaveLength(1);
		const a = host.querySelector('a.internal-link');
		expect(a?.getAttribute('data-href')).toBe('Pecorino Romano');
		expect(a?.getAttribute('href')).toBe('Pecorino Romano');
	});

	it('shows placeholders for empty cells', () => {
		const { host } = draw('… | …');
		expect([...host.querySelectorAll('.rf-ph')].map(x => x.textContent)).toEqual(['Ingredient', 'Step']);
	});

	it('never turns text into markup', () => {
		const { host } = draw('<img src=x onerror=alert(1)> | <b>hi</b>');
		expect(host.querySelector('img')).toBeNull();
		expect(host.querySelector('b')).toBeNull();
		expect(host.querySelector('td')?.textContent).toBe('<img src=x onerror=alert(1)>');
	});

	it('shows raw text in the cell being typed in, and marks selection', () => {
		const s = recipe('2 [[Eggs]] | **Beat** [2 min]');
		const L = layout(s);
		const ing = L.cells.find(c => c.kind === 'i')?.k ?? '';
		const st = L.cells.find(c => c.kind === 's')?.k ?? '';
		const host = document.body.createDiv();
		renderTable(host, L, grid(L), opts({ editing: true, typing: st, selected: new Set([ing, st]) }));
		const tds = host.querySelectorAll<HTMLElement>('td');
		expect(tds[0]?.classList.contains('rf-sel')).toBe(true);
		expect(tds[0]?.tabIndex).toBe(0);
		expect(tds[1]?.classList.contains('rf-ed')).toBe(true);
		expect(tds[1]?.classList.contains('rf-sel')).toBe(false);
		expect(tds[1]?.textContent).toBe('**Beat** [2 min]');
	});

	it('draws the empty state', () => {
		const { host } = draw('title: Toast');
		expect(host.querySelector('.rf-empty')?.textContent).toBe('Add an ingredient');
		expect(host.querySelector('.rf-empty')?.getAttribute('data-act')).toBe('first');
	});
});

describe('inline', () => {
	const html = (t: string) => {
		const el = document.createElement('span');
		appendInline(el, t);
		return el.innerHTML;
	};

	it('renders links, aliases, bold and italic, and nests them', () => {
		expect(html('a [[B]] c')).toBe('a <a class="internal-link" data-href="B" href="B" target="_blank" rel="noopener">B</a> c');
		expect(html('[[B|bee]]')).toContain('>bee</a>');
		expect(html('**x** and *y*')).toBe('<strong>x</strong> and <em>y</em>');
		expect(html('**see [[B]]**')).toBe('<strong>see <a class="internal-link" data-href="B" href="B" target="_blank" rel="noopener">B</a></strong>');
	});

	it('leaves everything else as text', () => {
		expect(html('# not a heading, `code`, _u_')).toBe('# not a heading, `code`, _u_');
	});

	it('finds chips at the end, but not a trailing link', () => {
		expect(chipsOf('Cook [9 min] [medium heat]')).toEqual({ t: 'Cook', chips: ['9 min', 'medium heat'] });
		expect(chipsOf('Add [[Salt]]')).toEqual({ t: 'Add [[Salt]]', chips: [] });
		expect(chipsOf('Add [[Salt]] [2 min]')).toEqual({ t: 'Add [[Salt]]', chips: ['2 min'] });
		expect(chipsOf('[5 min]')).toEqual({ t: '', chips: ['5 min'] });
	});

	it('tells temperatures from times', () => {
		for (const t of ['180 °C', '350F', 'medium heat', 'low', 'hot']) expect(isTemp(t)).toBe(true);
		for (const t of ['8 min', '1 h', '30 s', 'overnight']) expect(isTemp(t)).toBe(false);
	});

	it('splits quantities', () => {
		const q = (t: string) => QTY.exec(t)?.[1] ?? null;
		expect(q('150 g guanciale')).toBe('150 g');
		expect(q('1/2 tsp salt')).toBe('1/2 tsp');
		expect(q('½ lemon')).toBe('½');
		expect(q('2-3 cloves garlic')).toBe('2-3 cloves');
		expect(q('Black pepper')).toBeNull();
	});
});

describe('related and readingOrder', () => {
	it('follow the sample tree', () => {
		const s = recipe(SAMPLE_TEXT);
		const L = layout(s);
		const name = (k: string) => L.cells.find(c => c.k === k)?.t;
		const key = (t: string) => L.cells.find(c => c.t === t)?.k ?? '';
		expect([...related(L, key('20 g salt'))].map(name)).toEqual(['20 g salt', 'Bring to a boil', 'Cook al dente [9 min]', 'Toss together', 'Fold in off the heat [1 min]']);
		expect([...related(L, key('Cook al dente [9 min]'))].map(name).sort()).toEqual(
			['Cook al dente [9 min]', 'Bring to a boil', '2 l water', '20 g salt', '320 g spaghetti'].sort(),
		);
		const order = readingOrder(L).map(name);
		expect(order.slice(0, 6)).toEqual(['150 g guanciale', 'Dice', 'Render until crisp [8 min] [medium heat]', 'Toss together', 'Fold in off the heat [1 min]', '2 l water']);
	});
});

describe('renderHead and renderError', () => {
	it('shows title, servings and the pencil', () => {
		const host = document.body.createDiv();
		renderHead(host, { title: 'Soup', serves: '4', editing: false, readOnly: false, icon: (el, n) => el.setAttribute('data-icon', n) });
		expect(host.querySelector('.rf-title')?.textContent).toBe('Soup');
		expect(host.querySelector('.rf-meta')?.textContent).toBe('Serves 4');
		expect(host.querySelector('[data-act=toggle]')?.getAttribute('data-icon')).toBe('pencil');
	});

	it('falls back to "Untitled recipe" and hides the pencil when read-only', () => {
		const host = document.body.createDiv();
		renderHead(host, { title: '', serves: '', editing: false, readOnly: true, icon: () => undefined });
		expect(host.querySelector('.rf-title')?.textContent).toBe('Untitled recipe');
		expect(host.querySelector('[data-act=toggle]')).toBeNull();
	});

	it('names the block line when the note line is unknown', () => {
		const host = document.body.createDiv();
		renderError(host, { line: 3, msg: 'Broken', text: 'a | ^' }, null);
		expect(host.textContent).toBe('Line 3 of the recipe: Brokena | ^');
	});
});
