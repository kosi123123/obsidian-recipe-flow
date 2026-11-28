import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditSession, IDLE_MS, SessionStore, type Writer } from '../src/editor/session';

type M = { text: string };

function setup(write?: Writer) {
	const store = new SessionStore();
	const calls: [string, string][] = [];
	const writer: Writer =
		write ??
		((_p, _l, expected, next) => {
			calls.push([expected, next]);
			return Promise.resolve('ok');
		});
	const s = new EditSession<M>(store, SessionStore.key('a.md', 3), 'a.md', 3, 'v0', { text: 'v0' }, m => m.text, writer);
	store.set(s);
	const statuses: string[] = [];
	s.view = { showStatus: st => statuses.push(st), detach: () => statuses.push('detached') };
	return { store, s, calls, statuses };
}

describe('EditSession', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('writes after 1 s of idle time', async () => {
		const { s, calls } = setup();
		s.model.text = 'v1';
		s.change();
		await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
		expect(calls).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		expect(calls).toEqual([['v0', 'v1']]);
		expect(s.base).toBe('v1');
	});

	it('never writes while a cell is being typed in', async () => {
		const { s, calls } = setup();
		s.caret = { cell: '0:0', offset: 0 };
		s.model.text = 'v1';
		s.change();
		await vi.advanceTimersByTimeAsync(5000);
		await s.flush();
		expect(calls).toEqual([]);
		s.commitTyping();
		await vi.advanceTimersByTimeAsync(IDLE_MS);
		expect(calls).toEqual([['v0', 'v1']]);
	});

	it('restarts the idle timer on every change', async () => {
		const { s, calls } = setup();
		s.model.text = 'v1';
		s.change();
		await vi.advanceTimersByTimeAsync(800);
		s.model.text = 'v2';
		s.change();
		await vi.advanceTimersByTimeAsync(800);
		expect(calls).toEqual([]);
		await vi.advanceTimersByTimeAsync(200);
		expect(calls).toEqual([['v0', 'v2']]);
	});

	it('sets base before the write resolves, so a synchronous re-render sees its own text', async () => {
		let seen = '';
		const { s } = setup(() => {
			seen = s.base;
			return Promise.resolve('ok');
		});
		s.model.text = 'v1';
		s.change();
		await s.flush();
		expect(seen).toBe('v1');
	});

	it('ending edit mode writes and drops the session', async () => {
		const { s, store, calls } = setup();
		s.model.text = 'v1';
		s.change();
		await s.end();
		expect(calls).toEqual([['v0', 'v1']]);
		expect(store.get(s.key)).toBeUndefined();
	});

	it('keeps the session while still editing', async () => {
		const { s, store } = setup();
		s.model.text = 'v1';
		s.change();
		await s.flush();
		expect(store.get(s.key)).toBe(s);
	});

	it('gives up and detaches on a conflict', async () => {
		const { s, store, statuses } = setup(() => Promise.resolve('conflict'));
		s.model.text = 'v1';
		s.change();
		await s.flush();
		expect(s.base).toBe('v0');
		expect(store.get(s.key)).toBeUndefined();
		expect(statuses).toContain('detached');
		expect(statuses.at(-1)).toBe('error');
	});

	it('skips the write when nothing changed', async () => {
		const { s, calls } = setup();
		s.change();
		await s.flush();
		expect(calls).toEqual([]);
	});
});
