"""Run with Python, playwright and Chromium. No GitHub credentials or writes."""

import base64
import html
import json
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGINAL = '<main id="original"><h1>Sample</h1><button data-app="test">Native button</button></main>'
HTML = "<!doctype html><html><head><title>Test</title></head><body>" + ORIGINAL + "</body></html>"
OLD_THEME = quote(json.dumps({"font": "Arial, sans-serif", "colors": ["#202433", "#ffffff"]}))
OLD_SETTINGS = html.escape(
    json.dumps({
        "label": "Earlier list", "body": "Contents", "size": "17",
        "font": "Georgia, serif", "color": "#234567",
    })
)
OLD = (
    '<details data-editpage-id="side" data-editpage-type="sidebar" data-editpage-options="{}">'
    '<summary>Sidebar</summary><div><button style="position: absolute; left: 100px; top: 90px;" '
    'data-editpage-id="old" data-editpage-type="button" data-editpage-options="{}">Button</button>'
    f'<details data-editpage-id="old-list" data-editpage-type="toggle" data-editpage-options="{OLD_SETTINGS}">'
    '<summary style="font-weight: 600;">Earlier list</summary><div>Contents</div></details></div></details>'
)
files = {
    "index.html": HTML,
    "docs/contact.htm": HTML.replace("</body>", OLD + "</body>").replace(
        "</head>", f'<style data-editpage-theme="{OLD_THEME}">body{{background:#fff}}</style></head>'
    ),
    "base.css": "body {}",
}
writes = []
errors = []


class Local(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass


def github(route):
    req = route.request
    url = req.url
    if req.method == "PUT":
        writes.append(req.post_data_json)
        route.fulfill(json={"content": {"sha": "new-sha"}, "commit": {"sha": "committed"}})
    elif "/git/trees/" in url:
        route.fulfill(
            json={"tree": [{"type": "blob", "path": k, "sha": str(i)} for i, k in enumerate(files)]}
        )
    elif "/git/blobs/" in url:
        route.fulfill(body=list(files.values())[int(url.split("/")[-1])])
    elif "raw.githubusercontent.com" in url:
        route.fulfill(body=files[url.split("/main/")[1]])
    else:
        route.fulfill(json={"default_branch": "main", "has_pages": False})


def run(page):
    page.set_default_timeout(4000)
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.context.route("https://**", lambda route: route.abort())
    page.context.route("https://api.github.com/**", github)
    page.context.route("https://raw.githubusercontent.com/**", github)
    page.goto(base)
    loc = page.locator
    frame = page.frame_locator("#frame")
    inside = frame.locator
    props = loc("#properties")

    def panel(name):
        summary = page.locator("summary").filter(has_text=name)
        if not summary.evaluate("(s)=>s.parentElement.open"):
            summary.click()

    def command(action):
        page.evaluate('window.oldDoc = document.querySelector("#frame").contentDocument; void 0')
        action()
        page.wait_for_function("""() => {
            const doc = document.querySelector('#frame').contentDocument;
            return doc && doc !== oldDoc && doc.querySelector('[data-editpage-transient]');
        }""")

    def pull():
        panel("Repository")
        loc("#repo").fill("sample/project")
        command(loc("#connect button").first.click)

    def go(path):
        panel("Pages")
        command(loc(f'#pages [data-path="{path}"]').click)

    def field(name):
        return props.locator('[name="' + name + '"]')

    def apply():
        command(props.locator("[type=submit]").click)

    def add(kind, text=None, region=None, link=None):
        panel("Add")
        loc("#elements").get_by_text(kind, exact=True).click()
        if text:
            field("label").fill(text)
        if region:
            field("target").select_option(label=region)
        if link:
            if kind == "Text box":
                field("buttonMode").check()
            field("link").select_option(label=link)
        apply()

    def rect(css):
        return inside(css).evaluate("el => el.getBoundingClientRect().toJSON()")

    def shot(name):
        if os.getenv("EDITPAGE_SHOTS"):
            page.screenshot(path="/tmp/" + name + ".png")

    def delete():
        command(lambda: page.keyboard.press("Delete"))

    pull()
    assert loc("#pages button").count() == 2
    panel("Preview Settings")
    loc("#select").check()
    inside("#original h1").hover()
    assert loc("#hov").is_hidden()
    inside("#original button").click()
    page.keyboard.press("Delete")
    assert loc("#pick").is_hidden() and inside("#original button").count() == 1
    assert loc("#export").is_disabled()
    panel("Pages")
    loc("#new-page").click()
    path = loc("#create-page [name=path]")
    for name in ["index", "../test", "bad?#"]:
        path.fill(name)
        loc("#create-page button").first.click()
        assert loc("#page-error").inner_text()
    path.fill("docs/About us")
    command(loc("#create-page button").first.click)
    assert loc("#pages [aria-current]").get_attribute("data-path") == "docs/About-us.html"
    add("Text box", "Back home", link="index.html")
    assert inside("a").get_attribute("href") == "../index.html"
    go("index.html")
    add("Header", "Design lab")
    header = "[data-editpage-region=header]"
    left = "[data-editpage-region=left]"
    right = "[data-editpage-region=right]"
    main = "[data-editpage-main]"
    assert rect(header)["top"] == 0
    h = rect(header)["height"]
    add("Custom window", region="Header")
    assert rect(header)["height"] > h
    delete()
    assert rect(header)["height"] == h
    add("Sidebar", "Menu")
    w = rect(left)["width"]
    add("Button", "Visit the project", region="Left sidebar", link="docs/About-us.html")
    assert rect(left)["width"] > w
    assert rect(left)["top"] == rect(header)["bottom"]
    assert rect(left + " a")["right"] <= rect(left)["right"] - 24
    assert rect(left)["right"] == rect(main)["left"]
    panel("Add")

    def drop(kind, region, x, y):
        start = loc("#elements").get_by_text(kind, exact=True)
        data = page.evaluate_handle("new DataTransfer()")
        start.dispatch_event("dragstart", {"dataTransfer": data})
        target = inside(region).bounding_box()
        command(
            lambda: loc("#drop-layer").dispatch_event(
                "drop", {"dataTransfer": data, "clientX": target["x"] + x, "clientY": target["y"] + y}
            )
        )
        data.dispose()

    drop("Toolbar", header, 180, 15)
    assert inside(header + " nav").count() == 1
    drop("Button", left, 5, 220)
    assert inside(left + " button").count() == 1
    delete()
    inside(left + " a").click()
    field("label").focus()
    page.keyboard.press("Home")
    page.keyboard.press("Delete")
    assert inside(left + " a").count() == 1
    inside(left + " strong").click()
    field("side").select_option("right")
    apply()
    assert inside(right + " a").count() == 1 and rect(right)["left"] == rect(main)["right"]
    add("Sidebar", "More")
    add("Button", "Hello", "Main page")
    add("Button", "Second", "Main page")
    panel("Page Style")
    loc("#theme [name=margin]").fill("18")
    loc("#theme [name=gap]").fill("15")
    command(loc("#theme [type=submit]").click)
    one = main + " [data-editpage-type=button]:first-child"
    two = main + " [data-editpage-type=button]:last-child"
    assert rect(one)["left"] - rect(main)["left"] == 18
    assert rect(two)["left"] - rect(one)["right"] == 15
    assert rect(one)["top"] - rect(header)["bottom"] == 18
    assert rect(right + " a")["left"] - rect(right)["left"] == 19
    inside(two).click()
    shot("editor")
    inside("#original").click()
    assert loc("#pick").is_hidden() and props.inner_text() == ""

    def move(css, target, offset):
        src = inside(css).bounding_box()
        dest = rect(target)
        page.mouse.move(src["x"] + 8, src["y"] + 8)
        page.mouse.down()
        # Dispatch inside the script-sandboxed preview so the test needs no
        # injected drag listeners in that frame.
        inside(css).dispatch_event(
            "pointermove",
            {
                "clientX": dest["left"] + offset[0],
                "clientY": dest["top"] + offset[1],
                "buttons": 1,
                "pointerId": 1,
                "isPrimary": True,
                "pointerType": "mouse",
            },
        )
        command(page.mouse.up)

    move(two, left, (10, 150))
    assert inside(left + " button").inner_text() == "Second"
    move(left + " button", main, (190, 280))
    assert inside(left + " button").count() == 0
    assert inside(main + " button[data-editpage-id]").count() == 2
    assert rect(main + " [data-editpage-row]:last-child button")["top"] > rect(main)["top"] + 200
    panel("Preview Settings")
    loc('[data-w="390px"]').click()
    shot("mobile")
    assert rect(header + " nav")["right"] <= 390 - 18
    assert rect(right)["right"] <= 390 and rect(right)["left"] == rect(main)["right"]
    assert rect(left)["right"] == rect(main)["left"]
    assert rect(right + " a")["right"] <= rect(right)["right"] - 18
    loc('[data-w="100%"]').click()
    loc("#select").uncheck()
    command(inside(right + " a").click)
    assert loc("#pages [aria-current]").get_attribute("data-path") == "docs/About-us.html"
    command(inside("a").click)
    assert inside("#original").count() == 1
    page.reload()
    pull()
    assert loc("#pages button").count() == 3
    go("docs/About-us.html")
    panel("Repository")
    loc("#token").fill("fake")
    loc("#push").click()
    page.wait_for_function('document.querySelector("#status").innerText.includes("Pushed")')
    assert "sha" not in writes[-1]
    assert 'href="../index.html"' in base64.b64decode(writes[-1]["content"]).decode()
    go("index.html")
    inside(right + " strong").click()
    delete()
    assert inside(right).count() == 0 and inside(main + " a").count() == 1
    inside(main + " a").click()
    delete()
    assert inside(main + " a").count() == 0
    panel("Repository")
    loc("#push").click()
    page.wait_for_function('document.querySelector("#status").innerText.includes("Pushed")')
    saved = base64.b64decode(writes[-1]["content"]).decode()
    assert ORIGINAL in saved and "data-editpage-transient" not in saved and writes[-1]["sha"] == "0"
    go("docs/contact.htm")
    inside("details[data-editpage-id=side] > summary").click()
    field("label").fill("Earlier draft")
    apply()
    assert inside(left + " button").inner_text() == "Button"
    assert inside(left + " button").evaluate("el=>getComputedStyle(el).position") == "static"
    earlier = inside("[data-editpage-id=old-list] summary")
    earlier.click()
    for name, value in (("size", "17 px"), ("font", "Georgia"), ("color", "#234567")):
        assert value in field(name).locator("option:checked").inner_text()
    field("body").fill("Revised description")
    apply()
    assert inside("[data-editpage-id=old-list] > div").inner_text() == "Revised description"
    assert earlier.evaluate("el=>getComputedStyle(el).fontWeight") == "400"
    assert earlier.evaluate("el=>getComputedStyle(el).fontSize") == "17px"
    assert "17 px" in field("size").locator("option:checked").inner_text()
    assert inside("style[data-editpage-theme]").text_content() == "body{background:#fff}"
    inside(left + " button").click()
    field("target").select_option(label="Main page")
    apply()
    assert inside(main + " [data-editpage-id=old]").count() == 1
    add("Header", "Top")
    add("Custom window", region="Main page")
    field("width").fill("1800")
    field("height").fill("1400")
    apply()
    window = main + " [data-editpage-type=window]"
    assert rect(window)["right"] <= rect(main)["right"] - 24
    inside(main).evaluate("el=>el.scrollTop=400")
    assert rect(header)["top"] == 0
    inside(left + " strong").click()
    field("label").fill("A longer sidebar title")
    apply()
    assert rect(window)["left"] >= rect(left)["right"] + 24
    assert rect(window)["right"] <= rect(main)["right"] - 24
    inside(header + " strong").click()
    delete()
    assert inside(header).count() == 0

    # Match the sidebar and toggle editing workflow, including a nested control.
    panel("Pages")
    loc("#new-page").click()
    path.fill("design")
    command(loc("#create-page button").first.click)
    add("Sidebar", "Navigation")
    add("Button", "Experience")
    button = left + " > [data-editpage-type=button]"
    toggle = left + " > [data-editpage-type=toggle]"

    def css(selector, key):
        return inside(selector).evaluate("(el,key)=>getComputedStyle(el)[key]", key)

    add("Toggle list", "Projects", "Left sidebar")
    assert css(button, "fontWeight") == css(toggle + " summary", "fontWeight") == "400"
    assert rect(button)["height"] == rect(toggle)["height"]
    field("body").fill("A & B")
    apply()
    assert inside(toggle + " > div").inner_text() == "A & B"
    add("Clickable text", "Contact", region="Toggle list", link="docs/contact.htm")
    assert inside(toggle + " a").get_attribute("href") == "docs/contact.htm"
    inside(toggle + " summary").click()
    field("body").fill("Updated")
    field("outline").select_option("hide")
    apply()
    assert "Updated" in inside(toggle).inner_text()
    assert inside(toggle + " a").inner_text() == "Contact"
    assert css(toggle, "borderTopWidth") == "0px" and css(button, "borderTopWidth") == "1px"
    field("label").fill("Toggle list")
    apply()
    assert inside(toggle + " a").count() == 1
    inside(button).click()
    field("outline").select_option("show")
    apply()
    add("Text box", "Home", "Main page")
    field("link").select_option(label="index.html")
    assert field("buttonMode").is_checked()
    apply()
    assert inside(main + " a").get_attribute("href") == "index.html"
    field("buttonMode").uncheck()
    apply()
    assert inside(main + " p").inner_text() == "Home"
    add("Button", "About Me", "Left sidebar")
    about = left + " > [data-editpage-type=button]:last-child"
    button = left + " > [data-editpage-type=button]:first-of-type"
    assert field("size").evaluate("el=>el.tagName") == "SELECT"
    panel("Page Style")
    loc("#theme [name=outlines]").uncheck()
    loc("#add-font").click()
    loc("#fonts .preset").last.locator("input").fill("Display")
    loc("#fonts .preset").last.locator("select").select_option(label="Georgia")
    loc("#add-size").click()
    loc("#sizes .preset").last.locator("input[type=text]").fill("Menu")
    loc("#sizes .preset").last.locator("input[type=number]").fill("19")
    loc("#add-colour").click()
    loc("#swatches .preset").last.locator("input[type=text]").fill("Ocean")
    loc("#swatches .preset").last.locator("input[type=color]").fill("#114477")
    command(loc("#theme [type=submit]").click)
    assert css(about, "borderTopWidth") == "0px"
    assert css(button, "borderTopWidth") == "1px"
    for selector in [about, main + " p", toggle + " summary"]:
        inside(selector).click()
        for name in ("font", "size", "color"):
            select = field(name)
            assert select.evaluate("el=>el.tagName") == "SELECT"
            select.select_option(index=select.locator("option").count() - 1)
        apply()
        assert css(selector, "fontFamily").startswith("Georgia")
        assert css(selector, "fontSize") == "19px"
        assert css(selector, "color") == "rgb(17, 68, 119)"
    shot("presets")
    loc("#sizes .preset").last.locator("input[type=number]").fill("22")
    loc("#swatches .preset").last.locator("input[type=color]").fill("#437256")
    loc("#fonts .preset").last.locator("select").select_option(label="Arial")
    loc("#sizes .preset").nth(1).locator("button").click()
    command(loc("#theme [type=submit]").click)
    go("index.html")
    go("design.html")
    for selector in [about, main + " p", toggle + " summary"]:
        assert css(selector, "fontFamily").startswith("Arial")
        assert css(selector, "fontSize") == "22px"
        assert css(selector, "color") == "rgb(67, 114, 86)"
    assert css(button, "fontSize") != "22px"
    assert css(toggle, "borderTopWidth") == "0px"
    panel("Preview Settings")
    loc("#select").uncheck()
    inside(toggle + " summary").click()
    assert inside(toggle + " a").is_visible()
    page.wait_for_function('''() => document.querySelector("#frame").contentDocument
        .getAnimations().every(animation=>animation.playState!=="running")''')
    command(inside(toggle + " a").click)
    assert loc("#pages [aria-current]").get_attribute("data-path") == "docs/contact.htm"
    assert not errors, errors
    print(
        "PASS: selection, pages, draft restoration, links, layout, margins, moving, deletion, push payloads, "
        "presets, outlines and toggle lists"
    )


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Local) as server, sync_playwright() as p:
        base = f"http://127.0.0.1:{server.server_port}/"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page(viewport={"width": 1440, "height": 920})
        try:
            run(page)
        except Exception:
            print("status:", page.locator("#status").text_content(), "errors:", errors)
            if os.getenv("EDITPAGE_SHOTS"):
                page.screenshot(path="/tmp/failure.png")
            raise
        finally:
            browser.close()
            server.shutdown()
