// The sticky edit toolbar. No Obsidian imports.
import type { IconFn } from '../render';

/** [action, icon, label, accessible name] */
const BUTTONS: [string, string, string, string][] = [
	['add', 'plus', 'Ingredient', 'Add ingredient'],
	['combine', 'merge', 'Combine', 'Combine selected rows into a step'],
	['edit', 'type', 'Edit text', 'Edit text'],
	['time', 'clock', 'Time', 'Add a time'],
	['temp', 'thermometer', 'Temp', 'Add a temperature'],
	['del', 'trash-2', 'Delete', 'Delete'],
];

export function renderBar(parent: HTMLElement, icon: IconFn): HTMLElement {
	const bar = parent.createDiv({ cls: 'rf-bar', attr: { role: 'toolbar', 'aria-label': 'Edit recipe' } });
	for (const [act, ic, label, name] of BUTTONS) {
		const b = bar.createEl('button', { attr: { 'data-act': act, 'aria-label': name } });
		icon(b, ic);
		b.createSpan({ text: label });
		if (act === 'combine') b.createSpan({ cls: 'rf-n' });
	}
	bar.createSpan({ cls: 'rf-sp' });
	for (const [act, ic, name] of [
		['undo', 'undo-2', 'Undo'],
		['redo', 'redo-2', 'Redo'],
	] as const) {
		icon(bar.createEl('button', { attr: { 'data-act': act, 'aria-label': name } }), ic);
	}
	const done = bar.createEl('button', { cls: 'rf-done', attr: { 'data-act': 'toggle' } });
	icon(done, 'check');
	done.createSpan({ text: 'Done' });
	return bar;
}

export interface BarState {
	selected: readonly string[];
	canUndo: boolean;
	canRedo: boolean;
}

/** Enable what the selection allows. */
export function updateBar(bar: HTMLElement, st: BarState): void {
	const q = (a: string) => bar.querySelector<HTMLButtonElement>(`[data-act=${a}]`);
	const n = st.selected.length;
	const one = n === 1 ? st.selected[0] : undefined;
	const set = (a: string, on: boolean) => {
		const b = q(a);
		if (b) b.disabled = !on;
	};
	set('combine', n > 0);
	const badge = q('combine')?.querySelector('.rf-n');
	if (badge) badge.textContent = n > 1 ? String(n) : '';
	set('edit', !!one);
	set('time', !!one?.startsWith('s:'));
	set('temp', !!one?.startsWith('s:'));
	set('del', n > 0);
	set('undo', st.canUndo);
	set('redo', st.canRedo);
}
