// Renders recipes with the plugin's own renderer for tests/visual/compare.mjs.
import '../obsidian-shim';
import { parse, serialize } from '../../src/grid';
import { combine, grid, layout, type Recipe } from '../../src/model';
import { renderBar, updateBar } from '../../src/editor/toolbar';
import { renderHead, renderTable } from '../../src/render';

const icon = (el: HTMLElement, name: string): void => {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('class', 'svg-icon lucide-' + name);
	svg.setAttribute('viewBox', '0 0 24 24');
	el.prepend(svg);
};

declare global {
	interface Window {
		drawRecipe(src: string, editing: boolean): void;
		bench(runs: number): { ms: number; cols: number; rows: number; text: string };
		phases(runs: number): Record<string, number>;
	}
}

window.drawRecipe = (src: string, editing: boolean) => {
	const host = document.getElementById('rf');
	if (!host) return;
	host.empty();
	const r = parse(src);
	if (!r.ok) throw new Error(r.error.msg);
	const L = layout(r.recipe);
	renderHead(host, { title: r.recipe.title, serves: r.recipe.serves, editing, readOnly: false, icon });
	renderTable(host, L, grid(L), { editing, selected: new Set(), typing: null, born: null, icon });
	host.toggleClass('rf-editing', editing);
	if (editing) updateBar(renderBar(host, icon), { selected: [], canUndo: false, canRedo: false });
};

/** 30 ingredients, steps nested 8 columns deep. Times parse + layout + full DOM render. */
window.bench = (runs: number) => {
	const s: Recipe = { title: 'Big', serves: '6', ings: [], steps: [] };
	for (let i = 0; i < 30; i++) s.ings.push({ id: 'g' + String(i), t: `${String(i + 1)} g ingredient [[Note ${String(i)}]]` });
	for (let size = 1, col = 1; col <= 8; size *= 2, col++) {
		for (let r = 0; r < 30; r += size) {
			const id = combine(s, r, Math.min(29, r + size - 1), col);
			const st = s.steps.find(x => x.id === id);
			if (st) st.t = `Step ${String(col)}.${String(r)} [5 min]`;
		}
	}
	const text = serialize(s);
	const L = layout(s);
	window.drawRecipe(text, false);
	const t0 = performance.now();
	for (let i = 0; i < runs; i++) window.drawRecipe(text, false);
	return { ms: (performance.now() - t0) / runs, cols: L.maxCol + 1, rows: L.n, text };
};

window.phases = (runs: number) => {
	const { text } = window.bench(1);
	const time = (f: () => void) => {
		f();
		const t0 = performance.now();
		for (let i = 0; i < runs; i++) f();
		return (performance.now() - t0) / runs;
	};
	const r = parse(text);
	if (!r.ok) throw new Error('bad');
	const L = layout(r.recipe);
	const G = grid(L);
	const host = document.getElementById('rf');
	return {
		parse: time(() => parse(text)),
		layout: time(() => layout(r.recipe)),
		grid: time(() => grid(L)),
		dom: time(() => {
			host?.empty();
			if (host) renderTable(host, L, G, { editing: false, selected: new Set(), typing: null, born: null, icon });
		}),
	};
};
