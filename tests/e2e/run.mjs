// Drives the real block in Chromium with real mouse, keyboard and touch input.
// Usage: node tests/e2e/run.mjs [filter]
import esbuild from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cssBoost } from '../../scripts/css-boost.mjs';
import { tests } from './tests.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'tests/e2e/out');
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

await esbuild.build({ entryPoints: [join(root, 'tests/e2e/page.ts')], bundle: true, outfile: join(out, 'page.js'), format: 'iife', logLevel: 'error', alias: { obsidian: join(root, 'tests/obsidian-shim.ts') } });
await esbuild.build({ entryPoints: [join(root, 'src/styles.css')], bundle: true, outfile: join(out, 'styles.css'), plugins: [cssBoost], logLevel: 'error' });
const proto = readFileSync(join(root, 'docs/prototype/index.html'), 'utf8');
const themeCss = [...proto.matchAll(/^body\.theme-[^\n]*$/gm)].map(m => m[0]).join('\n');
// Lucide-sized placeholder icons, so layout matches Obsidian's setIcon.
writeFileSync(
	join(out, 'index.html'),
	`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
${themeCss}
body{--radius-m:8px;--radius-s:6px;margin:0;background:var(--background-primary);color:var(--text-normal);font:16px/1.6 "DejaVu Sans",sans-serif}
*{box-sizing:border-box;min-width:0}
.svg-icon{width:var(--icon-size);height:var(--icon-size)}
#pane{height:100vh;overflow-y:auto}
#host{max-width:760px;margin:24px auto;padding:0 16px}
pre{font:12px monospace;margin:16px}
</style><link rel="stylesheet" href="styles.css"></head>
<body class="theme-light"><div id="pane"><div id="host"></div><pre id="src"></pre></div><script src="page.js"></script></body></html>`,
);

const filter = process.argv[2];
const browser = await chromium.launch();
let failed = 0;
// Touch scenarios run on each phone shape. Chromium only: WebKit (iOS) needs a real device.
const PHONES = ['iPhone 13', 'iPhone 13 landscape', 'Pixel 7'];
const runs = tests.flatMap(t => (t.touch ? PHONES.map(d => ({ ...t, device: d, name: `${t.name} [${d}]` })) : [t]));
for (const t of runs) {
	if (filter && !t.name.includes(filter)) continue;
	const ctx = await browser.newContext(t.device ? { ...devices[t.device] } : { viewport: { width: t.width ?? 1000, height: 900 } });
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', e => errors.push(String(e)));
	await page.goto(pathToFileURL(join(out, 'index.html')).href);
	try {
		await t.run(page, ctx);
		if (errors.length) throw new Error('page errors: ' + errors.join('; '));
		console.log('  ok    ' + t.name);
	} catch (e) {
		failed++;
		console.log('  FAIL  ' + t.name + '\n        ' + String(e.message ?? e).split('\n').join('\n        '));
		await page.screenshot({ path: join(out, t.name.replace(/\W+/g, '_') + '.png') });
	}
	await ctx.close();
}
await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
