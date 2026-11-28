# Recipe table

An Obsidian plugin that renders and edits recipes in the Cooking for Engineers table notation, inside a fenced `recipe` block in any note. See `CLAUDE.md` for the full spec and `prototype/index.html` for the approved design.

Status: build steps 1 to 9 done. Step 10, QA: copy `qa/Recipe QA.md` into your vault and work through its checklists on each device.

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

## Step 9 test script

Run "Recipe table: Insert sample recipe" in a note. Check in Live Preview and Reading view, on desktop and on the phone.

1. Tap the pencil. The toolbar sits at the bottom of the block and stays in view while you scroll.
2. Typing: click (desktop) or tap twice (phone) a cell to type. Enter in an ingredient adds the next one. Backspace in an empty ingredient deletes its row. Tab moves on. Esc finishes.
3. Title: click it, rename the recipe, press Enter.
4. Combine: on desktop, drag across a few cells. On the phone, press and hold a cell, then drag. The pill reads "Combine N rows", and the new step is ready to type.
5. Drag down the dashed lane on the right: a new final step appears.
6. Select a step: handles appear on its top and bottom edges. Drag one. Pulling in whole steps says so ("pulls in …"). A drag that would split a step turns red, names it, and changes nothing.
7. Drag the dotted grip on an ingredient to reorder. The line turns red where a drop would split a step.
8. Select several cells (Shift-click on desktop, taps on the phone): Combine shows the count. Select a step and tap Time, then type a number. Same for Temp. Delete removes the selection.
9. Undo and Redo in the toolbar, and Cmd/Ctrl+Z, Shift+Cmd+Z or Ctrl+Y on desktop. Arrow keys move the selection. Esc clears it, a second Esc leaves edit mode.
10. On the phone, select a step that runs under the toolbar: the note scrolls just enough to show its bottom handle.
11. After Done, Cmd/Ctrl+Z in the note undoes the last write, like any edit.
12. Export the note to PDF: no buttons, no tinted cells, black borders.
13. Turn on Reduce motion in your system settings: new steps appear without the scale-in.

## Step 4 test script

Run "Recipe table: Insert sample recipe" in a note. Check each item in Reading view and in Live Preview, on desktop and on the phone, in light and dark.

1. The table looks like the prototype: merged cells, muted quantities, time and temperature chips, the tinted final step.
2. Hover an ingredient: its path to the final step lights up. Hover a step: the cells feeding it light up. On the phone, tap a cell to toggle the same highlight.
3. Click "Pecorino Romano": the note opens. Cmd/Ctrl-click opens it in a new tab. Hovering it shows a page preview, following your Page preview settings.
4. Scroll the table sideways on the phone: the ingredient column stays put.
5. Edit mode still works as in step 1: pencil, type, Tab, Enter, Esc, Done. Tab follows reading order. Type `Boil [ min]` and press Esc: the empty `[ min]` disappears.
6. Replace a cell in the first recipe row with `^`: the block shows the error with the note line number and the raw line. In Live Preview, tap the error to jump to that line.
7. A block with only `title: Toast` shows "Add an ingredient". Tapping it enters edit mode with an empty first ingredient.
8. In Live Preview, hovering the block shows no outline from Obsidian, and clicking lines just above and below the block puts the cursor where you clicked.
9. Switch themes (Default, Minimal, AnuPpuccin, Things, and your own): every step cell has the same background, step text is centred, and there's no gap between the header and the table.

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
