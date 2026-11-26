import { MarkdownView, TFile, type App, type Editor } from 'obsidian';
import { locate, replaceBody, sameBody } from './fence';

export type WriteResult = 'ok' | 'missing' | 'conflict';

/** An open editor for `path`, if any. Prefers one in source or Live Preview mode, or requires it. */
export function findEditor(app: App, path: string, sourceOnly = false): Editor | null {
	let found: Editor | null = null;
	let foundSource = false;
	app.workspace.iterateAllLeaves(leaf => {
		const v = leaf.view;
		if (!(v instanceof MarkdownView) || v.file?.path !== path || foundSource) return;
		const isSource = v.getMode() === 'source';
		if (sourceOnly && !isSource) return;
		found = v.editor;
		foundSource = isSource;
	});
	return found;
}

/**
 * Replace the lines between the fences of the block that opens on `lineStart`.
 * Uses the editor when the note is open, so Obsidian's own undo covers the change.
 * Otherwise writes through `vault.process`.
 * Refuses to write when the block moved or its text no longer matches `expected`.
 */
export async function writeBlock(app: App, path: string, lineStart: number, expected: string, next: string): Promise<WriteResult> {
	const editor = findEditor(app, path);
	if (editor) {
		const loc = locate(i => (i < editor.lineCount() ? editor.getLine(i) : undefined), editor.lineCount(), lineStart);
		if (!loc) return 'missing';
		if (!sameBody(loc.body, expected)) return 'conflict';
		editor.replaceRange(next === '' ? '' : next + '\n', { line: loc.open + 1, ch: 0 }, { line: loc.close, ch: 0 });
		return 'ok';
	}
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) return 'missing';
	let result: WriteResult = 'ok';
	await app.vault.process(file, text => {
		const r = replaceBody(text, lineStart, expected, next);
		if (r.ok) return r.text;
		result = r.reason;
		return text;
	});
	return result;
}
