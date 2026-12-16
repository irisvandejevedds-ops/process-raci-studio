# Process RACI Studio

Draw a process as swimlanes, say who is **R**esponsible, **A**ccountable, **C**onsulted and **I**nformed for each step, and keep all of it in one plain JSON file per process.

It is a web app (React + [React Flow](https://reactflow.dev)). There is no server: it runs in the browser, and the files live where you choose.

## Download

**[Download process-raci-studio.html](https://github.com/irisvandejevedds-ops/process-raci-studio/releases/latest/download/process-raci-studio.html)** · [all releases](https://github.com/irisvandejevedds-ops/process-raci-studio/releases)

The whole app in one file of about 760 KB. Double-click it and it opens in your browser: nothing to install, no server, and no internet connection needed. Your processes are not sent anywhere unless you connect a GitHub repository. The only thing the page fetches when you are online is its font, from Google Fonts; if that is blocked, your system font is used.

1. Open it in **Chrome or Edge** if you can. They can keep your processes as real files in a folder on your computer. Firefox and Safari work too, but keep processes in the browser only.
2. The first visit opens a sample process. Start your own from the file list (*New*).
3. Choose where your work is kept under *Keep files in*: this browser, a folder on this computer, or a GitHub repository. Some work laptops are set to clear browser data when the browser closes; if yours is, pick a folder, or use *Export* to save a file.
4. To update, download the new file and open it. In Chrome, every copy of the page opened from disk shares the same browser storage (tested), so work kept in the browser is still there. A folder is untouched either way.

## Try it

    npm install
    npm run build
    python3 -m http.server 8000 -d dist      # or any static file server

Open <http://localhost:8000> in Chrome or Edge. The first visit opens a sample invoice-approval process.

### Portable version

[`portable/process-raci-studio.html`](portable/process-raci-studio.html) is the whole app in one file: nothing to install and no server. The [Download](#download) link above always gives the newest release; this copy in the repository is the same file (open it on GitHub and press *Download raw file*). Double-click what you downloaded. It opens in Chrome or Edge (folders on your computer work there too) and in Firefox or Safari (without folders). It needs no internet connection and uses your system font when offline. Your work is kept in the browser or in a folder you choose, as usual.

The file is generated from the code. After changing the code run `npm run build:portable` and commit the new file.

| Command | What it does |
| --- | --- |
| `npm run build` | Bundles `src/` into `dist/` (`index.html`, `app.js`, `app.css`). |
| `npm run build:portable` | Also writes `portable/process-raci-studio.html`, the whole app in one file. |
| `npm run typecheck` | TypeScript check. |
| `npm run test:unit` | Unit tests for the model, codecs, validation and storage (`node:test`). |
| `npm test` | Typecheck + unit tests. |
| `npm run test:e2e` | Browser click-through tests. Needs Python with `playwright` and `jsonschema`, and Chromium. Set `CHROME=/path/to/chromium` if Playwright has no browser of its own; name sections to run only those, for example `python3 test/e2e.py core phone`. |

## What it does

**Draw**
- Swimlanes you can reorder and colour, with steps of six kinds: start, task, decision, end, document (a record the process makes or uses) and process (a step that stands for another process).
- Drag a step to move it; drop it into another lane to hand it to that lane.
- Drag from the dots on a step's edge to another step to link them. Let go over empty space to create a new step there. Double-click empty space to add one.
- Link labels and conditions ("Yes", "amount over 1000"), reverse a link, straight, curved or stepped lines.
- Several steps at once: Shift-click or Ctrl-click to add or remove one, or hold Shift and draw a box. Move them together, give them all a lane, delete them, or set who is involved in all of them in one go.
- Right-click a step, a link, several steps or empty space for a menu of what can be done there (rename, add the next step, change the kind, move to a lane, copy, paste, delete, add a step right where you clicked).
- Copy, cut and paste steps (`Ctrl C`, `Ctrl X`, `Ctrl V`) with the links among them, inside a process, into another one or into another browser tab. Roles and lanes are matched by name and added when the other process lacks them. `Ctrl D` duplicates one step or a whole selection.
- Keyboard walking: arrow keys follow the links, `N` adds the next step, `Enter` renames.
- Tidy lays everything out again (undoable). Optional snap-to-grid and mini-map.

**RACI**
- A table beside the diagram. Click a cell to cycle through the letters, or select it and type R, A, C or I.
- With several steps selected the side panel shows one set of R A C I buttons for all of them. A letter that only some have is shown dashed; a click puts it on all, another takes it off all.
- Click a role's name to highlight where it takes part. Filter the table by step or by "problems only".
- Roles and lanes are edited in one dialog: add, rename, reorder, remove (with a warning about what it touches), build lanes from roles or departments.

**Documents, links and views**
- Any step can carry hyperlinks and storage paths (a SharePoint or Google Drive page, a network share, a path on a disk); where it is kept is worked out from the address and can be changed.
- The **Records** tab beside the RACI table lists the document steps: title, Responsible, where it is kept, who can edit it and who can only read it (set per role on the document).
- **Hand-offs** join an end step to the start of another process, or any step to a document in another process. The *All processes* view shows the roles and people, the records and how the processes connect across the whole workspace.
- **View as** one role or one person: the diagram, the RACI table and the records show only what that role or person does, inside one process or across all of them.
- Processes can be put in **groups** in the file list, and every process has an id of its own, so copies never collide.

**Versions and changes**
- Every process shows its version in the toolbar: `v2`, or `v3 · WIP` while it has changes since the last published version. *Publish* in the Versions tab makes the next version.
- *Changes* in the toolbar marks what changed against the previous version, on the diagram, in the RACI table and in the Records tab: **red** while the process is work in progress and **green** once it is published. New, edited and removed are told apart by words and outlines as well as colour, and removed steps and links stay visible as ghosts.
- The **change log** lists what changed in each version, one line per change, and each line can carry a note. Notes written before publishing move into the new version.
- The history is a file, `name.raci-history.json`, beside the process: every version in a folder or on GitHub (publishing on GitHub is a second commit), the newest two in the browser. On GitHub, a process on any branch other than the repository's default one stays work in progress until it matches what the default branch has. In a local folder that is a git clone the same goes for any branch other than the repository's main one (read from `.git`, best effort).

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
- Import: process JSON, a RACI table as CSV, a flowchart table from Visio, a Visio drawing (`.vsdx`), a Mermaid flowchart (including lanes written as `subgraph`), or a Markdown note. Paste text, choose a file, drop a file anywhere on the window, or press `Ctrl V` on the diagram with a table copied from Excel and Import opens with it. You can open it as a new process or merge it into the one you have open.
- Export: JSON, a report page, Markdown, Mermaid, a Visio drawing (`.vsdx`), RACI table CSV (opens in Excel), a task-board CSV for monday and similar tools (one row per step, the lane as its group, Responsible as the owner, a *Depends on* column from the links, plus status, time limit and notes), SVG and PNG pictures.
- **Visio.**
  - *A table from Visio.* A table with the headings of Visio's Data Visualizer flowchart workbooks (Process Step ID, Process Step Description, Next Step ID, Connector Label, Shape Type, Function, Phase) is read as a flowchart; save the sheet as CSV first, because `.xlsx` is not read yet: *Next Step ID* makes the links (several ids separated by commas make a branch, *Connector Label* names each branch, for example *Yes, No*), *Shape Type* gives the step type and *Function* the lane. Any other column is kept as a detail on the step. The headings are matched without regard to case, and the exact names are from memory, not checked against every Visio version. A table with no *Next Step ID* column is linked in row order, as before.
  - *A drawing.* Import reads `.vsdx` (and `.vsdm`) files: steps, the connectors between them, swimlanes, and each shape's Shape Data (owner, responsible, accountable, consulted, informed, description, duration, notes). Visio's layout and styling are not copied: the steps are laid out again, and Tidy does that any time. It reads flowcharts well, and says in the preview what it left out; a drawing that is not a flowchart comes in as loose steps. Older binary files (`.vsd`) cannot be read: in Visio choose *File, Save As* and pick *Visio Drawing (.vsdx)*, then import that.
  - *Export a drawing.* *Visio drawing* in Export writes a `.vsdx` with the swimlanes, the steps and connectors that are glued to the steps (Visio's own dynamic connector, so they should follow a step when you move it). Each step carries Responsible, Accountable, Consulted, Informed, Description, Time limit, Notes and Step ID as Shape Data. Document steps are drawn as Visio's Document shape and process steps as Subprocess; a step's files become hyperlinks on its shape, and where they are kept, who can edit and read a document and the process a step stands for are Shape Data too. The notes from the change log become **comments** on the step, link or lane they are about (or on the page), each marked with its version; the switch *Notes from the change log as comments* in Export turns that off. Import reads Document and Subprocess shapes and the hyperlinks on shapes back, but not comments. **This has not been opened in Microsoft Visio itself**, because no copy of Visio was available where it was built. It was checked by reading it back here and with an independent Visio reader (libvisio, which LibreOffice uses), and its structure follows a file saved by Visio. If Visio shows a repair message or opens it wrongly, that is a bug to report.
  - *Editing.* There is no live link to a Visio file. To change a process that lives in Visio: import the `.vsdx`, edit it here, export a new drawing. Colours, fonts and shapes that are not part of the process do not make the trip.
- The **report page** is one HTML file with the diagram, the RACI table, a card per role and a table of the steps. It has no scripts and loads nothing, so it can be mailed, kept in a wiki or opened anywhere. `Ctrl P` (or Print in the Export dialog) prints it, or saves it as a PDF, instead of printing the app's own buttons.

**People and shared roles**
- *People and shared roles* (toolbar, More menu, `Ctrl K`) opens the workspace's list of shared roles and of the people who fill them: name, job title, email, phone, notes, and an icon (an emoji or letters, a small picture, or initials on a colour).
- A process role is matched to a shared role by id, then by name, so a process can show who fills each role. *Share its roles* copies the open process's roles to the workspace, and *Add shared roles to it* does the reverse. A role is never added twice.
- This lives in one `workspace.raci-workspace.json` at the root of the folder, repository or browser store, described by [`process-raci.workspace.schema.json`](process-raci.workspace.schema.json). It is not a process, so it is not in the file list. It saves like a process does, and each save is a commit on GitHub.

**Make it yours**
- Light, dark or follow the device; six accent colours; comfortable or compact spacing; larger text.
- **Corners:** sharp (the default), slightly rounded or rounded, for every card, chip, button and shape.
- **Colours:** five colour sets (Studio, Paper, Slate, Forest, High contrast), and a *Customise colours* section with a picker and hex field for every colour (page, text, accent, lines, diagram, the R A C I letters, status), kept separately for light and dark. It warns when text would be hard to read. *Reset colours* goes back to the Studio set.
- What a step shows (name only, plus Responsible, or the full RACI letters), link style, mini-map, snap, matrix column order, autosave on or off, ask for a commit message or not, show or hide non-process files in the file list.
- Panels can be hidden (`B`, `M`) and the side panel resized.
- Works on a phone: the file list becomes a drawer, the side panel a sheet, and the toolbar's extras move into the More menu.

## Keyboard

| Key | Does |
| --- | --- |
| `Ctrl S` / `Ctrl Shift S` | Save (commit on GitHub) / Save as |
| `Ctrl Z` / `Ctrl Shift Z` | Undo / redo |
| `Ctrl K` or `/` | Find a step or run a command |
| `Ctrl P` | Print the process, or save it as a PDF |
| `N` | Add a step after the selected one |
| `Enter` or `F2` | Rename the selected step |
| `Ctrl D` | Duplicate the selected step, or all the selected steps |
| `Ctrl C` `Ctrl X` `Ctrl V` | Copy, cut and paste the selected steps |
| `Shift` click, or `Shift` and drag a box | Select several steps |
| Right-click | A menu for what is under the pointer |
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

If the browser blocks storage entirely (some embedded views do), the app still works for the visit, says so, and shows the status as *Kept in this tab only*; use Export to keep your work. Inside another page (a preview, an embed) downloads and printing are often blocked too; Export then offers Copy so the text can be pasted into a file.

## Layout of the code

| Path | What it is |
| --- | --- |
| `src/types.ts`, `src/model.ts` | The file's types and every edit as a pure function. |
| `src/validate.ts` | Reference checks and the Problems rules. |
| `src/theme.ts` | Colour sets, corner radii, contrast maths; turns the settings into CSS custom properties. |
| `src/workspace.ts` | The workspace file: shared roles and people, as pure functions like `model.ts`. |
| `src/layout.ts` | Auto-layout of steps inside lanes. |
| `src/history.ts` | Undo and redo. |
| `src/diff.ts`, `src/versions.ts`, `src/changelog.ts`, `src/useVersions.tsx` | The difference between two versions of a process, the version history (a value with pure functions), the change log and its notes, and the hook that keeps the history file beside the open process. |
| `src/views.ts`, `src/attachments.ts`, `src/catalog.ts` | Per-role and per-person views, where a link or path is kept, and the list of processes in a workspace with the hand-offs between them. |
| `src/storage/` | One interface, four adapters: memory, browser, local folder, GitHub. |
| `src/codecs/` | Import and export: CSV (including Visio's flowchart table), board CSV, Mermaid, Markdown, SVG and PNG, the report page (HTML), and Visio drawings (`vsdx.ts`, with a small XML reader in `xml.ts`). |
| `src/studio.tsx` | Open file, save queue, autosave, conflicts, unsaved-changes guard. |
| `src/ui/` | Canvas, RACI table, details editor, dialogs, file list, palette. |
| `test/unit/`, `test/e2e.py` | Tests. The e2e suite drives a real browser, saves files and validates them against the schema. |
| `HANDOFF.md` | Context for the next working session. |
| `docs/brief.md` | The original brief. |

## Not in this version

DMAIC tracking, real-time collaboration, an Excel `.xlsx` writer (CSV opens in Excel), reading old binary Visio files (`.vsd`), reading comments from a Visio drawing, keeping Visio's own layout and styling on import, desktop packaging, and separate layouts for the role view and the department view. See `HANDOFF.md` for the thinking on each.
