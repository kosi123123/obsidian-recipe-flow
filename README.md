# Recipe table

An Obsidian plugin that renders and edits recipes in the Cooking for Engineers table notation, inside a fenced `recipe` block in any note. See `CLAUDE.md` for the full spec and `prototype/index.html` for the approved design.

Status: build step 1 (scaffold plus the save and re-render spike). The table is a plain grid for now. Merged cells, chips and styling come in steps 2 to 4.

## Build

```bash
npm install
```

```bash
npm run check
```

`check` runs ESLint, Vitest and the production build. The build prints `main.js` and `styles.css` sizes against the budgets.

`npm run dev` rebuilds on every change.

## Install in a vault

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/recipe-table/`, then enable "Recipe table" under Settings, Community plugins. On a phone, let your vault sync carry the folder over.

## Step 1 test script

Run the command "Recipe table: Insert sample recipe" in a note. Then, in Live Preview and in Reading view, on desktop and on the phone:

1. Tap the pencil. The block enters edit mode and shows a Done bar.
2. Tap a cell and type. The status says "Editing". Nothing is written while you type, even after a pause.
3. Press Tab. The next cell takes the caret. Still nothing written.
4. Press Enter, wait 1 s. The source updates (check it in Source mode afterwards), the status says "Saved", and the block stays in edit mode with the same cell selected and focused.
5. Type in a cell, then press Esc. It writes at once.
6. Type in a cell, then tap outside the block. It writes at once.
7. Type in a cell, then tap Done. It writes and leaves edit mode.
8. Press Cmd/Ctrl+Z in the note after leaving edit mode. Obsidian's own undo reverts the last write.
9. While editing, clicks and keys inside the block must not move the editor cursor into the code block.
10. Scroll the table sideways on the phone, then edit a cell. The scroll position holds after the save.
11. Embed the note in another note (`![[note]]`). The embed shows "Open note to edit" and no pencil, and double-click does nothing.
12. In Live Preview, hover the block. Only the plugin's pencil shows, not Obsidian's own edit-block button.
