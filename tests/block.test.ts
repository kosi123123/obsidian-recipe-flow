// Drives the real RecipeBlock against a fake editor that rebuilds the block on
// every write, the way Obsidian does. Checks that edit state survives.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarkdownView } from 'obsidian';
import type { MarkdownPostProcessorContext } from 'obsidian';
import { RecipeBlock } from '../src/block';
import { IDLE_MS, SessionStore } from '../src/editor/session';
import type RecipeTablePlugin from '../src/main';

const BODY = ['title: Test', '1 egg  | Whisk', '1 yolk | ^'];
const NOTE = ['# Note', '', '```recipe', ...BODY, '```', 'after'];
const LINE = 2;

class FakeEditor {
	writes = 0;
	constructor(
		public lines: string[],
		private onChange: () => void,
	) {}
	lineCount(): number {
		return this.lines.length;
	}
	getLine(i: number): string {
		return this.lines[i] ?? '';
	}
	replaceRange(text: string, from: { line: number; ch: number }, to: { line: number; ch: number }): void {
		const ins = text === '' ? [] : text.replace(/\n$/, '').split('\n');
		this.lines.splice(from.line, to.line - from.line, ...ins);
		this.writes++;
		this.onChange();
	}
}

function bodyOf(lines: string[]): string {
	const close = lines.indexOf('```', LINE + 1);
	return lines.slice(LINE + 1, close).join('\n');
}

function setup(opts: { embed?: boolean; body?: string[] } = {}) {
	const outer = document.body.createDiv({ cls: opts.embed ? 'markdown-embed' : '' });
	const host = outer.createDiv();
	let block: RecipeBlock | null = null;
	const view = Object.assign(Object.create(MarkdownView.prototype) as MarkdownView, {
		file: { path: 'n.md' },
		getMode: () => 'source',
	});
	const note = opts.body ? ['# Note', '', '```recipe', ...opts.body, '```', 'after'] : [...NOTE];
	const editor = new FakeEditor(note, () => mount());
	(view as unknown as { editor: FakeEditor }).editor = editor;
	const opened: string[] = [];
	const hovers: string[] = [];
	const app = {
		workspace: {
			iterateAllLeaves: (cb: (l: { view: unknown }) => void) => cb({ view }),
			openLinkText: (href: string) => {
				opened.push(href);
				return Promise.resolve();
			},
			trigger: (name: string, info: { linktext: string }) => hovers.push(`${name}:${info.linktext}`),
		},
		vault: {},
	};
	const plugin = { app, sessions: new SessionStore() } as unknown as RecipeTablePlugin;

	// Like Obsidian, the old block is not unloaded when the new one appears.
	// Its listeners keep firing until it is unloaded much later.
	const stale: RecipeBlock[] = [];
	function mount(attachNow = false): void {
		if (block) stale.push(block);
		host.empty();
		// Obsidian renders into a detached element and attaches it afterwards.
		const el = document.createElement('div');
		const ctx = {
			sourcePath: 'n.md',
			getSectionInfo: () => ({ lineStart: LINE, lineEnd: editor.lines.indexOf('```', LINE + 1), text: '' }),
		} as unknown as MarkdownPostProcessorContext;
		block = new RecipeBlock(plugin, bodyOf(editor.lines), el, ctx);
		block.load();
		if (attachNow) host.appendChild(el);
		else queueMicrotask(() => host.appendChild(el));
	}
	mount(true);

	const $ = <T extends HTMLElement>(sel: string) => host.querySelector<T>(sel);
	/** Cell by its text (spaces ignored, since quantities render in their own span). Keys survive re-renders. */
	const keyOf = (text: string) =>
		[...host.querySelectorAll<HTMLElement>('td[data-k]')].find(t => t.textContent?.replace(/\s/g, '') === text.replace(/\s/g, ''))?.dataset.k ?? 'missing';
	const td = (k: string) => $(`td[data-k="${k}"]`);
	/** A mouse click as the block sees it: pointerdown then pointerup, no movement. */
	const press = (k: string, init: PointerEventInit = {}) => {
		const el = td(k);
		const o = { bubbles: true, pointerType: 'mouse', pointerId: 1, button: 0, clientX: 5, clientY: 5, ...init };
		el?.dispatchEvent(new PointerEvent('pointerdown', o));
		el?.dispatchEvent(new PointerEvent('pointerup', o));
	};
	const key = (k: string, opts: KeyboardEventInit = {}) =>
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }));
	const type = (text: string) => {
		const el = document.activeElement as HTMLElement;
		el.textContent = text;
		el.dispatchEvent(new Event('input', { bubbles: true }));
	};
	return { host, editor, plugin, $, td, key, type, mount, stale, keyOf, opened, hovers, press };
}

describe('RecipeBlock save loop', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		document.body.empty();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('renders the recipe read-only first', () => {
		const { $, td, keyOf } = setup();
		expect($('.rf-title')?.textContent).toBe('Test');
		expect(td(keyOf('Whisk'))?.getAttribute('rowspan')).toBe('2');
		expect($('.rf-editing')).toBeNull();
		expect($('[data-act=toggle]')?.getAttribute('data-icon')).toBe('pencil');
	});

	it('types, waits while typing, writes after commit and idle, and keeps edit state', async () => {
		const { $, td, press, key, type, editor, keyOf } = setup();
		const E = keyOf('1 egg');
		const W = keyOf('Whisk');
		$('[data-act=toggle]')?.click();
		expect($('.rf-editing')).not.toBeNull();

		press(E);
		expect(document.activeElement?.closest('td')?.dataset.k).toBe(E);
		expect(td(E)?.textContent).toBe('1 egg');
		type('2 eggs');
		expect($('.rf-status')?.textContent).toBe('Editing');

		await vi.advanceTimersByTimeAsync(IDLE_MS * 3);
		expect(editor.writes).toBe(0);

		key('Tab');
		expect(document.activeElement?.closest('td')?.dataset.k).toBe(W);
		await vi.advanceTimersByTimeAsync(IDLE_MS * 3);
		expect(editor.writes).toBe(0);

		key('Enter');
		await vi.advanceTimersByTimeAsync(IDLE_MS);
		expect(editor.writes).toBe(1);
		expect(bodyOf(editor.lines)).toBe(['title: Test', '2 eggs | Whisk', '1 yolk | ^'].join('\n'));

		// The block was rebuilt from the new text and attached a moment later.
		// Edit mode, ids, selection and focus survive.
		await vi.advanceTimersByTimeAsync(20);
		expect($('.rf-editing')).not.toBeNull();
		expect(td(E)?.textContent).toBe('2eggs');
		expect(td(W)?.classList.contains('rf-sel')).toBe(true);
		expect((document.activeElement as HTMLElement | null)?.dataset.k).toBe(W);
		expect($('.rf-status')?.textContent).toBe('Saved');
	});

	it('Esc while typing writes at once and tidies empty chips', async () => {
		const { $, press, key, type, editor, keyOf } = setup();
		$('[data-act=toggle]')?.click();
		press(keyOf('Whisk'));
		type('Beat [ min]');
		key('Escape');
		await vi.advanceTimersByTimeAsync(0);
		expect(editor.writes).toBe(1);
		expect(bodyOf(editor.lines)).toContain('| Beat');
		expect(bodyOf(editor.lines)).not.toContain('[');
		expect($('.rf-editing')).not.toBeNull();
	});

	it('a click outside the block writes', async () => {
		const { $, press, type, editor, keyOf } = setup();
		$('[data-act=toggle]')?.click();
		press(keyOf('Whisk'));
		type('Beat');
		document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		await vi.advanceTimersByTimeAsync(0);
		expect(editor.writes).toBe(1);
	});

	it('Done writes, leaves edit mode and drops the session', async () => {
		const { $, press, type, editor, plugin, keyOf } = setup();
		$('[data-act=toggle]')?.click();
		press(keyOf('Whisk'));
		type('Beat');
		$('.rf-done')?.click();
		await vi.advanceTimersByTimeAsync(0);
		expect(editor.writes).toBe(1);
		expect($('.rf-editing')).toBeNull();
		expect(plugin.sessions.get(SessionStore.key('n.md', LINE))).toBeUndefined();
	});

	it('does not write when the note changed underneath, and re-renders from the note', async () => {
		const { $, press, type, editor, mount, keyOf } = setup();
		$('[data-act=toggle]')?.click();
		press(keyOf('Whisk'));
		type('Beat');
		// Someone else edits the block source.
		editor.lines[LINE + 1] = 'title: Changed';
		mount(true);
		expect($('.rf-title')?.textContent).toBe('Changed');
		expect($('.rf-editing')).toBeNull();
		await vi.advanceTimersByTimeAsync(IDLE_MS * 3);
		expect(editor.writes).toBe(0);
	});

	it('keeps the horizontal scroll position across a write, even when it was set before editing', async () => {
		const { $, press, type, key, editor, keyOf } = setup();
		const scroll = () => $('.rf-scroll');
		const sc = scroll();
		if (sc) sc.scrollLeft = 120;
		$('[data-act=toggle]')?.click();
		expect(scroll()?.scrollLeft).toBe(120);
		press(keyOf('Whisk'));
		type('Beat');
		key('Enter');
		await vi.advanceTimersByTimeAsync(IDLE_MS + 100);
		expect(editor.writes).toBe(1);
		expect(scroll()?.isConnected).toBe(true);
		expect(scroll()?.scrollLeft).toBe(120);
	});

	it('ignores a stale block that Obsidian has not unloaded yet', async () => {
		const { $, td, press, type, key, editor, stale, keyOf } = setup();
		const Y = keyOf('1 yolk');
		const sc = $('.rf-scroll');
		if (sc) sc.scrollLeft = 80;
		$('[data-act=toggle]')?.click();
		press(keyOf('Whisk'));
		type('Beat');
		key('Enter');
		await vi.advanceTimersByTimeAsync(IDLE_MS + 20);
		expect(editor.writes).toBe(1);
		expect(stale.length).toBe(1);

		// Start typing in the rebuilt block. Taps inside it reach the stale block's
		// document listener too, which must not end typing or write.
		press(Y);
		type('2 yolks');
		td(Y)?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		await vi.advanceTimersByTimeAsync(IDLE_MS * 3);
		expect(editor.writes).toBe(1);
		expect(document.activeElement?.closest('td')?.dataset.k).toBe(Y);
		expect($('.rf-scroll')?.scrollLeft).toBe(80);
	});

	it('cannot enter edit mode inside an embed', () => {
		const { $, td, keyOf } = setup({ embed: true });
		$('[data-act=toggle]')?.click();
		expect($('.rf-editing')).toBeNull();
		td(keyOf('1 egg'))?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		expect($('.rf-editing')).toBeNull();
		expect($('.rf-ro')).not.toBeNull();
		expect($('[data-act=toggle]')).toBeNull();
	});

	it('stops pointer and key events from reaching the editor while editing', () => {
		const { $, host, td, keyOf } = setup();
		const E = keyOf('1 egg');
		$('[data-act=toggle]')?.click();
		let reached = 0;
		host.addEventListener('pointerdown', () => reached++);
		host.addEventListener('keydown', () => reached++);
		td(E)?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		td(E)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
		expect(reached).toBe(0);
	});
});

describe('RecipeBlock reading mode', () => {
	beforeEach(() => {
		document.body.empty();
	});

	it('opens links like native links and triggers hover previews', () => {
		const { $, opened, hovers } = setup({ body: ['title: T', '50 g [[Pecorino Romano|pecorino]] | Grate'] });
		const a = $('a.internal-link');
		expect(a?.textContent).toBe('pecorino');
		a?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
		a?.click();
		expect(opened).toEqual(['Pecorino Romano']);
		expect(hovers).toEqual(['hover-link:Pecorino Romano']);
	});

	it('hovering an ingredient highlights its path, hovering a step its inputs', () => {
		const body = ['title: T', 'a | Mix | Serve', 'b | ^   | ^', 'c | <   | ^'];
		const { td, keyOf } = setup({ body });
		const over = (k: string) => td(k)?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
		const lit = () => [...document.querySelectorAll<HTMLElement>('.rf-hl')].map(x => x.textContent).sort();
		over(keyOf('a'));
		expect(lit()).toEqual(['Mix', 'Serve', 'a']);
		over(keyOf('Serve'));
		expect(lit()).toEqual(['Mix', 'Serve', 'a', 'b', 'c']);
		over(keyOf('c'));
		expect(lit()).toEqual(['Serve', 'c']);
	});

	it('shows a parse error with the note line and raw text, and no pencil', () => {
		const { $ } = setup({ body: ['title: T', 'a | ^'] });
		expect($('.rf-err-msg')?.textContent).toBe('Line 5: Nothing above “^” to merge with');
		expect($('.rf-err-src')?.textContent).toBe('a | ^');
		expect($('[data-act=toggle]')).toBeNull();
	});

	it('the empty state enters edit mode with a first ingredient to type in', () => {
		const { $ } = setup({ body: ['title: Toast'] });
		const empty = $('.rf-empty');
		expect(empty?.textContent).toBe('Add an ingredient');
		empty?.click();
		expect($('.rf-editing')).not.toBeNull();
		expect(document.activeElement?.closest('td')?.classList.contains('rf-i')).toBe(true);
	});
});
