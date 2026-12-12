# Handoff: Process-RACI Studio (chat session, 2026-12-12)

For the "RACI and maps data" coding session.

## This repo
The root app.js, app.css and index.html are the minified build imported from the published
prototype. Edit the source in src/ instead; `npm run build` writes to dist/. The root build
files can be deleted once nothing depends on them.

## Goal
A workspace that shows a process diagram beside its RACI matrix, with click-to-expand
step details. The original brief is in docs/brief.md.

## What the user said
- RACI and map data should ultimately be structured as JSON.
- The system should be highly flexible; lanes can be organised either way (role or department).
- Asked whether this could be a plugin or adapter for draw.io or Excalidraw instead.
- Approved writing a JSON Schema, then building a React Flow prototype.

## Recommendations made, not yet confirmed by the user
- One JSON file per process, holding map and RACI. Mermaid, Markdown, CSV become import/export.
- Own app using @xyflow/react as a dependency, not a fork or plugin.
- Smaller Phase 1: web app for Chrome/Edge, local folders and GitHub token access,
  JSON + Markdown + CSV. Excel and desktop packaging later.
- Separate layouts for role and department views: after v1.

## Current state
- Prototype published privately: https://claude.ai/artifact/KZbFs8GujrDQXvrLTby4rA
- Source, schema and sample are in this bundle. See README.md to build.
- The schema here replaces the copy sent earlier: positions are now relative to the lane.
- Works: swimlanes, two-way diagram/matrix selection, RACI editing, step editor,
  lane change by drag, warnings, JSON view.
- test/e2e.py (needs Python playwright and jsonschema, and Chrome). Dragging was tested
  with a mouse only; the Copy JSON button was not tested.

## Not built
Adding or deleting steps and links, opening or saving files, GitHub, undo, real auto-layout,
reference-integrity checks (duplicate or missing IDs). Edits are lost on reload.

## Suggested next steps
1. Add and delete steps and links.
2. Open a .raci.json file, with reference-integrity checks.
3. Storage adapters: local folder, then GitHub.

## Long-term goals (from the user, 2026-12-12)
- Export project boards so a process can be dropped into monday or a similar task manager.
  Idea: each step becomes an item, the Responsible role becomes the owner, the lane becomes
  the group, SLA becomes the due offset, links become dependencies. Start with CSV (monday
  imports it), then each tool's API. Keep it as an export codec, not a core model change.
- Formal DMAIC tracking and mapping (Define, Measure, Analyze, Improve, Control). The user
  is a beginner and unsure what it should look like, so start small: a project record
  holding the five phase stages, each with its tasks, artifacts and a status, where the
  process map is the Define/Analyze artifact and the RACI is the Control-phase owner list.
  The user wants a real tracker, not just a checklist, but has put this on hold until they
  have learned DMAIC. Do not design it yet.

## Research notes (checked 2026-12-12)
- Firefox and Safari do not support the File System Access API.
  https://web-platform-dx.github.io/web-features-explorer/features/file-system-access
- Inference: Tauri on Linux uses WebKitGTK, so it needs its own file adapter.
- GitHub's OAuth token endpoint cannot be called from a browser; App sign-in needs a small server.
  https://github.com/mardoc-app/mardoc-app.github.io/issues/146
- GitHub saves need the file SHA; an adapter writeFile should take a revision.
- Mermaid stores no node positions. It has swimlane-beta, which GitHub or Obsidian may not render yet.
  https://mermaid.js.org/syntax/swimlanes
- draw.io: external plugins removed from web and desktop (31.1.4); embed mode reports no
  shape selection.
  https://github.com/jgraph/drawio-desktop/issues/2609
  https://www.drawio.com/docs/reference/embed-mode/
- bpmn-js is the alternative if ready-made swimlanes matter most; it stores BPMN XML.
