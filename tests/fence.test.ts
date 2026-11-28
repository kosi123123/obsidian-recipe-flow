import { describe, expect, it } from 'vitest';
import { locate, replaceBody, sameBody } from '../src/fence';

const note = ['# Carbonara', '', 'Intro.', '```recipe', 'title: A', '1 egg | Whisk', '```', '', 'After.'].join('\n');

describe('locate', () => {
	const lines = note.split('\n');
	const at = (i: number) => lines[i];
	it('finds the block on its opening line', () => {
		expect(locate(at, lines.length, 3)).toEqual({ open: 3, close: 6, body: 'title: A\n1 egg | Whisk' });
	});
	it('refuses a line that is not a recipe fence', () => {
		expect(locate(at, lines.length, 2)).toBeNull();
	});
	it('needs a closing fence at least as long as the opening one', () => {
		const l = ['````recipe', 'a', '```', 'b', '````'];
		expect(locate(i => l[i], l.length, 0)?.body).toBe('a\n```\nb');
	});
	it('accepts tilde fences and refuses other languages', () => {
		const l = ['~~~recipe', 'a', '~~~', '```js', 'x', '```'];
		expect(locate(i => l[i], l.length, 0)?.close).toBe(2);
		expect(locate(i => l[i], l.length, 3)).toBeNull();
	});
	it('returns null for an unclosed block', () => {
		const l = ['```recipe', 'a'];
		expect(locate(i => l[i], l.length, 0)).toBeNull();
	});
});

describe('sameBody', () => {
	it('ignores trailing spaces and trailing blank lines', () => {
		expect(sameBody('a  \nb\n\n', 'a\nb')).toBe(true);
		expect(sameBody('a\r\nb', 'a\nb')).toBe(true);
		expect(sameBody('a\nb', 'a\nc')).toBe(false);
	});
});

describe('replaceBody', () => {
	it('replaces only the lines between the fences', () => {
		const r = replaceBody(note, 3, 'title: A\n1 egg | Whisk', 'title: B\n2 eggs | Whisk\n1 yolk | ^');
		expect(r).toEqual({
			ok: true,
			text: ['# Carbonara', '', 'Intro.', '```recipe', 'title: B', '2 eggs | Whisk', '1 yolk | ^', '```', '', 'After.'].join('\n'),
		});
	});
	it('handles an empty body both ways', () => {
		const empty = 'x\n```recipe\n```\ny';
		const filled = replaceBody(empty, 1, '', 'title: A');
		expect(filled).toEqual({ ok: true, text: 'x\n```recipe\ntitle: A\n```\ny' });
		expect(replaceBody('x\n```recipe\ntitle: A\n```\ny', 1, 'title: A', '')).toEqual({ ok: true, text: empty });
	});
	it('keeps CRLF line endings', () => {
		const crlf = note.replace(/\n/g, '\r\n');
		const r = replaceBody(crlf, 3, 'title: A\n1 egg | Whisk', 'title: B');
		expect(r.ok && r.text).toBe(['# Carbonara', '', 'Intro.', '```recipe', 'title: B', '```', '', 'After.'].join('\r\n'));
	});
	it('refuses when the block moved', () => {
		expect(replaceBody(note, 2, 'title: A\n1 egg | Whisk', 'x')).toEqual({ ok: false, reason: 'missing' });
	});
	it('refuses when the text changed underneath', () => {
		expect(replaceBody(note, 3, 'title: Z', 'x')).toEqual({ ok: false, reason: 'conflict' });
	});
});
