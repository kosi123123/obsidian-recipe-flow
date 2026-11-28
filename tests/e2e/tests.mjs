// Scenarios for tests/e2e/run.mjs. Each gets a fresh page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SAMPLE = readFileSync(join(root, 'tests/fixtures.ts'), 'utf8')
	.match(/SAMPLE_TEXT = \[([\s\S]*?)\]\.join/)[1]
	.split('\n')
	.map(l => l.trim())
	.filter(l => l.startsWith("'"))
	.map(l => l.replace(/^'|',?$/g, ''))
	.join('\n');

const IDLE = 1300;

/** 30 ingredients, steps nested 8 columns deep (5 levels of halving, then a chain of 3 final steps). */
export function bigRecipe() {
	const rows = [];
	for (let r = 0; r < 30; r++) {
		const cells = [`${r + 1} g ingredient ${r + 1}`];
		for (let c = 1; c <= 5; c++) {
			const g = 2 ** c;
			cells.push(r % g === 0 ? `Step ${c}.${r / g} [${c} min]` : '^');
		}
		for (let c = 6; c <= 8; c++) cells.push(r === 0 ? `Final ${c}` : '^');
		rows.push(cells.join(' | '));
	}
	return ['title: Big', 'serves: 8', ...rows].join('\n');
}
const load = (page, src = SAMPLE) => page.evaluate(s => window.e2e.load(s), src);
const source = page => page.evaluate(() => window.e2e.source());
const rowsOf = async page => (await source(page)).split('\n').filter(l => !/^(title|serves):/.test(l)).map(l => l.split(/(?<!\\)\|/).map(c => c.trim()));
const norm = t => t.replace(/\s+/g, '');
/** The cell whose text (spaces ignored) starts with `text`. */
const cell = (page, text) =>
	page.locator('td.rf-c').filter({ has: page.locator(':scope') }).and(page.locator(`td.rf-c`)).filter({ hasText: new RegExp('^\\s*' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*')) }).first();
const pencil = page => page.click('.rf-head [data-act=toggle]');
const typingKey = page => page.evaluate(() => document.activeElement?.closest('td')?.dataset.k ?? (document.activeElement?.hasAttribute('data-title') ? 'title' : null));
const typingText = page => page.evaluate(() => document.activeElement?.closest('td')?.textContent ?? null);
const selectedText = page => page.$$eval('td.rf-sel', tds => tds.map(t => t.textContent.trim()));
const center = async loc => {
	const b = await loc.boundingBox();
	return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
async function drag(page, from, to, steps = 8) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps });
}
const pill = page => page.locator('.rf-ovl').textContent();
/** Scroll the note's pane so an element sits at `where` in the window. */
const bringIntoView = (loc, where = 'center') => loc.evaluate((el, block) => el.scrollIntoView({ block }), where);
/** A tap outside the block, wherever the pane has scrolled. */
const tapOutside = page => page.evaluate(() => document.getElementById('src').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })));

export const tests = [
	{
		name: 'typing: Enter adds the next ingredient, Backspace in an empty one deletes it',
		async run(page) {
			await load(page, 'title: T\na | Mix\nb | ^');
			await pencil(page);
			await cell(page, 'a').click();
			await page.keyboard.press('End');
			await page.keyboard.type('x');
			await page.keyboard.press('Enter');
			assert.equal(await typingText(page), '', 'a new empty ingredient takes the caret');
			await page.keyboard.type('c');
			await page.keyboard.press('Enter');
			await page.keyboard.press('Backspace');
			assert.equal(norm(await typingText(page)), 'c', 'the caret moves up to “c”');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			assert.equal(await source(page), 'title: T\nax | Mix\nc  | ^\nb  | ^');
		},
	},
	{
		name: 'typing: nothing is written while typing, then the idle timer writes',
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Dice').click();
			await page.keyboard.type(' finely');
			await page.waitForTimeout(IDLE * 2);
			assert.equal(await page.evaluate(() => window.e2e.writes()), 0);
			await page.keyboard.press('Tab');
			assert.match(await typingText(page), /^Render until crisp/);
			await page.keyboard.press('Enter');
			await page.waitForTimeout(IDLE);
			assert.equal(await page.evaluate(() => window.e2e.writes()), 1);
			assert.match(await source(page), /Dice finely/);
			assert.deepEqual(await selectedText(page), ['Render until crisp8 minmedium heat']);
			assert.equal(await page.locator('.rf-status').textContent(), 'Saved');
		},
	},
	{
		name: 'keyboard: arrows move the selection, Delete removes it, undo and redo',
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Dice').click();
			await page.keyboard.press('Enter');
			for (const [key, want] of [
				['ArrowRight', 'Render until crisp'],
				['ArrowDown', 'Cook al dente'],
				['ArrowLeft', 'Bring to a boil'],
			]) {
				await page.keyboard.press(key);
				assert.match((await selectedText(page))[0] ?? '', new RegExp('^' + want));
			}
			await page.keyboard.press('Delete');
			assert.equal(await cell(page, 'Bring to a boil').count(), 0);
			await page.keyboard.press('Control+z');
			assert.equal(await cell(page, 'Bring to a boil').count(), 1, 'undo restores the step');
			await page.keyboard.press('Control+Shift+z');
			assert.equal(await cell(page, 'Bring to a boil').count(), 0, 'redo removes it again');
			await page.keyboard.press('Control+z');
			await page.keyboard.press('Control+y');
			assert.equal(await cell(page, 'Bring to a boil').count(), 0, 'Ctrl+Y redoes too');
			await page.keyboard.press('Escape');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			assert.equal(await page.locator('.rf-editing').count(), 0, 'Esc clears the selection, then leaves edit mode');
			assert.doesNotMatch(await source(page), /Bring to a boil/);
		},
	},
	{
		name: 'title: edit in place, Enter commits',
		async run(page) {
			await load(page);
			await pencil(page);
			await page.click('.rf-title');
			await page.keyboard.press('Control+a');
			await page.keyboard.type('Carbonara');
			await page.keyboard.press('Enter');
			await page.waitForTimeout(IDLE);
			assert.match(await source(page), /^title: Carbonara$/m);
			await page.keyboard.press('Control+z');
			assert.equal(await page.locator('.rf-title').textContent(), 'Spaghetti carbonara');
		},
	},
	{
		name: 'combine: drag across cells shows the expanded range, then types the new step',
		async run(page) {
			await load(page);
			await pencil(page);
			await drag(page, await center(cell(page, '1 egg')), await center(cell(page, 'Black pepper')));
			assert.equal(await pill(page), 'Combine 3 rows');
			await page.mouse.up();
			assert.equal(await typingText(page), '');
			await page.keyboard.type('Beat');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			const rows = await rowsOf(page);
			assert.deepEqual(rows.slice(5).map(r => r[1]), ['Beat', '^', '^']);
			// “Whisk” contains the new step, so it moves one column right.
			assert.deepEqual(rows[4]?.slice(1, 3), ['<', 'Whisk']);
		},
	},
	{
		name: 'combine: the range expands so no step is split',
		async run(page) {
			await load(page);
			await pencil(page);
			await drag(page, await center(cell(page, '20 g salt')), await center(cell(page, '3 egg yolks')));
			assert.equal(await pill(page), 'Combine 8 rows');
			await page.mouse.up();
		},
	},
	{
		name: 'lane: dragging down the lane adds a new final step',
		async run(page) {
			await load(page);
			await pencil(page);
			const lane = page.locator('.rf-ghost');
			const b = await lane.boundingBox();
			await drag(page, { x: b.x + b.width / 2, y: b.y + 10 }, { x: b.x + b.width / 2, y: b.y + b.height - 10 });
			assert.equal(await pill(page), 'Combine 8 rows');
			await page.mouse.up();
			await page.keyboard.type('Serve');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			const rows = await rowsOf(page);
			assert.equal(rows[0]?.at(-1), 'Serve');
			assert.equal(await page.locator('td.rf-final').textContent(), 'Serve');
		},
	},
	{
		name: 'resize: grow a step with its handle',
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Bring to a boil').click();
			await page.keyboard.press('Enter');
			const h = page.locator('.rf-h[data-h=bottom]');
			await drag(page, await center(h), await center(cell(page, '320 g spaghetti')));
			assert.equal(await pill(page), '3 rows');
			await page.mouse.up();
			await page.waitForTimeout(IDLE);
			const rows = await rowsOf(page);
			assert.equal(rows[3]?.[1], '^', 'spaghetti is now inside “Bring to a boil”');
		},
	},
	{
		name: 'resize: pulling in whole steps is labelled',
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Dice').click();
			await page.keyboard.press('Enter');
			await drag(page, await center(page.locator('.rf-h[data-h=bottom]')), await center(cell(page, '20 g salt')));
			assert.equal(await pill(page), '4 rows, pulls in “Cook al dente”');
			assert.equal(await page.locator('.rf-ov.bad').count(), 0);
			await page.mouse.up();
		},
	},
	{
		name: 'resize: a resize that would split a step turns red and changes nothing',
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Toss together').click();
			await page.keyboard.press('Enter');
			const before = await source(page);
			await drag(page, await center(page.locator('.rf-h[data-h=bottom]')), await center(cell(page, '2 l water')));
			assert.equal(await pill(page), 'Would split “Bring to a boil”');
			assert.equal(await page.locator('.rf-ov.bad').count(), 1);
			await page.mouse.up();
			await page.waitForTimeout(IDLE);
			assert.equal(await source(page), before);
		},
	},
	{
		name: 'grip: reorder within a step, refuse a move that splits one',
		async run(page) {
			await load(page);
			await pencil(page);
			const grip = text => cell(page, text).locator('.rf-grip');
			const water = await cell(page, '2 l water').boundingBox();
			await drag(page, await center(grip('20 g salt')), { x: water.x + 20, y: water.y + 4 });
			assert.equal(await page.locator('.rf-ins.bad').count(), 0);
			await page.mouse.up();
			await page.waitForTimeout(IDLE);
			assert.deepEqual((await rowsOf(page)).slice(1, 3).map(r => r[0]), ['20 g salt', '2 l water']);

			const egg = await cell(page, '1 egg').boundingBox();
			await drag(page, await center(grip('150 g guanciale')), { x: egg.x + 20, y: egg.y + 4 });
			assert.equal(await page.locator('.rf-ins.bad').count(), 1, 'the insertion line turns red');
			const before = await source(page);
			await page.mouse.up();
			await page.waitForTimeout(IDLE);
			assert.equal(await source(page), before);
		},
	},
	{
		name: 'toolbar: shift-click selects, Combine shows a count, Time and Temp add chips',
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, '3 egg yolks').click({ modifiers: ['Shift'] });
			await cell(page, '1 egg').click({ modifiers: ['Shift'] });
			assert.equal(await page.locator('[data-act=combine] .rf-n').textContent(), '2');
			await page.click('[data-act=combine]');
			await page.keyboard.type('Mix');
			await page.keyboard.press('Escape');
			await page.click('[data-act=time]');
			await page.keyboard.type('2');
			await page.keyboard.press('Escape');
			await page.click('[data-act=temp]');
			await page.keyboard.type('20');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			assert.match(await source(page), /Mix \[2 min\] \[20 °C\]/);
			const chips = await page.$$eval('td.rf-sel .rf-chip', c => c.map(x => [x.textContent, x.classList.contains('rf-temp')]));
			assert.deepEqual(chips, [
				['2 min', false],
				['20 °C', true],
			]);
			await page.click('[data-act=time]');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			assert.match(await source(page), /Mix \[2 min\] \[20 °C\]/, 'Time with a chip already there just edits');
		},
	},
	{
		name: 'toolbar: an empty chip disappears when editing ends',
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Whisk').click();
			await page.keyboard.press('Enter');
			await page.click('[data-act=time]');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			assert.match(await source(page), /\| Whisk +\|/);
		},
	},
	{
		name: 'toolbar: buttons are enabled by the selection',
		async run(page) {
			await load(page);
			await pencil(page);
			const disabled = () => page.$$eval('.rf-bar button:disabled', b => b.map(x => x.dataset.act));
			assert.deepEqual(await disabled(), ['combine', 'edit', 'time', 'temp', 'del', 'undo', 'redo']);
			await cell(page, '1 egg').click({ modifiers: ['Shift'] });
			assert.deepEqual(await disabled(), ['time', 'temp', 'undo', 'redo']);
		},
	},
	// The block is 32 px narrower than the window (16 px gutters). Thresholds: 560, 440, 400.
	...[
		[700, ['Ingredient', 'Combine', 'Edit text', 'Time', 'Temp', 'Delete', 'Done']],
		[520, ['Combine']],
		[460, ['Combine']],
		[420, []],
	].map(([width, labels]) => ({
		name: `toolbar in a ${width - 32} px block shows labels: ${labels.join(', ') || 'none'}`,
		width,
		async run(page) {
			await load(page);
			await pencil(page);
			const shown = await page.$$eval('.rf-bar button span:not(.rf-n)', s => s.filter(x => x.offsetParent).map(x => x.textContent));
			assert.deepEqual(shown, labels);
			const hidden = await page.$$eval('.rf-bar button', b => b.filter(x => !x.offsetParent).map(x => x.dataset.act));
			assert.deepEqual(hidden, width - 32 < 440 ? ['edit', 'redo'] : []);
		},
	})),
	{
		name: 'empty state: add a first ingredient and keep going with Enter',
		async run(page) {
			await load(page, 'title: Toast');
			await page.click('.rf-empty');
			await page.keyboard.type('1 slice bread');
			await page.keyboard.press('Enter');
			await page.keyboard.type('Butter');
			await page.keyboard.press('Escape');
			await page.waitForTimeout(50);
			assert.equal(await source(page), 'title: Toast\n1 slice bread\nButter');
		},
	},
	{
		name: 'touch: tap selects, tapping the only selected cell types',
		touch: true,
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Dice').tap();
			assert.deepEqual(await selectedText(page), ['Dice']);
			assert.equal(await typingKey(page), null);
			await cell(page, 'Whisk').tap();
			assert.equal((await selectedText(page)).length, 2);
			await cell(page, 'Whisk').tap();
			await cell(page, 'Dice').tap();
			await cell(page, 'Dice').tap();
			assert.equal(norm(await typingText(page)), 'Dice');
		},
	},
	{
		name: 'touch: long-press then drag combines rows',
		touch: true,
		async run(page, ctx) {
			await load(page);
			await pencil(page);
			const cdp = await ctx.newCDPSession(page);
			await bringIntoView(cell(page, '1 egg'), 'start');
			const a = await center(cell(page, '1 egg'));
			const b = await center(cell(page, 'Black pepper'));
			const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
			await touch('touchStart', a);
			await page.waitForTimeout(450);
			for (let i = 1; i <= 6; i++) await touch('touchMove', { x: a.x, y: a.y + ((b.y - a.y) * i) / 6 });
			assert.equal(await pill(page), 'Combine 3 rows');
			await touch('touchEnd');
			await page.waitForTimeout(50);
			assert.equal(await typingText(page), '');
		},
	},
	{
		name: 'touch: a quick swipe scrolls instead of combining',
		touch: true,
		async run(page, ctx) {
			await load(page);
			await pencil(page);
			const cdp = await ctx.newCDPSession(page);
			const a = await center(cell(page, '1 egg'));
			const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
			await touch('touchStart', a);
			for (let i = 1; i <= 5; i++) await touch('touchMove', { x: a.x, y: a.y - i * 20 });
			await touch('touchEnd');
			await page.waitForTimeout(500);
			assert.equal(await page.locator('.rf-ov').count(), 0);
			assert.equal(await page.evaluate(() => window.e2e.writes()), 0);
		},
	},
	{
		name: 'touch: the table keeps its sideways scroll through a save',
		touch: true,
		async run(page) {
			await load(page);
			await pencil(page);
			// Scroll as far as the width allows, up to 150 px (landscape may not scroll at all).
			const want = await page.evaluate(() => {
				const sc = document.querySelector('.rf-scroll');
				sc.scrollLeft = Math.min(150, sc.scrollWidth - sc.clientWidth);
				return sc.scrollLeft;
			});
			await cell(page, 'Toss together').tap();
			await cell(page, 'Toss together').tap();
			await page.keyboard.type('!');
			await tapOutside(page);
			await page.waitForTimeout(200);
			assert.equal(await page.evaluate(() => window.e2e.writes()), 1);
			assert.equal(await page.evaluate(() => document.querySelector('.rf-scroll').scrollLeft), want);
		},
	},
	{
		name: 'touch: every touch target is at least 44 px',
		touch: true,
		async run(page) {
			await load(page);
			await pencil(page);
			await cell(page, 'Whisk').tap();
			await bringIntoView(cell(page, 'Whisk'));
			const small = await page.evaluate(() => {
				const out = [];
				const barTop = document.querySelector('.rf-bar').getBoundingClientRect().top;
				const seen = el => {
					const r = el.getBoundingClientRect();
					return r.top >= 22 && r.bottom + 22 <= barTop;
				};
				for (const el of document.querySelectorAll('.rf-bar button, .rf-icon, .rf-add, .rf-ghost')) {
					if (!el.offsetParent) continue;
					const r = el.getBoundingClientRect();
					if (r.width < 44 || r.height < 44) out.push(`${el.className || el.dataset.act} ${r.width}×${r.height}`);
				}
				const hits = (el, x, y) => document.elementFromPoint(x, y)?.closest('.rf-h, .rf-grip') === el;
				// Handles are small to look at; their hit area must reach 21 px from the centre.
				for (const el of [...document.querySelectorAll('.rf-h')].filter(seen)) {
					const r = el.getBoundingClientRect();
					const cx = r.left + r.width / 2;
					const cy = r.top + r.height / 2;
					for (const [dx, dy] of [[21, 0], [-21, 0], [0, 21], [0, -21]]) {
						if (!hits(el, cx + dx, cy + dy)) {
							const at = document.elementFromPoint(cx + dx, cy + dy);
							out.push(`handle ${el.dataset.h} misses ${dx},${dy}: ${at?.tagName}.${at?.className} at y ${cy + dy} of ${innerHeight}`);
						}
					}
				}
				// Grips fill the row's height and reach 44 px in from the table's left edge.
				for (const el of [...document.querySelectorAll('.rf-grip')].filter(seen)) {
					const r = el.getBoundingClientRect();
					const cy = r.top + r.height / 2;
					if (r.height < 44) out.push(`grip ${r.height} px tall`);
					if (!hits(el, r.left + 1, cy) || !hits(el, r.left + 43, cy)) out.push('grip narrower than 44 px');
				}
				return out;
			});
			assert.deepEqual(small, []);
		},
	},
	{
		name: 'touch: selecting a step whose handle sits under the toolbar scrolls the pane to show it',
		touch: true,
		async run(page) {
			await load(page);
			await pencil(page);
			// Scroll so Whisk starts just above the toolbar and runs on under it.
			const covered = await page.evaluate(() => {
				document.getElementById('host').style.marginTop = '100vh';
				const pane = document.getElementById('pane');
				const bar = () => document.querySelector('.rf-bar').getBoundingClientRect();
				const whisk = [...document.querySelectorAll('td.rf-s')].find(td => td.textContent === 'Whisk');
				// The toolbar sticks to the pane's bottom once the block runs past it.
				const stuckTop = pane.getBoundingClientRect().bottom - document.querySelector('.rf-bar').offsetHeight;
				pane.scrollTop += whisk.getBoundingClientRect().top - (stuckTop - 30);
				return bar().top;
			});
			const box = await cell(page, 'Whisk').boundingBox();
			assert.ok(box.y + box.height > covered, 'Whisk runs under the toolbar');
			await page.touchscreen.tap(box.x + box.width / 2, box.y + 12);
			await page.waitForTimeout(700);
			const gap = await page.evaluate(() => document.querySelector('.rf-bar').getBoundingClientRect().top - document.querySelector('.rf-h[data-h=bottom]').getBoundingClientRect().bottom);
			assert.ok(gap >= 8, `the bottom handle clears the toolbar (gap ${gap})`);
			assert.ok(await page.evaluate(() => document.getElementById('pane').scrollTop > 0), 'the pane scrolled, not the window');
		},
	},
	{
		name: 'print: no editing controls, no tints, black borders',
		async run(page) {
			await load(page);
			await page.emulateMedia({ media: 'print' });
			await page.waitForTimeout(300); // the switch itself fades colours; a real export starts in print
			const r = await page.evaluate(() => {
				const vis = sel => [...document.querySelectorAll(sel)].filter(e => getComputedStyle(e).display !== 'none').length;
				const bgs = new Set([...document.querySelectorAll('.rf td, .rf-chip')].map(e => getComputedStyle(e).backgroundColor));
				const borders = new Set([...document.querySelectorAll('.rf td:not(.rf-top0)')].map(e => getComputedStyle(e).borderTopColor));
				return { controls: vis('.rf-icon, .rf-status, .rf-bar'), bgs: [...bgs], borders: [...borders] };
			});
			assert.deepEqual(r, { controls: 0, bgs: ['rgba(0, 0, 0, 0)'], borders: ['rgb(0, 0, 0)'] });
		},
	},
	{
		name: 'motion: a new step scales in, and nothing moves with reduced motion',
		async run(page) {
			await load(page);
			await pencil(page);
			await drag(page, await center(cell(page, '1 egg')), await center(cell(page, 'Black pepper')));
			await page.mouse.up();
			const anim = () => page.evaluate(() => {
				const td = document.querySelector('td.rf-born');
				if (!td?.lastElementChild) return 'no new cell: ' + (td?.outerHTML ?? 'none');
				return getComputedStyle(td.lastElementChild).animationName;
			});
			assert.equal(await anim(), 'rf-born');
			await load(page);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await pencil(page);
			await drag(page, await center(cell(page, '1 egg')), await center(cell(page, 'Black pepper')));
			const ovTransition = await page.evaluate(() => getComputedStyle(document.querySelector('.rf-ov')).transitionDuration);
			await page.mouse.up();
			assert.equal(await anim(), 'none');
			const tdTransition = await page.evaluate(() => getComputedStyle(document.querySelector('td.rf-s')).transitionDuration);
			assert.deepEqual([ovTransition, tdTransition], ['0s', '0s']);
		},
	},
	{
		name: 'print: a recipe too wide for the page fits the page instead of being cut off',
		// About the text width of an A4 or Letter PDF page.
		width: 700,
		async run(page) {
			const steps = Array.from({ length: 8 }, (_, i) => `Step ${i + 1} with a longer description [${i + 2} min]`);
			const rows = ['200 g flour', '2 eggs', '1 pinch of salt', '300 ml milk'].map((g, r) => [g, ...steps.map(t => (r === 0 ? t : '^'))].join(' | '));
			const src = ['title: Wide', ...rows].join('\n');
			await load(page, src);
			assert.ok(await page.evaluate(() => {
				const sc = document.querySelector('.rf-scroll');
				return sc.scrollWidth > sc.clientWidth;
			}), 'on screen the table scrolls sideways');
			assert.equal(await page.locator('.rf style').count(), 0, 'blocks on screen carry no print rules');
			// Rendered the way Obsidian's PDF export does it, then printed.
			await page.evaluate(s => window.e2e.load(s, true), src);
			await page.emulateMedia({ media: 'print' });
			await page.waitForTimeout(300);
			const r = await page.evaluate(() => {
				const rf = document.querySelector('.rf').getBoundingClientRect();
				const t = document.querySelector('.rf-t').getBoundingClientRect();
				const clipped = [...document.querySelectorAll('.rf td')].filter(td => td.scrollWidth > td.clientWidth + 1).map(td => td.textContent);
				return { overflow: Math.round(t.right - rf.right), gap: Math.round(rf.right - t.right), clipped, font: parseFloat(getComputedStyle(document.querySelector('.rf-wrap')).fontSize), wrap: getComputedStyle(document.querySelector('.rf td')).overflowWrap };
			});
			assert.ok(r.overflow <= 0, `table runs ${r.overflow} px past the block`);
			assert.deepEqual(r.clipped, []);
			assert.ok(r.font < 15 && r.font > 5, `the table text is scaled down (${r.font} px)`);
			assert.equal(r.wrap, 'normal', 'words are never broken');
			await page.screenshot({ path: 'tests/e2e/out/print-wide.png', fullPage: true });
		},
	},
	{
		name: 'print: a recipe that fits the page prints at full size',
		width: 900,
		async run(page) {
			await page.evaluate(s => window.e2e.load(s, true), SAMPLE);
			await page.emulateMedia({ media: 'print' });
			await page.waitForTimeout(300);
			assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.rf-wrap')).fontSize), '15px');
		},
	},
	{
		name: 'large recipe: 30 ingredients × 8 columns edits without a long task',
		async run(page) {
			await page.evaluate(() => {
				window.longTasks = [];
				new PerformanceObserver(l => window.longTasks.push(...l.getEntries().map(e => Math.round(e.duration)))).observe({ type: 'longtask', buffered: false });
			});
			await load(page, bigRecipe());
			assert.equal(await page.locator('.rf-err').count(), 0, 'the recipe parses');
			assert.equal(await page.locator('td.rf-s').count(), 15 + 8 + 4 + 2 + 1 + 3);
			await pencil(page);
			await cell(page, 'Step 1.3').click();
			await page.keyboard.type(' quickly');
			await page.keyboard.press('Enter');
			await drag(page, await center(cell(page, '5 g ingredient')), await center(cell(page, '14 g ingredient')));
			await page.mouse.up();
			await page.keyboard.type('Mix');
			await page.keyboard.press('Escape');
			await page.keyboard.press('Control+z');
			await page.click('.rf-done');
			await page.waitForTimeout(IDLE);
			assert.ok((await page.evaluate(() => window.e2e.writes())) >= 1);
			assert.match(await source(page), /Step 1\.3 quickly \[1 min\]/, 'typing goes before the chip');
			const long = await page.evaluate(() => window.longTasks);
			assert.deepEqual(long, [], `long tasks (ms): ${long.join(', ')}`);
		},
	},
];
