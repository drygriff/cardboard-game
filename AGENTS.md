# Working on BoardSlop

This directory is the Git root for **BoardSlop**, a browser-based cardboard physics sandbox. The folder and GitHub repository are named `cardboard-game`. Run project commands here. The parent folder contains other games.

**Publish tested updates to the [live game](https://drygriff.github.io/cardboard-game/) by default and verify the deployment.** The user has authorized routine releases. Skip publication if the user says otherwise. If an update poses a specific risk to existing saves, fix and test compatibility first. If the risk remains, hold the release, explain the risk and ask the user how to proceed.

## Start with the player's intent

Read [DESIGN.md](DESIGN.md) for the reasons behind the defaults and examples of how to extend the game. [README.md](README.md) covers player workflows and controls. [DEVELOPMENT.md](DEVELOPMENT.md) covers data flow, save formats and runtime behaviour. [TESTING.md](TESTING.md) maps each feature to its tests and explains how to isolate builds.

- Describe resolves words locally and uses the geometry to assign parts. Creature AI chooses actions on the host. Extend the vocabulary, detection rules and shared actions when adding behaviour.
- Keep **Cut → Fold → Describe** quick. The player can place plain cardboard or give one natural-language answer. Pointing, dragging and in-view controls handle common tasks. Keep precise editing in Details, Animate and Labels.
- Prioritize the player's construction. Rigid characters, hand-drawn creases, multi-crease joints, glued pieces and loose scraps are valid. Show useful crease suggestions on flat characters and let the player decide whether to apply them.
- Build examples from editable designs. Give objects reusable capabilities through labels, anchors and clips. Test a custom design as well as the example. Preserve resolved behaviour on load.
- Separate animation from autonomous decisions. Players can guide, inhabit or grab creatures. Keep solo play offline and keep physics on the host in a room.

## Before editing a shared checkout

1. Check `git status -sb`, `git diff --cached --stat` and `git log -1 --oneline`. Use `git diff --stat -- . ':(exclude)index.html'` for a readable source summary. Other agents may be active even if the checkout started clean.
2. Read the current files before patching. Preserve unrelated changes, including staged hunks. Recheck before committing. Avoid repo-wide formatting, blanket staging, resets, stashes or rebuilding over someone else's output.
3. **Builds write tracked files.** `npm run build`, `npm run check`, and even a refresh of the `npm start` server can rewrite `index.html` and `LICENSES.txt` with *every* local edit. Use an [isolated checkout](TESTING.md#parallel-work) for independent builds. Documentation-only edits need no bundle.

## Find the change

- **App and UI** — Plain ES modules, DOM and CSS. Start at [src/main.js](src/main.js) for boot, input, placement and room events. [shell.html](shell.html) supplies the table UI. [src/editor.js](src/editor.js) mounts editor markup and tools. Use `Editor.tab(page)` for navigation. Check [style.css](style.css) at desktop and narrow sizes. Follow the existing JS style with single quotes and no trailing semicolons.
- **Design and geometry** — `compile` in `pattern.js` validates and folds a design into panels. `rig` in `assembly.js` builds rigid groups and joints. A sheet piece, a panel and a physics body have different indices. Use `recut` or `remapPieces` for changes to islands and `filterFolds` for crease removal so scoped ink, anchors, glue and animation tracks keep their owners.
- **Editing** — Use `Editor.commit` for a discrete change or `adjust` followed by `endAdjust` for one continuous undoable gesture. Keep prior snapshots immutable. Editor undo and table deletion undo have separate histories.
- **Describe** — Follow recipes in `words.js` → `interpret` in `vocabulary.js` → `describe` in `describe.js` → `labels.js` capabilities and `motion.js` clips. See [Extending Describe](DEVELOPMENT.md#extending-describe) for anatomy, assignments and regeneration.
- **Library** — `catalog.js` owns persistence and import validation. `shelf.js` places copies without opening the editor. `library.js` opens, merges and manages designs. Keep local save IDs, table IDs and editor drafts separate.
- **Live play** — `Table.act` validates player intent. `Table.step` runs behaviour, movement, motors, Rapier and contact correction. Use `effects.js` for host-side table effects and `visuals.js` for the rendering. See [Runtime and multiplayer](DEVELOPMENT.md#runtime-and-multiplayer) before changing ownership or transport.

## Check and hand off

Use a recent Node.js, npm and installed Chrome for browser tests. In PowerShell use `npm.cmd` if script execution blocks `npm`. In a fresh checkout use `npm ci`. Run the relevant [focused checks](TESTING.md#choose-tests) as you work. For broad gameplay changes, `npm test` and `npm run check` cover different suites. `npm run test:room` is separate and uses live signaling.

Keep player reports, downloads and screenshots in ignored `qa/`. Update the appropriate guide when behaviour or workflows change. Report which checks ran and what remains unverified.

Follow the [release and verification steps](TESTING.md#github-and-pages). Pushing to `main` on [drygriff/cardboard-game](https://github.com/drygriff/cardboard-game) publishes the repository root. Check every outgoing commit when sharing a branch.
