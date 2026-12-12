import json
from jsonschema import Draft202012Validator as V
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent

schema = json.load(open(ROOT / "process-raci.schema.json"))
URL = (ROOT / "dist/index.html").as_uri()
def check(name, ok): print("PASS" if ok else "FAIL", name)

with sync_playwright() as p:
    import os
    b = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {"channel": "chrome"}), args=["--no-sandbox"])
    errors = []
    pg = b.new_page(viewport={"width": 1280, "height": 720})
    pg.on("console", lambda m: m.type in ("error", "warning") and "fonts.g" not in m.text and errors.append(m.text))
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.screenshot(path="/tmp/desk.png")
    check("6 steps, 3 lanes, 6 links", pg.locator(".step").count() == 6 and pg.locator(".lane").count() == 3 and pg.locator(".react-flow__edge").count() == 6)

    node = lambda i: pg.locator(f'.react-flow__node[data-id="{i}"]')
    row = lambda i: pg.locator(f"#row-{i}")
    def data():
        pg.get_by_role("button", name="JSON", exact=True).click()
        d = json.loads(pg.locator(".json pre").inner_text())
        pg.get_by_role("button", name="RACI", exact=True).click()
        return d
    by = lambda d, i: next(n for n in d["nodes"] if n["id"] == i)

    node("check").click(); pg.wait_for_timeout(400)
    check("diagram click opens editor", pg.locator(".editor").is_visible())
    check("diagram click highlights row", "sel" in row("check").get_attribute("class"))
    a = pg.get_by_role("button", name="Manager Accountable")
    a.click(); pg.wait_for_timeout(200)
    check("removing A flags the step", pg.locator(".step.warn").count() == 1 and "No Accountable" in row("check").inner_text())
    pg.screenshot(path="/tmp/desk-edit.png")
    a.click(); pg.keyboard.press("Escape")

    row("post").locator(".name").click(); pg.wait_for_timeout(500)
    check("row click highlights step", "active" in node("post").locator(".step").get_attribute("class") and not pg.locator(".editor").count())

    row("check").locator(".cell").nth(2).click(); pg.wait_for_timeout(200)
    check("cell tap edits RACI", by(data(), "check")["raci"].get("R") == ["clerk", "counsel"])

    pg.get_by_role("button", name="Reset").click(); pg.wait_for_timeout(300)
    pg.locator(".react-flow__controls-fitview").click(); pg.wait_for_timeout(500)
    box, lane = node("check").bounding_box(), pg.locator(".lane").nth(1).bounding_box()
    pg.mouse.move(box["x"] + box["width"]/2, box["y"] + box["height"]/2); pg.mouse.down()
    pg.mouse.move(box["x"] + box["width"]/2 + 10, lane["y"] + lane["height"]/2, steps=12); pg.mouse.up(); pg.wait_for_timeout(400)
    d = data()
    check("drag moves step to another lane", by(d, "check")["lane"] == "legal")
    check("edited file still matches schema", V(schema).is_valid(d))
    check("outside-lane warning shown", "outside this lane" in row("check").inner_text())

    pg.get_by_role("button", name="Reset").click(); pg.wait_for_timeout(300)
    pg.locator("select[aria-label='Add a step']").select_option("task"); pg.wait_for_timeout(400)
    d = data()
    check("add step creates a task", len(d["nodes"]) == 7 and V(schema).is_valid(d))
    new = d["nodes"][-1]["id"]
    node(new).click(); pg.wait_for_timeout(300)
    pg.get_by_role("button", name="Delete step").click(); pg.wait_for_timeout(300)
    check("delete step removes it", len(data()["nodes"]) == 6)
    pg.locator(".react-flow__controls-fitview").click(); pg.wait_for_timeout(500)
    node("check").click(); pg.wait_for_timeout(300)
    pg.get_by_role("button", name="Delete link to Review terms").first.click(); pg.wait_for_timeout(300)
    d = data()
    check("delete link removes it", len(d["edges"]) == 5 and V(schema).is_valid(d))
    pg.locator(".react-flow__controls-fitview").click(); pg.wait_for_timeout(500)
    node("check").click(); pg.wait_for_timeout(300); pg.get_by_role("button", name="Delete step").click(); pg.wait_for_timeout(300)
    d = data()
    check("delete step drops its links", len(d["nodes"]) == 5 and all("check" not in (e["source"], e["target"]) for e in d["edges"]))

    pg.get_by_role("button", name="Reset").click(); pg.wait_for_timeout(300)
    with pg.expect_download() as dl: pg.get_by_role("button", name="Save").click()
    saved = Path(dl.value.path()).read_text()
    check("save downloads valid file", V(schema).is_valid(json.loads(saved)))
    mod = json.loads(saved); mod["name"] = "Reopened"; mod["nodes"] = mod["nodes"][:-1]; mod["edges"] = [e for e in mod["edges"] if e["target"] != "done"]
    pg.set_input_files("input[type=file]", files=[{"name": "x.raci.json", "mimeType": "application/json", "buffer": json.dumps(mod).encode()}]); pg.wait_for_timeout(500)
    check("open loads a file", pg.locator(".step").count() == 5 and "Reopened" in pg.locator("h1").inner_text())
    bad = json.loads(saved); bad["edges"][0]["target"] = "ghost"
    pg.set_input_files("input[type=file]", files=[{"name": "bad.raci.json", "mimeType": "application/json", "buffer": json.dumps(bad).encode()}]); pg.wait_for_timeout(300)
    check("open rejects missing step reference", "ghost" in pg.get_by_role("alert").inner_text() and pg.locator(".step").count() == 5)
    pg.set_input_files("input[type=file]", files=[{"name": "junk.json", "mimeType": "application/json", "buffer": b"nope"}]); pg.wait_for_timeout(300)
    check("open rejects non-JSON", "Not valid JSON" in pg.get_by_role("alert").inner_text())
    pg.get_by_role("button", name="Reset").click(); pg.wait_for_timeout(300)

    phone = b.new_context(viewport={"width": 390, "height": 700}, has_touch=True, is_mobile=True, device_scale_factor=2).new_page()
    phone.on("pageerror", lambda e: errors.append(str(e)))
    phone.goto(URL); phone.wait_for_timeout(900)
    phone.screenshot(path="/tmp/phone.png")
    check("phone: no sideways page scroll", phone.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
    phone.locator('.react-flow__node[data-id="check"]').tap(); phone.wait_for_timeout(500)
    check("phone: tap opens editor", phone.locator(".editor").is_visible())
    phone.screenshot(path="/tmp/phone-edit.png")
    phone.emulate_media(color_scheme="dark"); phone.get_by_role("button", name="Close").tap(); phone.wait_for_timeout(300)
    phone.screenshot(path="/tmp/phone-dark.png")
    print("console:", errors[:8])
    b.close()
