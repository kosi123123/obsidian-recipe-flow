[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://www.buymeacoffee.com/kosi123)

# Recipe Flow

An Obsidian plugin that shows recipes in the tabular recipe notation from [Cooking for Engineers](https://www.cookingforengineers.com), right inside your notes. Ingredients run down the left. Each step is a cell that spans the ingredients it combines, and the last step spans them all. You can edit the table directly, on desktop and on your phone, and the note stays plain text.

![A carbonara recipe drawn as a Recipe Flow table](docs/screenshot.png)

## Install

**From Obsidian:** open Settings, Community plugins, Browse, search for "Recipe Flow", then install and enable it.

**With BRAT, for beta versions:** install the BRAT plugin, run "BRAT: Add a beta plugin for testing", and enter this repository. BRAT keeps it updated.

**By hand:** download `main.js`, `manifest.json` and `styles.css` from the latest release into `<vault>/.obsidian/plugins/recipe-flow/`. Then enable "Recipe Flow" under Settings, Community plugins.

Requires Obsidian 1.4 or later. Works on desktop, iPhone and Android.

## Use

Run "Recipe Flow: Insert empty recipe" or "Insert sample recipe" from the command palette. Or write a `recipe` code block yourself (see below).

**Reading:** hover an ingredient to see its path to the final step, or a step to see what goes into it. On a phone, tap.

**Editing:** tap the pencil, or double-click a cell.

- Click a cell to type in it. Enter in an ingredient adds the next one. Backspace in an empty ingredient deletes it. Tab moves to the next cell, Esc finishes.
- Drag across cells to combine those rows into a new step. On a phone, press and hold first, then drag.
- Drag down the dashed lane on the right to add a final step.
- Select a step and drag its top or bottom handle to change which rows it covers.
- Drag the dotted grip on an ingredient to reorder.
- The toolbar adds ingredients, combines a selection, adds a time or temperature, deletes, undoes and redoes. Cmd/Ctrl+Z and Shift+Cmd+Z (or Ctrl+Y) work too.

Changes save on their own a second after you stop, and right away on Esc, Done or a click outside the table. Obsidian's own undo covers them after you finish.

## Text format

````
```recipe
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
```
````

- The first column holds one ingredient per row. A leading amount ("150 g", "½ tsp", "2-3 cloves") shows muted.
- `^` merges a cell with the one above, `<` with the one to its left.
- Trailing `[...]` on a step become chips: temperatures when they mention °, C, F, heat, low, medium, high or hot, times otherwise.
- `[[links]]`, `[[link|text]]`, `**bold**` and `*italic*` work in any cell.
- Write `\|`, `\^` or `\<` for the characters themselves. An empty cell is written `…`.
- The plugin lines up the pipes whenever it saves.

## PDF export

Borders print, tints and editing controls don't. A table too wide for the page is scaled down to fit, with words kept whole.

## Limitations

- Obsidian treats a code block as plain text, so links inside a recipe open and preview, but don't appear in backlinks or the graph, and aren't updated when you rename the linked note.
- Recipes in embeds, canvas cards and hover previews are read-only. Open the note to edit.

## Development

```bash
npm install
```

```bash
npm run check
```

`check` runs ESLint, the unit tests and the production build, and fails if `main.js` (40 KB) or `styles.css` (12 KB) goes over budget. `npm run dev` rebuilds on every change.

More checks, which use the Chromium that Playwright provides:

- `node tests/e2e/run.mjs` drives the real block with mouse, keyboard and touch against a fake note editor.
- `node tests/visual/compare.mjs` compares the table with the approved prototype in `docs/prototype/`.
- `node tests/visual/themes.mjs <app.css> <themes dir>` checks that Obsidian's and themes' styles don't reach the table.

`qa/Recipe QA.md` is the manual QA note: copy it into a vault and work through its checklists.

To release, open the Actions tab, pick Release and press "Run workflow" on `main`. It tags the commit with the version in `manifest.json`, checks, builds and publishes the release with the three plugin files attached. Pushing a tag equal to that version does the same.

## License

MIT. See `LICENSE`.
