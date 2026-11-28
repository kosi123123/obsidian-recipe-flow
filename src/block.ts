import { Keymap, MarkdownRenderChild, setIcon, type HoverParent, type HoverPopover, type MarkdownPostProcessorContext } from 'obsidian';
import type RecipeTablePlugin from './main';
import { arrowTarget } from './editor/keys';
import { clearOverlay, placeHandles, rowAt, rows, showInsertion, showOverlay } from './editor/overlay';
import { EditSession, SAVED_MS, SessionStore, type SessionView, type Status } from './editor/session';
import { renderBar, updateBar } from './editor/toolbar';
import { sameBody } from './fence';
import { parse, serialize, type ParseError } from './grid';
import { chipsOf, EMPTY_CHIP, isTemp } from './inline';
import { addIng, combine, conflicts, del, expand, grid, layout, move, rangeOf, resize, type Cell, type Layout, type Recipe } from './model';
import { readingOrder, related, renderError, renderHead, renderTable } from './render';
import { fitOnPaper } from './print';
import { findEditor, writeBlock } from './save';

type Session = EditSession<Recipe>;

/** A drag in progress: combine across cells or down the lane, resize a step, or reorder a row. */
interface Drag {
	kind: 'cell' | 'lane' | 'res' | 'grip';
	pointer?: number;
	k?: string;
	x?: number;
	y?: number;
	/** Movement passed the threshold (cell drags only). */
	active?: boolean;
	mods?: boolean;
	col?: number;
	span?: [number, number];
	r?: [number, number];
	side?: 'top' | 'bottom';
	cand?: Recipe | null;
}

/** A touch on a cell, before it becomes a tap or a long-press drag. */
interface Touch {
	k: string;
	x: number;
	y: number;
	moved: boolean;
	drag: boolean;
	timer: number;
}

const LONG_PRESS_MS = 380;
const DRAG_PX = 6;
const EMPTY_RECIPE = (): Recipe => ({ title: '', serves: '', ings: [], steps: [] });

/** An event target as an Element, in any window (popouts have their own Element). */
function asEl(t: EventTarget | null): Element | null {
	const n = t as Node | null;
	return n?.instanceOf(Element) ? n : null;
}

/** Elements that take typing: cell text and the title. */
function asTxt(t: EventTarget | null): HTMLElement | null {
	const n = t as Node | null;
	return n?.instanceOf(HTMLElement) && (n.hasClass('rf-txt') || n.hasAttribute('data-title')) ? n : null;
}

const quoted = (t: string): string => '“' + (chipsOf(t).t || 'Step') + '”';
const rowsLabel = (n: number): string => `${n} ${n > 1 ? 'rows' : 'row'}`;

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
	#drag: Drag | null = null;
	#touch: Touch | null = null;
	/** Set while render() replaces the DOM, so the blur it causes is ignored. */
	#rendering = false;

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
		this.#model = r.ok ? r.recipe : EMPTY_RECIPE();
		this.#error = r.ok ? null : r.error;
	}

	override onload(): void {
		this.#restoreSession();
		this.#bindEvents();
		this.#render();
		const ro = new ResizeObserver(() => {
			if (this.#editing) this.#placeHandles(false);
		});
		ro.observe(this.#root);
		this.register(() => ro.disconnect());
	}

	override onunload(): void {
		if (this.#s?.view === this) this.#s.view = null;
		if (this.#statusTimer !== null) window.clearTimeout(this.#statusTimer);
		if (this.#touch) window.clearTimeout(this.#touch.timer);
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
		if (typeIn) this.#startTyping(typeIn);
		else this.#render();
	}

	#stopEditing(): void {
		const s = this.#s;
		if (!s) return;
		this.#commitTyping();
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
		this.#model = r.ok ? r.recipe : EMPTY_RECIPE();
		this.#error = r.ok ? null : r.error;
		this.#render();
	}

	// ---------- edits and undo ----------

	get #editing(): boolean {
		return !!this.#s?.editing;
	}

	get #sel(): string[] {
		return this.#s?.selected ?? [];
	}

	set #sel(keys: string[]) {
		const s = this.#s;
		if (s) s.selected = keys;
	}

	#snap(): string {
		return JSON.stringify(this.#model);
	}

	#setModel(m: Recipe): void {
		this.#model = m;
		const s = this.#s;
		if (s) s.model = m;
	}

	/** Run an edit as one undo step, mark it pending, and redraw. */
	#edit(fn: () => void): void {
		const s = this.#s;
		if (!s) return;
		this.#commitTyping();
		const before = this.#snap();
		fn();
		s.record(before);
		s.change();
		this.#render();
	}

	/** Replace the model with a candidate from resize or move, as one undo step. */
	#apply(next: Recipe, select: string, born = false): void {
		const s = this.#s;
		if (!s) return;
		s.record(this.#snap());
		this.#setModel(next);
		this.#sel = [select];
		if (born) this.#born = select;
		s.change();
		this.#render();
	}

	#exists(k: string): boolean {
		return !!this.#obj(k);
	}

	#history(from: 'undo' | 'redo'): void {
		const s = this.#s;
		if (!s) return;
		this.#commitTyping();
		const src = from === 'undo' ? s.undo : s.redo;
		const dst = from === 'undo' ? s.redo : s.undo;
		const snap = src.pop();
		if (snap === undefined) return;
		dst.push(this.#snap());
		this.#setModel(JSON.parse(snap) as Recipe);
		this.#sel = this.#sel.filter(k => this.#exists(k));
		s.change();
		this.#render();
	}

	#combineRange(r0: number, r1: number, dc: number): void {
		let id = '';
		this.#edit(() => {
			id = combine(this.#model, r0, r1, dc);
		});
		this.#born = 's:' + id;
		this.#startTyping('s:' + id);
	}

	#addIngredient(after: number): void {
		let id = '';
		this.#edit(() => {
			id = addIng(this.#model, after);
		});
		this.#born = 'i:' + id;
		this.#startTyping('i:' + id);
	}

	/** Toolbar and other [data-act] buttons. */
	#act(a: string): void {
		if (a === 'toggle') return this.#editing ? this.#stopEditing() : this.#startEditing();
		if (a === 'undo' || a === 'redo') return this.#history(a);
		if (a === 'first') {
			if (!this.#editing) this.#startEditing();
			return this.#act('add');
		}
		if (!this.#s) return;
		this.#commitTyping();
		const sel = this.#sel;
		const one = sel.length === 1 ? sel[0] : undefined;
		if (a === 'add') {
			const rows = sel.filter(k => k.startsWith('i:')).map(k => this.#model.ings.findIndex(g => 'i:' + g.id === k));
			this.#addIngredient(rows.length ? Math.max(...rows) : this.#model.ings.length - 1);
		} else if (a === 'combine' && sel.length) {
			const cs = sel.map(k => this.#cell(k)).filter((c): c is Cell => !!c);
			if (!cs.length) return;
			this.#combineRange(Math.min(...cs.map(c => c.r0)), Math.max(...cs.map(c => c.r1)), Math.max(...cs.map(c => c.c0)) + 1);
		} else if (a === 'edit' && one) {
			this.#startTyping(one);
		} else if ((a === 'time' || a === 'temp') && one?.startsWith('s:')) {
			const o = this.#obj(one);
			if (!o) return;
			const temp = a === 'temp';
			const has = chipsOf(o.t).chips.some(c => isTemp(c) === temp);
			if (has) return this.#startTyping(one);
			const s = this.#s;
			s.record(this.#snap());
			o.t = o.t.trim() + (temp ? ' [ °C]' : ' [ min]');
			s.change();
			this.#startTyping(one, o.t.lastIndexOf('[') + 1);
		} else if (a === 'del' && sel.length) {
			this.#edit(() => {
				del(this.#model, sel);
				this.#sel = [];
			});
		} else this.#render();
	}

	// ---------- rendering ----------

	#render(): void {
		const scroller = this.#root.querySelector<HTMLElement>('.rf-scroll');
		// A detached scroller reads 0. Only trust one that is in the document.
		const live = scroller?.isConnected ? scroller : null;
		const sx = live ? live.scrollLeft : (this.#s?.scrollLeft ?? 0);
		const editing = this.#editing;
		const s = this.#s;
		this.#rendering = true;
		this.#root.empty();
		this.#rendering = false;
		this.#root.toggleClass('rf-editing', editing);
		this.#root.toggleClass('rf-ro', this.#readOnly);
		// While editing, the block itself can hold focus, so keys (undo, Esc) still reach it
		// after the focused cell is gone.
		if (editing) this.#root.tabIndex = -1;
		else this.#root.removeAttribute('tabindex');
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
			selected: new Set(this.#sel),
			typing: s?.caret?.cell ?? null,
			born: this.#born,
			icon: setIcon,
		});
		this.#born = null;
		if (s && live) s.scrollLeft = sx;
		// Obsidian often hands over a detached element, where scrollLeft does nothing.
		if (sx) this.#afterAttach(() => (scroll.scrollLeft = sx));

		if (s && editing) {
			updateBar(renderBar(this.#root, setIcon), { selected: s.selected, canUndo: s.undo.length > 0, canRedo: s.redo.length > 0 });
		}

		if (s?.pending) this.showStatus('editing');
		else if (s && Date.now() - s.savedAt < SAVED_MS) this.showStatus('saved', undefined, SAVED_MS - (Date.now() - s.savedAt));
		const caret = s?.caret;
		const one = s?.focused && s.selected.length === 1 ? s.selected[0] : undefined;
		// PDF export renders into an attached `.print` container: prepare the paper fit.
		if (!editing && this.#root.closest('.print')) fitOnPaper(this.#root);
		this.#afterAttach(() => {
			if (caret) this.#focusCaret(caret.cell, caret.offset);
			else if (one) this.#td(one)?.focus({ preventScroll: true });
			else if (s?.focused && !this.#root.contains(this.#root.doc.activeElement)) this.#root.focus({ preventScroll: true });
			this.#placeHandles(true);
		});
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

	#cell(k: string): Cell | undefined {
		return this.#L.cells.find(c => c.k === k);
	}

	/** Highlight what feeds a step, or an ingredient's path to the final step. */
	#highlight(k: string | null): void {
		if (k === this.#hlKey) return;
		this.#hlKey = k;
		this.#root.querySelectorAll('.rf-hl').forEach(x => x.removeClass('rf-hl'));
		if (!k) return;
		for (const x of related(this.#L, k)) this.#td(x)?.addClass('rf-hl');
	}

	/** Handles on the one selected step. With `reveal`, scroll so the bottom handle clears the sticky toolbar. */
	#placeHandles(reveal: boolean): void {
		const sel = this.#sel;
		const k = sel.length === 1 ? sel[0] : undefined;
		const typing = this.#s?.caret?.cell;
		const show = this.#editing && !!k?.startsWith('s:') && (!typing || typing === k);
		const bottom = placeHandles(this.#root, show && k ? this.#td(k) : null, k ?? '');
		const bar = this.#root.querySelector('.rf-bar');
		if (!reveal || !bottom || !bar) return;
		const b = bar.getBoundingClientRect();
		const over = bottom.getBoundingClientRect().bottom + 16 - b.top;
		// The note scrolls inside its own pane in Obsidian, not the window.
		const pane = this.#scrollParent();
		const win = this.#root.win;
		const edge = pane ? pane.getBoundingClientRect().bottom : win.innerHeight;
		if (over > 0 && b.bottom >= edge - 2) {
			const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
			(pane ?? win).scrollBy({ top: over, behavior: still ? 'auto' : 'smooth' });
		}
	}

	/** The nearest ancestor that scrolls vertically: the note's pane in Obsidian. */
	#scrollParent(): HTMLElement | null {
		for (let el = this.#root.parentElement; el; el = el.parentElement) {
			const oy = getComputedStyle(el).overflowY;
			if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
		}
		return null;
	}

	// ---------- typing ----------

	#obj(k: string): { t: string } | undefined {
		const id = k.slice(2);
		return k.startsWith('i:') ? this.#model.ings.find(g => g.id === id) : this.#model.steps.find(st => st.id === id);
	}

	#getText(k: string): string {
		return k === 'title' ? this.#model.title : (this.#obj(k)?.t ?? '');
	}

	#setText(k: string, t: string): void {
		if (k === 'title') this.#model.title = t;
		else {
			const o = this.#obj(k);
			if (o) o.t = t;
		}
	}

	#txtEl(k: string): HTMLElement | null {
		return k === 'title' ? this.#root.querySelector<HTMLElement>('.rf-title') : (this.#td(k)?.querySelector<HTMLElement>('.rf-txt') ?? null);
	}

	#focusCaret(k: string, offset: number): void {
		const el = this.#txtEl(k);
		if (!el) return;
		if (k !== 'title') {
			el.contentEditable = 'plaintext-only';
			if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
			el.spellcheck = false;
		}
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
		const td = el.closest<HTMLElement>('td');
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

	/** Start typing in a cell, or in the title. The caret goes to `offset` (default: the end). */
	#startTyping(k: string, offset = Infinity): void {
		const s = this.#s;
		if (!s || s.caret?.cell === k) return;
		this.#commitTyping();
		if (k !== 'title' && !this.#exists(k)) return;
		// In a step, the caret starts after the description, before any time or temperature
		// chips, so typed words don't push the chips out of the trailing position.
		if (offset === Infinity && k.startsWith('s:')) offset = chipsOf(this.#getText(k)).t.length;
		s.caret = { cell: k, offset };
		s.typingFrom = this.#snap();
		s.typingOrig = this.#getText(k);
		if (k !== 'title') {
			s.selected = [k];
			this.#render();
		}
	}

	/** End typing: tidy the text, record one undo step if it changed, let the idle timer write. */
	#commitTyping(): void {
		const s = this.#s;
		const k = s?.caret?.cell;
		if (!s || !k) return;
		const raw = this.#getText(k);
		const tidy = (k === 'title' ? raw : raw.replace(EMPTY_CHIP, '')).replace(/\s+/g, ' ').trim();
		this.#setText(k, tidy);
		if (tidy !== s.typingOrig && s.typingFrom) {
			s.record(s.typingFrom);
			s.change();
		}
		s.typingFrom = null;
		s.commitTyping();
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

	// ---------- drags ----------

	#cellsIn(r0: number, r1: number): HTMLElement[] {
		return this.#L.cells
			.filter(c => c.r0 >= r0 && c.r1 <= r1)
			.map(c => this.#td(c.k))
			.filter((e): e is HTMLElement => !!e);
	}

	#dragCombine(y: number): void {
		const d = this.#drag;
		if (!d?.span) return;
		this.#highlight(null);
		const r = rowAt(this.#root, y);
		const [r0, r1] = expand(this.#model, Math.min(d.span[0], r), Math.max(d.span[1], r));
		d.r = [r0, r1];
		showOverlay(this.#root, r0, r1, null, `Combine ${rowsLabel(r1 - r0 + 1)}`, false, this.#cellsIn(r0, r1));
	}

	#endCombine(): void {
		const d = this.#drag;
		this.#drag = null;
		clearOverlay(this.#root);
		if (d?.r) this.#combineRange(d.r[0], d.r[1], d.col ?? 1);
	}

	#dragGrip(y: number): void {
		const d = this.#drag;
		if (!d?.k) return;
		this.#highlight(null);
		const rs = rows(this.#root);
		const n = rs.length;
		const from = this.#model.ings.findIndex(g => 'i:' + g.id === d.k);
		let i = n;
		for (let j = 0; j < n; j++) {
			const b = rs[j]?.getBoundingClientRect();
			if (b && y < b.top + b.height / 2) {
				i = j;
				break;
			}
		}
		const to = i > from ? i - 1 : i;
		d.cand = to === from ? null : move(this.#model, d.k.slice(2), to);
		showInsertion(this.#root, i, to !== from && !d.cand);
	}

	#dragResize(y: number): void {
		const d = this.#drag;
		const c = d?.k ? this.#cell(d.k) : undefined;
		if (!d?.k || !c) return;
		this.#highlight(null);
		const id = d.k.slice(2);
		const r = rowAt(this.#root, y);
		const r0 = d.side === 'top' ? Math.min(r, c.r1) : c.r0;
		const r1 = d.side === 'bottom' ? Math.max(r, c.r0) : c.r1;
		const same = r0 === c.r0 && r1 === c.r1;
		const cand = same ? null : resize(this.#model, id, r0, r1);
		const R = (cand && rangeOf(cand, id)) || [r0, r1];
		d.cand = cand && (R[0] !== c.r0 || R[1] !== c.r1) ? cand : null;
		const hit = same ? [] : conflicts(this.#model, id, r0, r1);
		const bad = !same && !d.cand;
		let label = rowsLabel(R[1] - R[0] + 1);
		const first = hit[0];
		if (bad) label = first ? `Would split ${quoted(first.t)}` : 'Not possible';
		else if (first) label += `, pulls in ${quoted(first.t)}${hit.length > 1 ? ' +' + String(hit.length - 1) : ''}`;
		const e = this.#td(d.k)?.getBoundingClientRect();
		const w = this.#root.querySelector('.rf-wrap')?.getBoundingClientRect();
		const x: [number, number] | null = e && w ? [e.left - w.left, e.width] : null;
		showOverlay(this.#root, bad ? r0 : R[0], bad ? r1 : R[1], x, label, bad, bad ? [] : this.#cellsIn(R[0], R[1]));
	}

	#onPointerDown(e: PointerEvent): void {
		if (!this.#editing) return;
		const t = asEl(e.target);
		const root = this.#root;
		const capture = () => {
			try {
				root.setPointerCapture(e.pointerId);
			} catch {
				// The pointer may already be gone.
			}
		};
		const h = t?.closest<HTMLElement>('.rf-h');
		if (h) {
			e.preventDefault();
			this.#commitTyping();
			this.#drag = { kind: 'res', pointer: e.pointerId, k: h.dataset.k, side: h.dataset.h === 'top' ? 'top' : 'bottom' };
			capture();
			this.#dragResize(e.clientY);
			return;
		}
		const grip = t?.closest('.rf-grip');
		if (grip) {
			e.preventDefault();
			const k = grip.closest<HTMLElement>('td')?.dataset.k;
			if (this.#s?.caret) {
				this.#commitTyping();
				this.#render();
			}
			this.#drag = { kind: 'grip', pointer: e.pointerId, k };
			capture();
			this.#dragGrip(e.clientY);
			return;
		}
		if (t?.closest('.rf-ghost')) {
			e.preventDefault();
			if (this.#s?.caret) {
				this.#commitTyping();
				this.#render();
			}
			const r = rowAt(root, e.clientY);
			this.#drag = { kind: 'lane', pointer: e.pointerId, span: [r, r], col: this.#L.maxCol + 1, active: true };
			capture();
			this.#dragCombine(e.clientY);
			return;
		}
		if (e.pointerType === 'touch' || e.button !== 0) return;
		const k = this.#cellFrom(t);
		const c = k ? this.#cell(k) : undefined;
		if (!c || k === this.#s?.caret?.cell) return;
		this.#drag = {
			kind: 'cell',
			pointer: e.pointerId,
			k: c.k,
			x: e.clientX,
			y: e.clientY,
			active: false,
			mods: e.shiftKey || e.metaKey || e.ctrlKey,
			col: c.c0 + 1,
			span: [c.r0, c.r1],
		};
	}

	#onPointerMove(e: PointerEvent): void {
		const d = this.#drag;
		if (!d || (d.pointer !== undefined && d.pointer !== e.pointerId)) return;
		if (d.kind === 'res') return this.#dragResize(e.clientY);
		if (d.kind === 'grip') return this.#dragGrip(e.clientY);
		if (d.kind === 'cell' && !d.active && Math.hypot(e.clientX - (d.x ?? 0), e.clientY - (d.y ?? 0)) > DRAG_PX) {
			d.active = true;
			this.#root.setPointerCapture(e.pointerId);
			if (this.#s?.caret) {
				this.#commitTyping();
				this.#render();
			}
		}
		if (d.active) this.#dragCombine(e.clientY);
	}

	#onPointerUp(e: PointerEvent): void {
		const d = this.#drag;
		if (!d || d.pointer !== e.pointerId) return;
		this.#drag = null;
		clearOverlay(this.#root);
		if (d.kind === 'res' || d.kind === 'grip') {
			if (d.cand && d.k) this.#apply(d.cand, d.k, d.kind === 'grip');
			else this.#placeHandles(false);
			return;
		}
		if (d.active) {
			this.#drag = d;
			return this.#endCombine();
		}
		if (!d.k) return;
		if (d.mods) {
			this.#commitTyping();
			this.#toggleSel(d.k);
		} else this.#startTyping(d.k);
	}

	#toggleSel(k: string): void {
		const sel = this.#sel;
		this.#sel = sel.includes(k) ? sel.filter(x => x !== k) : [...sel, k];
		this.#render();
	}

	#onTouchStart(e: TouchEvent): void {
		if (!this.#editing || e.touches.length > 1) return;
		const t = asEl(e.target);
		if (t?.closest('.rf-grip,.rf-h,.rf-ghost')) return;
		const k = this.#cellFrom(t);
		const p = e.touches[0];
		if (!k || !p || k === this.#s?.caret?.cell) return;
		const touch: Touch = { k, x: p.clientX, y: p.clientY, moved: false, drag: false, timer: 0 };
		touch.timer = window.setTimeout(() => {
			if (this.#touch !== touch || touch.moved) return;
			touch.drag = true;
			try {
				navigator.vibrate?.(8);
			} catch {
				// Not every device allows it.
			}
			if (this.#s?.caret) {
				this.#commitTyping();
				this.#render();
			}
			const c = this.#cell(k);
			if (!c) return;
			this.#drag = { kind: 'cell', active: true, span: [c.r0, c.r1], col: c.c0 + 1 };
			this.#dragCombine(touch.y);
		}, LONG_PRESS_MS);
		this.#touch = touch;
	}

	#onTouchMove(e: TouchEvent): void {
		const t = this.#touch;
		const p = e.touches[0];
		if (!t || !p) return;
		if (t.drag) {
			// Only an active drag blocks page scroll.
			e.preventDefault();
			t.y = p.clientY;
			this.#dragCombine(p.clientY);
			return;
		}
		if (Math.hypot(p.clientX - t.x, p.clientY - t.y) > 8) {
			t.moved = true;
			window.clearTimeout(t.timer);
		}
	}

	#onTouchEnd(e: TouchEvent): void {
		const t = this.#touch;
		if (!t) return;
		window.clearTimeout(t.timer);
		this.#touch = null;
		if (t.drag) {
			e.preventDefault();
			return this.#endCombine();
		}
		if (t.moved) return;
		e.preventDefault();
		const sel = this.#sel;
		if (sel.length === 1 && sel[0] === t.k) return this.#startTyping(t.k);
		this.#commitTyping();
		this.#toggleSel(t.k);
	}

	// ---------- events ----------

	#bindEvents(): void {
		const root = this.#root;
		const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions | boolean) =>
			this.registerDomEvent(root, type, fn, opts);
		// In Live Preview, keep clicks and keys inside the block away from CodeMirror,
		// so the editor cursor doesn't jump into the code block.
		for (const type of ['pointerdown', 'mousedown', 'keydown'] as const) {
			on(type, e => {
				if (this.#editing || type !== 'keydown') e.stopPropagation();
			});
		}
		// Buttons and handles keep the focus where it is (the cell being typed in).
		on('mousedown', e => {
			if (asEl(e.target)?.closest('button,.rf-h')) e.preventDefault();
		});
		on('click', e => this.#onClick(e));
		on('dblclick', e => {
			const k = this.#cellFrom(e.target);
			if (k && !this.#editing && !this.#readOnly) this.#startEditing(k);
		});
		on('mouseover', e => {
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
		on('pointerover', e => {
			if (e.pointerType === 'mouse' && !this.#drag) this.#highlight(this.#cellFrom(e.target));
		});
		on('pointerleave', e => {
			if (e.pointerType === 'mouse') this.#highlight(null);
		});
		on('pointerdown', e => this.#onPointerDown(e));
		on('pointermove', e => this.#onPointerMove(e));
		on('pointerup', e => {
			this.#onPointerUp(e);
			// Reading mode on touch: a tap toggles the path highlight.
			if (this.#editing || e.pointerType === 'mouse' || asEl(e.target)?.closest('a,button')) return;
			const k = this.#cellFrom(e.target);
			this.#highlight(k && k !== this.#hlKey ? k : null);
		});
		on('pointercancel', () => {
			if (!this.#drag) return;
			this.#drag = null;
			clearOverlay(root);
		});
		on('touchstart', e => this.#onTouchStart(e), { passive: true });
		on('touchmove', e => this.#onTouchMove(e), { passive: false });
		on('touchend', e => this.#onTouchEnd(e));
		on('touchcancel', () => {
			if (this.#touch) window.clearTimeout(this.#touch.timer);
			this.#touch = null;
			if (this.#drag) {
				this.#drag = null;
				clearOverlay(root);
			}
		});
		on('input', e => {
			const s = this.#s;
			const txt = asTxt(e.target);
			const k = s?.caret?.cell;
			if (!s || !txt || !k) return;
			const t = txt.textContent ?? '';
			this.#setText(k, k === 'title' ? t.trim() : t);
			const sel = txt.win.getSelection();
			if (sel?.focusNode && txt.contains(sel.focusNode)) s.caret = { cell: k, offset: sel.focusOffset };
			s.change();
		});
		on('focusin', e => {
			const s = this.#s;
			if (!s) return;
			s.focused = true;
			const t = asEl(e.target);
			if (t?.hasAttribute('data-title') && s.caret?.cell !== 'title') {
				this.#startTyping('title');
				// An empty title shows a placeholder; typing replaces it.
				if (!this.#model.title) t.win.getSelection()?.selectAllChildren(t);
			}
		});
		on('focusout', e => {
			const s = this.#s;
			const k = s?.caret?.cell;
			if (this.#rendering || !s || !k || !asTxt(e.target)) return;
			// Re-renders also blur the cell. Only commit when focus really left it.
			window.setTimeout(() => {
				if (this.#s !== s || s.caret?.cell !== k) return;
				const a = root.doc.activeElement;
				const el = this.#txtEl(k);
				if (a && el?.contains(a)) return;
				this.#commitTyping();
				this.#render();
			}, 0);
		});
		on('keydown', e => this.#onKey(e));
		on(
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
				this.#commitTyping();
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
		const b = t?.closest<HTMLElement>('[data-act]');
		const act = b?.dataset.act;
		if (!act || (b as HTMLButtonElement | null)?.disabled) return;
		if (act === 'first' && this.#readOnly) return;
		this.#act(act);
	}

	#onKey(e: KeyboardEvent): void {
		const s = this.#s;
		if (!s?.editing) return;
		const mod = e.metaKey || e.ctrlKey;
		const key = e.key;
		if (mod && key.toLowerCase() === 'z') {
			e.preventDefault();
			return this.#history(e.shiftKey ? 'redo' : 'undo');
		}
		if (mod && key.toLowerCase() === 'y') {
			e.preventDefault();
			return this.#history('redo');
		}
		const k = s.caret?.cell;
		if (k === 'title') {
			if (key === 'Enter' || key === 'Escape') {
				e.preventDefault();
				this.#commitTyping();
				this.#render();
			}
			return;
		}
		if (k) return this.#onTypingKey(e, k);
		const sel = s.selected;
		if (key === 'Escape') {
			e.preventDefault();
			if (sel.length) {
				this.#sel = [];
				this.#render();
			} else this.#stopEditing();
		} else if ((key === 'Delete' || key === 'Backspace') && sel.length) {
			e.preventDefault();
			this.#act('del');
		} else if (key === 'Enter' && sel.length === 1 && sel[0]) {
			e.preventDefault();
			this.#startTyping(sel[0]);
		} else if (key.startsWith('Arrow') && sel.length === 1 && sel[0]) {
			e.preventDefault();
			const to = arrowTarget(this.#L, this.#G, sel[0], key);
			if (!to) return;
			this.#sel = [to];
			this.#render();
			this.#td(to)?.focus();
		}
	}

	#onTypingKey(e: KeyboardEvent, k: string): void {
		const key = e.key;
		const s = this.#s;
		if (!s) return;
		if (key === 'Enter' && !e.isComposing) {
			e.preventDefault();
			this.#commitTyping();
			if (k.startsWith('i:') && this.#exists(k)) {
				this.#addIngredient(this.#model.ings.findIndex(g => 'i:' + g.id === k));
			} else {
				this.#render();
				this.#td(k)?.focus();
			}
		} else if (key === 'Escape') {
			e.preventDefault();
			this.#commitTyping();
			void s.flush();
			this.#render();
			this.#td(k)?.focus();
		} else if (key === 'Tab') {
			e.preventDefault();
			this.#commitTyping();
			const o = readingOrder(this.#L);
			const i = o.indexOf(k);
			const next = o[(i + (e.shiftKey ? -1 : 1) + o.length) % o.length];
			if (next) this.#startTyping(next);
		} else if (key === 'Backspace' && k.startsWith('i:') && !asTxt(e.target)?.textContent) {
			// Backspace in an empty ingredient deletes the row and moves up.
			e.preventDefault();
			const i = this.#model.ings.findIndex(g => 'i:' + g.id === k);
			const before = s.typingFrom ?? this.#snap();
			s.caret = null;
			s.typingFrom = null;
			s.record(before);
			del(this.#model, [k]);
			s.selected = [];
			s.change();
			const prev = this.#model.ings[Math.max(0, i - 1)];
			if (prev) this.#startTyping('i:' + prev.id);
			else this.#render();
		}
	}
}
