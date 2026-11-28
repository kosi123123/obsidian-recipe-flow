import { Plugin, type Editor } from 'obsidian';
import { RecipeBlock } from './block';
import { SessionStore } from './editor/session';
import { LANG } from './fence';
import { afterPrint, beforePrint } from './print';

const SAMPLE = `\`\`\`${LANG}
title: Spaghetti carbonara
serves: 2
150 g guanciale          | Dice            | Render until crisp [8 min] [medium heat] | Toss together | Fold in off the heat [1 min]
2 l water                | Bring to a boil | Cook al dente [9 min]                    | ^             | ^
20 g salt                | ^               | ^                                        | ^             | ^
320 g spaghetti          | <               | ^                                        | ^             | ^
3 egg yolks              | Whisk           | <                                        | <             | ^
1 egg                    | ^               | ^                                        | ^             | ^
50 g [[Pecorino Romano]] | ^               | ^                                        | ^             | ^
Black pepper, coarse     | ^               | ^                                        | ^             | ^
\`\`\`
`;

/** Insert a block at the cursor, on a line of its own. */
function insert(editor: Editor, block: string): void {
	const cur = editor.getCursor();
	editor.replaceRange((cur.ch === 0 ? '' : '\n') + block, cur);
}

export default class RecipeTablePlugin extends Plugin {
	readonly sessions = new SessionStore();

	override onload(): void {
		this.registerMarkdownCodeBlockProcessor(LANG, (source, el, ctx) => {
			ctx.addChild(new RecipeBlock(this, source, el, ctx));
		});
		// PDF export: scale tables wider than the page down to fit.
		this.registerDomEvent(window, 'beforeprint', () => beforePrint(activeDocument));
		this.registerDomEvent(window, 'afterprint', () => afterPrint(activeDocument));
		this.addCommand({
			id: 'insert-recipe',
			name: 'Insert empty recipe',
			editorCallback: editor => insert(editor, `\`\`\`${LANG}\ntitle: New recipe\n\`\`\`\n`),
		});
		this.addCommand({
			id: 'insert-sample',
			name: 'Insert sample recipe',
			editorCallback: editor => insert(editor, SAMPLE),
		});
	}

	override onunload(): void {
		this.sessions.flushAll();
	}
}
