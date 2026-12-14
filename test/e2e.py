"""End-to-end checks of the built app (dist/) in Chromium.

    npm run build && python3 test/e2e.py            # everything
    python3 test/e2e.py core matrix                 # only the named sections

Set CHROME to a Chromium binary if Playwright cannot find one. Nothing here touches the network:
fonts are blocked, the GitHub API is a small fake, and "a folder on this computer" is the browser's private file system.
"""
import base64, functools, http.server, json, os, re, socketserver, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
SHOTS = Path(os.environ.get("SHOTS", "/tmp/raci-shots"))
SHOTS.mkdir(parents=True, exist_ok=True)

try:
    from jsonschema import Draft202012Validator
    SCHEMA = Draft202012Validator(json.load(open(ROOT / "process-raci.schema.json")))
except Exception:  # the schema check is a bonus
    SCHEMA = None

# ---------------------------------------------------------------- harness

results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + (f"   [{detail}]" if detail and not ok else ""), flush=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(DIST)))
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"


SECTIONS = {}


def section(fn):
    SECTIONS[fn.__name__] = fn
    return fn


class App:
    """One browser context with a page and the things tests keep asking for."""

    def __init__(self, browser, url, w=1440, h=900, scheme="light", mobile=False, init=None, route=None, storage=None):
        opts = dict(viewport={"width": w, "height": h}, color_scheme=scheme, accept_downloads=True)
        if mobile:
            opts.update(is_mobile=True, has_touch=True, device_scale_factor=2)
        self.ctx = browser.new_context(**opts)
        if init:
            self.ctx.add_init_script(init)
        self.pg = self.ctx.new_page()
        self.url = url
        self.errors = []
        self.pg.on("console", lambda m: m.type in ("error", "warning") and "ERR_FAILED" not in m.text and "fonts.g" not in m.text and self.errors.append(m.text))
        self.pg.on("pageerror", lambda e: self.errors.append(f"pageerror: {e}"))
        self.pg.route("**/fonts.googleapis.com/**", lambda r: r.abort())
        self.pg.route("**/fonts.gstatic.com/**", lambda r: r.abort())
        if route:
            route(self.pg)

    # ---- navigation
    def open(self, wait=".react-flow__node-step"):
        self.pg.goto(self.url)
        if wait:
            self.pg.wait_for_selector(wait, timeout=10000)
            self.pg.wait_for_timeout(250)
        return self

    def reload(self, wait=".react-flow__node-step"):
        self.pg.reload()
        if wait:
            self.pg.wait_for_selector(wait, timeout=10000)
            self.pg.wait_for_timeout(250)

    def close(self):
        self.ctx.close()

    # ---- the diagram
    def node(self, id):
        return self.pg.locator(f'.react-flow__node-step[data-id="{id}"]')

    def nodes(self):
        return self.pg.locator(".react-flow__node-step").count()

    def edges(self):
        return self.pg.locator(".react-flow__edge").count()

    def lanes(self):
        return self.pg.locator(".react-flow__node-lane").count()

    def center(self, loc):
        b = loc.bounding_box()
        return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2

    def pick(self, id):
        self.node(id).locator(".step").click()
        self.pg.wait_for_timeout(150)

    def click_edge(self, id):
        """Click a link at the middle of its line (the line's bounding box centre can be off the line)."""
        pt = self.pg.evaluate(
            """(id) => { const p = document.querySelector(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`)
              const m = p.getPointAtLength(p.getTotalLength() / 2), c = p.getScreenCTM()
              return { x: m.x * c.a + m.y * c.c + c.e, y: m.x * c.b + m.y * c.d + c.f } }""",
            id,
        )
        self.pg.mouse.click(pt["x"], pt["y"])
        self.pg.wait_for_timeout(200)

    def drag(self, x1, y1, x2, y2, steps=14):
        self.pg.mouse.move(x1, y1)
        self.pg.mouse.down()
        self.pg.mouse.move(x2, y2, steps=steps)
        self.pg.mouse.up()
        self.pg.wait_for_timeout(250)

    # ---- the panel
    def tab(self, name):
        self.pg.get_by_role("tab", name=re.compile(rf"^{name}")).click()
        self.pg.wait_for_timeout(100)

    def doc(self):
        """The open process as the JSON tab shows it."""
        self.tab("JSON")
        d = json.loads(self.pg.locator(".json pre").inner_text())
        self.tab("RACI")
        return d

    def step(self, doc, id):
        return next(n for n in doc["nodes"] if n["id"] == id)

    def toast(self):
        return self.pg.locator(".toast").all_inner_texts()

    def menu(self, label, item):
        self.pg.get_by_role("button", name=label, exact=True).click()
        self.pg.get_by_role("menuitem", name=re.compile(item)).click()
        self.pg.wait_for_timeout(200)

    def key(self, k):
        self.pg.keyboard.press(k)
        self.pg.wait_for_timeout(120)

    def dialog(self):
        return self.pg.locator("dialog[open]")

    # ---- saved state in "this browser"
    def stored(self, path):
        return self.pg.evaluate(STORED, path)

    def stored_doc(self, path):
        text = self.stored(path)
        return json.loads(text) if text else None

    def wait_saved(self, timeout=6000):
        self.pg.wait_for_selector(".status.saved", timeout=timeout)

    def settle(self, ms=1300):
        self.pg.wait_for_timeout(ms)


STORED = """async (path) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('raci-studio'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
  const row = await new Promise((res, rej) => { const q = db.transaction('files').objectStore('files').get(path); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error) })
  db.close()
  return row ? row.content : null
}"""

LIST_STORED = """async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('raci-studio'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
  const rows = await new Promise((res, rej) => { const q = db.transaction('files').objectStore('files').getAllKeys(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error) })
  db.close()
  return rows
}"""


def valid(doc):
    return SCHEMA is None or SCHEMA.is_valid(doc)


# ---------------------------------------------------------------- sections

@section
def core(app):
    """Opening, selecting, editing, adding, linking, deleting, undo and saving in this browser."""
    app.open()
    check("the sample opens: 6 steps, 3 lanes, 6 links", (app.nodes(), app.lanes(), app.edges()) == (6, 3, 6), (app.nodes(), app.lanes(), app.edges()))
    check("title and saved status show", app.pg.locator(".doc-title").inner_text() == "Invoice approval" and "Saved" in app.pg.locator(".status").inner_text())
    check("matrix lists the three tasks", app.pg.locator(".matrix tbody tr").count() == 3)
    check("the sample was kept as a file in this browser", app.stored("invoice-approval.raci.json") is not None)
    app.pg.screenshot(path=str(SHOTS / "core-1-open.png"))

    # select and edit a step
    app.pick("check")
    check("clicking a step opens its details", app.pg.get_by_role("tab", name="Details").get_attribute("aria-selected") == "true" and app.pg.locator("#f-label").input_value() == "Check invoice")
    check("the selected step shows connection handles", app.node("check").locator(".react-flow__handle").count() == 4)
    app.pg.locator("#f-label").fill("Check the invoice")
    app.pg.wait_for_timeout(200)
    check("renaming changes the diagram", "Check the invoice" in app.node("check").inner_text())
    app.settle()
    check("the edit was saved by itself", (app.stored_doc("invoice-approval.raci.json") or {}).get("nodes", [{}, {}])[1].get("label") == "Check the invoice")
    app.reload()
    check("the edit survives a reload and the process reopens", "Check the invoice" in app.node("check").inner_text())

    # undo and redo
    app.pick("check")
    check("clicking another step does not steal the keyboard focus", app.pg.evaluate("document.activeElement && document.activeElement.id") != "f-label")
    app.pg.locator("#f-label").fill("Checked")
    app.pg.wait_for_timeout(200)
    app.key("Control+z")
    check("Ctrl+Z undoes a rename even while typing in the field", "Check the invoice" in app.node("check").inner_text(), app.node("check").inner_text())
    app.key("Control+Shift+z")
    check("Ctrl+Shift+Z redoes it", "Checked" in app.node("check").inner_text())
    app.pg.get_by_role("button", name="Undo", exact=True).click()
    app.pg.wait_for_timeout(250)
    check("the Undo button works", "Check the invoice" in app.node("check").inner_text(), app.node("check").inner_text())

    # add steps
    before = app.nodes()
    app.menu("Add a step", "^Task")
    check("Add step > Task adds a step", app.nodes() == before + 1)
    check("the new step's name field has focus", app.pg.evaluate("document.activeElement && document.activeElement.id") == "f-label")
    app.pg.keyboard.type("Archive invoice")
    app.pg.wait_for_timeout(200)
    check("typing names the new step", app.pg.locator(".react-flow__node-step", has_text="Archive invoice").count() == 1)
    app.key("Enter")
    check("Enter in the name field hands the keyboard back to the diagram", app.pg.evaluate("!!(document.activeElement && document.activeElement.closest('.react-flow__node-step'))"))

    # keyboard flow: N adds the next step after the one that is selected
    d0 = app.doc()
    archive = next(n for n in d0["nodes"] if n["label"] == "Archive invoice")
    app.node(archive["id"]).locator(".step").click()
    e0, n0 = app.edges(), app.nodes()
    app.key("n")
    check("N adds a step after the selected one and links it", app.nodes() == n0 + 1 and app.edges() == e0 + 1, (app.nodes(), app.edges()))
    app.key("Escape")  # leave the name field
    check("Escape in the name field leaves it but keeps the selection", app.pg.locator(".step.active").count() == 1)
    app.key("Escape")
    check("a second Escape clears the selection", app.pg.locator(".step.active").count() == 0)
    d = app.doc()
    new = d["nodes"][-1]
    check("the new step is in the same lane as the one before", new.get("lane") == archive.get("lane"), (new.get("lane"), archive.get("lane")))
    check("the new step is linked from the selected one", any(e["source"] == archive["id"] and e["target"] == new["id"] for e in d["edges"]))
    check("the file still matches the schema", valid(d))

    # delete with undo
    app.pick("terms")
    n1 = app.nodes()
    app.key("Delete")
    check("Delete removes the selected step", app.nodes() == n1 - 1)
    check("a toast offers Undo", any("Undo" in t for t in app.toast()), app.toast())
    app.pg.locator(".toast").get_by_role("button", name="Undo").click()
    app.pg.wait_for_timeout(200)
    check("Undo from the toast brings it back with its links", app.nodes() == n1 and app.node("terms").count() == 1)

    # duplicate
    app.pick("terms")
    app.key("Control+d")
    check("Ctrl+D duplicates the step", app.nodes() == n1 + 1)
    check("no console errors", not app.errors, app.errors)


@section
def connect(app):
    """Linking steps by dragging, and by letting go over empty space."""
    app.open()
    app.pick("received")
    e0 = app.edges()
    src = app.center(app.node("received").locator('.react-flow__handle[data-handleid="b"]'))
    dst = app.center(app.node("post").locator('.react-flow__handle[data-handleid="t"]'))
    # the target's handles only show on hover, so move over the node first
    app.pg.mouse.move(*app.center(app.node("post")))
    app.drag(src[0], src[1], dst[0], dst[1])
    check("dragging from a handle to another step adds a link", app.edges() == e0 + 1, (e0, app.edges()))
    d = app.doc()
    check("the link is in the file", any(e["source"] == "received" and e["target"] == "post" for e in d["edges"]) and valid(d))

    # again: the same link is refused
    app.pick("received")
    app.pg.mouse.move(*app.center(app.node("post")))
    app.drag(src[0], src[1], dst[0], dst[1])
    check("linking the same two steps twice is refused with a message", app.edges() == e0 + 1 and any("already linked" in t for t in app.toast()), app.toast())

    # let go over empty space: a new step appears there, linked
    app.pick("post")
    n0, e1 = app.nodes(), app.edges()
    h = app.center(app.node("post").locator('.react-flow__handle[data-handleid="b"]'))
    canvas = app.pg.locator(".canvas").bounding_box()
    app.drag(h[0], h[1], h[0] - 40, min(h[1] + 70, canvas["y"] + canvas["height"] - 40))
    check("letting go over empty space starts a new linked step", app.nodes() == n0 + 1 and app.edges() == e1 + 1, (app.nodes(), app.edges()))
    check("the new step is selected for naming", app.pg.evaluate("document.activeElement && document.activeElement.id") == "f-label")

    # double-click empty canvas adds a step there
    app.key("Escape")
    n1 = app.nodes()
    pane = app.pg.locator(".react-flow__pane").bounding_box()
    app.pg.mouse.dblclick(pane["x"] + 200, pane["y"] + pane["height"] - 60)
    app.pg.wait_for_timeout(250)
    check("double-clicking empty space adds a step", app.nodes() == n1 + 1)

    # delete a link
    app.key("Escape")
    app.pg.get_by_role("button", name="Fit the diagram in the window").click()
    app.pg.wait_for_timeout(500)
    app.click_edge("e2")
    check("clicking a link opens link details", app.pg.locator('[aria-label="Link details"]').count() == 1)
    e2 = app.edges()
    app.pg.locator("#f-link-label").fill("Fast track")
    app.pg.wait_for_timeout(200)
    check("a link's label shows on the diagram", app.pg.locator(".react-flow__edge-text", has_text="Fast track").count() == 1)
    app.pg.locator("#f-link-label").blur()
    app.key("Delete")
    check("Delete removes the selected link", app.edges() == e2 - 1)
    app.key("Control+z")
    check("Undo restores it", app.edges() == e2)
    check("no console errors", not app.errors, app.errors)


@section
def matrix(app):
    """The RACI table: cycling, typing letters, focusing a role, filters, and the checks that flag gaps."""
    app.open()
    d0 = app.doc()
    check("the sample has no problems to start with", "All clear" in app.pg.locator(".problems-btn").inner_text(), app.pg.locator(".problems-btn").inner_text())
    cell = lambda step, col: app.pg.locator(f'tr[data-row="{step}"] .cell').nth(col)
    # roles are columns 0 clerk, 1 mgr, 2 counsel; "check" has R clerk and A mgr
    check("a cell shows its letters", cell("check", 0).inner_text().strip() == "R" and cell("check", 1).inner_text().strip() == "A", (cell("check", 0).inner_text(), cell("check", 1).inner_text()))
    cell("check", 2).click()
    d = app.doc()
    check("pressing an empty cell makes the role Responsible", "counsel" in app.step(d, "check")["raci"]["R"], app.step(d, "check")["raci"])
    cell("check", 2).focus()
    app.key("c")
    d = app.doc()
    check("typing C on a cell toggles Consulted", "counsel" in app.step(d, "check")["raci"].get("C", []), app.step(d, "check")["raci"])
    cell("check", 2).focus()
    app.key("Backspace")
    d = app.doc()
    r = app.step(d, "check")["raci"]
    check("Backspace clears the cell", not any("counsel" in r.get(k, []) for k in "RACI"), r)
    check("the other roles on that step are untouched", r["R"] == ["clerk"] and r["A"] == ["mgr"], r)
    cell("check", 2).focus()
    app.key("ArrowLeft")
    check("arrow keys move between cells", app.pg.evaluate("document.activeElement.dataset.c") == "1")
    app.key("ArrowDown")
    check("and between rows", app.pg.evaluate("document.activeElement.dataset.r") == "1")
    check("the footer totals add up", "R1" in app.pg.locator(".matrix tfoot td").nth(2).inner_text().replace(" ", "").replace("\n", ""), app.pg.locator(".matrix tfoot td").nth(2).inner_text())

    # focusing a role dims the others on the diagram
    app.pg.locator("button.role-head", has_text="Counsel").click()
    app.pg.wait_for_timeout(200)
    dim = app.pg.locator(".step.dim").count()
    check("choosing a role dims the steps it is not part of", dim == 5, dim)
    check("the steps it is part of show its letters", app.pg.locator(".step-letters").count() == 1 and app.node("terms").locator(".step-letters").inner_text().strip() == "R", app.pg.locator(".step-letters").all_inner_texts())
    check("a chip says who is shown", app.pg.locator(".focus-chip").count() == 1)
    app.pg.screenshot(path=str(SHOTS / "matrix-role-focus.png"))
    app.pg.locator(".focus-chip button").click()
    app.pg.wait_for_timeout(250)
    check("the chip's button shows everyone again", app.pg.locator(".step.dim").count() == 0 and app.pg.locator(".focus-chip").count() == 0)

    # filters
    app.pg.get_by_placeholder("Find a step or role").fill("post")
    check("the search narrows the table", app.pg.locator(".matrix tbody tr").count() == 1)
    app.pg.get_by_placeholder("Find a step or role").fill("counsel")
    check("the search also finds a lane's steps", app.pg.locator(".matrix tbody tr").count() == 1 and app.pg.locator("tr[data-row=terms]").count() == 1, app.pg.locator(".matrix tbody tr").count())
    app.pg.get_by_placeholder("Find a step or role").fill("zzz")
    check("an empty search says so", "No step matches" in app.pg.locator(".matrix tbody").inner_text())
    app.pg.get_by_placeholder("Find a step or role").fill("")

    # remove the Accountable: the checks flag it
    app.pick("check")
    app.pg.get_by_role("button", name="Manager Accountable").click()
    app.pg.wait_for_timeout(250)
    check("a step with no Accountable is marked on the diagram", app.pg.locator(".step.warn").count() == 1)
    check("the Problems tab counts it", app.pg.get_by_role("tab", name=re.compile("^Problems")).inner_text().strip().endswith("1"))
    check("the toolbar summarises the problems", "1 to check" in app.pg.locator(".problems-btn").inner_text())
    app.tab("Problems")
    check("the problem is listed in words", "Accountable" in app.pg.locator(".problem-list").inner_text(), app.pg.locator(".problems").inner_text())
    app.pg.screenshot(path=str(SHOTS / "matrix-problems.png"))
    app.pg.locator(".problem-list button").first.click()
    app.pg.wait_for_timeout(250)
    check("choosing a problem selects the step", app.pg.get_by_role("tab", name="Details").get_attribute("aria-selected") == "true" and app.pg.locator("#f-label").input_value() == "Check invoice")
    app.tab("RACI")
    app.pg.get_by_label("Problems only").check()
    check("Problems only filters the table", app.pg.locator(".matrix tbody tr").count() == 1)
    app.pg.get_by_label("Problems only").uncheck()

    # switch the check off in settings
    app.menu("More", "^Settings")
    app.pg.get_by_label("Step has no Accountable").uncheck()
    app.dialog().get_by_role("button", name="Done").click()
    app.pg.wait_for_timeout(250)
    check("turning a check off removes its warnings", app.pg.locator(".step.warn").count() == 0 and "All clear" in app.pg.locator(".problems-btn").inner_text(), app.pg.locator(".problems-btn").inner_text())
    app.reload()
    check("the choice of checks is remembered", "All clear" in app.pg.locator(".problems-btn").inner_text() or app.pg.locator(".step.warn").count() == 0)
    check("no console errors", not app.errors, app.errors)


# ---------------------------------------------------------------- run

def main():
    wanted = sys.argv[1:] or list(SECTIONS)
    srv, url = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}), args=["--no-sandbox"])
        for name in wanted:
            fn = SECTIONS[name]
            print(f"\n== {name}: {(fn.__doc__ or '').strip()}", flush=True)
            kwargs = getattr(fn, "app_kwargs", {})
            app = App(browser, url, **kwargs)
            try:
                fn(app)
            except Exception as e:  # a crashed section is a failure, and the rest still run
                import traceback
                traceback.print_exc()
                check(f"{name} ran to the end", False, repr(e))
                try:
                    app.pg.screenshot(path=str(SHOTS / f"crash-{name}.png"))
                except Exception:
                    pass
            finally:
                app.close()
        browser.close()
    srv.shutdown()
    failed = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    for n in failed:
        print("  FAILED:", n)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
