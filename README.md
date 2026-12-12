# Process-RACI Studio prototype

Swimlane diagram (React Flow) beside an editable RACI matrix, driven by one JSON file per process.

    npm install
    npm run typecheck
    npm run build      # then open dist/index.html

| File | What it is |
| --- | --- |
| process-raci.schema.json | The file format |
| src/model.ts | Adapter between the file and the canvas, plus RACI checks |
| src/App.tsx | Diagram, matrix, step editor, JSON view |
| src/sample.raci.json | Sample invoice approval process |
| HANDOFF.md | Context and next steps |
| docs/brief.md | Original brief |
| test/e2e.py | Browser click-through test |

Node positions are relative to the step's lane.

Open and Save work through the browser (file picker and download); Save always downloads a copy.
Not built yet: saving back into a folder, GitHub,
undo, auto-layout beyond a simple column placement, and reference-integrity checks on load.
Edits are lost on reload.
