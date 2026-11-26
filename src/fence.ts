// Pure helpers for finding a ```recipe block in note text and swapping its body.
// No Obsidian imports, so Vitest runs them directly.

export const LANG = 'recipe';

const OPEN = new RegExp(String.raw`^\s*(\`{3,}|~{3,})\s*` + LANG + String.raw`\s*$`);

export type LineAt = (i: number) => string | undefined;

export interface Located {
	/** Line of the opening fence. */
	open: number;
	/** Line of the closing fence. */
	close: number;
	/** Lines between the fences, joined with \n. */
	body: string;
}

/** Find the block whose opening fence sits on `lineStart`. */
export function locate(line: LineAt, count: number, lineStart: number): Located | null {
	const m = OPEN.exec(line(lineStart) ?? '');
	const fence = m?.[1];
	if (!fence) return null;
	const ch = fence.charAt(0);
	const body: string[] = [];
	for (let i = lineStart + 1; i < count; i++) {
		const raw = line(i) ?? '';
		const t = raw.trim();
		if (t.length >= fence.length && t === ch.repeat(t.length)) {
			return { open: lineStart, close: i, body: body.join('\n') };
		}
		body.push(raw);
	}
	return null;
}

/** Bodies match when they differ only in trailing spaces and trailing blank lines. */
export function sameBody(a: string, b: string): boolean {
	return norm(a) === norm(b);
}

function norm(s: string): string {
	return s
		.split(/\r?\n/)
		.map(l => l.trimEnd())
		.join('\n')
		.replace(/\n+$/, '');
}

export type ReplaceResult = { ok: true; text: string } | { ok: false; reason: 'missing' | 'conflict' };

/**
 * Replace the body of the block at `lineStart` in a whole note.
 * Refuses when the fence moved (`missing`) or the body no longer matches `expected` (`conflict`).
 */
export function replaceBody(text: string, lineStart: number, expected: string, next: string): ReplaceResult {
	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const lines = text.split(/\r?\n/);
	const loc = locate(i => lines[i], lines.length, lineStart);
	if (!loc) return { ok: false, reason: 'missing' };
	if (!sameBody(loc.body, expected)) return { ok: false, reason: 'conflict' };
	const nextLines = next === '' ? [] : next.split('\n');
	lines.splice(loc.open + 1, loc.close - loc.open - 1, ...nextLines);
	return { ok: true, text: lines.join(eol) };
}
