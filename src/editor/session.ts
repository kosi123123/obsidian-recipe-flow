// Edit state per block. It lives in a plugin-level map, so it survives the
// re-render Obsidian does every time the block's text changes.

export const IDLE_MS = 1000;
export const SAVED_MS = 1600;

/** The cell being typed in. `cell` is a renderer-defined key. */
export interface Caret {
	cell: string;
	offset: number;
}

export type Status = 'idle' | 'editing' | 'saved' | 'error';

export type Writer = (path: string, lineStart: number, expected: string, next: string) => Promise<'ok' | 'missing' | 'conflict'>;

/** What a mounted block exposes to its session. */
export interface SessionView {
	showStatus(status: Status, text?: string): void;
	/** The session gave up (the note changed underneath it). Re-render from the file. */
	detach(): void;
}

export class EditSession<T> {
	editing = true;
	/** Set while a cell is being typed in. The session never writes while this is set. */
	caret: Caret | null = null;
	selected: string[] = [];
	/** Focus was inside the block. A re-render puts it back on the selected cell. */
	focused = false;
	scrollLeft = 0;
	pending = false;
	savedAt = 0;
	view: SessionView | null = null;
	/** Undo and redo snapshots of the model, newest last. */
	readonly undo: string[] = [];
	readonly redo: string[] = [];
	/** Snapshot taken when typing started, pushed to undo if the text changed. */
	typingFrom: string | null = null;
	typingOrig = '';
	#timer: number | null = null;

	readonly #store: SessionStore;
	readonly #serialize: (m: T) => string;
	readonly #write: Writer;

	constructor(
		store: SessionStore,
		readonly key: string,
		readonly path: string,
		readonly lineStart: number,
		/** Body text as it stands in the note: the source we rendered from, or our last write. */
		public base: string,
		public model: T,
		serialize: (m: T) => string,
		write: Writer,
	) {
		this.#store = store;
		this.#serialize = serialize;
		this.#write = write;
	}

	/** Record the model as it was before an edit. Clears redo. Keeps the last 100. */
	record(before: string): void {
		this.undo.push(before);
		if (this.undo.length > 100) this.undo.shift();
		this.redo.length = 0;
	}

	/** The model changed. */
	change(): void {
		this.pending = true;
		this.#clearTimer();
		this.view?.showStatus('editing');
		if (!this.caret) this.#schedule();
	}

	/** Typing in a cell ended (blur, Enter, Tab, Esc). The idle timer may now write. */
	commitTyping(): void {
		this.caret = null;
		if (this.pending) this.#schedule();
	}

	/** Write now unless a cell is being typed in. */
	async flush(): Promise<void> {
		this.#clearTimer();
		if (!this.pending || this.caret) return;
		const next = this.#serialize(this.model);
		const prev = this.base;
		this.pending = false;
		if (next === prev) {
			this.#afterWrite();
			return;
		}
		// Set before writing: the editor re-renders the block synchronously,
		// and the new block must recognise the text as our own write.
		this.base = next;
		const res = await this.#write(this.path, this.lineStart, prev, next);
		if (res === 'ok') {
			this.savedAt = Date.now();
			this.view?.showStatus('saved');
			this.#afterWrite();
			return;
		}
		this.base = prev;
		this.#store.delete(this.key);
		const view = this.view;
		this.view = null;
		view?.detach();
		view?.showStatus('error', res === 'conflict' ? 'Note changed, not saved' : 'Block moved, not saved');
	}

	/** Leave edit mode and write. */
	end(): Promise<void> {
		this.editing = false;
		this.focused = false;
		this.caret = null;
		this.selected = [];
		return this.flush();
	}

	#afterWrite(): void {
		if (!this.editing && !this.pending) this.#store.delete(this.key);
	}

	#schedule(): void {
		this.#clearTimer();
		this.#timer = window.setTimeout(() => {
			this.#timer = null;
			void this.flush();
		}, IDLE_MS);
	}

	#clearTimer(): void {
		if (this.#timer !== null) window.clearTimeout(this.#timer);
		this.#timer = null;
	}

	dispose(): void {
		this.#clearTimer();
	}
}

export class SessionStore {
	#map = new Map<string, EditSession<unknown>>();

	static key(path: string, lineStart: number): string {
		return path + '\n' + String(lineStart);
	}

	get<T>(key: string): EditSession<T> | undefined {
		return this.#map.get(key) as EditSession<T> | undefined;
	}

	set<T>(s: EditSession<T>): void {
		this.#map.get(s.key)?.dispose();
		this.#map.set(s.key, s as EditSession<unknown>);
	}

	delete(key: string): void {
		this.#map.get(key)?.dispose();
		this.#map.delete(key);
	}

	/** On plugin unload: write whatever is pending, typed text included. */
	flushAll(): void {
		for (const s of this.#map.values()) {
			s.caret = null;
			void s.flush();
			s.dispose();
		}
		this.#map.clear();
	}
}
