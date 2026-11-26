import { Keymap, MarkdownRenderChild, setIcon, type HoverParent, type HoverPopover, type MarkdownPostProcessorContext } from 'obsidian';
import type RecipeTablePlugin from './main';
import { EditSession, SAVED_MS, SessionStore, type SessionView, type Status } from './editor/session';
import { sameBody } from './fence';
import { parse, serialize, type ParseError } from './grid';
import { EMPTY_CHIP } from './inline';
import { addIng, grid, layout, type Cell, type Layout, type Recipe } from './model';
import { readingOrder, related, renderError, renderHead, renderTable } from './render';
import { findEditor, writeBlock } from './save';

type Session = EditSession<Recipe>;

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

/** Where a block can't be edited (embeds, canvas, hover previews). */
const READ_ONLY_HOSTS = '.markdown-embed, .internal-embed, .canvas-node';

/** One rendered ```recipe block. Rebuilt by Obsidian whenever the block's text changes. */
export class RecipeBlock extends MarkdownRenderChild implements SessionView, HoverParent {
	hoverPopover: HoverPopover | null = null;
	#root: HTMLElement;
	#model: Recipe;
	#error: ParseError | null = null;
	#session: Session | null = null;
	#L: Layout = { n: 0, maxCol: 0, cells: [] };
	#G: (Cell | null)[][] = [];
	#statusEl: HTMLElement | null = null;
	#statusTimer: number | null = null;
	#readOnly = false;
	#born: string | null = null;
	#hlKey: string | null = null;

	readonly #plugin: RecipeTablePlugin;
	readonly #source: string;
	readonly #ctx: MarkdownPostProcessorContext;

	constructor(plugin: RecipeTablePlugin, source: string, containerEl: HTMLElement, ctx: MarkdownPostProcessorContext) {
		super(containerEl);
		this.#plugin = plugin;
		this.#source = source;
		this.#ctx = ctx;
		this.#root = containerEl.createDiv({ cls: 'rf' });
		const r = parse(source);
		this.#model = r.ok ? r.recipe : { title: '', serves: '', ings: [], steps: [] };
		this.#error = r.ok ? null : r.error;
	}

	override onload(): void {
		this.#restoreSession();
		this.#bindEvents();
		this.#render();
	}

	override onunload(): void {
		if (this.#s?.view === this) this.#s.view = null;
		if (this.#statusTimer !== null) window.clearTimeout(this.#statusTimer);
	}

	// ---------- session ----------

	/**
	 * The edit session, while this block still owns it. When Obsidian rebuilds a block,
	 * the new one takes the session over, but Obsidian unloads the old one only later.
	 * Until then the old block's listeners still fire, so they must find no session.
	 */
	get #s(): Session | null {
		if (this.#session && this.#session.view !== this) this.#session = null;
		return this.#session;
	}

	set #s(v: Session | null) {
		this.#session = v;
	}

	#lineStart(): number | null {
		return this.#ctx.getSectionInfo(this.containerEl)?.lineStart ?? null;
	}

	#restoreSession(): void {
		const line = this.#lineStart();
		if (line === null) return;
		const key = SessionStore.key(this.#ctx.sourcePath, line);
		const s = this.#plugin.sessions.get<Recipe>(key);
		if (!s || (!s.editing && !s.pending)) return;
		if (!sameBody(s.base, this.#source)) {
			// The text changed outside the plugin. The note wins.
			this.#plugin.sessions.delete(key);
			return;
		}
		// The text is our own last write: keep the in-memory model and its ids.
		this.#s = s;
		this.#model = s.model;
		this.#error = null;
		s.view = this;
	}

	#startEditing(typeIn?: string): void {
		if (this.#s?.editing || this.#error) return;
		// Embeds and canvas get the pencil hidden by CSS, so this check is a backstop.
		// It runs on click, when the block is surely attached.
		const line = this.#readOnly || this.#root.closest(READ_ONLY_HOSTS) ? null : this.#lineStart();
		if (line === null) {
			this.#readOnly = true;
			this.#render();
			return;
		}
		const s: Session = new EditSession(
			this.#plugin.sessions,
			SessionStore.key(this.#ctx.sourcePath, line),
			this.#ctx.sourcePath,
			line,
			this.#source,
			this.#model,
			serialize,
			(path, lineStart, expected, next) => writeBlock(this.#plugin.app, path, lineStart, expected, next),
		);
		this.#plugin.sessions.set(s);
		this.#s = s;
		s.view = this;
		if (typeIn) {
			s.selected = [typeIn];
			s.caret = { cell: typeIn, offset: Infinity };
		}
		this.#render();
	}

	#stopEditing(): void {
		const s = this.#s;
		if (!s) return;
		this.#commitCaret();
		void s.end().then(() => {
			if (!s.editing && this.#session === s) {
				this.#s = null;
				this.#render();
			}
		});
		this.#render();
	}

	detach(): void {
		this.#s = null;
		const r = parse(this.#source);
		this.#model = r.ok ? r.recipe : { title: '', serves: '', ings: [], steps: [] };
		this.#error = r.ok ? null : r.error;
		this.#render();
	}

	// ---------- rendering ----------

	get #editing(): boolean {
		return !!this.#s?.editing;
	}

	#render(): void {
		const scroller = this.#root.querySelector<HTMLElement>('.rf-scroll');
		// A detached scroller reads 0. Only trust one that is in the document.
		const live = scroller?.isConnected ? scroller : null;
		const sx = live ? live.scrollLeft : (this.#s?.scrollLeft ?? 0);
		const editing = this.#editing;
		const s = this.#s;
		this.#root.empty();
		this.#root.toggleClass('rf-editing', editing);
		this.#root.toggleClass('rf-ro', this.#readOnly);
		this.#hlKey = null;

		if (this.#error) {
			const line = this.#lineStart();
			renderError(this.#root, this.#error, line === null ? null : line + 1 + this.#error.line);
			this.#statusEl = null;
			return;
		}

		const m = this.#model;
		this.#statusEl = renderHead(this.#root, { title: m.title, serves: m.serves, editing, readOnly: this.#readOnly, icon: setIcon });
		this.#L = layout(m);
		this.#G = grid(this.#L);
		const scroll = renderTable(this.#root, this.#L, this.#G, {
			editing,
			selected: new Set(s?.selected ?? []),
			typing: s?.caret?.cell ?? null,
			born: this.#born,
			icon: setIcon,
		});
		this.#born = null;
		if (s && live) s.scrollLeft = sx;
		// Obsidian often hands over a detached element, where scrollLeft does nothing.
		if (sx) this.#afterAttach(() => (scroll.scrollLeft = sx));

		if (editing) {
			const bar = this.#root.createDiv({ cls: 'rf-bar', attr: { role: 'toolbar', 'aria-label': 'Edit recipe' } });
			bar.createSpan({ cls: 'rf-sp' });
			const done = bar.createEl('button', { cls: 'rf-done', attr: { 'data-act': 'toggle' } });
			setIcon(done, 'check');
			done.createSpan({ text: 'Done' });
		}

		if (s?.pending) this.showStatus('editing');
		else if (s && Date.now() - s.savedAt < SAVED_MS) this.showStatus('saved', undefined, SAVED_MS - (Date.now() - s.savedAt));
		const caret = s?.caret;
		const one = s?.focused && s.selected.length === 1 ? s.selected[0] : undefined;
		if (caret) this.#afterAttach(() => this.#focusCaret(caret.cell, caret.offset));
		else if (one) this.#afterAttach(() => this.#td(one)?.focus({ preventScroll: true }));
	}

	/** Run now if the block is in the document, otherwise on a later frame once it is. */
	#afterAttach(fn: () => void, tries = 30): void {
		if (this.#root.isConnected) {
			fn();
			return;
		}
		if (tries <= 0) return;
		const win = this.#root.win;
		const id = win.requestAnimationFrame(() => this.#afterAttach(fn, tries - 1));
		this.register(() => win.cancelAnimationFrame(id));
	}

	showStatus(status: Status, text?: string, ms?: number): void {
		const el = this.#statusEl;
		if (!el) return;
		if (this.#statusTimer !== null) window.clearTimeout(this.#statusTimer);
		this.#statusTimer = null;
		el.className = 'rf-status';
		el.textContent = '';
		if (status === 'idle') return;
		el.textContent = text ?? (status === 'editing' ? 'Editing' : status === 'saved' ? 'Saved' : '');
		el.addClass(status === 'editing' ? 'on' : 'saved');
		if (status !== 'editing') {
			this.#statusTimer = window.setTimeout(() => this.showStatus('idle'), ms ?? (status === 'error' ? 3000 : SAVED_MS));
		}
	}

	#td(k: string): HTMLElement | null {
		return this.#root.querySelector<HTMLElement>(`td[data-k="${k}"]`);
	}

	/** Highlight what feeds a step, or an ingredient's path to the final step. */
	#highlight(k: string | null): void {
		if (k === this.#hlKey) return;
		this.#hlKey = k;
		this.#root.querySelectorAll('.rf-hl').forEach(x => x.removeClass('rf-hl'));
		if (!k) return;
		for (const x of related(this.#L, k)) this.#td(x)?.addClass('rf-hl');
	}

	// ---------- typing ----------

	#obj(k: string): { t: string } | undefined {
		const id = k.slice(2);
		return k.startsWith('i:') ? this.#model.ings.find(g => g.id === id) : this.#model.steps.find(st => st.id === id);
	}

	#focusCaret(k: string, offset: number): void {
		const el = this.#td(k)?.querySelector<HTMLElement>('.rf-txt');
		if (!el) return;
		const td = el.parentElement;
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
		if (td) this.#reveal(td);
	}

	/**
	 * Bring a cell into view without the jump back to the left edge. Browsers scroll a
	 * sticky cell (the ingredient column) to where it would sit unstuck, which is column 0.
	 */
	#reveal(td: HTMLElement): void {
		const sc = this.#root.querySelector<HTMLElement>('.rf-scroll');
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

	#startTyping(k: string): void {
		const s = this.#s;
		if (!s || s.caret?.cell === k) return;
		this.#commitCaret();
		if (!this.#obj(k)) return;
		s.selected = [k];
		s.caret = { cell: k, offset: Infinity };
		this.#render();
	}

	/** End typing in the current cell: tidy its text, then let the idle timer write. */
	#commitCaret(): void {
		const s = this.#s;
		if (!s?.caret) return;
		const o = this.#obj(s.caret.cell);
		if (o) {
			const tidy = o.t.replace(EMPTY_CHIP, '').replace(/\s+/g, ' ').trim();
			if (tidy !== o.t) {
				o.t = tidy;
				s.change();
			}
		}
		s.commitTyping();
	}

	/** The empty state: enter edit mode with a first ingredient to type in. */
	#addFirst(): void {
		if (!this.#s?.editing) this.#startEditing();
		const s = this.#s;
		if (!s) return;
		const id = addIng(this.#model, this.#model.ings.length - 1);
		this.#born = 'i:' + id;
		s.change();
		this.#startTyping('i:' + id);
	}

	// ---------- links ----------

	#onLink(a: HTMLElement, e: MouseEvent): void {
		e.preventDefault();
		e.stopPropagation();
		const href = a.dataset.href;
		if (!href || this.#editing) return;
		void this.#plugin.app.workspace.openLinkText(href, this.#ctx.sourcePath, Keymap.isModEvent(e));
	}

	/** In Live Preview, put the editor cursor on the faulty line so the source shows. */
	#showErrorLine(): void {
		const line = this.#lineStart();
		const editor = findEditor(this.#plugin.app, this.#ctx.sourcePath, true);
		if (line === null || !editor || !this.#error) return;
		editor.setCursor({ line: line + this.#error.line, ch: 0 });
		editor.focus();
	}

	// ---------- events ----------

	#bindEvents(): void {
		const root = this.#root;
		// In Live Preview, keep clicks and keys inside the block away from CodeMirror,
		// so the editor cursor doesn't jump into the code block.
		for (const type of ['pointerdown', 'mousedown', 'keydown'] as const) {
			this.registerDomEvent(root, type, e => {
				if (this.#editing || type !== 'keydown') e.stopPropagation();
			});
		}
		this.registerDomEvent(root, 'mousedown', e => {
			if (asEl(e.target)?.closest('button')) e.preventDefault();
		});
		this.registerDomEvent(root, 'click', e => this.#onClick(e));
		this.registerDomEvent(root, 'dblclick', e => {
			const k = this.#cellFrom(e.target);
			if (k && !this.#editing && !this.#readOnly) this.#startEditing(k);
		});
		this.registerDomEvent(root, 'mouseover', e => {
			const a = asEl(e.target)?.closest<HTMLElement>('a.internal-link');
			if (!a || this.#editing) return;
			e.stopPropagation();
			this.#plugin.app.workspace.trigger('hover-link', {
				event: e,
				source: 'preview',
				hoverParent: this,
				targetEl: a,
				linktext: a.dataset.href,
				sourcePath: this.#ctx.sourcePath,
			});
		});
		this.registerDomEvent(root, 'pointerover', e => {
			if (e.pointerType === 'mouse') this.#highlight(this.#cellFrom(e.target));
		});
		this.registerDomEvent(root, 'pointerleave', e => {
			if (e.pointerType === 'mouse') this.#highlight(null);
		});
		// Reading mode on touch: a tap toggles the path highlight.
		this.registerDomEvent(root, 'pointerup', e => {
			if (this.#editing || e.pointerType === 'mouse' || asEl(e.target)?.closest('a,button')) return;
			const k = this.#cellFrom(e.target);
			this.#highlight(k && k !== this.#hlKey ? k : null);
		});
		this.registerDomEvent(root, 'input', e => {
			const s = this.#s;
			const txt = asTxt(e.target);
			const o = s?.caret ? this.#obj(s.caret.cell) : undefined;
			if (!s || !txt || !o) return;
			o.t = txt.textContent ?? '';
			s.change();
		});
		this.registerDomEvent(root, 'focusout', e => {
			const s = this.#s;
			if (!s?.caret || !asTxt(e.target)) return;
			// Re-renders also blur the cell. Only commit when focus really left it.
			const cell = s.caret.cell;
			window.setTimeout(() => {
				if (this.#s !== s || s.caret?.cell !== cell) return;
				const a = this.#root.doc.activeElement;
				if (a && this.#td(cell)?.contains(a)) return;
				this.#commitCaret();
				this.#render();
			}, 0);
		});
		this.registerDomEvent(root, 'focusin', () => {
			if (this.#s) this.#s.focused = true;
		});
		this.registerDomEvent(root, 'keydown', e => this.#onKey(e));
		this.registerDomEvent(
			root,
			'scroll',
			e => {
				const el = asEl(e.target);
				if (this.#s && el?.hasClass('rf-scroll')) this.#s.scrollLeft = el.scrollLeft;
			},
			true,
		);
		// A click outside the block writes pending changes.
		this.registerDomEvent(
			root.doc,
			'pointerdown',
			e => {
				const s = this.#s;
				if (!s || !root.isConnected || root.contains(e.target as Node | null)) return;
				s.focused = false;
				this.#commitCaret();
				void s.flush();
				this.#render();
			},
			true,
		);
	}

	#cellFrom(t: EventTarget | null): string | null {
		return asEl(t)?.closest<HTMLElement>('td.rf-c')?.dataset.k ?? null;
	}

	#onClick(e: MouseEvent): void {
		const t = asEl(e.target);
		const a = t?.closest<HTMLElement>('a.internal-link');
		if (a) this.#onLink(a, e);
		if (t?.closest('.rf-err')) return this.#showErrorLine();
		const act = t?.closest<HTMLElement>('[data-act]')?.dataset.act;
		if (act === 'toggle') {
			if (this.#editing) this.#stopEditing();
			else this.#startEditing();
			return;
		}
		if (act === 'first' && !this.#readOnly) return this.#addFirst();
		const k = this.#cellFrom(t);
		if (k && this.#editing) this.#startTyping(k);
	}

	#onKey(e: KeyboardEvent): void {
		const s = this.#s;
		if (!s?.editing) return;
		if (s.caret) {
			const k = s.caret.cell;
			if (e.key === 'Enter' && !e.isComposing) {
				e.preventDefault();
				this.#commitCaret();
				this.#render();
				this.#td(k)?.focus();
			} else if (e.key === 'Escape') {
				e.preventDefault();
				this.#commitCaret();
				void s.flush();
				this.#render();
				this.#td(k)?.focus();
			} else if (e.key === 'Tab') {
				e.preventDefault();
				const o = readingOrder(this.#L);
				const i = o.indexOf(k);
				const next = o[(i + (e.shiftKey ? -1 : 1) + o.length) % o.length];
				if (next) this.#startTyping(next);
			}
			return;
		}
		if (e.key === 'Escape') {
			e.preventDefault();
			this.#stopEditing();
		} else if (e.key === 'Enter' && s.selected.length === 1 && s.selected[0]) {
			e.preventDefault();
			this.#startTyping(s.selected[0]);
		}
	}
}
