// STEP 1 SPIKE. A naive grid (one cell per `|` field, no merging) so the save
// loop can be tried in Obsidian before the real parser and model exist.
// grid.ts, model.ts and render.ts replace this file in steps 2 to 4.

export interface SpikeModel {
	title: string;
	serves: string;
	rows: string[][];
}

const HEAD = /^(title|serves):\s*(.*)$/;

export function parseSpike(src: string): SpikeModel {
	const m: SpikeModel = { title: '', serves: '', rows: [] };
	let inHead = true;
	for (const line of src.split(/\r?\n/)) {
		if (!line.trim()) continue;
		const h = inHead ? HEAD.exec(line.trim()) : null;
		if (h) {
			if (h[1] === 'title') m.title = h[2] ?? '';
			else m.serves = h[2] ?? '';
			continue;
		}
		inHead = false;
		m.rows.push(splitCells(line));
	}
	return m;
}

/** Split on `|` that isn't escaped as `\|`, and unescape. */
function splitCells(line: string): string[] {
	const out: string[] = [];
	let cur = '';
	for (let i = 0; i < line.length; i++) {
		const ch = line.charAt(i);
		if (ch === '\\' && line.charAt(i + 1) === '|') {
			cur += '|';
			i++;
		} else if (ch === '|') {
			out.push(cur.trim());
			cur = '';
		} else cur += ch;
	}
	out.push(cur.trim());
	return out;
}

export function serializeSpike(m: SpikeModel): string {
	const w: number[] = [];
	const rows = m.rows.map(r => r.map(c => c.replace(/\|/g, '\\|')));
	for (const r of rows) r.forEach((c, k) => (w[k] = Math.max(w[k] ?? 0, [...c].length)));
	const lines = rows.map(r =>
		r
			.map((c, k) => (k === r.length - 1 ? c : c + ' '.repeat(Math.max(0, (w[k] ?? 0) - [...c].length))))
			.join(' | ')
			.trimEnd(),
	);
	const head = ['title: ' + m.title];
	if (m.serves) head.push('serves: ' + m.serves);
	return [...head, ...lines].join('\n');
}

export const cellKey = (r: number, c: number): string => `${r}:${c}`;

export function parseKey(k: string): [number, number] {
	const [r, c] = k.split(':').map(Number);
	return [r ?? 0, c ?? 0];
}

/** Reading-order list of cell keys, for Tab. */
export function order(m: SpikeModel): string[] {
	const out: string[] = [];
	m.rows.forEach((r, i) => r.forEach((_, k) => out.push(cellKey(i, k))));
	return out;
}

export function renderTable(parent: HTMLElement, m: SpikeModel, editing: boolean): void {
	const table = parent.createEl('table', { cls: 'rf-t' });
	const body = table.createEl('tbody');
	const cols = m.rows.reduce((n, r) => Math.max(n, r.length), 0);
	m.rows.forEach((row, r) => {
		const tr = body.createEl('tr', { attr: { 'data-r': r } });
		for (let k = 0; k < cols; k++) {
			const t = row[k] ?? '';
			const cls = ['rf-c', k === 0 ? 'rf-i' : 'rf-s'];
			if (r === 0) cls.push('rf-top0');
			if (k === 0) cls.push('rf-l0');
			const td = tr.createEl('td', { cls, attr: { 'data-k': cellKey(r, k) } });
			if (editing) td.tabIndex = 0;
			td.createSpan({ cls: 'rf-txt', text: t });
		}
	});
}
