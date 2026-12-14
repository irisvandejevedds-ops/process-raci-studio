# Handoff: Process-RACI Studio

Context for whoever works on this next. For what the app does and how to run it, read README.md.

## Status (2026-12-14)

**v1 is built and passes its tests.** One JSON file per process, edited as a swimlane diagram beside a RACI table. Files live in the browser, in a folder on the computer (Chrome/Edge), or in a GitHub repository. Import and export cover CSV, Mermaid, Markdown, SVG/PNG, a task-board CSV and a printable report page. Several steps can be selected, moved, edited and copied together; right-click menus and copy/paste work on the diagram.

The user asked for a finished, working v1 with quality-of-life features, customisability, options and attention to UX, built without asking questions, and will give feedback on the finished product. Everything below that is not in v1 is a decision for after that feedback.

- Tests: `npm test` (typecheck + 64 unit tests) and `python3 test/e2e.py` (537 browser checks in 21 sections: core, connect, matrix, importexport, settings, shortcuts, files, folder, github (with a fake API), setup (roles and lanes), details, a11y, dark, phone, blocked, embedded, multiselect, contextmenu, report, clipboard, drop). Saved files are validated against the schema inside the e2e run.
- The published prototype artifact is private: https://claude.ai/artifact/KZbFs8GujrDQXvrLTby4rA. It is republished from `dist/` at the end of a working session.
- `dist/` is not committed. `npm run build` makes it.
- A portable single-file build is committed at `portable/process-raci-studio.html` (`npm run build:portable`, script `build-portable.mjs`) so it can be downloaded from GitHub. It is generated, so it goes stale when the code changes: regenerate and commit it at the end of a session. Checked by opening it from `file://` (edits, reload, storage and the folder picker work) and by running the core e2e against it (copy it as `index.html` into a folder and set `DIST`).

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

## Gotchas found while building (worth knowing)

- In recent Chromium `Element.scrollIntoView()` returns a Promise. A React effect whose arrow function returns it is treated as a clean-up and crashes the app. Effects use block bodies.
- React `autoFocus` is lost inside a closed `<dialog>`. Dialogs focus the element marked `data-autofocus` after `showModal()`.
- Selecting a node focuses the node itself; Enter or Escape in the name field hands focus back to it so the arrow-key walking keeps working.
- The e2e suite drives the built `dist/` in Chromium. `CHROME=/path/to/chromium python3 test/e2e.py core phone` runs named sections. `DIST=` and `SHOTS=` override the folder served and the screenshot folder. Do not rebuild `dist/` while it runs.
- In the e2e helpers `app.doc()` reads the JSON tab and goes back to RACI, which moves the keyboard focus and cannot run while a modal dialog is open; check focus before calling it. A section can set `section.app_kwargs = dict(scheme="dark", mobile=True, init="…")` to change how its browser is made.
- Right-click menus: the menu header is upper-cased by CSS, so tests compare text case-insensitively. A step that was just duplicated sits over its links, so a test that right-clicks a link must undo the copy first.
- Printing: the hidden iframe takes the keyboard focus when it prints, which silently disabled every shortcut afterwards until `printHtml` learned to blur it and restore the previous focus.

## Known limits

- Local folders need Chrome or Edge (Firefox and Safari have no File System Access API). Everything else works in any modern browser.
- No real-time collaboration. Two people on one GitHub file get a conflict dialog (keep mine / save as a copy / load theirs), not a merge.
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
