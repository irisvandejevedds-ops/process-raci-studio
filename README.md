# Process RACI Studio

Draw a process as swimlanes, say who is **R**esponsible, **A**ccountable, **C**onsulted and **I**nformed for each step, and keep all of it in one plain JSON file per process.

It is a web app (React + [React Flow](https://reactflow.dev)). There is no server: it runs in the browser, and the files live where you choose.

## Try it

    npm install
    npm run build
    python3 -m http.server 8000 -d dist      # or any static file server

Open <http://localhost:8000> in Chrome or Edge. The first visit opens a sample invoice-approval process.

| Command | What it does |
| --- | --- |
| `npm run build` | Bundles `src/` into `dist/` (`index.html`, `app.js`, `app.css`). |
| `npm run typecheck` | TypeScript check. |
| `npm run test:unit` | Unit tests for the model, codecs, validation and storage (`node:test`). |
| `npm test` | Typecheck + unit tests. |
| `npm run test:e2e` | Browser click-through tests. Needs Python with `playwright` and `jsonschema`, and Chromium. Set `CHROME=/path/to/chromium` if Playwright has no browser of its own; name sections to run only those, for example `python3 test/e2e.py core phone`. |

## What it does

**Draw**
- Swimlanes you can reorder and colour, with steps of four kinds: start, task, decision, end.
- Drag a step to move it; drop it into another lane to hand it to that lane.
- Drag from the dots on a step's edge to another step to link them. Let go over empty space to create a new step there. Double-click empty space to add one.
- Link labels and conditions ("Yes", "amount over 1000"), reverse a link, straight, curved or stepped lines.
- Keyboard walking: arrow keys follow the links, `N` adds the next step, `Enter` renames.
- Tidy lays everything out again (undoable). Optional snap-to-grid and mini-map.

**RACI**
- A table beside the diagram. Click a cell to cycle through the letters, or select it and type R, A, C or I.
- Click a role's name to highlight where it takes part. Filter the table by step or by "problems only".
- Roles and lanes are edited in one dialog: add, rename, reorder, remove (with a warning about what it touches), build lanes from roles or departments.

**Check**
- A Problems panel: no Accountable, more than one, nobody Responsible, Responsible outside the lane, no start or end, unreachable steps, dead ends, decisions with fewer than two branches or unlabelled branches, floating steps, unnamed steps.
- Every check can be switched off in Settings.

**Keep**
- *This browser*: saved automatically in IndexedDB. Private to the browser on this device.
- *A folder on this computer* (Chrome and Edge): real `.raci.json` files you can put under git or share. Saved automatically. Changes made outside the app are noticed, and a conflict asks what to do.
- *A GitHub repository*: every save is a commit, with a message you can edit. Conflicts are caught by the file's revision (SHA).
- Undo and redo for everything, including imports and layout changes.
- Command palette (`Ctrl K`) to jump to a step or run any command.

**Move data in and out**
- Import: process JSON, a RACI table as CSV, a Mermaid flowchart (including lanes written as `subgraph`), or a Markdown note. Paste text or drop a file. You can open it as a new process or merge it into the one you have open.
- Export: JSON, Markdown, Mermaid, RACI table CSV (opens in Excel), a task-board CSV for monday and similar tools (one row per step, the lane as its group, Responsible as the owner, a *Depends on* column from the links, plus status, time limit and notes), SVG and PNG pictures.

**Make it yours**
- Light, dark or follow the device; six accent colours; comfortable or compact spacing; larger text.
- What a step shows (name only, plus Responsible, or the full RACI letters), link style, mini-map, snap, matrix column order, autosave on or off, ask for a commit message or not, show or hide non-process files in the file list.
- Panels can be hidden (`B`, `M`) and the side panel resized.
- Works on a phone: the file list becomes a drawer, the side panel a sheet, and the toolbar's extras move into the More menu.

## Keyboard

| Key | Does |
| --- | --- |
| `Ctrl S` / `Ctrl Shift S` | Save (commit on GitHub) / Save as |
| `Ctrl Z` / `Ctrl Shift Z` | Undo / redo |
| `Ctrl K` or `/` | Find a step or run a command |
| `N` | Add a step after the selected one |
| `Enter` or `F2` | Rename the selected step |
| `Ctrl D` | Duplicate the selected step |
| `Delete` | Delete the selected step or link |
| `←` `→` / `↑` `↓` | Follow the links / go to the previous or next step |
| `F` | Fit the diagram in the window |
| `B` / `M` | Show or hide the file list / the side panel |
| `Esc` | Deselect, or close what is open |
| `?` | Help |

On a Mac use `⌘` for `Ctrl`.

## The file

One process per file, named `something.raci.json`. The format is described by [`process-raci.schema.json`](process-raci.schema.json); `src/sample.raci.json` is a complete example.

```json
{
  "schemaVersion": 1,
  "id": "invoice-approval",
  "name": "Invoice approval",
  "description": "How a supplier invoice gets paid.",
  "roles": [{ "id": "clerk", "name": "AP Clerk", "department": "Finance" }],
  "lanes": [{ "id": "fin", "name": "Finance" }],
  "nodes": [{ "id": "check", "type": "task", "label": "Check invoice", "lane": "fin",
              "raci": { "R": ["clerk"], "A": ["mgr"] } }],
  "edges": [{ "id": "e1", "source": "received", "target": "check", "label": "optional" }]
}
```

- Node positions are relative to their lane. Leave them out and the app lays the step out.
- Fields the app does not know about are kept when it saves, and every object has a `metadata` object for other tools to put their own data in.
- The app also checks what a schema cannot: unique ids and that every reference points at something that exists. It refuses a broken file with a reason instead of loading half of it.

## GitHub

Connect from the welcome screen or the file list, with the repository (`owner/name` or its URL), a branch and an optional folder.

- Use a **fine-grained personal access token**, limited to just that repository, with **Contents: Read and write**. Nothing else is needed.
- The token stays in memory for the visit by default. Tick *Remember* only on a device you trust; then it is kept in this browser's local storage.
- GitHub's browser sign-in flow needs a small server, so this version uses tokens.

## Browsers

| | Chrome, Edge | Firefox, Safari |
| --- | --- | --- |
| This browser, GitHub, import and export | yes | yes |
| A folder on this computer | yes | no (the browser has no API for it) |

If the browser blocks storage entirely (some embedded views do), the app still works for the visit, says so, and shows the status as *Kept in this tab only*; use Export to keep your work.

## Layout of the code

| Path | What it is |
| --- | --- |
| `src/types.ts`, `src/model.ts` | The file's types and every edit as a pure function. |
| `src/validate.ts` | Reference checks and the Problems rules. |
| `src/layout.ts` | Auto-layout of steps inside lanes. |
| `src/history.ts` | Undo and redo. |
| `src/storage/` | One interface, four adapters: memory, browser, local folder, GitHub. |
| `src/codecs/` | Import and export: CSV, board CSV, Mermaid, Markdown, SVG and PNG. |
| `src/studio.tsx` | Open file, save queue, autosave, conflicts, unsaved-changes guard. |
| `src/ui/` | Canvas, RACI table, details editor, dialogs, file list, palette. |
| `test/unit/`, `test/e2e.py` | Tests. The e2e suite drives a real browser, saves files and validates them against the schema. |
| `HANDOFF.md` | Context for the next working session. |
| `docs/brief.md` | The original brief. |

## Not in this version

DMAIC tracking, real-time collaboration, an Excel `.xlsx` writer (CSV opens in Excel), desktop packaging, and separate layouts for the role view and the department view. See `HANDOFF.md` for the thinking on each.
