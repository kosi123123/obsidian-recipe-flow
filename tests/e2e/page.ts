// A browser page that mounts the real RecipeBlock against a fake note editor.
// Every write replaces the note lines and rebuilds the block on a detached element,
// attaching it a moment later, and the old block stays loaded: the way Obsidian does it.
import '../obsidian-shim';
import { MarkdownView } from 'obsidian';
import type { MarkdownPostProcessorContext } from 'obsidian';
import { RecipeBlock } from '../../src/block';
import { SessionStore } from '../../src/editor/session';
import type RecipeTablePlugin from '../../src/main';

const LINE = 2;
let lines: string[] = [];
let writes = 0;
let block: RecipeBlock | null = null;
/** Render like Obsidian's PDF export: inside an attached `.print` container. */
let printing = false;
const stale: RecipeBlock[] = [];

const editor = {
	lineCount: () => lines.length,
	getLine: (i: number) => lines[i] ?? '',
	replaceRange(text: string, from: { line: number }, to: { line: number }) {
		const ins = text === '' ? [] : text.replace(/\n$/, '').split('\n');
		lines.splice(from.line, to.line - from.line, ...ins);
		writes++;
		show();
		mount();
	},
	setCursor() {},
	focus() {},
};
const view = Object.assign(Object.create(MarkdownView.prototype) as MarkdownView, { file: { path: 'n.md' }, getMode: () => 'source', editor });
const app = {
	workspace: {
		iterateAllLeaves: (cb: (l: { view: unknown }) => void) => cb({ view }),
		openLinkText: () => Promise.resolve(),
		trigger: () => undefined,
	},
	vault: {},
};
const plugin: { app: typeof app; sessions: SessionStore } = { app, sessions: new SessionStore() };

function body(): string {
	const close = lines.indexOf('```', LINE + 1);
	return lines.slice(LINE + 1, close).join('\n');
}

function show(): void {
	const pre = document.getElementById('src');
	if (pre) pre.textContent = body();
}

function mount(attachNow = false): void {
	if (block) stale.push(block);
	const host = document.getElementById('host');
	if (!host) return;
	const el = document.createElement('div');
	el.className = 'block-language-recipe';
	const ctx = {
		sourcePath: 'n.md',
		getSectionInfo: () => ({ lineStart: LINE, lineEnd: lines.indexOf('```', LINE + 1), text: '' }),
	} as unknown as MarkdownPostProcessorContext;
	block = new RecipeBlock(plugin as unknown as RecipeTablePlugin, body(), el, ctx);
	if (!printing) block.load();
	const attach = () => host.replaceChildren(el);
	if (printing) {
		// Obsidian attaches the note's HTML before code block processors run.
		const box = document.createElement('div');
		box.className = 'print';
		box.appendChild(el);
		host.replaceChildren(box);
		block.load();
		return;
	}
	if (attachNow) attach();
	else queueMicrotask(attach);
}

declare global {
	interface Window {
		e2e: { load(src: string, print?: boolean): void; source(): string; writes(): number };
	}
}

window.e2e = {
	load(src: string, print = false) {
		printing = print;
		lines = ['# Note', '', '```recipe', ...src.split('\n'), '```', 'after'];
		writes = 0;
		plugin.sessions = new SessionStore();
		block = null;
		show();
		mount(true);
	},
	source: body,
	writes: () => writes,
};
