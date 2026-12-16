# Handoff: Process-RACI Studio

Context for whoever works on this next. For what the app does and how to run it, read README.md.

## Status (2026-12-16)

**Version 2 is built, tested and on `main`.** Users get the app from the latest GitHub release (see *Releasing a portable build* below).

v1 was a finished editor: one JSON file per process, edited as a swimlane diagram beside a RACI table; files kept in the browser, in a folder on the computer (Chrome/Edge) or in a GitHub repository; import and export for CSV, Mermaid, Markdown, SVG/PNG, a task-board CSV, a printable report page and Visio (`.vsdx`, and Visio's flowchart table). Version 2 adds what the user asked for after trying it:

- Step types **Document** and **Process** (a step that stands for another process); **hyperlinks and storage paths on every step**; a **Records** tab (document, Responsible, where it is kept, editors, read-only users); **hand-offs** (an end step to another process's start, or any step to a document in another process).
- **Shared roles and people** in one workspace file, `workspace.raci-workspace.json` (a person has a name, job title, email, phone, notes and an icon); **per-role and per-person views** inside a process and across all processes (the all-processes view); **process groups** in the file list; every process has a unique id.
- **Versions**: every process shows its version, Publish makes the next one, a Changes toggle marks what changed against the previous version (red while work in progress, green once published), and a **change log** lists what changed in each version with a note on each line.
- **Look**: colour sets and a per-colour editor, sharp corners by default (rounded optional).
- **Visio export** also writes Document and Subprocess shapes, a hyperlink for each file, who can edit and read and the sub-process as Shape Data, and the change-log notes as comments.

Tests: `npm test` (typecheck + 165 unit tests) and `python3 test/e2e.py` (about 770 browser checks in 31 sections). The last full e2e run (2026-12-15) had 760 passes and 7 failures: three that only fail on macOS (below), two phone checks that were real and are fixed (the version chip sat on top of Undo; the tab-count test was out of date), and two context-menu checks that pass when that section is run alone (timing, while the machine was busy). A fresh full run has not been done since those fixes.

**Not done yet:** Mermaid, Markdown, CSV, board CSV, SVG and the report page have not been updated for Document and Process steps, files, access or records; Visio import does not read comments; a fresh full e2e run. The user never answered the question about colours for added, removed and changed things, so the diff uses one hue per state (red = work in progress, green = published) and tells the kinds apart by words and outline styles; ask before adding colours. Also unanswered: whether to clone the repositories of the `Dey-Toys-Games` organisation, and what to do with the Claude chats that were open on the user's Mac.

- The published prototype artifact is private: https://claude.ai/artifact/KZbFs8GujrDQXvrLTby4rA. It is republished from `dist/` at the end of a working session.
- `dist/` is not committed. `npm run build` makes it.
- A portable single-file build is committed at `portable/process-raci-studio.html` (`npm run build:portable`, script `build-portable.mjs`). It is generated, so it goes stale when the code changes: regenerate and commit it, and attach it to a new release. Checked by opening it from `file://` (edits, reload, storage and the folder picker work; in Chrome every copy opened from disk shares one browser storage) and by running the core e2e against it (copy it as `index.html` into a folder and set `DIST`). The page's only network request, when online, is the Google Fonts stylesheet; processes are never sent anywhere except by the GitHub adapter.

## Releasing a portable build

The README's download link is `https://github.com/irisvandejevedds-ops/process-raci-studio/releases/latest/download/process-raci-studio.html`. GitHub points it at the file of that name on the newest release, so **every release needs the portable page attached under exactly that name**:

    npm test
    npm run build:portable          # writes portable/process-raci-studio.html
    git add portable && git commit -m "Rebuild the portable page" && git push origin main
    gh release create v2.0.1 portable/process-raci-studio.html --target main --title "Process RACI Studio 2.0.1" --notes-file notes.md

Releases are made by hand with `gh`; the repository has no workflows. `main` was created on 2026-12-16 from the feature branch `feature/records-groups-people`. The repository's default branch on GitHub is still the old `claude/admiring-volta-6fhkd8`: the owner can switch it to `main` under Settings, Branches. (The app itself treats the default branch of a repository it stores processes in as the published line.)

## How versions work (as built)

- A history is a list of published snapshots, each a full copy of the process (`src/versions.ts`, pure functions). The status is derived and never stored: published means the process equals the latest snapshot (and, off the main line, equals what the main line has); otherwise it is work in progress (`v3 · WIP`).
- It lives in `name.raci-history.json` beside the process (`historyPathFor`), read and written through the storage adapter by `src/useVersions.tsx`, kept out of the file list like the workspace file, and carried along by rename and delete. A folder and GitHub keep every version; the browser store keeps the newest two (`BROWSER_KEEPS`, `trimHistory`). Publish saves the process first and then the history (two commits on GitHub, `Publish vN: note`).
- Main line: on GitHub the repository's default branch, so any other branch is work in progress until the process equals what the default branch has (its history is read at that ref). In a local folder that is a git clone, the branch `.git` says is checked out is compared with main or master (read best-effort from `.git/HEAD`, `refs/remotes/origin/HEAD` and `refs/heads`); on any other branch the process is work in progress.
- Diffs: `src/diff.ts` (`diffProcess`; a moved step is counted apart from a changed one and is not in the log). The overlay is one hue per state (theme tokens `--wip` and `--published`) and tells added, changed and removed apart by words and outline styles; removed steps and links are drawn as ghosts.
- Change log: `src/changelog.ts`. It is computed from the versions every time and never stored; only the notes are, in the history file, under stable line keys (`step:check:label`, `link:e4:label`, `role:mgr`, `lane:fin:name`, `process:name`, `version:created`). Notes written on the draft sit in `draftNotes` and move into the version on Publish. A note whose line no longer exists is listed with a Remove button.
- Visio comments: `exportNotes()` in `changelog.ts` lists the notes and `toVsdx(file, { notes })` writes `visio/comments.xml` (content type `application/vnd.ms-visio.comments+xml`, and a `.../2010/relationships/comments` relationship from the document part); one comment per note, on the step, link or lane shape, or on the page when there is none, plus a "Change notes" Shape Data row on steps as a fallback that Import ignores. Checked against Microsoft's [MS-VSDX] text and read back with an independent XML parser in the e2e suite; **never opened in Visio**. The comments use the `2012/main` namespace like the rest of the drawing, while the spec's own text names `2011/1/core` as the target namespace of these types: if Visio ignores the comments, try that first.

## Look (done 2026-12-15)

Corners are five tokens (`--radius`, `-sm`, `-lg`, `-pill`, `-circle`) that `styles.css` uses everywhere instead of pixel values; Settings has Corners (sharp is the default, as the user asked) and colour sets plus a per-colour editor, kept per light/dark in `settings.colors`. `src/theme.ts` turns settings into CSS variables set on `<html>` (`applyLook` in `settings.ts`); only values that differ from the built-in look are written. A unit test keeps `theme.ts`'s built-in colours equal to the ones in `styles.css`, and another checks every preset is readable (WCAG 4.5:1 text). New colours: add the token to `TOKENS`, `BASE` and `styles.css`. Not covered: the SVG/PNG/report/Visio exports keep their own fixed look; the accent swatches are overridden by a colour set or a hand-picked accent.

## Test notes from this machine (macOS)

`npm test` passes (165 tests). In the e2e suite `Ctrl-click does the same as Shift-click`, `Ctrl C says what it copied` and `clipboard ran to the end` fail on macOS, also on the untouched branch (Ctrl-click is a right-click there and copy is Cmd+C); they were written on Linux. The unit runner used to fail on paths with a space ("bm eliot"); fixed with `fileURLToPath`. Run e2e with `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` and a Python that has `playwright` and `jsonschema`. The very first section of a cold run can fail one timing check; rerun. A section that fails in a full run and passes alone is usually timing: the waits are fixed, so a busy machine trips them.

## Decisions made (and why)

- One JSON file per process, holding map and RACI; Mermaid, Markdown and CSV are import/export codecs, not the model.
- Own app on @xyflow/react as a dependency, not a plugin for draw.io or Excalidraw (draw.io removed external plugins and its embed mode cannot report shape selection).
- Positions are relative to the lane; the app lays out any step that has none, and Tidy does it for everything.
- No server. GitHub access uses a fine-grained personal access token, memory-only unless the user ticks *Remember*, because GitHub's OAuth token endpoint cannot be called from a browser.
- Storage is an interface (`src/storage/types.ts`) with revisions, so a save can detect that the file changed underneath it (`ConflictError`). Adapters: memory, browser (IndexedDB), local folder (File System Access API), GitHub (REST, saves need the file SHA).
- Problems are rules, each switchable in Settings (`src/validate.ts`). Reference integrity (unique ids, references that exist) is checked on every load and import, and a file that fails is refused with the reason rather than half-loaded.
- Undo is a whole-document history in `src/history.ts`; edits to the same thing within 900 ms merge into one step.
- Dialogs are native `<dialog>`; toasts are popovers so they sit above an open dialog.
- Selection belongs to the app, not React Flow: `Canvas.tsx` ignores React Flow's own multi-select (`multiSelectionKeyCode={null}`) and reports Shift/Ctrl clicks and the Shift-drag box itself, so one `group` list drives the panel, the menus and the keyboard.
- Copy, cut and paste use the browser's native `copy`/`cut`/`paste` events with a JSON clip on the system clipboard (`kind: "process-raci-studio/steps"`, `copySteps`/`pasteSteps`/`parseClip` in `src/model.ts`). That needs no permission prompt and works between tabs; the app also remembers the last clip in memory for the menu and palette Paste. Roles and lanes in a clip are matched by name; a process without lanes gets lane-less steps.
- The report page is a codec (`src/codecs/report.ts`): plain HTML with inline CSS, a CSP that allows nothing, no scripts. `printHtml` in `src/ui/kit.tsx` prints it through a hidden iframe and hands the keyboard focus back afterwards.
- Pasting text that Import can read (a table from Excel, Mermaid, a process file) onto the diagram opens Import with it; dropping a file anywhere on the window does the same and keeps the browser from leaving the app.
- Command palette ranking: a word in a command's name beats a word only in its extra search words (`words`), so "paste" finds Paste before Import.
- **Visio** (asked for 2026-12-14: "import, read, edit and export Visio files"). Three pieces, built in this order. (1) The CSV codec reads the flowchart table of Visio's Data Visualizer workbooks (Basic and Cross-Functional Flowchart templates; the sheet has to be saved as CSV, `.xlsx` is not read): `Next Step ID` makes real links (ids split on `,` or `;`, matched without regard to case; `Connector Label` names branches; unknown ids are warnings), `Shape Type` gives the step type (`Start/End` becomes start or end by how it is linked), `Function` the lane; without a next-step column rows are linked in order as before. The column names are from memory and were not checked against a real Visio export. (2) `src/codecs/vsdx.ts` reads `.vsdx`/`.vsdm`: a zip read with `fflate`, XML read by `src/codecs/xml.ts` (a small forgiving reader with no DOM, so unit tests run it in node). Import is best-effort and by name: lanes, steps and connectors are told apart by master or shape name (Process, Decision, Start/End, Swimlane, Separator, Dynamic connector...) and, for shapes with no master, by outline; lane membership is by geometry; links come from the `Connect` glue records (arrow heads decide direction only when one end alone has one); Shape Data labels map to R/A/C/I (Owner, Responsible, Resources... / Accountable, Approver / Consulted / Informed), description, notes, time limit (Duration, SLA) and step id; anything else goes to `metadata`. Positions are not imported: the app lays steps out again. (3) `toVsdx` writes lanes as plain rectangles, steps as plain two-dimensional shapes (outline as fractions of the box so they resize) with Shape Data, and links as instances of Visio's own "Dynamic connector" master, glued with `Connect` records, with the begin point at the connector's origin and the `_WALKGLUE`/`_XFTRIGGER` formulas Visio writes, so they should re-route when a step is moved. There is no live link to a Visio file: "editing" means import, edit here, export a new drawing. Old `.vsd` is refused with how to save it as `.vsdx`.

## Gotchas found while building (worth knowing)

- In recent Chromium `Element.scrollIntoView()` returns a Promise. A React effect whose arrow function returns it is treated as a clean-up and crashes the app. Effects use block bodies.
- React `autoFocus` is lost inside a closed `<dialog>`. Dialogs focus the element marked `data-autofocus` after `showModal()`.
- Selecting a node focuses the node itself; Enter or Escape in the name field hands focus back to it so the arrow-key walking keeps working.
- The e2e suite drives the built `dist/` in Chromium. `CHROME=/path/to/chromium python3 test/e2e.py core phone` runs named sections. `DIST=` and `SHOTS=` override the folder served and the screenshot folder. Do not rebuild `dist/` while it runs.
- In the e2e helpers `app.doc()` reads the JSON tab and goes back to RACI, which moves the keyboard focus and cannot run while a modal dialog is open; check focus before calling it. A section can set `section.app_kwargs = dict(scheme="dark", mobile=True, init="…")` to change how its browser is made.
- Right-click menus: the menu header is upper-cased by CSS, so tests compare text case-insensitively. A step that was just duplicated sits over its links, so a test that right-clicks a link must undo the copy first.
- Visio export was never opened in Microsoft Visio (none here). What was checked: it reads back through the app's own reader (unit tests); `libvisio` (`apt-get install libvisio-tools`, then `vsd2text`, `vsd2raw`, `vsd2xhtml`) reads every shape, label and connector and draws the same picture; package integrity is tested (every relationship target exists, every part has a content type, connectors name steps that exist); and the structure was modelled on a file Visio itself wrote (`vsdx/media/media.vsdx` inside the PyPI sdist of the `vsdx` package: `pip download vsdx --no-binary :all: --no-deps`; not committed). `vsd2xhtml` ignores `text-align: center`, so text looks left-aligned in its picture; `vsd2raw` shows the real alignment. If the user reports a repair prompt or odd behaviour, start with `visio/document.xml` (only style 0 is defined), the connector master and the connector formulas in `vsdx.ts`.
- In e2e, Visio files go onto the Import dialog's hidden file input with `set_input_files`. Take `app.doc()` before opening Export (it cannot run behind a dialog).
- Printing: the hidden iframe takes the keyboard focus when it prints, which silently disabled every shortcut afterwards until `printHtml` learned to blur it and restore the previous focus.

## Known limits

- Local folders need Chrome or Edge (Firefox and Safari have no File System Access API). Everything else works in any modern browser.
- No real-time collaboration. Two people on one GitHub file get a conflict dialog (keep mine / save as a copy / load theirs), not a merge.
- Visio: `.vsdx` only (older `.vsd` needs Visio to convert it). Import ignores Visio's layout and styling, reads only the first page that has shapes, and treats loose shapes as steps. Export draws lanes as plain rectangles, not Visio's cross-functional-flowchart container, so lanes do not resize each other in Visio; steps are plain shapes, not stencil masters. Not tested in Microsoft Visio (see Gotchas).
- Excel is reached through CSV (the RACI table and the board export open in Excel); there is no `.xlsx` writer.
- One layout per process. Separate layouts for a role view and a department view are not done.
- No desktop packaging. Tauri on Linux uses WebKitGTK, so it would need its own file adapter.
- Mermaid stores no node positions, so a round trip through Mermaid re-lays-out the diagram. Mermaid has a `swimlane-beta` syntax that GitHub and Obsidian may not render yet; lanes are exported as `subgraph`s instead.

## Long-term goals (from the user, 2026-12-12)

- **Export project boards** so a process can be dropped into monday or a similar task manager. Done as a CSV codec (`src/codecs/board.ts`: one row per step, lane as group, Responsible as owner, *Depends on* from the links, status, SLA, notes). Next: each tool's API, as further export codecs, not core model changes.
- **Formal DMAIC tracking and mapping** (Define, Measure, Analyze, Improve, Control). The user is a beginner and unsure what it should look like. They want a real tracker, not just a checklist, but have put it on hold until they have learned DMAIC. **Do not design it yet.** When it comes up: a project record holding the five phase stages, each with its tasks, artifacts and a status, where the process map is the Define/Analyze artifact and the RACI is the Control-phase owner list. Ask the user what they have learned first.

## Ideas that fit the architecture

- A live read-only share view. The report page covers the printed or mailed case; a hosted view would need somewhere to keep it.
- A per-role "my steps" export as its own file. The report page already has a card per role.
- A step colour or tag (the file already allows `metadata` on every step).
- Excel writer for the RACI table with colour-coded cells.
- `.xlsx` import: now cheap, since `fflate` and the XML reader exist (shared strings plus the first sheet's cells, then the CSV path). It would save the Save-As-CSV step for Visio's Data Visualizer sheets and for RACI tables kept in Excel.
- Visio, next steps once the user has tried the export: use stencil masters for steps (Process, Decision, Start/End) and Visio's swimlane container so lanes behave natively; an import option that keeps Visio's positions; reading more than one page as separate processes.

## Research notes (checked 2026-12-12)

- Firefox and Safari do not support the File System Access API.
  https://web-platform-dx.github.io/web-features-explorer/features/file-system-access
- GitHub's OAuth token endpoint cannot be called from a browser; App sign-in needs a small server.
  https://github.com/mardoc-app/mardoc-app.github.io/issues/146
- Mermaid has `swimlane-beta`.
  https://mermaid.js.org/syntax/swimlanes
- draw.io: external plugins removed from web and desktop (31.1.4); embed mode reports no shape selection.
  https://github.com/jgraph/drawio-desktop/issues/2609
  https://www.drawio.com/docs/reference/embed-mode/
- bpmn-js is the alternative if ready-made swimlanes matter most; it stores BPMN XML.

The original brief is in docs/brief.md.
