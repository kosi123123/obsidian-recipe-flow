# Recipe QA

Step 10 of the build: the QA matrix. Copy this note into your vault, open it on each device, and tick the boxes as you go. The ticks are ordinary Obsidian checkboxes, so they save in the note and sync with it.

Untick everything to start a new round. If something fails, write a line under the item.

## Test recipes

### Carbonara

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

### Big test recipe

30 ingredients, steps 8 columns deep.

```recipe
title: Big test recipe
serves: 8
1 g ingredient 1   | Step 1.0 [1 min]  | Step 2.0 [2 min] | Step 3.0 [3 min] | Step 4.0 [4 min] | Step 5.0 [5 min] | Final 6 | Final 7 | Final 8
2 g ingredient 2   | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
3 g ingredient 3   | Step 1.1 [1 min]  | ^                | ^                | ^                | ^                | ^       | ^       | ^
4 g ingredient 4   | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
5 g ingredient 5   | Step 1.2 [1 min]  | Step 2.1 [2 min] | ^                | ^                | ^                | ^       | ^       | ^
6 g ingredient 6   | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
7 g ingredient 7   | Step 1.3 [1 min]  | ^                | ^                | ^                | ^                | ^       | ^       | ^
8 g ingredient 8   | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
9 g ingredient 9   | Step 1.4 [1 min]  | Step 2.2 [2 min] | Step 3.1 [3 min] | ^                | ^                | ^       | ^       | ^
10 g ingredient 10 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
11 g ingredient 11 | Step 1.5 [1 min]  | ^                | ^                | ^                | ^                | ^       | ^       | ^
12 g ingredient 12 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
13 g ingredient 13 | Step 1.6 [1 min]  | Step 2.3 [2 min] | ^                | ^                | ^                | ^       | ^       | ^
14 g ingredient 14 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
15 g ingredient 15 | Step 1.7 [1 min]  | ^                | ^                | ^                | ^                | ^       | ^       | ^
16 g ingredient 16 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
17 g ingredient 17 | Step 1.8 [1 min]  | Step 2.4 [2 min] | Step 3.2 [3 min] | Step 4.1 [4 min] | ^                | ^       | ^       | ^
18 g ingredient 18 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
19 g ingredient 19 | Step 1.9 [1 min]  | ^                | ^                | ^                | ^                | ^       | ^       | ^
20 g ingredient 20 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
21 g ingredient 21 | Step 1.10 [1 min] | Step 2.5 [2 min] | ^                | ^                | ^                | ^       | ^       | ^
22 g ingredient 22 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
23 g ingredient 23 | Step 1.11 [1 min] | ^                | ^                | ^                | ^                | ^       | ^       | ^
24 g ingredient 24 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
25 g ingredient 25 | Step 1.12 [1 min] | Step 2.6 [2 min] | Step 3.3 [3 min] | ^                | ^                | ^       | ^       | ^
26 g ingredient 26 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
27 g ingredient 27 | Step 1.13 [1 min] | ^                | ^                | ^                | ^                | ^       | ^       | ^
28 g ingredient 28 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
29 g ingredient 29 | Step 1.14 [1 min] | Step 2.7 [2 min] | ^                | ^                | ^                | ^       | ^       | ^
30 g ingredient 30 | ^                 | ^                | ^                | ^                | ^                | ^       | ^       | ^
```

### Crêpes (wide)

Wide enough to scroll sideways on any screen.

```recipe
title: Crêpes (wide)
serves: 4
200 g flour     | Sift | Whisk in the eggs | Rest the batter [30 min] | Heat the pan [medium heat] | Pour a thin layer | Flip once golden [1 min] | Fill and fold | Serve warm
2 eggs          | ^    | ^                 | ^                        | ^                          | ^                 | ^                        | ^             | ^
1 pinch of salt | ^    | ^                 | ^                        | ^                          | ^                 | ^                        | ^             | ^
300 ml milk     | ^    | ^                 | ^                        | ^                          | ^                 | ^                        | ^             | ^
20 g butter     | ^    | ^                 | ^                        | ^                          | ^                 | ^                        | ^             | ^
```

### Edge cases

Escaped `|`, `^` and `<`, a fraction, a link with a display name, bold and italic, two chips, an empty ingredient.

```recipe
title: Edge cases
a \| pipe in an ingredient               | \^
½ tsp [[Vanilla]]                        | \<
2-3 cloves [[Garlic|garlic]], **minced** | *Sweat* gently [low] [5 min]
…                                        | ^
```

### Broken on purpose

```recipe
title: Should show an error
a | ^
```

### Empty

```recipe
title:
```

### Embedded

![[Recipe QA#Carbonara]]

## Desktop

### Reading view and Live Preview

Do each item in both views.

- [ ] Carbonara looks like the prototype: merged cells, muted quantities, chips, tinted final step.
- [ ] Hovering an ingredient lights its path; hovering a step lights its inputs.
- [ ] “Pecorino Romano” opens on click, in a new tab with Cmd/Ctrl, and previews on hover.
- [ ] Edge cases: `|`, `^` and `<` show as text, “½ tsp” and “2-3 cloves” are muted, “garlic” is a link, the empty ingredient says “Ingredient”.
- [ ] “Broken on purpose” shows the error with its note line; in Live Preview a click on it jumps to the line.
- [ ] “Empty” shows “Add an ingredient”.
- [ ] The embedded Carbonara shows “Open note to edit” and no pencil.
- [ ] Live Preview: no outline or edit button from Obsidian on hover; clicking just above or below a block puts the cursor there.

### Editing (Live Preview)

- [ ] Type in cells, Enter adds an ingredient, Backspace in an empty one deletes it, Tab moves, Esc finishes.
- [ ] Rename a title.
- [ ] Drag across cells to combine; drag down the lane for a new final step.
- [ ] Resize a step with its handles, including a red “Would split …” and a “pulls in …”.
- [ ] Reorder with the grip, including a red line.
- [ ] Shift-click several cells, Combine shows the count; Time and Temp chips; Delete.
- [ ] Undo and Redo, by button and by keys; arrows move the selection; Esc twice leaves edit mode.
- [ ] After Done, Cmd/Ctrl+Z in the note undoes the last write.
- [ ] Big test recipe: entering edit mode, typing and combining feel instant.

### Themes

Look at Carbonara and the Big test recipe in each, in Reading view and Live Preview. Every step cell has the same background, step text is centred, no gap under the header.

- [ ] Default, light
- [ ] Default, dark
- [ ] Minimal, light
- [ ] Minimal, dark
- [ ] AnuPpuccin, light
- [ ] AnuPpuccin, dark
- [ ] Things, light
- [ ] Things, dark
- [ ] Your own theme, light and dark

### PDF export

- [ ] Export this note: borders print, no tints, no buttons or grips.
- [ ] Crêpes and the Big test recipe fit the page width, with whole words.
- [ ] Export again in landscape and on A5: still fits.

## iPhone

- [ ] Portrait and landscape: Carbonara, Big and Crêpes look right; tables scroll sideways and the ingredient column stays put.
- [ ] Reading view: a tap toggles the path highlight.
- [ ] Edit: a tap selects, a second tap types; the keyboard doesn't hide the cell you type in.
- [ ] Press and hold, then drag, combines rows; a quick swipe scrolls instead.
- [ ] Lane, handles and grip drag right away; all buttons are easy to hit.
- [ ] Selecting a step that runs under the toolbar scrolls just enough to show its bottom handle.
- [ ] The sideways scroll position stays put after a save.
- [ ] Light and dark.
- [ ] PDF export, if you use it on the phone: fits the page.

## Android

- [ ] Portrait and landscape: Carbonara, Big and Crêpes look right; tables scroll sideways and the ingredient column stays put.
- [ ] Reading view: a tap toggles the path highlight.
- [ ] Edit: a tap selects, a second tap types; the keyboard doesn't hide the cell you type in.
- [ ] Press and hold, then drag, combines rows (with a short vibration); a quick swipe scrolls instead.
- [ ] Lane, handles and grip drag right away; all buttons are easy to hit.
- [ ] Selecting a step that runs under the toolbar scrolls just enough to show its bottom handle.
- [ ] The sideways scroll position stays put after a save.
- [ ] Light and dark.
- [ ] PDF export, if you use it on the phone: fits the page.
