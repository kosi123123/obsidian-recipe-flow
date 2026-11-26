// esbuild plugin for src/styles.css. Adds `:not(#_)` after the first `.rf…` class of every
// plugin selector. It matches every element but carries ID weight, so no class-based rule
// from Obsidian or a theme can override the recipe table, while the plugin's own rules keep
// their order among themselves (each gains the same weight).
import { readFile } from 'node:fs/promises';

export const BOOST = ':not(#_)';

function boostSelector(sel) {
	let depth = 0;
	for (let i = 0; i < sel.length; i++) {
		const ch = sel[i];
		if (ch === '(') depth++;
		else if (ch === ')') depth--;
		// `.rf` or `.rf-…`, outside any :not()/:is() argument.
		else if (depth === 0 && sel.startsWith('.rf', i) && !/\w/.test(sel[i + 3] ?? '')) {
			let j = i + 1;
			while (j < sel.length && /[\w-]/.test(sel[j])) j++;
			return sel.slice(0, j) + BOOST + sel.slice(j);
		}
	}
	return sel;
}

function splitTop(prelude) {
	const parts = [];
	let depth = 0;
	let cur = '';
	for (const ch of prelude) {
		if (ch === '(') depth++;
		if (ch === ')') depth--;
		if (ch === ',' && depth === 0) {
			parts.push(cur);
			cur = '';
		} else cur += ch;
	}
	parts.push(cur);
	return parts;
}

export function boostCss(css) {
	return css
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/([^{};]+)\{/g, (whole, prelude) => {
			if (prelude.trim().startsWith('@') || !prelude.includes('.rf')) return whole;
			return splitTop(prelude).map(boostSelector).join(',') + '{';
		});
}

export const cssBoost = {
	name: 'css-boost',
	setup(build) {
		build.onLoad({ filter: /src[\\/]styles\.css$/ }, async args => ({ contents: boostCss(await readFile(args.path, 'utf8')), loader: 'css' }));
	},
};
