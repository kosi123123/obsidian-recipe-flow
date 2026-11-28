// Fit wide recipe tables onto paper. On screen a wide table scrolls sideways; paper can't.
//
// Obsidian's PDF export renders the note into an attached `.print` container (on desktop in
// a hidden window, which it then prints), so a block knows it is being printed while it
// renders. The paper width isn't known until print time, and print events don't reach that
// window. So the block stores one number, --rf-k = base font size / narrowest table width,
// and the print CSS sizes the table's font to min(15px, page width × k). Everything in the
// table scales with its font in print, so the table lands exactly on the page width, with
// whole words. It works from the stylesheet alone, also in mobile export's copied HTML.
// No Obsidian imports.

const BASE_PX = 15;

/** Store the paper-fit factor on a block that is being printed. */
export function fitOnPaper(rf: HTMLElement): void {
	const table = rf.querySelector('.rf-wrap table');
	if (!table) return;
	rf.addClass('rf-measure');
	// The narrowest layout with whole words, sized the way print sizes it. +2 px for borders.
	const w = table.getBoundingClientRect().width + 2;
	rf.removeClass('rf-measure');
	if (w > 2) rf.setCssProps({ '--rf-k': String(BASE_PX / w) });
}
