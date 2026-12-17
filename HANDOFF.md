# Handoff: Props Studio

Context for whoever works on this next. For what the app does and how to run it, read README.md.

## Status (2026-12-17)

**v1, the review work and the 2026-12-16 round of changes are in.** One JSON file per process, edited as a swimlane diagram beside RACI, Records, Problems, Details and JSON tabs. Files live in the browser, in a folder on the computer (Chrome/Edge), or in a GitHub repository. Read "Since the review work" below for what changed most recently; where an older section disagrees with it, the newer one is right.

- Branch: `jesse/props-studio-rename`. Committed, **not pushed** since this round.
- Tests: `npm test` (typecheck + 110 unit tests) passes. The Playwright suite (`python3 test/e2e.py`, last known 576 checks) has **not** been run or extended since the review work, and it needs a real Python.
- On the user's Windows machine Node is portable: put `%USERPROFILE%\tools\node-v26.15.0-win-x64` on PATH (there is no npx, and Python is only the Store stub). Do not run `npm install` in this folder (`node_modules` is a junction out of OneDrive); use `Update dependencies.cmd`.
- `portable/props-studio.html` is committed and built from this code (`npm run build:portable`). Regenerate it at the end of a session. The installed Edge app serves from cache first: press Ctrl+R twice after a rebuild.
- The published prototype artifact (https://claude.ai/artifact/KZbFs8GujrDQXvrLTby4rA) is private and was **not** republished in this round. `dist/` is not committed.
- README.md does not describe the newest features (Versions, groups, legend editing, the Microsoft round trip).

## Review work (2026-12-15, merged into `jesse/props-studio-rename`, last commit 30dcb06)

Built after v1, in three stacked branches (`jesse/review-comments`, `jesse/linked-processes-documents`, `jesse/studio-parity`; all fast-forwarded in, safe to delete). Unit tests: 88 pass. The Playwright e2e has **not** been run or extended for any of this.

- **Review copy** (a single HTML file exported for a reviewer, sample at `process_maps\review_samples\aftersales-review-sample.html`): four panels (Processes outline, diagram, Details with Step / RACI / Records tabs, Comments). Every panel hides from its own header and leaves a labelled edge tab; panels drag-resize, and Records or RACI widen Details. Sizes are not remembered between visits. Comments filter "Just this process" (default) / "All comments"; selecting a block, RACI row or record highlights its comment. Comments can target a step, a link, a RACI row (tag `RACI`), a record (tag `Record`) or the whole process.
- **Studio parity**: the studio has the same panels, comments panel (plus resolve and delete) and tagged comments. Importing a returned comments file keeps the RACI/Record tag and skips comments already imported (round trip tested). On narrow windows the studio keeps Comments as a tab. The studio Step editor has a "Connects to" list with lane names and the "What these fields mean" guide, but not the review copy's sectioned layout, on purpose, so the fields stay editable.
- **Document blocks**: step type `document` with Responsible, Readers, Editors, description and link (`record` on the step). Same shape, colour and connection dots as a task, with a small document icon; it does not trigger the "unconnected" warning. The Records tab lists every document across all processes and exports CSV. Documents are records with a link, not attached files.
- **Linked processes**: any step can set `opens` to another process's id. The marker sits on the box's top-left corner and jumps there; the review copy adds a Back button and greys the marker when the target is not in the review. Export for review warns about that. The studio has no separate outline of linked processes: the file list is the one list.
- **Exports** (Export dialog): "monday.com board (CSV)" (one row per step, "Covers" this process or all), "Comments (CSV)" (one row per comment, resolved can be left out), and an approval page for signatures on the Report page (role / printed name / signature / date, plus a fingerprint of the exact version). The PDF comes from the browser's print window ("Save as PDF"); there are no fillable signature fields inside it.
- **PDF to sign** is its own Export format (always includes the approval page; "Save as PDF" opens the print window). The ⋯ menu no longer repeats Roles and lanes / Tidy on wide windows (they stay on narrow ones), and its button is darker with solid dots.
- **Install as an app**: `src/pwa/` (manifest, service worker, icons from `make-icons.mts`) is copied into `portable/` by `build-portable.mjs`. Edge only offers install from `http://127.0.0.1` or https, not `file://`, so `Run Props Studio.cmd` starts `serve.mjs` (portable Node, Python as fallback) on port 8790. The worker keeps a copy so the installed window opens without the server; it updates one launch late. Browser storage and remembered folders are per address, so the installed copy does not see what was saved under `file://`. The service worker was not testable in the Claude browser pane (it refuses all workers); install was not tried in Edge.
- **Real overview file**: `process_maps\aftersales_admin_process\00-aftersales-overview.raci.json` now has `opens` on its four workstream boxes (w1 to w4 open `support-flows`, `returns-management`, `warranty-and-repair`, `reporting-analysis`). Policy and review (the old process 05) was deliberately folded into 04, so there is no 05 file. That file is outside this git repo (the process folder is not tracked). The app now lives at the top level of Aftersales Administration (`props_studio`, renamed from `process_map\process_studio` on 2026-12-15); `process_map` became `process_maps`, and `processes` became `aftersales_admin_process` (00 to 04).

Not done or not verified: narrow-screen overlay layout; the studio's linked-processes outline was removed on 2026-12-16; a second person using a review copy; a real monday import; a signed PDF through an e-sign tool; Iris's record feature (not found on her repo, so field names are the ones the user gave; nothing proposed to her, her source is on `claude/chat-handoff`); the guide text for `basis`, `system` and `subprocess` in `src/ui/StepFacts.tsx` was written from how the five starter files use them, so check it says what the user means. Tests and builds run on the user's machine with portable Node (see Status).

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
- **Name (2026-12-15):** the app is called Props Studio. Only what people see was renamed: the page title, headings, README and the portable file `portable/props-studio.html`. Internal names were left alone on purpose, because changing them would strand saved data or break compatibility: the IndexedDB databases `raci-studio` and `raci-studio-folders`, the folder-picker id `raci-studio`, the clipboard kind `process-raci-studio/steps`, the Markdown marker `raci-studio:extras`, the schema `$id` and file name, the `.raci.json` extension and the npm package name. The GitHub repository is still called process-raci-studio. `docs/brief.md` is the original brief and keeps the old name.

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
- The Export dialog reaches Excel through CSV. `.xlsx` and `.docx` are read and written only by the Microsoft round trip (see below).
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
- A side-by-side picture of two versions (today the Versions window words the changes).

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

## Since the review work (2026-12-16 and 17)

### Editing the diagram
- **Lines** (`src/route.ts`): right-angle routing round blocks, with one side of a block used for in *or* out, sides picked by the cheapest path, and hops where lines cross. A selected line shows corner and stretch handles; the hand-drawn shape is kept in the link's `metadata.via` and Tidy clears it. Its end circles drag onto another block (`model.moveEnd`, which refuses loops and duplicates).
- **Blocks and layout**: positions follow Visio's arrangement with more room; blocks are 168 x 76. Text is sized per process to fit (`src/fit.ts`) unless a size is set in Settings. Tidy neatens blocks where they are (`neaten`); "Lay the diagram out again from scratch" (Ctrl+K) is the old column layout. Box select is the dashed-square button by the zoom controls, or Shift+drag (pan with the middle button while it is on).
- **Keys** (`src/refs.ts`): every block and line has a short unique key (`02-B14`, `02-L7`) in `metadata.ref`, shown at the top of the side panel.
- **Groups**: Ctrl+G or "Group them", Ctrl+Shift+G to ungroup; drag a frame by its name.
- **Legend and styles** (`src/legend.ts`, `ui/Style.tsx`): each block's shape and colour are picked visually in Details. The legend can be dragged or clicked to add blocks, and edited ("Edit legend"); changing an entry restyles the blocks that follow it (`entryFor`: tied to it, drawn alike, the only telling shape, the only colour). New processes get the built-in legend or the one saved on this computer (`settings.defaultLegend`).
- **Lanes** are optional. "One lane per role" goes by who is Responsible (a record's `responsible` for documents) and is disabled, with a reason, when nobody is. With no links at all, each lane is filled five across.
- Selecting a block keeps the current side-panel tab and highlights it in RACI and Records. Tabs are RACI, Records, Problems, Details, JSON (plus Comments on narrow windows).
- Records sort, filter and group from their column headings, with removable chips. The file list has a right-click menu.

### Versions and backups
- **A Version is only what a person sets** (the user's rule): header "Set version" (it replaces Save while saving is automatic), the Versions window, or a small dismissible prompt after the last open comment is resolved, after a comment import, or after printing a copy for signature.
- **Backups are a data-safety contingency, never shown as Versions**: one a day before the first change, the last 30, plus one before any restore. Collapsed at the bottom of More > Versions.
- `src/versions.ts` keeps both in `.versions/<path>.log` beside the process (browser and folder storage; on GitHub the commits are the history). `src/diff.ts` words the changes; `ui/History.tsx` lists and restores. Dated copies under `history/` from an import are listed there too.
- Checked in the browser: setting a version, the resolved-comments prompt, restoring. Not tried: the import and signature prompts.

### Signing
- The approval page's signature lines can be Accountable roles, every role, or a typed list of roles and names remembered per process on that device.

### Microsoft files round trip (Visio, Excel, Word)
- The app imports a folder of Microsoft files ("Import into a folder", with a progress bar) into a new empty folder; the originals are left alone. `scripts/ms-import.ts` does the same: `node scripts/run.mjs scripts/ms-import.ts "<ms_copy folder>" "<process folder>"`. Latest drawing and RACI workbook become the live files, older ones go under `history\<date>\`, Templates and signed revisions are records, Areas of Improvement become whole-process comments.
- Every source file is kept in `<process folder>/originals.zip` (a zip because their paths can pass Windows' 260-character limit).
- `node scripts/run.mjs scripts/ms-export.ts "<process folder>" "<dismount folder>" "<ms_copy folder>"` copies the originals and writes **only edits** into them (`src/codecs/msPatch.ts`). With no edits the copies are byte-for-byte (33 of 33 on the product onboarding set, run before the later layout work). The report is `<process folder>/export-report.md`.
- Not written back to Visio (the report lists them): legend shape, colour or count changes, step type changes, added or removed notes. Added steps and links are drawn plainly. Moved blocks and reshaped lines were not checked through this export. No exported drawing has been opened in real Visio. The in-app Import of a single `.vsdx` still reads one page only, the in-app export buttons build files from scratch, and there is no "export back to Microsoft files" button (offered, not asked for).
- Process files gained `title` and `legend`; step looks are `metadata.look`, drawing positions `metadata.box`, group frames `metadata.kind: "group"` with members naming them in `metadata.group`.

### The user's data (outside this repo, not tracked by git)
All under `Aftersales Administration\process_maps\`:
- `product_onboarding_process_ms_copy`: the original Microsoft files: **never modify them**.
- `product_onboarding_process` (imported) and `product_onboarding_process_ms_dismount` (exported back).
- `product_onboarding_process_v2`: the later import. `01-product-onboarding` was rearranged by hand-placed layout on 2026-12-16 (positions and two shaped lines only); the earlier layout is in its Versions window under Automatic backups and in `product_onboarding_process_v2_backup4`.
