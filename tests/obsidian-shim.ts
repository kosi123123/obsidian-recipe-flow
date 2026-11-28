// Just enough of Obsidian's runtime for happy-dom tests: the DOM helpers it adds
// to HTMLElement, Component lifecycle, and the few classes the plugin imports.

type ElOpts = { cls?: string | string[]; text?: string; attr?: Record<string, string | number | boolean> };

function make<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, o?: ElOpts | string): HTMLElementTagNameMap[K] {
	const el = parent.ownerDocument.createElement(tag);
	const opts = typeof o === 'string' ? { cls: o } : (o ?? {});
	if (opts.cls) el.className = Array.isArray(opts.cls) ? opts.cls.join(' ') : opts.cls;
	if (opts.text !== undefined) el.textContent = opts.text;
	for (const [k, v] of Object.entries(opts.attr ?? {})) el.setAttribute(k, String(v));
	parent.appendChild(el);
	return el;
}

const P = HTMLElement.prototype as unknown as Record<string, unknown>;
P.createEl = function (this: HTMLElement, tag: keyof HTMLElementTagNameMap, o?: ElOpts) {
	return make(this, tag, o);
};
P.createDiv = function (this: HTMLElement, o?: ElOpts) {
	return make(this, 'div', o);
};
P.createSpan = function (this: HTMLElement, o?: ElOpts) {
	return make(this, 'span', o);
};
P.empty = function (this: HTMLElement) {
	this.replaceChildren();
};
P.addClass = function (this: HTMLElement, ...c: string[]) {
	this.classList.add(...c);
};
P.removeClass = function (this: HTMLElement, ...c: string[]) {
	this.classList.remove(...c);
};
P.toggleClass = function (this: HTMLElement, c: string, on: boolean) {
	this.classList.toggle(c, on);
};
P.setCssStyles = function (this: HTMLElement, styles: Partial<CSSStyleDeclaration>) {
	Object.assign(this.style, styles);
};
P.setCssProps = function (this: HTMLElement, props: Record<string, string>) {
	for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v);
};
P.hasClass = function (this: HTMLElement, c: string) {
	return this.classList.contains(c);
};
(Node.prototype as unknown as Record<string, unknown>).appendText = function (this: Node, t: string) {
	this.appendChild((this.ownerDocument ?? document).createTextNode(t));
};
Object.defineProperty(Node.prototype, 'doc', {
	get(this: Node) {
		return this.ownerDocument ?? document;
	},
});
Object.defineProperty(Node.prototype, 'win', {
	get(this: Node) {
		return (this.ownerDocument ?? document).defaultView ?? window;
	},
});
(Node.prototype as unknown as Record<string, unknown>).instanceOf = function (this: Node, type: abstract new () => unknown) {
	return this instanceof type;
};

export class Component {
	private cbs: (() => void)[] = [];
	private children: Component[] = [];
	load(): void {
		this.onload();
	}
	unload(): void {
		for (const c of this.children) c.unload();
		for (const cb of this.cbs.splice(0)) cb();
		this.onunload();
	}
	onload(): void {}
	onunload(): void {}
	addChild<T extends Component>(c: T): T {
		this.children.push(c);
		c.load();
		return c;
	}
	register(cb: () => void): void {
		this.cbs.push(cb);
	}
	registerDomEvent(el: EventTarget, type: string, cb: EventListener, opts?: boolean | AddEventListenerOptions): void {
		el.addEventListener(type, cb, opts);
		this.register(() => el.removeEventListener(type, cb, opts));
	}
}

export class MarkdownRenderChild extends Component {
	constructor(public containerEl: HTMLElement) {
		super();
	}
}

export function setIcon(el: HTMLElement, name: string): void {
	el.setAttribute('data-icon', name);
}

export class MarkdownView {}
export const Keymap = { isModEvent: (e: MouseEvent) => e.metaKey || e.ctrlKey };
export class TFile {}
export class Plugin extends Component {}
