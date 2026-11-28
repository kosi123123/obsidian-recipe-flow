// Fit wide recipe tables onto paper. On screen a wide table scrolls sideways; paper can't.
// At `beforeprint` the page still has its screen layout, so the paper width isn't known yet.
// Each block gets a stylesheet of container queries instead: at print time CSS picks the
// largest zoom (in 5 % steps, down to 40 %) at which the table's narrowest layout fits.
// Changes made later, in the print media change, don't reach the PDF. No Obsidian imports.

const STEPS = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4];

let sheet: CSSStyleSheet | null = null;
let named: HTMLElement[] = [];

/** The table's narrowest width with whole words: its width when its wrapper shrinks to fit. */
function minWidth(rf: HTMLElement): number {
	const wrap = rf.querySelector<HTMLElement>('.rf-wrap');
	const table = wrap?.querySelector('table');
	if (!wrap || !table) return 0;
	rf.addClass('rf-measure');
	const w = table.getBoundingClientRect().width;
	rf.removeClass('rf-measure');
	return w;
}

export function beforePrint(doc: Document): void {
	afterPrint(doc);
	const rules: string[] = [];
	doc.querySelectorAll<HTMLElement>('.rf').forEach((rf, i) => {
		const w = minWidth(rf);
		if (!w) return;
		const name = `rf-print-${i}`;
		rf.setCssStyles({ containerName: name });
		named.push(rf);
		let prev = 1;
		for (const z of STEPS) {
			// Narrower than the table needs at the previous zoom: use this one.
			rules.push(`@media print{@container ${name} (max-width:${(w * prev - 0.5).toFixed(1)}px){.rf-wrap{zoom:${z}}}}`);
			prev = z;
		}
	});
	if (!rules.length) return;
	sheet = new (doc.defaultView ?? window).CSSStyleSheet();
	sheet.replaceSync(rules.join('\n'));
	doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
}

export function afterPrint(doc: Document): void {
	if (sheet) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(s => s !== sheet);
	sheet = null;
	for (const rf of named) rf.setCssStyles({ containerName: '' });
	named = [];
}
