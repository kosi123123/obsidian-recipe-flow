# Recipe Flow: Obsidian plugin

An Obsidian plugin that renders and edits recipes in the Cooking for Engineers tabular notation (cookingforengineers.com) inside existing `.md` notes. Ingredients run down the left column. Each step is a cell that spans the rows it combines, and the final step spans every row.

Owner: K. Works on desktop and phone (Obsidian mobile gets heavy use, so mobile is a first-class target).

## Status

- Planning and the design prototype are done and approved.
- `prototype/` holds the approved reference: `index.html` (open in a browser), `model.js`, `ui.js`, `plugin.css`.
- Hosted version of the prototype: https://claude.ai/artifact/5GQcmv1GycjC1A5zxNjVbu
- Build steps 1 to 9 are done. Step 10: automated checks pass; K runs `qa/Recipe QA.md` (test recipes plus tick-box checklists per device) in the vault. K's QA passed. Step 11: version 1.0.0; `.github/workflows/ci.yml` runs `npm run check` on every push; `.github/workflows/release.yml` publishes a release with main.js, manifest.json and styles.css when a tag equal to the manifest version is pushed.
- Decided in step 10: when typing starts in a step, the caret goes after the description, before any trailing chips, so typed words don't turn the chips into plain text (the prototype put it at the very end).
- `node tests/e2e/run.mjs [filter]` drives the real block in Chromium against a fake note editor that rebuilds it on every write (`tests/e2e/page.ts`): typing, keys, undo, combine, lane, resize, grip, toolbar, print, motion, and touch scenarios on iPhone portrait, iPhone landscape and Pixel 7. WebKit isn't installed here, so iOS Safari itself is covered only by K's device runs.
- Decided in steps 5 to 9: the Combine label hides under 400 px as specified here (the prototype CSS hid it under 440 px). On touch screens in edit mode, ingredient rows are at least 44 px tall so the grip meets the 44 px target. In print, chips lose their tint. A table wider than the paper is scaled down to fit (`src/print.ts`). Obsidian's PDF export renders the note into an attached `.print` container in a hidden window and prints that window, so print events on the main window never fire, and plugins may not add `<style>` elements. A block rendered inside `.print` stores `--rf-k` (15 px ÷ its narrowest whole-word table width); print CSS sizes the table font to `min(15px, 100cqw × k)` and makes every table dimension scale with the font. Cell colour fades also stop under `prefers-reduced-motion`. The handle reveal scrolls the note's pane (the nearest scrolling ancestor), never the window.
- `node tests/visual/compare.mjs` renders the sample with the plugin's renderer and with `prototype/index.html` in Chromium, light and dark, at 1280 and 390 px, and compares every cell's box, background and weight. It also times layout + DOM for 30 ingredients × 8 step columns against the 1 ms budget. Run it after any change to `render.ts`, `inline.ts` or `styles.css`.
- Obsidian's app.css and themes style every table inside a note (margins, font size, borders, ellipsis, row and column striping through `--table-*-background`). `scripts/css-boost.mjs` adds `:not(#_)` to every plugin selector at build time, giving it ID weight so no class-based outside rule wins, and `src/styles.css` opens with `:where()` resets for table, tr, td and button. Write plugin CSS normally; the build does the boosting.
- `node tests/visual/themes.mjs <obsidian app.css> <themes dir>` renders the sample inside Obsidian's real Reading view and Live Preview DOM with Obsidian's CSS and each theme (light and dark) and reports any outside style on the table. Obsidian's CSS comes from its release `.asar` (obsidianmd/obsidian-releases); themes are git clones of their repos. Neither is committed. Run it after any CSS change.
- Internal class members use `#private` names so esbuild shortens them; TypeScript `private` names stay at full length in `main.js`.
- `src/styles.css` is the source; the build writes a minified `styles.css` at the root. Root `main.js` and `styles.css` are build output and not committed.
- `src/fence.ts` (pure fence location and body replacement) and `src/block.ts` (the `MarkdownRenderChild` per block) sit beside the files listed under Architecture.
- Tests mock Obsidian's runtime through `tests/obsidian-shim.ts` (aliased as `obsidian` in `vitest.config.ts`).
- Name decided by K (2026-11-28): Recipe Flow, id `recipe-flow`. `manifest.json` is the one place the plugin reads them from. K chose not to use "Tabular Recipe Notation", Michael Chu's own term for the format; it may appear in descriptions as credit.

## Non-negotiables

1. **Looks great and polished.** Match the prototype pixel for pixel in spacing, states and motion. If something in Obsidian forces a change, keep the intent and tell K.
2. **Lightweight.** Zero runtime dependencies, vanilla TypeScript and DOM. `main.js` under 40 KB minified (raised from 30 KB by K on 2026-11-26, since steps 1 to 4 already take 21 KB and the editing UI is still to come), `styles.css` under 12 KB minified (raised from 5 KB to 10 KB by K on 2026-11-26, since the approved prototype styles alone are 9.2 KB, then to 12 KB the same day for the theme protection in `scripts/css-boost.mjs`). Render under 1 ms for 30 ingredients. No work at startup beyond registering the processor and commands. No vault scans, no file watchers.
3. **Mobile works fully.** iPhone and Android, portrait and landscape, light and dark.
4. **The note stays plain text** and readable without the plugin.

## Text format (source of truth)

A fenced code block with the language `recipe`. The grid mirrors the rendered table.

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

Rules:
- Header lines come first. Known keys only: `title`, `serves`. Any other line is a grid row.
- Cells split on unescaped `|`, then trim.
- `^` merges with the cell above. `<` merges with the cell to the left.
- Escapes: `\|`, `\^`, `\<`. An empty cell serializes as `…`.
- A row shorter than the widest row gets `<` for the missing trailing cells.
- Column 0 holds ingredients, one per row. Every other cell region is a step.
- Chips: one or more trailing `[...]` groups on a step. Temperature when the content matches `/°|\b\d+\s*[CF]\b|heat|\b(low|medium|high|hot)\b/i`, otherwise time. A `[` directly before the group (as in `[[link]]`) is not a chip.
- Inline: `[[link]]`, `[[link|alias]]`, `**bold**`, `*italic*`. Nothing else.
- Ingredient quantity: leading number or fraction plus an optional unit, rendered muted with tabular numerals. Regex in `prototype/ui.js` (`QTY`).
- Blank lines are ignored. Comments are not supported in v1 because they would not survive a round trip.
- The serializer pads columns so the pipes line up, and trims trailing spaces.

Parsing errors render inline with the line number and the raw text below. A block never renders blank.

## Data model

```ts
type Ingredient = { id: string; t: string };
type Step = { id: string; t: string; col: number; set: string[] }; // set = ingredient ids
type Recipe = { title: string; serves: string; ings: Ingredient[]; steps: Step[] };
```

Ids live in memory only. They never go into the file.

**Tree rule** (`valid()` in `prototype/model.js`):
- Each step's ingredients sit in adjacent rows.
- Any two steps are either disjoint or nested.
- When one step contains another, the outer one has the higher column. Equal row ranges are allowed if the columns differ (a chain of steps).

**Layout:** a step's cell runs from its own column to one before its innermost parent's column, or to the last column for top-level steps. An ingredient cell runs from column 0 to one before its innermost step's column. The final step is a top-level step in the last column. This fills the grid with no holes and no overlaps. The fuzz test checks this.

## Operations (port `prototype/model.js` as is, then type it)

- `combine(r0, r1, dragCol)`: first expand the range until no step partly overlaps it. Steps inside the range become children. A step with exactly the same range counts as a child when its column is below `dragCol`, otherwise as a parent. The new column is `max(1 + highest child column, dragCol)`, capped at the innermost parent's column. If it collides, shift only the ancestor chain to the right. Then compact the columns. Users never pick columns.
- `resize(stepId, r0, r1)`: remove the step and re-combine its new range with its original column, keeping its id and text. Return null if the result is invalid.
- `move(ingId, toIndex)`: allowed only if every step stays in adjacent rows.
- `addIng(after)`: a new row joins every step that contains both of its neighbours.
- `del(keys)`: remove the cells, drop steps left empty, compact.
- `compact()`: renumber step columns to 1..n, keeping their order.

## Architecture

```
src/main.ts         Plugin lifecycle, code block processor, commands, settings
src/grid.ts         Parse text → Recipe, serialize Recipe → text, error reporting
src/model.ts        valid, layout, grid, combine, resize, move, addIng, del, compact
src/render.ts       Read-only table DOM. No Obsidian imports.
src/inline.ts       Links, bold, italic, quantity, chips. Builds DOM nodes, never HTML strings.
src/editor/         Loaded on the first switch to edit mode only:
  session.ts        Edit state per block (selection, caret, undo stack), survives re-renders
  gestures.ts       Pointer and touch: drag to combine, lane, long-press, handles, grip
  keyboard.ts       Enter, Tab, Esc, Backspace, arrows, undo and redo
  toolbar.ts        Toolbar and enabled states
  overlay.ts        Selection overlay, insertion line, resize handles
src/save.ts         Write back to the note
styles.css          Port of prototype/plugin.css
tests/              Vitest
```

Keep `render.ts` and the model free of Obsidian imports so they run under Vitest with happy-dom.

## Rendering in Obsidian

- `registerMarkdownCodeBlockProcessor('recipe', ...)`. This covers Reading view, Live Preview, PDF export and mobile.
- Wrap each block in a `MarkdownRenderChild` and attach every listener through `registerDomEvent` so it cleans up on unload.
- Build the DOM with `createEl` / `createSpan`. Never pass user text through `innerHTML`.
- Links: `a.internal-link` with `data-href` and `href`. Open them with `app.workspace.openLinkText` and trigger hover preview through the `hover-link` event, so they behave like native links.
- Icons: Obsidian's `setIcon()` with the Lucide names `pencil`, `check`, `plus`, `merge`, `type`, `clock`, `thermometer`, `trash-2`, `undo-2`, `redo-2`, `grip-vertical`, `move-vertical`. This adds no bundle weight.
- Positions for overlays and handles go through `el.setCssStyles()`. Everything else stays in CSS classes.
- Use only Obsidian CSS variables: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--background-modifier-hover`, `--text-normal`, `--text-muted`, `--text-faint`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--text-error`, `--color-orange`, `--radius-m`, `--radius-s`. Prefix every class with `rf-`.

## Editing UX (as in the prototype)

Entering edit mode: the pencil in the block header, or a double-click on any cell.

Desktop:
- A click on a cell starts typing in it. Shift, Cmd or Ctrl + click toggles the cell in the selection.
- A drag across cells (more than 6 px of movement) combines rows. The overlay shows the expanded range and a "Combine N rows" pill.
- The dashed lane in the last column combines rows on drag, with `dragCol = maxCol + 1`.
- When a step is selected or being edited, it shows top and bottom handles inside its edges. Dragging a handle resizes the step. The overlay shows the final range. Red means not possible.
- The grip on each ingredient reorders rows. The insertion line turns red where a drop would split a step.
- If a resize would split another step, the overlay turns red, names that step ("Would split “Cook al dente”") and nothing changes. If the resize pulls whole steps in, the label says so ("8 rows, pulls in “Toss together”").
- Hovering a step highlights its inputs. Hovering an ingredient highlights its path to the final step.

Touch:
- A tap toggles a cell in the selection. Tapping the only selected cell again starts typing.
- Long-press (380 ms) and then drag combines rows. Block page scroll only once the drag is active (non-passive `touchmove`).
- The lane, the handles and the grip use `touch-action: none` and start dragging right away.
- In reading mode, a tap on a cell toggles the path highlight.
- Touch targets are at least 44 px under `(pointer: coarse)`.
- A short vibration on long-press, where the device supports it.

Keyboard while typing in a cell:
- Enter in an ingredient adds the next ingredient. Enter in a step commits the text.
- Tab and Shift+Tab move to the next or previous cell in reading order.
- Esc commits the text.
- Backspace in an empty ingredient deletes the row.

Keyboard with cells selected:
- Arrow keys move the selection.
- Enter starts typing in the selected cell.
- Delete or Backspace removes the selection.
- Esc clears the selection, then exits edit mode.

Keyboard anywhere in the block: Cmd/Ctrl+Z undoes, Shift+Cmd+Z or Ctrl+Y redoes.

Toolbar (sticky at the bottom of the block): Ingredient, Combine (with a count badge), Edit text, Time, Temp, Delete, Undo, Redo, Done.
- Time appends `[ min]` and Temp appends `[ °C]`, with the caret ready for the number. Empty chips are removed when editing ends.
- Under 560 px block width, buttons drop their labels except Combine.
- Under 440 px, Edit text and Redo hide.
- Under 400 px, Combine drops its label too.
- Toolbar buttons call `preventDefault` on `mousedown` so the cell being edited keeps focus.

The empty state is a single row reading "Add an ingredient". A new step briefly scales in (200 ms). All motion turns off under `prefers-reduced-motion`.

## Saving (highest technical risk; build this first)

Obsidian rebuilds the block whenever its text changes. That would destroy focus and edit state mid-typing.

- `ctx.getSectionInfo(el)` gives `lineStart` and `lineEnd`. Replace only the lines between the fences.
- If the note is open in an editor, use `editor.replaceRange` so Obsidian's own undo works. Otherwise use `app.vault.process`.
- Write when: Esc, Done, a click outside the block, or 1 s of idle time **with no cell being typed in**. A text cell commits on blur, Enter or Tab, then the idle timer may write.
- Keep the edit session (edit mode, selection, the cell being edited and its caret position, the undo stack) in a plugin-level map keyed by file path and block start line. When the processor runs again, restore the session and focus.
- Skip the rebuild work when the new text equals the plugin's last write.
- Check whether `getSectionInfo` returns null for embeds and canvas. In that case render read-only with a small "Open note to edit" hint.
  - Decided: embeds, canvas and hover previews render read-only. The pencil is hidden by CSS under `.markdown-embed`, since Obsidian often renders the block before it is attached. Entering edit mode checks again on click.
- Decided (K, 2026-11-26): hide Obsidian's own Live Preview edit-block button on recipe blocks (`.cm-lang-recipe > .embed-actions`). It overlapped the pencil.
- Obsidian does not unload a block's `MarkdownRenderChild` when Live Preview rebuilds the widget, and the processor runs on a detached element. A block acts on the session only while `session.view` is itself, and focus and scroll restore wait until the block is attached.
- In Live Preview, stop `pointerdown` and `keydown` from inside the block reaching CodeMirror, so clicks don't move the editor cursor into the code block.

- Keep the table's horizontal scroll position across every re-render. The prototype lost it at first, which made steps scroll out of reach on phones.
- When a selected step's bottom handle sits under the sticky toolbar, scroll the page just enough to reveal it.

Header status shows "Editing" while changes are pending, then "Saved" for 1.6 s.

## Testing

- Vitest for `grid.ts` and `model.ts`: round trips of text → model → text, malformed input, escapes, ragged rows, chips, quantities.
- Port `prototype/resize.test.js`: for every step and every target range, a resize must land exactly on the target whenever no other step would be split.
- Port the fuzz test: 3,000 random sequences of combine, add, delete, resize and move. After every step, assert `valid()`, a grid with no holes, and no overlaps.
- Before claiming done, manual QA covers:
  - desktop and Obsidian mobile on iPhone and Android
  - light and dark, in the Default, Minimal, AnuPpuccin and Things themes
  - Reading view and Live Preview
  - PDF export (borders print, no tints, no editing controls)
  - a recipe with 30 ingredients and 8 columns
- Run `npm run build` and the tests before every commit.

## Build order (stop for K's review after steps 1, 4 and 9)

1. Scaffold from obsidian-sample-plugin with esbuild, strict TypeScript, ESLint and the official Obsidian ESLint plugin. Prototype saving and re-rendering in Live Preview on desktop and mobile.
2. `grid.ts` parser and serializer, plus tests.
3. `model.ts`, plus tests and the fuzz test.
4. Read-only render with the full styles.
5. Typing in cells and the keyboard.
6. Selection, combine, the lane, handles and the grip, for mouse and touch.
7. Toolbar, chips and undo.
8. Mobile pass.
9. Polish pass: motion, every state, empty state, detail work.
10. QA matrix.
11. Release build. K installs through BRAT or a manual copy into `.obsidian/plugins/recipe-flow/`.

## Version 2 (out of scope now)

Scaling with a servings stepper, unit conversion, copy as image, comments in the source.

## Conventions

- TypeScript strict, no `any`.
- `isDesktopOnly: false`. Set `minAppVersion` to the oldest version with every API used.
- Use `this.app`, never the global `app`.
- Keep commits small, with clear messages.
- Ask K before adding a dependency or changing the text format.
- Never add Co-Authored-By, Claude-Session, or Generated with Claude Code lines to commits or PRs.
