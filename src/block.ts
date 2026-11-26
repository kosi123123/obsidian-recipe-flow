import { MarkdownRenderChild, setIcon, type MarkdownPostProcessorContext } from 'obsidian';
import type RecipeTablePlugin from './main';
import { EditSession, SAVED_MS, SessionStore, type SessionView, type Status } from './editor/session';
import { sameBody } from './fence';
import { writeBlock } from './save';
import { order, parseKey, parseSpike, renderTable, serializeSpike, type SpikeModel } from './spike-table';

type Session = EditSession<SpikeModel>;

/** An event target as an Element, in any window (popouts have their own Element). */
function asEl(t: EventTarget | null): Element | null {
	const n = t as Node | null;
	return n?.instanceOf(Element) ? n : null;
}

/** Text spans that take typing. */
function asTxt(t: EventTarget | null): HTMLElement | null {
	const n = t as Node | null;
	return n?.instanceOf(HTMLElement) && n.hasClass('rf-txt') ? n : null;
}

/** Where a block can't be edited (embeds, canvas). */
const READ_ONLY_HOSTS = '.markdown-embed, .internal-embed, .canvas-node';

/** One rendered ```recipe block. Rebuilt by Obsidian whenever the block's text changes. */
export class RecipeBlock extends MarkdownRenderChild implements SessionView {
	private readonly root: HTMLElement;
	private model: SpikeModel;
	private session: Session | null = null;
	private statusEl: HTMLElement | null = null;
	private statusTimer: number | null = null;
	private readOnly = false;

	constructor(
		private readonly plugin: RecipeTablePlugin,
		private readonly source: string,
		containerEl: HTMLElement,
		private readonly ctx: MarkdownPostProcessorContext,
	) {
		super(containerEl);
		this.root = containerEl.createDiv({ cls: 'rf' });
		this.model = parseSpike(source);
	}

	override onload(): void {
		this.restoreSession();
		this.bindEvents();
		this.render();
	}

	override onunload(): void {
		if (this.s?.view === this) this.s.view = null;
		if (this.statusTimer !== null) window.clearTimeout(this.statusTimer);
	}

	// ---------- session ----------

	/**
	 * The edit session, while this block still owns it. When Obsidian rebuilds a block,
	 * the new one takes the session over, but Obsidian unloads the old one only later.
	 * Until then the old block's listeners still fire, so they must find no session.
	 */
	private get s(): Session | null {
		if (this.session && this.session.view !== this) this.session = null;
		return this.session;
	}

	private set s(v: Session | null) {
		this.session = v;
	}

	private lineStart(): number | null {
		return this.ctx.getSectionInfo(this.containerEl)?.lineStart ?? null;
	}

	private restoreSession(): void {
		const line = this.lineStart();
		if (line === null) return;
		const key = SessionStore.key(this.ctx.sourcePath, line);
		const s = this.plugin.sessions.get<SpikeModel>(key);
		if (!s || (!s.editing && !s.pending)) return;
		if (!sameBody(s.base, this.source)) {
			// The text changed outside the plugin. The note wins.
			this.plugin.sessions.delete(key);
			return;
		}
		// The text is our own last write: keep the in-memory model, skip the parse result.
		this.s = s;
		this.model = s.model;
		s.view = this;
	}

	private startEditing(focusCell?: string): void {
		if (this.s?.editing) return;
		// Embeds and canvas get the pencil hidden by CSS, so this check is a backstop.
		// It runs on click, when the block is surely attached.
		const line = this.readOnly || this.root.closest(READ_ONLY_HOSTS) ? null : this.lineStart();
		if (line === null) {
			this.readOnly = true;
			this.render();
			return;
		}
		const key = SessionStore.key(this.ctx.sourcePath, line);
		const s: Session = new EditSession(
			this.plugin.sessions,
			key,
			this.ctx.sourcePath,
			line,
			this.source,
			this.model,
			serializeSpike,
			(path, lineStart, expected, next) => writeBlock(this.plugin.app, path, lineStart, expected, next),
		);
		this.plugin.sessions.set(s);
		this.s = s;
		s.view = this;
		if (focusCell) {
			s.selected = [focusCell];
			s.caret = { cell: focusCell, offset: Infinity };
		}
		this.render();
	}

	private stopEditing(): void {
		const s = this.s;
		if (!s) return;
		this.commitCaret();
		void s.end().then(() => {
			if (!s.editing) {
				this.s = null;
				this.render();
			}
		});
		this.render();
	}

	detach(): void {
		this.s = null;
		this.model = parseSpike(this.source);
		this.render();
	}

	// ---------- rendering ----------

	private get editing(): boolean {
		return !!this.s?.editing;
	}

	private render(): void {
		const scroller = this.root.querySelector<HTMLElement>('.rf-scroll');
		// A detached scroller reads 0. Only trust one that is in the document.
		const live = scroller?.isConnected ? scroller : null;
		const sx = live ? live.scrollLeft : (this.s?.scrollLeft ?? 0);
		const editing = this.editing;
		const m = this.model;
		this.root.empty();
		this.root.toggleClass('rf-editing', editing);
		this.root.toggleClass('rf-ro', this.readOnly);

		const head = this.root.createDiv({ cls: 'rf-head' });
		head.createDiv({ cls: 'rf-title', text: m.title || 'Untitled recipe' });
		head.createSpan({ cls: 'rf-meta', text: m.serves ? 'Serves ' + m.serves : '' });
		this.statusEl = head.createSpan({ cls: 'rf-status' });
		// Shown by CSS in embeds and canvas, and when the block can't be located.
		head.createSpan({ cls: 'rf-hint', text: 'Open note to edit' });
		if (!this.readOnly) {
			const btn = head.createEl('button', {
				cls: 'rf-icon',
				attr: { 'data-act': 'toggle', 'aria-label': editing ? 'Done editing' : 'Edit recipe' },
			});
			setIcon(btn, editing ? 'check' : 'pencil');
		}

		const scroll = this.root.createDiv({ cls: 'rf-scroll' });
		const wrap = scroll.createDiv({ cls: 'rf-wrap' });
		renderTable(wrap, m, editing);
		if (this.s && live) this.s.scrollLeft = sx;
		// Obsidian often hands over a detached element, where scrollLeft does nothing.
		if (sx) this.afterAttach(() => (scroll.scrollLeft = sx));

		if (editing) {
			const bar = this.root.createDiv({ cls: 'rf-bar', attr: { role: 'toolbar', 'aria-label': 'Edit recipe' } });
			bar.createSpan({ cls: 'rf-sp' });
			const done = bar.createEl('button', { cls: 'rf-done', attr: { 'data-act': 'toggle' } });
			setIcon(done, 'check');
			done.createSpan({ text: 'Done' });
			for (const k of this.s?.selected ?? []) this.td(k)?.addClass('rf-sel');
		}

		const s = this.s;
		if (s?.pending) this.showStatus('editing');
		else if (s && Date.now() - s.savedAt < SAVED_MS) this.showStatus('saved', undefined, SAVED_MS - (Date.now() - s.savedAt));
		const caret = s?.caret;
		const one = s?.focused && s.selected.length === 1 ? s.selected[0] : undefined;
		if (caret) this.afterAttach(() => this.focusCaret(caret.cell, caret.offset));
		else if (one) this.afterAttach(() => this.td(one)?.focus({ preventScroll: true }));
	}

	/** Run now if the block is in the document, otherwise on a later frame once it is. */
	private afterAttach(fn: () => void, tries = 30): void {
		if (this.root.isConnected) {
			fn();
			return;
		}
		if (tries <= 0) return;
		const win = this.root.win;
		const id = win.requestAnimationFrame(() => this.afterAttach(fn, tries - 1));
		this.register(() => win.cancelAnimationFrame(id));
	}

	showStatus(status: Status, text?: string, ms?: number): void {
		const el = this.statusEl;
		if (!el) return;
		if (this.statusTimer !== null) window.clearTimeout(this.statusTimer);
		this.statusTimer = null;
		el.className = 'rf-status';
		el.textContent = '';
		if (status === 'idle') return;
		el.textContent = text ?? (status === 'editing' ? 'Editing' : status === 'saved' ? 'Saved' : '');
		el.addClass(status === 'editing' ? 'on' : 'saved');
		if (status !== 'editing') {
			this.statusTimer = window.setTimeout(() => this.showStatus('idle'), ms ?? (status === 'error' ? 3000 : SAVED_MS));
		}
	}

	private td(k: string): HTMLElement | null {
		return this.root.querySelector<HTMLElement>(`td[data-k="${k}"]`);
	}

	// ---------- typing ----------

	private focusCaret(k: string, offset: number): void {
		const el = this.td(k)?.querySelector<HTMLElement>('.rf-txt');
		if (!el) return;
		const td = el.parentElement;
		td?.addClass('rf-ed');
		td?.removeClass('rf-sel');
		el.contentEditable = 'plaintext-only';
		if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
		el.spellcheck = false;
		el.focus({ preventScroll: true });
		const t = el.firstChild;
		const len = t?.textContent?.length ?? 0;
		const range = el.doc.createRange();
		if (t) range.setStart(t, Math.min(offset, len));
		else range.setStart(el, 0);
		range.collapse(true);
		const sel = el.win.getSelection();
		sel?.removeAllRanges();
		sel?.addRange(range);
		if (td) this.reveal(td);
	}

	/**
	 * Bring a cell into view without the jump back to the left edge. Browsers scroll a
	 * sticky cell (the ingredient column) to where it would sit unstuck, which is column 0.
	 */
	private reveal(td: HTMLElement): void {
		const sc = this.root.querySelector<HTMLElement>('.rf-scroll');
		if (!sc) return;
		const keep = sc.scrollLeft;
		td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		sc.scrollLeft = keep;
		if (td.hasClass('rf-i')) return;
		const box = sc.getBoundingClientRect();
		const r = td.getBoundingClientRect();
		const stuck = td.parentElement?.querySelector<HTMLElement>('.rf-i')?.getBoundingClientRect().width ?? 0;
		if (r.left < box.left + stuck) sc.scrollLeft -= box.left + stuck - r.left;
		else if (r.right > box.right) sc.scrollLeft += r.right - box.right;
	}

	private startTyping(k: string): void {
		const s = this.s;
		if (!s) return;
		if (s.caret?.cell === k) return;
		this.commitCaret();
		s.selected = [k];
		s.caret = { cell: k, offset: Infinity };
		this.render();
	}

	/** End typing in the current cell, if any. */
	private commitCaret(): void {
		const s = this.s;
		if (!s?.caret) return;
		s.commitTyping();
	}

	private setCell(k: string, text: string): void {
		const [r, c] = parseKey(k);
		const row = this.model.rows[r];
		if (!row) return;
		while (row.length <= c) row.push('');
		row[c] = text.replace(/\s+/g, ' ');
		this.s?.change();
	}

	// ---------- events ----------

	private bindEvents(): void {
		const root = this.root;
		// In Live Preview, keep clicks and keys inside the block away from CodeMirror,
		// so the editor cursor doesn't jump into the code block.
		for (const type of ['pointerdown', 'mousedown', 'keydown'] as const) {
			this.registerDomEvent(root, type, e => {
				if (this.editing || type !== 'keydown') e.stopPropagation();
			});
		}
		this.registerDomEvent(root, 'mousedown', e => {
			if (asEl(e.target)?.closest('button')) e.preventDefault();
		});
		this.registerDomEvent(root, 'click', e => this.onClick(e));
		this.registerDomEvent(root, 'dblclick', e => {
			const td = this.cellFrom(e.target);
			if (td && !this.editing && !this.readOnly) this.startEditing(td);
		});
		this.registerDomEvent(root, 'input', e => {
			const s = this.s;
			const txt = asTxt(e.target);
			if (s?.caret && txt) this.setCell(s.caret.cell, txt.textContent ?? '');
		});
		this.registerDomEvent(root, 'focusout', e => {
			const s = this.s;
			if (!s?.caret || !asTxt(e.target)) return;
			// Re-renders also blur the cell. Only commit when focus really left it.
			const cell = s.caret.cell;
			window.setTimeout(() => {
				if (this.s !== s || s.caret?.cell !== cell) return;
				const a = this.root.doc.activeElement;
				if (a && this.td(cell)?.contains(a)) return;
				this.commitCaret();
				this.render();
			}, 0);
		});
		this.registerDomEvent(root, 'focusin', () => {
			if (this.s) this.s.focused = true;
		});
		this.registerDomEvent(root, 'keydown', e => this.onKey(e));
		this.registerDomEvent(
			root,
			'scroll',
			e => {
				const el = asEl(e.target);
				if (this.s && el?.hasClass('rf-scroll')) this.s.scrollLeft = el.scrollLeft;
			},
			true,
		);
		// A click outside the block writes pending changes.
		this.registerDomEvent(
			root.doc,
			'pointerdown',
			e => {
				const s = this.s;
				if (!s || !root.isConnected || root.contains(e.target as Node | null)) return;
				s.focused = false;
				this.commitCaret();
				void s.flush();
				this.render();
			},
			true,
		);
	}

	private cellFrom(t: EventTarget | null): string | null {
		return asEl(t)?.closest<HTMLElement>('td.rf-c')?.dataset.k ?? null;
	}

	private onClick(e: MouseEvent): void {
		const t = asEl(e.target);
		const act = t?.closest<HTMLElement>('[data-act]')?.dataset.act;
		if (act === 'toggle') {
			if (this.editing) this.stopEditing();
			else this.startEditing();
			return;
		}
		const k = this.cellFrom(t);
		if (k && this.editing) this.startTyping(k);
	}

	private onKey(e: KeyboardEvent): void {
		const s = this.s;
		if (!s?.editing) return;
		if (s.caret) {
			const k = s.caret.cell;
			if (e.key === 'Enter' && !e.isComposing) {
				e.preventDefault();
				this.commitCaret();
				this.render();
				this.td(k)?.focus();
			} else if (e.key === 'Escape') {
				e.preventDefault();
				this.commitCaret();
				void s.flush();
				this.render();
				this.td(k)?.focus();
			} else if (e.key === 'Tab') {
				e.preventDefault();
				const o = order(this.model);
				const i = o.indexOf(k);
				const next = o[(i + (e.shiftKey ? -1 : 1) + o.length) % o.length];
				if (next) this.startTyping(next);
			}
			return;
		}
		if (e.key === 'Escape') {
			e.preventDefault();
			this.stopEditing();
		} else if (e.key === 'Enter' && s.selected.length === 1 && s.selected[0]) {
			e.preventDefault();
			this.startTyping(s.selected[0]);
		}
	}
}
