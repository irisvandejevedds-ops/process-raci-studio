# Handoff: Process-RACI Studio

Context for whoever works on this next. For what the app does and how to run it, read README.md.

## Status (2026-12-14)

**v1 is built and passes its tests.** One JSON file per process, edited as a swimlane diagram beside a RACI table. Files live in the browser, in a folder on the computer (Chrome/Edge), or in a GitHub repository. Import and export cover CSV, Mermaid, Markdown, SVG/PNG, a task-board CSV, a printable report page and Visio (`.vsdx` import and export, and Visio's flowchart table). Several steps can be selected, moved, edited and copied together; right-click menus and copy/paste work on the diagram.

The user asked for a finished, working v1 with quality-of-life features, customisability, options and attention to UX, built without asking questions, and will give feedback on the finished product. Everything below that is not in v1 is a decision for after that feedback.

- Tests: `npm test` (typecheck + 75 unit tests) and `python3 test/e2e.py` (576 browser checks in 22 sections: core, connect, matrix, importexport, settings, shortcuts, files, folder, github (with a fake API), setup (roles and lanes), details, a11y, dark, phone, blocked, embedded, multiselect, contextmenu, report, clipboard, drop, visio). Saved files are validated against the schema inside the e2e run.
- The published prototype artifact is private: https://claude.ai/artifact/KZbFs8GujrDQXvrLTby4rA. It is republished from `dist/` at the end of a working session.
- `dist/` is not committed. `npm run build` makes it.
- A portable single-file build is committed at `portable/process-raci-studio.html` (`npm run build:portable`, script `build-portable.mjs`) so it can be downloaded from GitHub. It is generated, so it goes stale when the code changes: regenerate and commit it at the end of a session. Checked by opening it from `file://` (edits, reload, storage and the folder picker work) and by running the core e2e against it (copy it as `index.html` into a folder and set `DIST`).

## Version 2 work (branch `feature/records-groups-people`, started 2026-12-14)

The user tried v1 and asked for, before DMAIC or board exports: step types **Document** and **Process** (a step that stands for another process), **process groups**, **links between a process's end and another process's start** (and to documents), **hyperlinks / storage paths on every step**, a **Records tab** beside the RACI table (document title, Responsible, where it is stored, editors, read-only users), **per-role views** both inside a process (diagram, RACI, records) and **global across all processes**, and **people** assigned to roles with name, contact info and an icon.

Decisions (confirmed with the user): shared data lives in **one workspace file** (`workspace.raci-workspace.json`, kind `workspace`) next to the processes; each process stays its own file and stays self-contained. Build order: 1 workspace, shared roles and people; 2 Document and Process step types plus links and paths on every step; 3 process groups and cross-process links; 4 Records tab; 5 per-role views, per process then global.

- **Phase 1, done:** `src/workspace.ts` (pure edits, parse, serialize, checks), `WorkspaceFile` and `Person` in `src/types.ts`, `process-raci.workspace.schema.json`, workspace state in `src/studio.tsx` (loaded with the store, autosaved where the store autosaves, never overwritten if it cannot be read, kept out of the process file list), the People dialog in `src/ui/People.tsx`. Tests: `test/unit/workspace.test.ts`, e2e section `people`.
- **Not yet:** everything in phases 2 to 5. Groups will be added to the workspace file (additive, still schemaVersion 1). Roles are matched by id then name (`workspaceRoleFor`), so global per-role views can aggregate across process files without changing them.
- On GitHub (no autosave) a changed workspace is committed with the *Save to GitHub* button in the dialog; closing the dialog does not save it.

**Versions and diffs (asked 2026-12-15, in progress).** Each process shows which version it is, and a toggle shows what changed against the previous version. The diff is tinted **red while the process is a WIP** and **green once it is published** (merged to main on GitHub); the user did not answer the question about added/removed/changed colours, so keep change kinds readable without colour (badges, outlines) and ask before choosing a scheme. History requirements: **full history on GitHub and in a local folder; the browser store only needs the previous version.** Design: a history is a list of published snapshots (`src/versions.ts`); the status is derived, never stored (published = the process equals the latest snapshot, otherwise draft/WIP). Local folder: a sidecar `name.raci-history.json` beside the process (no git is available to a web page). Browser: the same sidecar, trimmed to two versions (`trimHistory`). GitHub: real commits and branches through the API, where a non-default branch is WIP and the default branch is published; the base for a diff on a WIP branch is the version on the default branch. Done: `src/diff.ts` (`diffProcess`, `indexDiff`, `summarizeDiff`; a moved step is counted apart from a changed one), `src/versions.ts`, `test/unit/versions.test.ts`; `isRelevantPath` now includes history files. **Change log with notes (asked 2026-12-15).** A change log of the diffs of every version, with a note the user can add to each line item; the notes should reach Visio as comments. Design: the log is computed (`diffProcess` of version n against n-1), never stored; only the notes are stored, in the history file, keyed by a stable item key (for example `step:check:label`, `link:e3`, `role:mgr`) so they survive reordering; notes written while a process is still a draft sit in a `draftNotes` map and move into the version on Publish. Visio: write review comments as `visio/comments.xml` in `toVsdx` (one comment per note, attached to the step's shape id, or to the page for roles, lanes and the description), with the relationship and content-type entries, and also a "Change notes" row in each step's Shape Data as a fallback. This is from memory of Visio's format: check it against Microsoft's published [MS-VSDX] specification first, test it with an independent reader as was done for the rest of the export, and state plainly that it was not opened in Visio. No `llms.txt` is needed.

**Still to do:** read and write the sidecar in `studio.tsx` and hide it from the file list (like the workspace file; rename and delete must carry it along), a version badge with a history menu and a Publish action, the Show changes toggle (canvas outlines and ghosts for removed steps, RACI cell tints, a Changes list), the GitHub adapter's commit list, read-at-commit and branch calls, and e2e tests.

**Look (done 2026-12-15).** Corners are five tokens (`--radius`, `-sm`, `-lg`, `-pill`, `-circle`) that `styles.css` uses everywhere instead of pixel values; Settings has Corners (sharp is the default, as the user asked) and colour sets plus a per-colour editor, kept per light/dark in `settings.colors`. `src/theme.ts` turns settings into CSS variables set on `<html>` (`applyLook` in `settings.ts`); only values that differ from the built-in look are written. A unit test keeps `theme.ts`'s built-in colours equal to the ones in `styles.css`, and another checks every preset is readable (WCAG 4.5:1 text). New colours: add the token to `TOKENS`, `BASE` and `styles.css`. Not covered: the SVG/PNG/report/Visio exports keep their own fixed look; the accent swatches are overridden by a colour set or a hand-picked accent.

Test notes from this machine (macOS): `npm test` passes (86 tests). In the e2e suite `Ctrl-click does the same as Shift-click` and `Ctrl C says what it copied` fail on macOS, also on the untouched branch (Ctrl-click is a right-click there and copy is Cmd+C); they were written on Linux. The unit runner used to fail on paths with a space ("bm eliot"); fixed with `fileURLToPath`. Run e2e with `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` and a Python that has `playwright` and `jsonschema`. The very first section of a cold run can fail one timing check; rerun.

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

- Process folders as projects: a list of related processes with a shared role list.
- A live read-only share view. The report page covers the printed or mailed case; a hosted view would need somewhere to keep it.
- A per-role "my steps" export as its own file. The report page already has a card per role.
- Sub-processes: a step that points at another process file.
- A step colour or tag (the file already allows `metadata` on every step).
- Excel writer for the RACI table with colour-coded cells.
- `.xlsx` import: now cheap, since `fflate` and the XML reader exist (shared strings plus the first sheet's cells, then the CSV path). It would save the Save-As-CSV step for Visio's Data Visualizer sheets and for RACI tables kept in Excel.
- Visio, next steps once the user has tried the export: use stencil masters for steps (Process, Decision, Start/End) and Visio's swimlane container so lanes behave natively; an import option that keeps Visio's positions; reading more than one page as separate processes.
- Diff view between two versions of a file (the serialiser keeps a stable key order so git diffs are already clean).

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
