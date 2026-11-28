// Inline text: [[links]], **bold**, *italic*, ingredient quantities and step chips.
// Builds DOM nodes, never HTML strings. No Obsidian imports.

/** Leading number or fraction plus an optional unit. Group 1 is the quantity, group 2 the rest. */
export const QTY =
	/^((?:\d+(?:[.,]\d+)?(?:\s*[-–/]\s*\d+(?:[.,]\d+)?)?|[½¼¾⅓⅔⅛])\s*(?:kg|g|mg|l|dl|cl|ml|tsp|tbsp|TL|EL|cups?|oz|lb|pinch(?:es)?|cloves?|Prise)?\.?)\s+(.+)$/i;

const TEMP = /°|\b\d+\s*[CF]\b|heat|\b(low|medium|high|hot)\b/i;
const CHIP = /^(.*?)\s*\[([^[\]]*)\]\s*$/;
/** Chips the toolbar inserts and the user left empty. */
export const EMPTY_CHIP = /\s*\[\s*(min|°C)?\s*\]/g;

export const isTemp = (chip: string): boolean => TEMP.test(chip);

/** Split trailing `[...]` groups off a step. A `[` right before a group (as in `[[link]]`) is not a chip. */
export function chipsOf(text: string): { t: string; chips: string[] } {
	const chips: string[] = [];
	let t = text;
	for (let m = CHIP.exec(t); m && !(m[1] ?? '').endsWith('['); m = CHIP.exec(t)) {
		chips.unshift((m[2] ?? '').trim());
		t = m[1] ?? '';
	}
	return { t, chips };
}

const INLINE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\*\*(.+?)\*\*|\*(.+?)\*/g;

/** Append `text` to `parent` with links, bold and italic as elements. */
export function appendInline(parent: HTMLElement, text: string): void {
	const doc = parent.ownerDocument;
	let last = 0;
	const matches = [...text.matchAll(INLINE)];
	for (const m of matches) {
		const at = m.index;
		if (at > last) parent.appendChild(doc.createTextNode(text.slice(last, at)));
		const [whole, target, alias, bold, italic] = m;
		if (target !== undefined) {
			const href = target.trim();
			const a = doc.createElement('a');
			a.className = 'internal-link';
			a.setAttribute('data-href', href);
			a.setAttribute('href', href);
			a.setAttribute('target', '_blank');
			a.setAttribute('rel', 'noopener');
			a.textContent = (alias ?? target).trim();
			parent.appendChild(a);
		} else if (bold !== undefined) {
			appendInline(parent.appendChild(doc.createElement('strong')), bold);
		} else if (italic !== undefined) {
			appendInline(parent.appendChild(doc.createElement('em')), italic);
		}
		last = at + whole.length;
	}
	if (last < text.length) parent.appendChild(doc.createTextNode(text.slice(last)));
}
