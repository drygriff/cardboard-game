# Testing BoardSlop

Run commands from the game repository. The examples use PowerShell, Node.js and npm. A fresh checkout needs `npm.cmd ci`. Chrome is used by the Playwright scripts via `playwright-core`. See [AGENTS.md](AGENTS.md) for the project overview.

## Parallel work

Check `git status -sb`, `git diff --cached --stat` and the current commit before you start. Check them again before handing off. Record which revision you tested. If another agent is changing the same file, read the latest version and patch only the relevant lines. Use `git ls-files` or scope searches to `src/` and `tests/` to avoid old builds and copies in `qa/`.

For work that needs its own build, start a separate worktree from a known commit. This example keeps every checkout's dependencies, bundle and screenshots separate. It starts from **committed** code, so any uncommitted changes that your work depends on will be absent.

```powershell
$base = git rev-parse HEAD
$task = 'boardslop-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$work = Join-Path (Split-Path -Parent (Get-Location).Path) $task
git worktree add -b $task $work $base
if ($LASTEXITCODE -ne 0) { throw 'Could not create worktree' }
Set-Location -LiteralPath $work -ErrorAction Stop
npm.cmd ci
```

Use a writable location and keep the checkout for the duration of the task. After integrating the intended changes, check for unsaved files before cleaning up your own worktree. In a shared checkout, review staged hunks as well as paths. Staging a whole file can capture someone else's edits. A clean-looking generated file can still include their work.

## Choose tests

| Command | What it exercises | Side effects |
| --- | --- | --- |
| `npm.cmd test` | Node tests against source, including headless Rapier | Leaves the bundle alone |
| `npm.cmd run build` | [build.js](build.js) bundles scripts, styles, fonts and physics | Writes tracked `index.html` and `LICENSES.txt` |
| `npm.cmd start` | [Local workshop](http://127.0.0.1:4174/) | Builds on start and page requests. The port is shared across worktrees |
| `npm.cmd run check` | Build followed by local browser scenarios | Writes the bundle and files under `qa/`. Stops at the first failure |
| `npm.cmd run test:room` | Four Chrome contexts, real PeerJS signaling, host and guest actions | Uses an existing build and creates its own temporary room. Needs network access |

**Pick a row for the change.** Paths in the last two columns are relative to `tests/`. Use `node --test` for the source column and plain `node` for each browser script. [package.json](package.json) lists the scripts included in the full browser run. Run the room test separately for changes that cross players.

| Area | Start in `src/` | Source tests | Browser scripts |
| --- | --- | --- | --- |
| Cut geometry, clipboard, scopes, grids | `pattern.js`, `editor.js`, `selection.js`, `grid.js`, `snapping.js` | `pattern.test.js`, `cut.test.js`, `controls.test.js` | `browser.js`, `cut-and-guide.js` |
| Strips, polygons, nets | `shapes.js`, `strip-tool.js`, `primitives.js`, `primitive-tool.js` | `boardslop.test.js`, `primitives.test.js` | `boardslop.js`, `play.js` |
| Ink, colour, settings and rendering | `colours.js`, `material.js`, `settings.js`, `bench.js`, `icons.js` | `assembly.test.js`, `cut.test.js` | `workshop.js`, `cut-and-guide.js` |
| Fold preview, glue, powered joints | `assembly.js`, `folding.js`, `preview.js`, `joints.js`, `hinges.js`, `controls.js` | `assembly.test.js`, `controls.test.js`, `material.test.js` | `workshop.js`, `interactions.js` |
| Clips, interpolation, limits and keying | `animator.js`, `timeline.js`, `keyframes.js`, `motion.js` | `keyframes.test.js`, `boardslop.test.js` | `timeline.js` |
| Label definitions, noun recipes, manual edits and preview handoff | `labels.js`, `labels-ui.js`, `vocabulary.js`, `animator.js` | `vocabulary.test.js`, `boardslop.test.js` | `labels.js`, `describe.js` |
| New toys and effects | `ideas.js`, `toys.js`, `effects.js`, `visuals.js`, `notes.js`, `audio.js` | `toys.test.js`, `expansion.test.js`, `effects.test.js`, `notes.test.js` | `expansion.js` |
| Flight, driving and AI modes | `creatures.js`, `steering.js`, `pilot.js`, `world.js` | `flight.test.js`, `steering.test.js` | `expansion.js`, `pilot.js` |
| Words, anatomy, crease proposals | `words.js`, `vocabulary.js`, `describe.js`, `describe-ui.js`, `features.js`, `anatomy.js`, `silhouette.js` | `description.test.js`, `silhouette.test.js` | `describe.js` |
| Launcher detection, payloads and firing | `payload.js`, `payload-ui.js`, `pieces.js`, `describe.js`, `world.js` | `payload.test.js`, `description.test.js` | `payload.js`, `boardslop.js`, `room.js` |
| Library, templates, reports and direct placement | `catalog.js`, `library.js`, `shelf.js`, `thumbnail.js`, `files.js`, `detection.js` | `catalog.test.js` | `library.js`, `shelf.js` |
| Built-in objects and scale | `examples.js`, `playthings.js`, `catalog.js` | `catalog.test.js`, `pattern.test.js` | `shelf.js`, `play.js` |
| Locomotion, guidance, contact recovery | `creatures.js`, `steering.js`, `recovery.js` | `steering.test.js`, `description.test.js` | `cut-and-guide.js` |
| Held items, aiming, head tilt, camera controls, autonomous play | `playthings.js`, `play.js`, `pilot.js`, `creatures.js`, `world.js` | `aim.test.js`, `play.test.js`, `boardslop.test.js` | `play.js`, `cut-and-guide.js`, `pilot.js`, `room.js` |
| Table controls, physics and ownership | `main.js`, `world.js`, `net.js`, `view.js`, `snapshot.js` | `world.test.js`, `controls.test.js`, `snapshot.test.js` | `interactions.js`, `room.js` |

For example, to check a new crease suggestion in your own checkout, run the following commands in order and stop on failure.

```powershell
node --test tests/description.test.js tests/silhouette.test.js
npm.cmd run build
$env:CARDBOARD_URL = $null
node tests/describe.js
```

[tests/util.js](tests/util.js) uses the on-disk `index.html` unless `CARDBOARD_URL` overrides it. A leftover deployment URL can make a local change appear broken or make an untested change appear to pass. Clear the variable in the test process before local checks. A standalone browser script picks up source edits only after a rebuild or when pointed at the development server.

## Reproduce a failure

- **Detection** — Run `node replay.js "qa/example detection.json"` with a [player report](README.md#share-a-detection-example). Compare the original input, automatic result, optional accepted creases and corrected sheet. A difference from the report is diagnostic output. Turn the intended result into a test using a minimal, shareable design. Keep private reports and embedded payloads out of commits.
- **Physics** — Follow the `simulate` helper in [tests/play.test.js](tests/play.test.js). Await `init()`, supply a deterministic random function to `new Table(random)`, start empty with `reset(true)`, and advance fixed steps. Assert a physical outcome within a bounded number of steps. Dispose of the table in `finally`. For stance checks, turn autonomous movement off first.
- **Browser** — Check the failing selector, browser errors, toast and fresh screenshots in `qa/`. Scripts reuse filenames. [tests/util.js](tests/util.js) starts at 1100 × 740. Its `draw` helper uses sheet coordinates at the initial fit and `make` enables grid snap. Test default snapping on a fresh sheet. For layout changes, inspect a narrow screen and try a second action without reopening the panel.
- **Multiplayer** — Trace the action from `main.js` or `pilot.js` through `Table.act`. For state differences, compare `Table.frame`, guest validation in `snapshot.js` and `View.update`. A design travels in `added` when first seen. A pose travels in `frame`. Check late join, interruption and disconnect as well as the original action. See [runtime notes](DEVELOPMENT.md#runtime-and-multiplayer).

## GitHub and Pages

| Item | BoardSlop setup |
| --- | --- |
| Public source | [drygriff/cardboard-game](https://github.com/drygriff/cardboard-game) · `origin` is `https://github.com/drygriff/cardboard-game.git` |
| Publishing source | [`main`, repository root](https://github.com/drygriff/cardboard-game/tree/main) · [Pages settings](https://github.com/drygriff/cardboard-game/settings/pages) for maintainers |
| Deployment status | [Actions](https://github.com/drygriff/cardboard-game/actions) → **pages build and deployment** |
| Public game | [Play BoardSlop](https://drygriff.github.io/cardboard-game/) · `https://drygriff.github.io/cardboard-game/` |

**A push to `main` publishes the repository root.** The game runs from the committed `index.html`. Pages serves the static build. It does not run `npm run build`, host physics or store players' designs. Keep `.nojekyll`, the project URL and the `/cardboard-game/` path intact. Keep local reports, test exports and credentials out of the public tree.

### When to publish

Publish tested BoardSlop updates to the live site by default. Routine releases already have the user's approval. If the user asks to keep an update local or defer publication, follow that instruction.

If a change could erase, overwrite, corrupt or prevent loading existing saves, address that risk before publishing. Check compatibility with copies of older saves, including a load, save and reopen cycle. If a specific risk remains, keep the update local, explain which saves are affected and ask the user how to proceed. A backward-compatible change that passes these checks follows the normal release process.

### Prepare the release

1. Check the remote with `git remote -v`. Work from the exact source changes intended for this release. A bundle built in a shared checkout can contain another agent's uncommitted code even if you stage only your own source files.
2. For game changes, clear any test URL override and run the [relevant checks](#choose-tests). `npm.cmd run check` rebuilds the bundle. Include `index.html` with the source changes and any changed `LICENSES.txt`. If dependencies change, check `package-lock.json` and the license list in `build.js`. Documentation-only changes can leave the bundle untouched.
3. Review the staged diff, commit the intended changes, then capture the exact commit ID. Inspect **all** commits and files that the push would publish.

```powershell
git fetch origin
if ($LASTEXITCODE -ne 0) { throw 'Could not refresh origin' }
$release = git rev-parse HEAD
git merge-base --is-ancestor origin/main $release
if ($LASTEXITCODE -ne 0) { throw 'Review the diverging commits first' }
git log --oneline "origin/main..$release"
git diff --stat "origin/main..$release"
git diff --check "origin/main..$release"
```

Once the outgoing range is correct, `git push origin "${release}:refs/heads/main"` sends that exact revision. If another agent advanced the remote, fetch, reconcile the changes, rebuild and retest as appropriate. Avoid force-pushing the shared branch.

### Verify what players receive

Find the Pages run for the release commit in Actions and check the build and deploy jobs. With the GitHub connector, use `fetch_commit_workflow_runs` with the full SHA, repository `drygriff/cardboard-game` and event `dynamic`. The default pull-request filter can miss Pages runs.

Keep `$release` from the previous step or set it to the full SHA you intend to check. The following reads the committed HTML directly from Git so it still works if another agent rebuilt your working copy. The query string helps refresh caches. It cannot select an older deployment.

```powershell
$previousUrl = $env:CARDBOARD_URL
try {
  $env:CARDBOARD_URL = "https://drygriff.github.io/cardboard-game/?build=$release"
  node --input-type=module -e "
    import { execFileSync } from 'node:child_process'
    const expected = execFileSync('git', ['show', process.argv[1] + ':index.html'], { maxBuffer: 64 * 1024 * 1024 })
    const response = await fetch(process.env.CARDBOARD_URL)
    if (!response.ok) throw Error('HTTP ' + response.status)
    const live = Buffer.from(await response.arrayBuffer())
    if (!expected.equals(live)) throw Error('Published HTML differs from the commit')
    console.log('Verified index.html for', process.argv[1])
  " $release
  if ($LASTEXITCODE -ne 0) { throw 'Check the Pages deployment before testing' }
  node tests/browser.js
  if ($LASTEXITCODE -ne 0) { throw 'Live browser check failed' }
} finally {
  $env:CARDBOARD_URL = $previousUrl
}
```

Run the browser script from the matching checkout. Substitute the affected scenario from the [test table](#choose-tests) for a focused check. For a documentation-only change, verify the published commit and its rendered Markdown on GitHub. Identical HTML alone cannot identify a documentation revision.

If the files differ, check for a newer deployment, a pending job or a cached response before pushing anything else. If a release breaks play, coordinate a corrective commit on the latest `main`, then verify it through the same steps. For incompatible multiplayer changes, update the room prefix in `src/net.js` with the code and remind players to save and refresh together.
