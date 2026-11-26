import esbuild from 'esbuild';
import { builtinModules } from 'node:module';
import { statSync } from 'node:fs';

const prod = process.argv[2] === 'production';

const shared = {
	bundle: true,
	logLevel: 'info',
	minify: prod,
	sourcemap: prod ? false : 'inline',
	treeShaking: true,
};

const js = await esbuild.context({
	...shared,
	entryPoints: ['src/main.ts'],
	outfile: 'main.js',
	format: 'cjs',
	target: 'es2021',
	external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', ...builtinModules],
	legalComments: 'none',
});

const css = await esbuild.context({
	...shared,
	sourcemap: false,
	entryPoints: ['src/styles.css'],
	outfile: 'styles.css',
});

if (prod) {
	await js.rebuild();
	await css.rebuild();
	await js.dispose();
	await css.dispose();
	// Budgets from CLAUDE.md: main.js < 30 KB, styles.css < 10 KB (minified).
	for (const [file, limit] of [['main.js', 30 * 1024], ['styles.css', 10 * 1024]]) {
		const size = statSync(file).size;
		const mark = size <= limit ? 'ok' : 'OVER BUDGET';
		console.log(`${file}: ${(size / 1024).toFixed(1)} KB of ${limit / 1024} KB  ${mark}`);
	}
} else {
	await Promise.all([js.watch(), css.watch()]);
}
