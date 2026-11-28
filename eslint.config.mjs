import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
	globalIgnores(['node_modules', 'main.js', 'styles.css', 'esbuild.config.mjs', 'tests/visual/*.mjs', 'tests/e2e/*.mjs', 'tests/e2e/out', 'scripts', 'tests/visual/out', 'prototype']),
	...obsidianmd.configs.recommended,
	{
		languageOptions: {
			parserOptions: {
				projectService: { allowDefaultProject: ['eslint.config.mjs'] },
			},
		},
	},
]);
