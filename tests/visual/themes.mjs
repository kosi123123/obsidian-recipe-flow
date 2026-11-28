// Renders the sample inside Obsidian's real page structure, with Obsidian's app.css and
// community themes loaded, and checks that no outside style leaks into the recipe table.
// Usage: node tests/visual/themes.mjs <obsidian app.css> <themes dir> [outDir]
//   <themes dir> holds one folder per theme with its theme.css (git clones of the theme repos).
// Obsidian's CSS and the themes are not in this repo; fetch them separately.
import esbuild from 'esbuild';
import { cssBoost } from '../../scripts/css-boost.mjs';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [appCss, themesDir, outArg] = process.argv.slice(2);
if (!appCss || !themesDir) {
	console.error('Usage: node tests/visual/themes.mjs <obsidian app.css> <themes dir> [outDir]');
	process.exit(2);
}
const out = resolve(outArg ?? join(root, 'tests/visual/out/themes'));
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

await esbuild.build({ entryPoints: [join(root, 'tests/visual/harness.ts')], bundle: true, outfile: join(out, 'harness.js'), format: 'iife', logLevel: 'error' });
await esbuild.build({ entryPoints: [join(root, 'src/styles.css')], bundle: true, outfile: join(out, 'styles.css'), plugins: [cssBoost], minify: true, logLevel: 'error' });
writeFileSync(join(out, 'app.css'), readFileSync(resolve(appCss)));

const themes = [['Default', null, '']];
for (const d of readdirSync(resolve(themesDir))) {
	const css = join(resolve(themesDir), d, 'theme.css');
	if (!existsSync(css)) continue;
	writeFileSync(join(out, d + '.css'), readFileSync(css));
	themes.push([d, d + '.css', '']);
	// AnuPpuccin's optional table striping, set through Style Settings body classes.
	if (/anuppuccin/i.test(d)) themes.push([d + ' (striped tables)', d + '.css', 'anp-table-toggle anp-table-checkered anp-table-width']);
}

const READING = rf => `<div class="app-container"><div class="workspace-leaf-content" data-type="markdown"><div class="markdown-reading-view">
<div class="markdown-preview-view markdown-rendered node-insert-event is-readable-line-width allow-fold-headings show-indentation-guide allow-fold-lists">
<div class="markdown-preview-sizer markdown-preview-section"><div class="el-p"><p>Text above.</p></div><div class="el-pre"><div class="block-language-recipe">${rf}</div></div><div class="el-p"><p>Text below.</p></div></div></div></div></div></div>`;
const LIVE = rf => `<div class="app-container"><div class="workspace-leaf-content" data-type="markdown"><div class="markdown-source-view cm-s-obsidian mod-cm6 is-live-preview is-readable-line-width node-insert-event">
<div class="cm-editor"><div class="cm-scroller"><div class="cm-sizer"><div class="cm-contentContainer"><div class="cm-content">
<div class="cm-line">Text above.</div><div class="cm-preview-code-block cm-embed-block markdown-rendered cm-lang-recipe"><div class="block-language-recipe">${rf}</div><div class="embed-actions"><div class="embed-action edit-block-button">x</div></div></div><div class="cm-line">Text below.</div>
</div></div></div></div></div></div></div></div>`;

const page = (theme, bodyCls, mode, view) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="app.css">${theme ? `<link rel="stylesheet" href="${theme}">` : ''}<link rel="stylesheet" href="styles.css">
<style>/* CodeMirror base theme (injected by CodeMirror at runtime) */.cm-content{flex-grow:2;flex-shrink:1;display:block}.app-container{width:800px;padding:20px}.svg-icon{width:var(--icon-size);height:var(--icon-size)}</style></head>
<body class="theme-${mode} ${bodyCls} is-focused">${(view === 'reading' ? READING : LIVE)('<div class="rf" id="rf"></div>')}<script src="harness.js"></script></body></html>`;

/** Runs in the page: compares every recipe element with what plugin.css intends. */
function audit() {
	const rf = document.querySelector('.rf');
	const probe = css => {
		const d = document.createElement('div');
		d.style.cssText = css;
		rf.appendChild(d);
		const cs = getComputedStyle(d);
		const v = { bg: cs.backgroundColor, color: cs.color, pt: cs.paddingTop, pl: cs.paddingLeft, border: cs.borderTopColor };
		d.remove();
		return v;
	};
	const want = {
		primary: probe('background:var(--background-primary)').bg,
		secondary: probe('background:var(--background-secondary)').bg,
		final: probe('background:color-mix(in srgb,var(--interactive-accent) 13%,var(--background-primary))').bg,
		border: probe('border:1px solid var(--background-modifier-border)').border,
		accent: probe('color:var(--text-accent)').color,
		pad: probe('padding:var(--rf-py) var(--rf-px)'),
	};
	const bad = [];
	const check = (what, got, exp) => {
		if (got !== exp) bad.push(`${what}: ${got} (want ${exp})`);
	};
	const rect = el => el.getBoundingClientRect();
	const table = rf.querySelector('table');
	const tcs = getComputedStyle(table);
	check('table margin', tcs.margin, '0px');
	check('table border', tcs.borderTopWidth + ' ' + tcs.borderLeftWidth, '0px 0px');
	check('table background', tcs.backgroundColor, 'rgba(0, 0, 0, 0)');
	check('table box-shadow', tcs.boxShadow, 'none');
	check('gap header→table', String(Math.round(rect(table).top - rect(rf.querySelector('.rf-head')).bottom)), '0');
	check('gap table→block end', String(Math.round(rect(rf).bottom - rect(table).bottom)), '1');
	const scroll = rf.querySelector('.rf-scroll');
	check('table fills block width', String(Math.round(rect(table).width)), String(Math.round(scroll.clientWidth)));
	for (const tr of rf.querySelectorAll('tr')) {
		const cs = getComputedStyle(tr);
		check('row background', cs.backgroundColor, 'rgba(0, 0, 0, 0)');
		check('row border', cs.borderTopWidth + ' ' + cs.borderBottomWidth, '0px 0px');
	}
	const fontSize = getComputedStyle(table).fontSize;
	for (const td of rf.querySelectorAll('td')) {
		const cs = getComputedStyle(td);
		const name = '“' + td.textContent.trim().slice(0, 18) + '”';
		const isStep = td.classList.contains('rf-s');
		check(name + ' background', cs.backgroundColor, td.classList.contains('rf-final') ? want.final : isStep ? want.secondary : want.primary);
		check(name + ' text-align', cs.textAlign, isStep ? 'center' : 'start');
		check(name + ' padding', cs.paddingTop + ' ' + cs.paddingLeft, want.pad.pt + ' ' + want.pad.pl);
		check(name + ' vertical-align', cs.verticalAlign, 'middle');
		check(name + ' font', cs.fontSize + ' ' + cs.fontWeight, fontSize + ' ' + (isStep ? '500' : '400'));
		check(name + ' box-shadow', cs.boxShadow, 'none');
		const top = td.classList.contains('rf-top0') ? '0px' : '1px';
		const left = td.classList.contains('rf-l0') ? '0px' : '1px';
		check(name + ' borders t r b l', [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].join(' '), `${top} 0px 0px ${left}`);
		if (top === '1px') check(name + ' border colour', cs.borderTopColor, want.border);
	}
	const a = rf.querySelector('a.internal-link');
	check('link colour', getComputedStyle(a).color, want.accent);
	const btn = rf.querySelector('.rf-icon');
	const bcs = getComputedStyle(btn);
	check('pencil button', [bcs.backgroundColor, bcs.boxShadow, bcs.borderTopWidth, bcs.width, bcs.height].join(' '), 'rgba(0, 0, 0, 0) none 0px 34px 34px');
	for (const chip of rf.querySelectorAll('.rf-chip')) check('chip box-shadow', getComputedStyle(chip).boxShadow, 'none');
	const actions = document.querySelector('.cm-lang-recipe > .embed-actions');
	if (actions) check('Obsidian edit button hidden', getComputedStyle(actions).display, 'none');
	return bad;
}

/** Runs in the page in edit mode: the toolbar and add-row buttons must look like the prototype's. */
function auditEdit() {
	const rf = document.querySelector('.rf');
	const bad = [];
	const probe = document.createElement('div');
	probe.style.cssText = 'color:var(--text-muted)';
	rf.appendChild(probe);
	const muted = getComputedStyle(probe).color;
	probe.remove();
	for (const b of rf.querySelectorAll('.rf-bar button:not(.rf-done), .rf-add')) {
		if (!b.offsetParent) continue;
		const cs = getComputedStyle(b);
		const got = [cs.backgroundColor, cs.boxShadow, cs.borderTopWidth, cs.fontWeight, cs.color, cs.paddingLeft].join(' | ');
		const want = ['rgba(0, 0, 0, 0)', 'none', '0px', getComputedStyle(rf).fontWeight, muted, '10px'].join(' | ');
		if (got !== want) bad.push(`button ${b.dataset.act}: ${got} (want ${want})`);
	}
	const done = getComputedStyle(rf.querySelector('.rf-done'));
	if (done.boxShadow !== 'none') bad.push('Done box-shadow: ' + done.boxShadow);
	const lane = getComputedStyle(rf.querySelector('.rf-ghost'));
	if (lane.borderLeftStyle !== 'dashed') bad.push('lane border: ' + lane.borderLeftStyle);
	return bad;
}

const SAMPLE = readFileSync(join(root, 'tests/fixtures.ts'), 'utf8')
	.match(/SAMPLE_TEXT = \[([\s\S]*?)\]\.join/)[1]
	.split('\n')
	.map(l => l.trim())
	.filter(l => l.startsWith("'"))
	.map(l => l.replace(/^'|',?$/g, ''))
	.join('\n');

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
let failures = 0;
for (const [name, css, bodyCls] of themes) {
	for (const mode of ['light', 'dark']) {
		for (const view of ['reading', 'live']) {
			const file = `${name.replace(/\W+/g, '_')}-${mode}-${view}.html`;
			writeFileSync(join(out, file), page(css, bodyCls, mode, view));
			const p = await ctx.newPage();
			await p.goto(pathToFileURL(join(out, file)).href);
			await p.evaluate(src => window.drawRecipe(src, false), SAMPLE);
			const bad = await p.evaluate(audit);
			await p.evaluate(src => window.drawRecipe(src, true), SAMPLE);
			bad.push(...(await p.evaluate(auditEdit)));
			await p.locator('.rf').screenshot({ path: join(out, file.replace('.html', '.png')) });
			await p.close();
			failures += bad.length;
			console.log(`${name}, ${mode}, ${view}: ${bad.length ? bad.length + ' leaks' : 'clean'}`);
			for (const b of bad.slice(0, 12)) console.log('    ' + b);
			if (bad.length > 12) console.log(`    … and ${bad.length - 12} more`);
		}
	}
}
await browser.close();
process.exitCode = failures ? 1 : 0;
