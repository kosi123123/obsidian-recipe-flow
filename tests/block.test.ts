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

function setup(opts: { embed?: boolean } = {}) {
	const outer = document.body.createDiv({ cls: opts.embed ? 'markdown-embed' : '' });
	const host = outer.createDiv();
	let block: RecipeBlock | null = null;
	const view = Object.assign(Object.create(MarkdownView.prototype) as MarkdownView, {
		file: { path: 'n.md' },
		getMode: () => 'source',
	});
	const editor = new FakeEditor([...NOTE], () => mount());
	(view as unknown as { editor: FakeEditor }).editor = editor;
	const app = {
		workspace: { iterateAllLeaves: (cb: (l: { view: unknown }) => void) => cb({ view }) },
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
	const td = (k: string) => $(`td[data-k="${k}"]`);
	const key = (k: string, opts: KeyboardEventInit = {}) =>
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }));
	const type = (text: string) => {
		const el = document.activeElement as HTMLElement;
		el.textContent = text;
		el.dispatchEvent(new Event('input', { bubbles: true }));
	};
	return { host, editor, plugin, $, td, key, type, mount, stale };
}

describe('RecipeBlock save loop', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		document.body.empty();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('renders the rows read-only first', () => {
		const { $, td } = setup();
		expect($('.rf-title')?.textContent).toBe('Test');
		expect(td('0:0')?.textContent).toBe('1 egg');
		expect($('.rf-editing')).toBeNull();
		expect($('[data-act=toggle]')?.getAttribute('data-icon')).toBe('pencil');
	});

	it('types, waits while typing, writes after commit and idle, and keeps edit state', async () => {
		const { $, td, key, type, editor } = setup();
		$('[data-act=toggle]')?.click();
		expect($('.rf-editing')).not.toBeNull();

		td('1:0')?.click();
		expect(document.activeElement?.closest('td')?.dataset.k).toBe('1:0');
		type('2 yolks');
		expect($('.rf-status')?.textContent).toBe('Editing');

		await vi.advanceTimersByTimeAsync(IDLE_MS * 3);
		expect(editor.writes).toBe(0);

		key('Tab');
		expect(document.activeElement?.closest('td')?.dataset.k).toBe('1:1');
		await vi.advanceTimersByTimeAsync(IDLE_MS * 3);
		expect(editor.writes).toBe(0);

		key('Enter');
		await vi.advanceTimersByTimeAsync(IDLE_MS);
		expect(editor.writes).toBe(1);
		expect(bodyOf(editor.lines)).toBe(['title: Test', '1 egg   | Whisk', '2 yolks | ^'].join('\n'));

		// The block was rebuilt from the new text and attached a moment later.
		// Edit mode, selection and focus survive.
		await vi.advanceTimersByTimeAsync(20);
		expect($('.rf-editing')).not.toBeNull();
		expect(td('1:0')?.textContent).toBe('2 yolks');
		expect(td('1:1')?.classList.contains('rf-sel')).toBe(true);
		expect((document.activeElement as HTMLElement | null)?.dataset.k).toBe('1:1');
		expect($('.rf-status')?.textContent).toBe('Saved');
	});

	it('Esc while typing writes at once', async () => {
		const { $, td, key, type, editor } = setup();
		$('[data-act=toggle]')?.click();
		td('0:1')?.click();
		type('Beat');
		key('Escape');
		await vi.advanceTimersByTimeAsync(0);
		expect(editor.writes).toBe(1);
		expect(bodyOf(editor.lines)).toContain('| Beat');
		expect($('.rf-editing')).not.toBeNull();
	});

	it('a click outside the block writes', async () => {
		const { $, td, type, editor } = setup();
		$('[data-act=toggle]')?.click();
		td('0:1')?.click();
		type('Beat');
		document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		await vi.advanceTimersByTimeAsync(0);
		expect(editor.writes).toBe(1);
	});

	it('Done writes, leaves edit mode and drops the session', async () => {
		const { $, td, type, editor, plugin } = setup();
		$('[data-act=toggle]')?.click();
		td('0:1')?.click();
		type('Beat');
		$('.rf-done')?.click();
		await vi.advanceTimersByTimeAsync(0);
		expect(editor.writes).toBe(1);
		expect($('.rf-editing')).toBeNull();
		expect(plugin.sessions.get(SessionStore.key('n.md', LINE))).toBeUndefined();
	});

	it('does not write when the note changed underneath, and re-renders from the note', async () => {
		const { $, td, type, editor, mount } = setup();
		$('[data-act=toggle]')?.click();
		td('0:1')?.click();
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
		const { $, td, type, key, editor } = setup();
		const scroll = () => $('.rf-scroll');
		const sc = scroll();
		if (sc) sc.scrollLeft = 120;
		$('[data-act=toggle]')?.click();
		expect(scroll()?.scrollLeft).toBe(120);
		td('0:1')?.click();
		type('Beat');
		key('Enter');
		await vi.advanceTimersByTimeAsync(IDLE_MS + 100);
		expect(editor.writes).toBe(1);
		expect(scroll()?.isConnected).toBe(true);
		expect(scroll()?.scrollLeft).toBe(120);
	});

	it('ignores a stale block that Obsidian has not unloaded yet', async () => {
		const { $, td, type, key, editor, stale } = setup();
		const sc = $('.rf-scroll');
		if (sc) sc.scrollLeft = 80;
		$('[data-act=toggle]')?.click();
		td('0:1')?.click();
		type('Beat');
		key('Enter');
		await vi.advanceTimersByTimeAsync(IDLE_MS + 20);
		expect(editor.writes).toBe(1);
		expect(stale.length).toBe(1);

		// Start typing in the rebuilt block. Taps inside it reach the stale block's
		// document listener too, which must not end typing or write.
		td('1:1')?.click();
		type('Fold');
		td('1:1')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		await vi.advanceTimersByTimeAsync(IDLE_MS * 3);
		expect(editor.writes).toBe(1);
		expect(document.activeElement?.closest('td')?.dataset.k).toBe('1:1');
		expect($('.rf-scroll')?.scrollLeft).toBe(80);
	});

	it('cannot enter edit mode inside an embed', () => {
		const { $, td } = setup({ embed: true });
		$('[data-act=toggle]')?.click();
		expect($('.rf-editing')).toBeNull();
		td('0:0')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		expect($('.rf-editing')).toBeNull();
		expect($('.rf-ro')).not.toBeNull();
		expect($('[data-act=toggle]')).toBeNull();
	});

	it('stops pointer and key events from reaching the editor while editing', () => {
		const { $, host, td } = setup();
		$('[data-act=toggle]')?.click();
		let reached = 0;
		host.addEventListener('pointerdown', () => reached++);
		host.addEventListener('keydown', () => reached++);
		td('0:0')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		td('0:0')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
		expect(reached).toBe(0);
	});
});
