import { Plugin } from 'obsidian';
import { RecipeBlock } from './block';
import { SessionStore } from './editor/session';
import { LANG } from './fence';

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

export default class RecipeTablePlugin extends Plugin {
	readonly sessions = new SessionStore();

	override onload(): void {
		this.registerMarkdownCodeBlockProcessor(LANG, (source, el, ctx) => {
			ctx.addChild(new RecipeBlock(this, source, el, ctx));
		});
		this.addCommand({
			id: 'insert-sample',
			name: 'Insert sample recipe',
			editorCallback: editor => {
				const cur = editor.getCursor();
				const prefix = cur.ch === 0 ? '' : '\n';
				editor.replaceRange(prefix + SAMPLE, cur);
			},
		});
	}

	override onunload(): void {
		this.sessions.flushAll();
	}
}
