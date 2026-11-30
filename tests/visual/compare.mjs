// Compares the plugin's table with the approved prototype, cell by cell, in Chromium.
// Usage: node tests/visual/compare.mjs [outDir]
// Needs Playwright (preinstalled in the cloud environment; not a project dependency).
import esbuild from 'esbuild';
import { cssBoost } from '../../scripts/css-boost.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = resolve(process.argv[2] ?? join(root, 'tests/visual/out'));
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

await esbuild.build({ entryPoints: [join(root, 'tests/visual/harness.ts')], bundle: true, outfile: join(out, 'harness.js'), format: 'iife', logLevel: 'error' });
await esbuild.build({ entryPoints: [join(root, 'src/styles.css')], bundle: true, outfile: join(out, 'styles.css'), plugins: [cssBoost], minify: true, logLevel: 'error' });

// Theme variables exactly as the prototype defines them.
const proto = readFileSync(join(root, 'docs/prototype/index.html'), 'utf8');
const themeCss = [...proto.matchAll(/^body\.theme-[^\n]*$/gm)].map(m => m[0]).join('\n');
const FONT = `body,body *{font-family:"DejaVu Sans",sans-serif!important}`;
writeFileSync(
	join(out, 'harness.html'),
	`<!doctype html><html><head><meta charset="utf-8"><style>
${themeCss}
body{--radius-m:8px;--radius-s:6px;margin:0;background:var(--background-primary);color:var(--text-normal);font:16px/1.6 sans-serif}
*{box-sizing:border-box;min-width:0}
.svg-icon{width:var(--icon-size);height:var(--icon-size);stroke-width:var(--icon-stroke);fill:none;stroke:currentColor}
.note{width:760px;margin:40px}
${FONT}
</style><link rel="stylesheet" href="styles.css"></head>
<body class="theme-light skin-default"><div class="note"><div class="rf" id="rf"></div></div><script src="harness.js"></script></body></html>`,
);

const SAMPLE = readFileSync(join(root, 'tests/fixtures.ts'), 'utf8')
	.match(/SAMPLE_TEXT = \[([\s\S]*?)\]\.join/)[1]
	.split('\n')
	.map(l => l.trim())
	.filter(l => l.startsWith("'"))
	.map(l => l.replace(/^'|',?$/g, '').replace(/\\'/g, "'"))
	.join('\n');

const measure = () => {
	const rf = document.querySelector('.rf');
	const base = rf.getBoundingClientRect();
	const rel = el => {
		const r = el.getBoundingClientRect();
		return [r.left - base.left, r.top - base.top, r.width, r.height].map(v => Math.round(v * 10) / 10);
	};
	const cells = [...rf.querySelectorAll('td, .rf-grip, .rf-bar button, .rf-title')].map(td => ({
		text: (td.textContent.trim() || td.className).replace(/\s+/g, ' '),
		box: rel(td),
		bg: getComputedStyle(td).backgroundColor,
		fw: getComputedStyle(td).fontWeight,
	}));
	return { rf: rel(rf), head: rel(rf.querySelector('.rf-head')), cells };
};

const browser = await chromium.launch();
let worst = 0;
const report = [];
for (const theme of ['light', 'dark']) {
	for (const [width, editing] of [[1280, false], [390, false], [1280, true], [390, true]]) {
		const page = await browser.newPage({ viewport: { width, height: 1600 }, deviceScaleFactor: 1 });
		await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
		await page.goto(pathToFileURL(join(root, 'docs/prototype/index.html')).href);
		await page.addStyleTag({ content: FONT });
		await page.evaluate(t => {
			document.body.classList.toggle('theme-dark', t === 'dark');
			document.body.classList.toggle('theme-light', t !== 'dark');
			document.querySelector('[data-mode=' + t + ']')?.click();
			document.querySelector('.note').style.cssText = 'width:' + (innerWidth < 500 ? innerWidth - 32 : 760) + 'px;max-width:none;margin:40px';
		}, theme);
		await page.waitForTimeout(400); // let the prototype's colour transitions finish
		if (editing) {
			await page.evaluate(() => document.querySelector('.rf [data-act=toggle]').click());
			await page.mouse.move(0, 0);
			await page.waitForTimeout(400);
		}
		const want = await page.evaluate(measure);
		const tag = `${theme}-${width}${editing ? '-edit' : ''}`;
		await page.locator('.rf').screenshot({ path: join(out, `prototype-${tag}.png`) });

		await page.goto(pathToFileURL(join(out, 'harness.html')).href);
		await page.evaluate(([t, src, editing]) => {
			document.body.className = 'theme-' + t + ' skin-default';
			document.querySelector('.note').style.width = (innerWidth < 500 ? innerWidth - 32 : 760) + 'px';
			window.drawRecipe(src, editing);
		}, [theme, SAMPLE, editing]);
		const got = await page.evaluate(measure);
		await page.locator('.rf').screenshot({ path: join(out, `plugin-${tag}.png`) });
		await page.close();

		const diffs = [];
		const cmp = (name, a, b) => {
			const d = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
			worst = Math.max(worst, d);
			if (d > 0.5) diffs.push(`${name}: prototype ${a.join(',')} plugin ${b.join(',')}`);
		};
		cmp('block', want.rf, got.rf);
		cmp('header', want.head, got.head);
		if (want.cells.length !== got.cells.length) diffs.push(`cell count ${want.cells.length} vs ${got.cells.length}`);
		want.cells.forEach((c, i) => {
			const g = got.cells[i];
			if (!g || (c.box[2] === 0 && g.box[2] === 0)) return; // hidden in both
			if (c.text.replace(/\s/g, '') !== g.text.replace(/\s/g, '')) diffs.push(`cell ${i} text “${c.text}” vs “${g.text}”`);
			cmp(`cell “${c.text}”`, c.box, g.box);
			if (c.bg !== g.bg) diffs.push(`cell “${c.text}” background ${c.bg} vs ${g.bg}`);
			if (c.fw !== g.fw) diffs.push(`cell “${c.text}” weight ${c.fw} vs ${g.fw}`);
		});
		report.push(`${theme} ${width}px${editing ? ' editing' : ''}: ${diffs.length ? diffs.length + ' differences' : 'identical'}`, ...diffs.map(d => '  ' + d));
	}
}
const bp = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await bp.goto(pathToFileURL(join(out, 'harness.html')).href);
const b = await bp.evaluate(() => window.bench(300));
const ph = await bp.evaluate(() => window.phases(500));
const render = ph.layout + ph.grid + ph.dom;
report.push(
	`${b.rows} ingredients × ${b.cols} columns: render (layout + table DOM) ${render.toFixed(3)} ms, parse ${ph.parse.toFixed(3)} ms, whole block redraw ${b.ms.toFixed(3)} ms`,
);
if (render >= 1) report.push('  OVER the 1 ms render budget');
await bp.locator('.rf').screenshot({ path: join(out, 'plugin-big.png') });
await browser.close();
console.log(report.join('\n'));
console.log(`largest box difference: ${worst}px. Screenshots in ${out}`);
process.exitCode = worst > 0.5 || render >= 1 ? 1 : 0;
