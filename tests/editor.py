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

    def type_text(value):
        editor = inside("[data-ep-editor]")
        editor.wait_for()
        page.keyboard.press("Control+a")
        page.keyboard.insert_text(value)
        page.keyboard.press("Escape")

    def ids():
        return set(inside("[data-editpage-id]").evaluate_all("els=>els.map(el=>el.dataset.editpageId)"))

    def edit_new(previous):
        assert not inside("[data-ep-editor]").count()
        new_id, = ids() - previous
        page.wait_for_function("""() => document.querySelector("#frame").contentDocument
            .getAnimations().every(animation=>animation.playState!=="running")""")
        inside(f'[data-editpage-id="{new_id}"] [data-editpage-text]').first.dblclick()

    def add(kind, text=None, region=None, link=None):
        previous = ids()
        panel("Add")
        command(loc("#elements").get_by_text(kind, exact=True).click)
        if text:
            edit_new(previous)
            type_text(text)
        if region and field("target").locator("option:checked").inner_text() != region:
            command(lambda: field("target").select_option(label=region))
        if link:
            field("link").select_option(label=link)

    def css(selector, key):
        return inside(selector).evaluate("(el,key)=>getComputedStyle(el)[key]", key)

    def preset(kind, name, value):
        panel("Page Style")
        loc("#add-" + kind).click()
        section = {"font": "#fonts", "size": "#sizes", "colour": "#swatches", "radius": "#radii"}[kind]
        row = loc(section + " .preset").last
        row.locator("input[type=text]").fill(name)
        if kind == "font":
            row.locator("select").select_option(label=value)
        else:
            row.locator("input").last.fill(str(value))
        return row

    def swatch(name, label):
        field(name).click()
        props.locator(".palette-menu:popover-open").get_by_role("button", name=label, exact=True).click()

    def rect(css):
        return inside(css).evaluate("el => el.getBoundingClientRect().toJSON()")

    def shot(name):
        if os.getenv("EDITPAGE_SHOTS"):
            page.screenshot(path="/tmp/" + name + ".png")

    def delete():
        page.keyboard.press("Escape")
        command(lambda: page.keyboard.press("Delete"))

    pull()
    assert loc("#pages button").count() == 2
    for group in ("fonts", "sizes", "radii", "swatches"):
        rows = loc("#" + group + " .preset")
        assert rows.count() == 1 and rows.locator("input[type=text]").input_value() == "Default"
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

    def drop(kind, region, x, y, free=False):
        previous = ids()
        start = loc("#elements").get_by_text(kind, exact=True)
        data = page.evaluate_handle("new DataTransfer()")
        start.dispatch_event("dragstart", {"dataTransfer": data})
        target = inside(region).bounding_box()
        event = {"dataTransfer": data, "clientX": target["x"] + x, "clientY": target["y"] + y, "shiftKey": free}
        loc("#drop-layer").dispatch_event("dragover", event)
        assert loc("#guides .ghost").is_visible()
        marks = loc("#guides .measure").count()
        if free:
            assert loc("#guides .rule").count() == 0
        command(lambda: loc("#drop-layer").dispatch_event("drop", event))
        data.dispose()
        if kind == "Button":
            edit_new(previous)
        return marks

    drop("Toolbar", header, 180, 15)
    assert inside(header + " nav").count() == 1
    drop("Button", left, 5, 220)
    assert inside(left + " a").count() == 2
    delete()
    inside(left + " a").dblclick()
    inside("[data-ep-editor]").wait_for()
    page.keyboard.press("Home")
    page.keyboard.press("Delete")
    assert inside(left + " a").count() == 1
    inside(left + " strong").click()
    command(lambda: field("side").select_option("right"))
    assert inside(right + " a").count() == 1 and rect(right)["left"] == rect(main)["right"]
    add("Sidebar", "More")
    add("Button", "Hello", "Main page", "No link")
    add("Button", "Second", "Main page")
    panel("Page Style")
    loc("#theme [name=margin]").fill("18")
    loc("#theme [name=gap]").fill("15")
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

    def move(css, target, offset, reload=True):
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
        if reload:
            command(page.mouse.up)
        else:
            page.mouse.up()

    move(two, left, (10, 150))
    assert inside(left + " button").inner_text() == "Second"
    move(left + " button", main, (190, 280))
    assert inside(left + " button").count() == 0
    assert inside(main + " button[data-editpage-id]").count() == 2
    assert rect(main + " [data-editpage-row]:last-child button")["top"] > rect(main)["top"] + 200
    panel("Preview Settings")
    loc('[data-w="390px"]').click()
    assert loc("#responsive").is_checked()
    assert loc(".seg button").all_inner_texts()==["Desktop","Mobile"]
    assert inside(left).is_hidden() and inside(right).is_hidden()
    assert rect(main)["width"] == 390
    assert rect(header + " nav")["right"] <= 390 - 15
    shot("mobile")
    menu = inside("[data-ep-menu] summary")
    menu.click()
    assert inside(left).is_visible() and inside(right).is_visible()
    assert rect(right + " a")["right"] <= 390 - 15
    assert rect(right + " a")["height"] >= 44
    shot("mobile-menu")
    menu.click()
    loc("#responsive").uncheck()
    assert rect(right)["right"] <= 390 and rect(right)["left"] == rect(main)["right"]
    assert rect(left)["right"] == rect(main)["left"]
    assert rect(right + " a")["right"] <= rect(right)["right"] - 18
    loc("#responsive").check()
    assert menu.is_visible()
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
    page.wait_for_function('document.querySelector("#status").dataset.state==="live"')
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
    page.wait_for_function('document.querySelector("#status").dataset.state==="live"')
    saved = base64.b64decode(writes[-1]["content"]).decode()
    assert ORIGINAL in saved and "data-editpage-transient" not in saved and writes[-1]["sha"] == "0"
    pushed = len(writes)
    command(loc("#undo").click)
    assert loc("#push").is_enabled() and inside(main + " a").count() == 1
    command(loc("#redo").click)
    assert loc("#push").is_disabled() and len(writes) == pushed
    go("docs/contact.htm")
    inside("details[data-editpage-id=side] > summary").dblclick()
    type_text("Earlier draft")
    command(field("bold").click)
    assert inside(left + " button").inner_text() == "Button"
    assert inside(left + " button").evaluate("el=>getComputedStyle(el).position") == "static"
    earlier = inside("[data-editpage-id=old-list] summary")
    earlier.click()
    assert field("size").locator("option:checked").inner_text() == "17 px"
    assert field("font").locator("option:checked").inner_text() == "Georgia"
    assert field("color").evaluate("el=>el.style.backgroundColor") == "rgb(35, 69, 103)"
    props.get_by_role("button", name="Edit description").click()
    type_text("Revised description")
    swatch("stroke", "Page default")
    assert inside("[data-editpage-id=old-list] > div").inner_text() == "Revised description"
    assert earlier.evaluate("el=>getComputedStyle(el).fontWeight") == "400"
    assert earlier.evaluate("el=>getComputedStyle(el).fontSize") == "17px"
    assert field("size").locator("option:checked").inner_text() == "17 px"
    assert inside("style[data-editpage-theme]").text_content() == "body{background:#fff}"
    inside(left + " button").click()
    command(lambda: field("target").select_option(label="Main page"))
    assert inside(main + " [data-editpage-id=old]").count() == 1
    add("Header", "Top")
    add("Custom window", region="Main page")
    field("width").fill("1800")
    field("height").fill("1400")
    window = main + " [data-editpage-type=window]"
    assert rect(window)["right"] <= rect(main)["right"] - 24
    inside(main).evaluate("el=>el.scrollTop=400")
    assert rect(header)["top"] == 0
    inside(left + " strong").dblclick()
    type_text("A longer sidebar title")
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

    add("Toggle list", "Projects", "Left sidebar")
    assert css(button, "fontWeight") == css(toggle + " summary", "fontWeight") == "400"
    assert rect(button)["height"] == rect(toggle)["height"]
    assert loc("#status-text").inner_text() == "Editing"
    assert props.locator('input[name=label], button[type=submit], strong').count() == 0
    assert loc(".topbar #status").count() == 0
    assert field("font").locator("option").all_text_contents()[0] == "Default"
    assert field("size").locator("option").all_text_contents()[0] == "Default"
    assert field("radius").locator("option").all_text_contents() == ["Default"]
    def named_row(section, name):
        rows = loc("#"+section+" .preset")
        return next(row for row in rows.all() if row.locator("input[type=text]").input_value()==name)
    preset("colour", "Accent", "#345ba8")
    preset("font", "Display", "Georgia")
    preset("size", "Title", 24)
    assert field("font").locator("option").last.inner_text() == "Display"
    assert field("size").locator("option").last.inner_text() == "Title"

    def finish_motion():
        page.wait_for_function('''() => document.querySelector("#frame").contentDocument
            .getAnimations().every(animation=>animation.playState!=="running")''')

    # Plain text, including a literal line break and HTML characters, survives
    # subsequent toolbar changes and a full round-trip through storage.
    inside(toggle + " summary").click(modifiers=["Control"])
    finish_motion()
    desc = toggle + " [data-editpage-description]"
    inside(desc).dblclick()
    page.keyboard.press("Control+a")
    page.keyboard.type("A & B")
    page.keyboard.press("Shift+Enter")
    page.keyboard.insert_text("C < D")
    page.keyboard.press("Control+b")
    assert field("bold").get_attribute("aria-pressed") == "true"
    assert css(desc, "fontWeight") == "700"
    assert css(button, "fontWeight") == "400"
    page.keyboard.press("Enter")
    assert inside(desc).text_content() == "A & B\nC < D", inside(desc).text_content()
    field("bold").click()
    add("Clickable text", "Contact", region="Toggle list", link="docs/contact.htm")
    assert inside(toggle + " a").get_attribute("href") == "docs/contact.htm"
    finish_motion()
    inside(toggle + " summary").dblclick()
    type_text("Toggle list")
    swatch("stroke", "No outline")
    assert css(toggle, "borderTopWidth") == "0px"
    assert inside(desc).text_content() == "A & B\nC < D"
    assert inside(toggle + " a").inner_text() == "Contact"
    inside(button).click()
    swatch("stroke", "Accent")
    assert css(button, "borderTopColor") == "rgb(52, 91, 168)"
    add("Text box", "Home", "Main page")
    field("link").select_option(label="index.html")
    assert inside(main + " a").get_attribute("href") == "index.html"
    field("link").select_option(label="No link")
    assert inside(main + " p").inner_text() == "Home"
    swatch("bg", "Accent")
    assert css(main + " p", "backgroundColor") == "rgb(52, 91, 168)"
    swatch("bg", "Transparent")
    assert css(main + " p", "backgroundColor") == "rgba(0, 0, 0, 0)"

    # Horizontal toolbar, popover and transparent/colour options.
    add("Button", "About Me", "Left sidebar")
    inside(left + " > [data-editpage-type=button]:last-child [data-editpage-text]").dblclick()
    page.keyboard.press("Control+a")
    page.keyboard.type("About")
    page.keyboard.press("Control+b")
    page.keyboard.type(" Me")
    page.keyboard.press("Control+b")
    page.keyboard.press("Escape")
    about = left + " > [data-editpage-type=button]:last-child"
    button = left + " > [data-editpage-type=button]:first-of-type"
    assert inside(about).inner_text() == "About Me"
    page.set_viewport_size({"width": 860, "height": 720})
    top = loc("#frame").bounding_box()["y"]
    assert top == 62
    preset("font", "Navigation", "Verdana")
    preset("size", "Medium", 21)
    preset("colour", "Ink", "#114477")
    field("font").select_option(label="Navigation")
    field("size").select_option(label="Medium")
    assert props.evaluate("el => el.scrollWidth > el.clientWidth && el.scrollHeight <= el.clientHeight")
    props.evaluate("el=>el.scrollLeft=0")
    props.dispatch_event("wheel", {"deltaY": 78})
    assert props.evaluate("el=>el.scrollLeft") > 0
    field("color").click()
    menu = props.locator(".palette-menu:popover-open")
    assert menu.bounding_box()["y"] >= top - 4
    assert loc("#frame").bounding_box()["y"] == top
    shot("palette")
    menu.get_by_role("button", name="Ink").click()
    page.keyboard.press("Escape")
    assert css(about, "fontSize") == "21px" and css(about, "fontFamily").startswith("Verdana")
    assert css(about, "color") == "rgb(17, 68, 119)"
    page.set_viewport_size({"width": 1440, "height": 920})
    panel("Page Style")
    loc("#theme [name=outlines]").uncheck()
    assert css(about, "borderTopWidth") == "1px"  # inherited explicit outline
    assert css(button, "borderTopWidth") == "1px"
    for selector in [button, main + " p", toggle + " summary"]:
        inside(selector).click()
        field("font").select_option(label="Display")
        field("size").select_option(label="Title")
        swatch("color", "Accent")
        field("bold").click()
        assert css(selector, "fontFamily").startswith("Georgia")
        assert css(selector, "fontSize") == "24px"
        assert css(selector, "fontWeight") == "700"
    named_row("sizes", "Title").locator("input[type=number]").fill("22")
    named_row("swatches", "Accent").locator("input[type=color]").fill("#437256")
    named_row("fonts", "Display").locator("select").select_option(label="Arial")
    shot("presets")
    go("index.html")
    go("design.html")
    for selector in [button, main + " p", toggle + " summary"]:
        assert css(selector + " [data-editpage-text]", "fontFamily").startswith("Arial")
        assert css(selector, "fontSize") == "22px"
        assert css(selector, "color") == "rgb(67, 114, 86)"
        assert css(selector, "fontWeight") == "700"
    assert css(about, "fontSize") == "21px" and css(about, "color") == "rgb(17, 68, 119)"
    assert css(button, "borderTopColor") == "rgb(67, 114, 86)"
    assert css(toggle, "borderTopWidth") == "0px"
    assert inside(desc).text_content() == "A & B\nC < D"
    assert loc("#status-text").inner_text() == "Preview"
    loc("#home").click()
    assert loc("#status-text").is_hidden()
    loc("#status").hover()
    assert loc("#status-text").is_visible()
    assert loc("#pages [aria-current]").evaluate("el=>getComputedStyle(el,'::before').backgroundColor") == "rgb(0, 0, 0)"
    inside(toggle + " summary").click(modifiers=["Control"])
    finish_motion()
    assert inside(toggle + " a").is_visible() and css(toggle + " a", "fontWeight") == "400"
    command(lambda: inside(toggle + " a").click(modifiers=["Control"]))
    assert loc("#pages [aria-current]").get_attribute("data-path") == "docs/contact.htm"
    assert loc("#select").is_checked()

    go("design.html")
    add("Header", "My site")
    field("bold").click()
    assert css(header + " [data-editpage-text]", "fontWeight") == "400"
    add("Toolbar", "Start", "Header", "index.html")
    nav = header + " nav"
    assert inside(nav + " a").inner_text() == "Start"
    inside(nav + " button").dblclick()
    type_text("About us")
    field("link").select_option(label="docs/About-us.html")
    field("bold").click()
    assert inside(nav + " a").all_inner_texts() == ["Start", "About us"]
    assert css(nav + " a:first-child [data-editpage-text]", "fontWeight") == "700"
    props.get_by_role("button", name="Add item").click()
    inside(nav + " button").dblclick()
    type_text("More")
    assert inside(nav + " button").inner_text() == "More"
    props.get_by_role("button", name="Remove item").click()
    assert inside(nav + " button").count() == 0
    inside(left + " strong").click()
    field("bold").click()
    assert css(left + " strong [data-editpage-text]", "fontWeight") == "400"
    assert css(button, "fontWeight") == "700"
    props.get_by_role("button", name="Edit description").click()
    type_text("Sidebar contents")
    panel("Page Style")
    loc("#add-font").click()
    loc("#fonts .preset").last.locator("input").fill("Sidebar")
    loc("#fonts .preset").last.locator("select").select_option(label="Georgia")
    field("font").select_option(label="Sidebar")
    assert css(left + " strong", "fontFamily").startswith("Georgia")
    loc("#fonts .preset").last.locator("select").select_option(label="Verdana")
    assert css(left + " strong", "fontFamily").startswith("Verdana")
    assert inside(left + " > div").inner_text() == "Sidebar contents"
    panel("Preview Settings")
    loc("#select").uncheck()
    inside(toggle + " summary").click()
    assert inside(toggle + " a").is_visible()
    finish_motion()
    command(inside(toggle + " a").click)
    assert loc("#pages [aria-current]").get_attribute("data-path") == "docs/contact.htm"
    go("design.html")
    panel("Repository")
    loc("#push").click()
    page.wait_for_function('document.querySelector("#status").dataset.state==="live"')
    result = base64.b64decode(writes[-1]["content"]).decode()
    assert "contenteditable" not in result and "data-ep-editor" not in result
    assert "A &amp; B\nC &lt; D" in result
    exported = page.context.new_page()
    exported.set_content(result)
    assert exported.locator("[data-ep-editor], [contenteditable]").count() == 0
    assert exported.locator(desc).text_content() == "A & B\nC < D"
    assert exported.locator(button).evaluate("el=>getComputedStyle(el).fontWeight") == "700"
    assert exported.locator(toggle + " a").get_attribute("href") == "docs/contact.htm"
    exported.locator(toggle + " summary").click()
    assert exported.locator(toggle + " a").is_visible()
    exported.close()
    # The pointer guide and the exported layout must agree in both axes.
    panel("Pages")
    loc("#new-page").click()
    path.fill("Alignment")
    command(loc("#create-page button").first.click)
    assert loc(".topbar").evaluate("""e => getComputedStyle(e).backgroundColor ===
        getComputedStyle(document.querySelector('#left')).backgroundColor""")
    assert not props.inner_text() and loc("#mode").inner_text() == "Preview"
    panel("Page Style")
    loc("#theme [name=margin]").fill("24")
    loc("#theme [name=gap]").fill("12")

    def resize(edge, dx, dy, cancel=False):
        handle = loc('#pick [data-edge="' + edge + '"]')
        pos = handle.bounding_box()
        x, y = pos["x"] + pos["width"] / 2, pos["y"] + pos["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx, y+dy)
        assert loc("#guides .size-label").is_visible()
        bounds = loc("#guides .ghost").bounding_box()
        if cancel:
            page.keyboard.press("Escape")
        page.mouse.up()
        assert loc("#guides").is_hidden()
        return bounds

    def item(title):
        return '[data-editpage-type=button]:has-text("' + title + '")'

    add("Sidebar", "A wide navigation sidebar")
    drop("Button", left, 64, 200)
    type_text("First")
    drop("Button", left, 67, 300)
    type_text("Second")
    assert drop("Button", left, 67, 403) >= 2
    type_text("Third")
    for title, top in [("First", 200), ("Second", 300), ("Third", 400)]:
        assert rect(item(title))["top"] == top and rect(item(title))["left"] == 64
    third = rect(item("Third"))
    resize("e", rect(item("Second"))["width"] - third["width"] + 3, 0)
    assert abs(rect(item("Third"))["right"] - rect(item("Second"))["right"]) < 0.1
    resize("e", 30, 0, cancel=True)
    assert abs(rect(item("Third"))["right"] - rect(item("Second"))["right"]) < 0.1
    drop("Button", left, 67, 94, free=True)
    type_text("Top")
    assert rect(item("Top"))["left"] == 67 and rect(item("Top"))["top"] == 94
    assert rect(item("First"))["top"] == 200
    drop("Button", main, 100, 203)
    type_text("Alpha")
    drop("Button", main, 500, 200)
    type_text("Beta")
    assert rect(item("Beta"))["top"] == rect(item("Alpha"))["top"] == 200
    resize("se", 50, 50)
    before = rect(item("Beta"))
    resize("nw", -15, -30)
    after = rect(item("Beta"))
    assert after["width"] == before["width"] + 15 and after["height"] == before["height"] + 30
    assert after["bottom"] == before["bottom"] and after["right"] == before["right"]
    drop("Custom window", main, 110, 400)
    win = main + " [data-editpage-type=window]"
    resize("se", 100, 50)
    assert rect(win)["width"] == 340 and rect(win)["height"] == 194
    command(loc("#undo").click)
    assert rect(win)["width"] == 240 and rect(win)["height"] == 144
    command(loc("#redo").click)
    assert rect(win)["width"] == 340 and rect(win)["height"] == 194
    drop("Toolbar", main, 483, 400)
    nav = main + " nav"
    assert rect(nav)["left"] == rect(item("Beta"))["left"]
    guide = resize("se", 30, 50)
    assert rect(nav)["height"] == guide["height"] and rect(nav)["width"] == guide["width"]
    shot("layout")
    # Reposition an existing element in the same sidebar without refreshing it.
    move(item("First"), left, (72, 538), reload=False)
    assert rect(item("First"))["top"] == 530
    assert rect(item("Second"))["top"] == 300
    go("design.html")
    go("Alignment.html")
    assert rect(item("First"))["top"] == 530
    assert rect(win)["width"] == 340
    assert rect(nav)["height"] == guide["height"]
    panel("Repository")
    with page.expect_download() as download:
        loc("#export").click()
    saved = Path(download.value.path()).read_text()
    assert 'id="guides"' not in saved and "data-edge=" not in saved
    exported = page.context.new_page()
    exported.set_viewport_size({"width": 1085, "height": 858})
    exported.set_content(saved)
    assert exported.locator(item("First")).bounding_box()["y"] == 530
    assert exported.locator(win).bounding_box()["width"] == 340
    exported.close()

    # Single clicks on the rim must leave text editing, even if a caret
    # is already inside. In the middle Delete still edits individual letters.
    panel("Pages")
    loc("#new-page").click()
    loc('#create-page [name=path]').fill("Groups")
    command(loc("#create-page button").first.click)
    add("Text box", "Editable label")
    text_box = '[data-editpage-type=text]'
    inside(text_box).click()
    assert not inside("[data-ep-editor]").count() and loc("#pick").is_visible()
    inside(text_box).dblclick()
    page.keyboard.press("Home")
    page.keyboard.press("Delete")
    assert inside(text_box).inner_text() == "ditable label"
    inside(text_box).click(position={"x": 2, "y": 10})
    assert inside("[data-ep-editor]").count() == 0 and loc("#pick").is_visible()
    command(lambda: page.keyboard.press("Delete"))
    assert inside(text_box).count() == 0

    add("Clickable text", "Outside edge", link="index.html")
    bounds = inside(text_box).bounding_box()
    page.mouse.click(bounds["x"]-2, bounds["y"]+10)
    assert loc("#pick").is_visible() and not inside("[data-ep-editor]").count()
    command(lambda: page.keyboard.press("Delete"))
    assert not inside(text_box).count()

    add("Text box", "First label")
    add("Button", "Move me")
    add("Button", "Leave me")
    first = text_box
    second = '[data-editpage-type=button]:has-text("Move me")'
    third = '[data-editpage-type=button]:has-text("Leave me")'

    def sweep(start, end, cancel=False, moving=False, typing=False):
        canvas = loc("#frame").bounding_box()
        # Send real pointer input without installing browser drag listeners in the sandbox.
        session = page.context.new_cdp_session(page)
        def pointer(kind, point, held):
            session.send("Input.dispatchMouseEvent", {
                "type": kind, "x": canvas["x"] + point[0], "y": canvas["y"] + point[1],
                "button": "left", "buttons": int(held), "clickCount": 1,
            })
        pointer("mousePressed", start, True)
        pointer("mouseMoved", end, True)
        if typing:
            assert loc("#marquee").is_hidden() and loc("#guides").is_hidden()
        elif moving:
            assert loc("#guides .ghost").count() == 2
            shot("group-move")
        else:
            assert loc("#marquee").is_visible()
            shot("marquee")
        if cancel:
            page.keyboard.press("Escape")
        pointer("mouseReleased", end, False)
        session.detach()
        assert loc("#marquee").is_hidden() and loc("#guides").is_hidden()

    a, b, c = rect(first), rect(second), rect(third)
    start, end = (a["left"]-8, a["top"]-8), (b["right"]+4, b["bottom"]+8)
    sweep(start, end, cancel=True)
    assert loc(".selection-count").count() == 0
    sweep(end, start)
    assert loc(".selection-count").inner_text() == "2 selected"
    assert loc("#multi .member").count() == 2
    assert inside("[data-ep-editor]").count() == 0
    inside(third).click(modifiers=["Shift"])
    assert loc(".selection-count").inner_text() == "3 selected"
    inside(third).click(modifiers=["Shift"])
    assert loc(".selection-count").inner_text() == "2 selected"
    start = (a["left"]+10, a["top"]+10)
    end = (start[0]+130, start[1]+160)
    sweep(start, end, cancel=True, moving=True)
    assert rect(first) == a
    sweep(start, end, moving=True)
    assert rect(first)["top"] == a["top"]+160
    assert rect(second)["left"] - rect(first)["left"] == b["left"] - a["left"]
    assert rect(second)["top"] - rect(first)["top"] == b["top"] - a["top"]
    assert rect(third) == c
    assert loc(".selection-count").inner_text() == "2 selected"
    shot("group-selected")
    command(lambda: page.keyboard.press("Delete"))
    assert inside(first).count() == inside(second).count() == 0
    assert inside(third).inner_text() == "Leave me"
    # One step for deleting both items, one for moving both.
    command(loc("#undo").click)
    assert loc(".selection-count").inner_text() == "2 selected"
    assert rect(first)["top"] == a["top"]+160
    command(lambda: page.keyboard.press("Control+z"))
    assert rect(first) == a and rect(second) == b
    command(lambda: page.keyboard.press("Control+Shift+z"))
    assert rect(first)["top"] == a["top"]+160
    command(loc("#redo").click)
    assert inside(first).count() == inside(second).count() == 0
    add("Sidebar", "Navigation")
    add("Button", "One")
    add("Button", "Two")
    side = '[data-editpage-region=left]'
    ab = rect(side+" > button:first-of-type")
    bb = rect(side+" > button:last-of-type")
    sweep((ab["left"]-8,ab["top"]-6),(bb["right"]+8,bb["bottom"]+8))
    assert loc("#multi .member").count() == 2
    sweep((ab["left"]+8,ab["top"]+8),(ab["left"]+8,ab["top"]+190),moving=True)
    assert rect(side+" > button:first-of-type")["top"] == ab["top"]+182
    assert rect(side+" > button:last-of-type")["top"] == bb["top"]+182
    command(props.get_by_role("button", name="Delete").click)
    assert inside(side).count() == 1 and inside(side+" > button").count() == 0
    assert inside(third).count() == 1

    # Transfer a group to another region and keep the same selection after
    # navigation. A mixed selection can then move in its respective regions.
    inside(side+" strong").click()
    add("Button", "Side one")
    add("Button", "Side two")
    s1 = '[data-editpage-type=button]:has-text("Side one")'
    s2 = '[data-editpage-type=button]:has-text("Side two")'
    ab, bb = rect(s1), rect(s2)
    sweep((ab["left"]-8,ab["top"]-5),(bb["right"]+7,bb["bottom"]+6))
    assert loc("#multi .member").count() == 2
    command(lambda: sweep((ab["left"]+10,ab["top"]+10),(595,290),moving=True))
    assert inside(side+" > button").count() == 0
    assert loc("#multi .member").count() == 2
    assert rect(s2)["top"] - rect(s1)["top"] == bb["top"] - ab["top"]
    page.keyboard.press("Escape")
    assert loc("#multi .member").count() == 0
    inside(side+" strong").click()
    add("Button","Mixed")
    mixed = side+" > button"
    inside(s1).click(modifiers=["Shift"])
    assert loc("#multi .member").count() == 2
    ab, bb = rect(mixed), rect(s1)
    sweep((ab["left"]+6,ab["top"]+8),(ab["left"]+6,ab["top"]+138),moving=True)
    shift = rect(mixed)["top"] - ab["top"]
    assert abs(shift-130) <= 6
    assert rect(s1)["top"] == bb["top"] + shift
    assert inside(side+" > button").count() == 1
    go("index.html")
    go("Groups.html")
    assert rect(mixed)["top"] == ab["top"] + shift
    assert rect(s1)["top"] == bb["top"] + shift
    assert loc("#multi .member").count() == 0
    inside(mixed).click(modifiers=["Shift"])
    inside(s1).click(modifiers=["Shift"])
    assert loc(".selection-count").inner_text() == "2 selected"
    command(lambda: page.keyboard.press("Delete"))
    assert inside(s1).count() == 0 and inside(mixed).count() == 0
    assert inside(s2).count() == inside(third).count() == inside(side).count() == 1
    # A fresh page starts with an empty history. Typing a phrase is one edit.
    panel("Pages")
    loc("#new-page").click()
    loc('#create-page [name=path]').fill("History")
    command(loc("#create-page button").first.click)
    undo, redo = loc("#undo"), loc("#redo")
    assert undo.is_disabled() and redo.is_disabled()
    add("Text box")
    command(undo.click)
    assert not inside(text_box).count() and undo.is_disabled()
    command(redo.click)
    label = inside(text_box + " [data-editpage-text]")
    label.click()
    assert not inside("[data-ep-editor]").count() and loc("#pick").is_visible()
    label.dblclick(position={"x": 10, "y": 10})
    selection = 'document.querySelector("#frame").contentDocument.getSelection().toString()'
    assert page.evaluate(selection) == "Text", page.evaluate(selection)
    page.keyboard.press("Control+a")
    page.keyboard.type("Hello world")
    command(lambda: page.keyboard.press("Control+z"))
    assert label.inner_text() == "Text box"
    assert page.evaluate(selection) == "Text box" and inside("[data-ep-editor]").count() == 1
    command(lambda: page.keyboard.press("Control+y"))
    assert label.inner_text() == "Hello world" and redo.is_disabled()
    assert inside("[data-ep-editor]").count() == 1 and not page.evaluate(selection)
    page.keyboard.press("Escape")

    # Ordinary mouse selection inside an editor, including at the first letter.
    label.dblclick()
    label.click()
    r = rect("[data-ep-editor]")
    sweep((r["left"]+1, r["top"]+10), (r["left"]+r["width"]*.43, r["top"]+10), typing=True)
    picked = page.evaluate(selection)
    assert picked.strip() and len(picked)<11, picked
    shot("text-selection")
    page.keyboard.press("Delete")
    assert label.inner_text().strip() == "Hello world"[len(picked):].strip()
    command(undo.click)
    assert label.inner_text() == "Hello world" and redo.is_enabled()
    field("bold").click()
    assert css(text_box, "fontWeight") == "700" and redo.is_disabled()
    command(undo.click)
    assert css(text_box, "fontWeight") == "400"
    go("index.html")
    assert redo.is_disabled()
    go("History.html")
    command(redo.click)
    assert css(text_box, "fontWeight") == "700"
    panel("Page Style")
    margin = loc("#theme [name=margin]")
    old_margin = margin.input_value()
    margin.fill("34")
    assert rect(text_box)["left"] == 34
    command(undo.click)
    assert margin.input_value() == old_margin and rect(text_box)["left"] == float(old_margin)
    command(redo.click)
    assert margin.input_value() == "34" and rect(text_box)["left"] == 34

    preset("font", "Heading font", "Verdana")
    field("font").focus()
    field("font").select_option(label="Heading font")
    command(lambda: page.keyboard.press("Control+z"))
    assert field("font").locator("option:checked").inner_text() == "Default"

    # Labels inside a button or link support the same mouse text selection.
    for kind in ("Button", "Clickable text"):
        add(kind, "Sample label", link="index.html" if kind=="Clickable text" else None)
        target = inside("[data-editpage-text]").filter(has_text="Sample label").last
        target.click()
        assert not inside("[data-ep-editor]").count()
        target.dblclick(position={"x": 10, "y": 10})
        assert page.evaluate(selection) == "Sample"
        target.click()
        r = rect("[data-ep-editor]")
        sweep((r["left"]+2,r["top"]+10), (r["left"]+r["width"]*.4,r["top"]+10), typing=True)
        assert "Sample".startswith(page.evaluate(selection)) and page.evaluate(selection)
        page.keyboard.press("Escape")
    # New drag reuses the latest edited button even when another item is selected.
    panel("Pages")
    loc("#new-page").click()
    loc('#create-page [name=path]').fill("Buttons")
    command(loc("#create-page button").first.click)
    add("Button", "Original", link="index.html")
    preset("font", "Label", "Verdana")
    preset("size", "Large", 19)
    preset("colour", "Berry", "#8811aa")
    preset("colour", "Mist", "#f6f6ff")
    preset("radius", "Rounded", 16)
    for key, name in [("font","Label"),("size","Large"),("radius","Rounded")]:
        field(key).select_option(label=name)
    field("bold").click()
    swatch("color", "Berry")
    swatch("bg", "Mist")
    swatch("stroke", "No outline")
    shot("button-presets")
    resize("se", 75, 25)
    add("Text box", "Unrelated")
    drop("Button", main, 450, 260)
    assert inside("[data-ep-editor]").inner_text() == "Button"
    type_text("Copy")
    before, after = item("Original"), item("Copy")
    assert inside(after).get_attribute("href") == "index.html"
    assert rect(before)["left"] != rect(after)["left"]
    for prop in ("fontFamily", "fontWeight", "fontSize", "color", "backgroundColor", "borderRadius",
                 "borderTopWidth", "width", "height"):
        assert css(before, prop) == css(after, prop), prop
    assert css(after, "borderRadius") == "16px" and css(after, "fontSize") == "19px"
    assert css(after, "borderTopWidth") == "0px" and css(after, "fontWeight") == "700"
    panel("Page Style")
    row = loc("#sizes .preset").last
    row.locator("input[type=text]").fill("Navigation size")
    row.locator("input[type=number]").fill("20")
    assert field("size").locator("option:checked").inner_text() == "Navigation size"
    assert css(before, "fontSize") == css(after, "fontSize") == "20px"
    loc("#radii .preset").last.locator("input[type=number]").fill("12")
    assert css(before,"borderRadius") == css(after,"borderRadius") == "12px"
    row.locator("button").click()
    assert field("size").locator("option:checked").inner_text() == "Default"
    assert css(before,"fontSize") == css(after,"fontSize") == "15px"
    command(loc("#undo").click)
    assert css(before,"fontSize") == css(after,"fontSize") == "20px"
    go("index.html")
    go("Buttons.html")
    inside(after).click()
    assert field("size").locator("option:checked").inner_text() == "Navigation size"
    assert css(after, "borderRadius") == "12px"
    assert css(before, "color") == css(after, "color") == "rgb(136, 17, 170)"
    migrated = page.evaluate("""async () => {
        const {readTheme,choices,styledOptions}=await import('./js/theme.js');
        const old={
          fonts:[{id:'page',value:'Arial, sans-serif'}, {id:'secondary',value:'Georgia, serif'},
                 {id:'saved-font',name:'Brand',value:'Tahoma, sans-serif'}],
          sizes:[{id:'body',value:16},{id:'small',value:13},{id:'heading',value:24},
                 {id:'saved-size',name:'Banner',value:27}],
          colors:[{id:'text',value:'#202433'},{id:'surface',value:'#ffffff'},{id:'accent',value:'#345ba8'}],
          primary:9,secondary:3
        };
        const button={size:27,font:'Tahoma, sans-serif',stroke:'#aaccff',bg:'#ffffff',
          presets:{font:'saved-font',size:'saved-size',bg:'surface',stroke:'custom'},radiusMode:'secondary'};
        const html=`<style data-editpage-theme="${encodeURIComponent(JSON.stringify(old))}"></style>
          <button data-editpage-id="example" data-editpage-type="button"
             data-editpage-options='${JSON.stringify(button)}'>Example</button>`;
        const theme=readTheme(html);
        return {theme,button:styledOptions(theme,'button',button,choices(theme,'button',button))};
    }""")
    assert [p["name"] for p in migrated["theme"]["fonts"]] == ["Default", "Brand"]
    assert [p["name"] for p in migrated["theme"]["sizes"]] == ["Default", "Banner"]
    assert migrated["button"]["radius"] == 3 and migrated["button"]["stroke"] == "#aaccff"
    assert migrated["button"]["font"] == "Tahoma, sans-serif" and migrated["button"]["size"] == 27
    # Balance a pair, then give one a mobile-only position and size.
    panel("Pages")
    loc("#new-page").click()
    loc('#create-page [name=path]').fill("Responsive")
    command(loc("#create-page button").first.click)
    panel("Page Style")
    loc("#theme [name=margin]").fill("24")
    loc("#theme [name=gap]").fill("12")
    add("Button", "Left")
    add("Button", "Right")
    l, r = item("Left"), item("Right")
    inside(l).click(modifiers=["Shift"])
    props.get_by_role("button",name="Side by side").click()

    def balanced(margin, gap):
        page.wait_for_function("""() => document.querySelector("#left").getAnimations().every(a=>a.playState!=="running")""")
        a,b,region=rect(l),rect(r),rect(main)
        assert abs(a["width"]-b["width"])<.1, (a,b)
        assert abs(a["left"] - region["left"] - margin)<.1, (a,region)
        assert abs(region["right"]-b["right"]-margin)<.1, (b,region)
        assert abs(b["left"]-a["right"]-gap)<.1, (a,b)
        assert a["top"] == b["top"]
    balanced(24,12)
    shot("split")
    command(loc("#undo").click)
    assert rect(l)["width"]<200
    command(loc("#redo").click)
    balanced(24,12)
    panel("Page Style")
    loc("#theme [name=margin]").fill("30")
    loc("#theme [name=gap]").fill("16")
    balanced(30,16)
    page.set_viewport_size({"width":1250,"height":920})
    balanced(30,16)
    page.set_viewport_size({"width":1440,"height":920})
    preset("size","Phone label",18)
    panel("Preview Settings")
    inside(l).click()
    loc('[data-w="390px"]').click()
    assert rect(r)["top"] >= rect(l)["bottom"]+12 and rect(l)["left"]==rect(r)["left"]
    field("mobileSize").select_option(label="Phone label")
    assert css(l,"fontSize")=="18px"
    resize("e",-100,0)
    field("mobileAlign").select_option(label="Centre")
    assert abs(rect(l)["left"]-50-15.6)<1, rect(l)
    props.get_by_role("button",name="Move down").click()
    assert rect(l)["top"] > rect(r)["top"]
    saved_left = rect(l)
    move(l,main,(100,10),reload=False)
    assert rect(l)["top"]<rect(r)["top"], (saved_left,rect(l),rect(r))
    props.get_by_role("button",name="Move down").click()
    assert rect(l)["top"]>rect(r)["top"]
    shot("phone-edits")
    loc('[data-w="100%"]').click()
    balanced(30,16)
    assert css(l,"fontSize")!="18px"
    loc('[data-w="390px"]').click()
    props.get_by_role("button",name="Reset mobile").click()
    assert rect(l)["top"] < rect(r)["top"] and rect(l)["width"]==rect(r)["width"]
    command(loc("#undo").click)
    assert rect(l)["top"] > rect(r)["top"]
    loc('[data-w="100%"]').click()
    add("Header","Portfolio")
    add("Sidebar","Navigation")
    add("Button","Home",link="index.html")
    add("Image box",region="Main page")
    field("width").fill("800")
    field("height").fill("400")
    panel("Repository")
    with page.expect_download() as download:
        loc("#export").click()
    output = Path(download.value.path()).read_text()
    example=page.context.new_page()
    example.set_content(output)
    assert example.locator('meta[name="viewport"]').count()==1
    for width in [320,390,430,640]:
        example.set_viewport_size({"width":width,"height":780})
        assert example.locator(left).is_hidden()
        assert example.locator(l).bounding_box()["y"]>example.locator(r).bounding_box()["y"]
        assert example.locator(l).evaluate("el=>getComputedStyle(el).fontSize")=="18px"
        assert example.evaluate("document.documentElement.scrollWidth") <= width
        image = example.locator("[data-editpage-type=image]").bounding_box()
        assert image["width"]<=width-24 and abs(image["height"]*2-image["width"])<1, image
        menu=example.locator("[data-ep-menu] summary")
        menu.click()
        assert example.locator(left+" a").is_visible()
        menu.click()
    example.set_viewport_size({"width":1250,"height":900})
    assert example.locator(left).is_visible()
    assert example.locator("[data-ep-menu]").is_hidden()
    assert example.locator(l).bounding_box()["y"]==example.locator(r).bounding_box()["y"]
    example.close()

    panel("Pages")
    loc("#new-page").click()
    loc('#create-page [name=path]').fill("Mirror")
    command(loc("#create-page button").first.click)
    panel("Page Style")
    loc("#theme [name=margin]").fill("24")
    loc("#theme [name=gap]").fill("12")
    panel("Add")
    add("Custom window")
    stage=rect(main)
    w1=main+" [data-editpage-type=window]"
    half=(stage["width"]-48-12)/2
    resize("e",half-240-3,0)
    assert abs(rect(w1)["width"]-half)<.1, rect(w1)
    drop("Custom window",main,stage["width"]-24-240-3,24)
    windows=inside('[data-editpage-type=window]')
    resize("w",-(half-240)+4,0)
    a,b=windows.nth(0).bounding_box(),windows.nth(1).bounding_box()
    assert abs(a["width"]-b["width"])<.1 and abs(b["x"]-a["x"]-a["width"]-12)<.1, (a,b)
    shot("windows")
    panel("Preview Settings")
    loc('[data-w="390px"]').click()
    a,b=windows.nth(0).bounding_box(),windows.nth(1).bounding_box()
    assert b["y"] >= a["y"]+a["height"]+11.9, (a,b)
    assert abs(a["height"]-a["width"]*144/half)<1, a
    # Drag a new item to the top of the phone layout. Desktop positions stay intact.
    panel("Add")
    drop("Button", main, 55, 3)
    type_text("Mobile first")
    assert inside(item("Mobile first")).bounding_box()["y"]<windows.nth(0).bounding_box()["y"]
    panel("Preview Settings")
    loc('[data-w="100%"]').click()
    a,b=windows.nth(0).bounding_box(),windows.nth(1).bounding_box()
    assert a["y"]==b["y"] and abs(a["width"]-b["width"])<.1
    assert inside(item("Mobile first")).bounding_box()["y"]>a["y"]

    # Opening a previous release's draft offers an upgrade without touching
    # the source sections authored outside EditPage.
    panel("Repository")
    with page.expect_download() as download:
        loc("#export").click()
    saved = Path(download.value.path()).read_text()
    old = saved.replace("--ep-phone-size","--older-size").replace(
        '<meta name="viewport" content="width=device-width,initial-scale=1">', '')
    old = old.replace("<!--editpage:content-->", "<!--editpage:content-->"+ORIGINAL)
    page.evaluate("""html=>{
        const key=Object.keys(localStorage).find(k=>k.includes('"Mirror.html"'));
        localStorage.setItem(key,html);
    }""",old)
    go("Mirror.html")
    panel("Preview Settings")
    loc("#upgrade").click()
    assert loc("#upgrade").is_hidden()
    panel("Repository")
    with page.expect_download() as download:
        loc("#export").click()
    updated = Path(download.value.path()).read_text()
    assert ORIGINAL in updated and "--ep-phone-size" in updated
    assert updated.count('name="viewport"')==1

    # Drop between two controls on the same row. Extra neighbours shift
    # only as far as necessary, in the same undo step as the new control.
    def new_layout(name):
        panel("Pages")
        loc("#new-page").click()
        loc('#create-page [name=path]').fill(name)
        command(loc("#create-page button").first.click)

    def seam(a,b):
        return ((rect(a)["right"]+rect(b)["left"])/2,rect(a)["top"]+12)

    def check_row(*selectors):
        entries=[rect(s) for s in selectors]
        for a,b in zip(entries,entries[1:]):
            assert abs(a["top"]-b["top"])<.1 and abs(b["left"]-a["right"]-12)<.1, (a,b)

    new_layout("Inserts")
    panel("Page Style")
    loc("#theme [name=margin]").fill("24")
    loc("#theme [name=gap]").fill("12")
    add("Button", "Alpha")
    add("Button", "Beta")
    add("Button", "Gamma")
    a,b,c=map(item,["Alpha","Beta","Gamma"])
    original=[rect(s) for s in (a,b,c)]
    x,y=seam(a,b)
    drop("Button",main,x,y)
    page.keyboard.press("Escape")
    inserted=item("Button")
    check_row(a,inserted,b,c)
    assert rect(a)==original[0]
    assert rect(b)["left"]>original[1]["left"]
    assert rect(c)["left"]>original[2]["left"]
    command(loc("#undo").click)
    assert [rect(s) for s in (a,b,c)]==original and not inside(inserted).count()

    # Move an existing item by grabbing its left edge, and then a group.
    def drag_insert(start,end,selectors,cancel=False):
        canvas=loc("#frame").bounding_box()
        session=page.context.new_cdp_session(page)
        def mouse(kind, point):
            session.send("Input.dispatchMouseEvent", {
                "type":kind,"x":canvas["x"]+point[0],"y":canvas["y"]+point[1],
                "buttons":int(kind!="mouseReleased"),"button":"left","clickCount":1})
        mouse("mousePressed",start)
        mouse("mouseMoved",end)
        assert loc("#guides .inserting").count()==len(selectors)
        preview=loc("#guides .inserting").evaluate_all("""els=>els.map(e=>[parseFloat(e.style.left),parseFloat(e.style.top)])""")
        for selector, (left,top) in zip(selectors,preview):
            assert abs(rect(selector)["left"]-left)<.1 and abs(rect(selector)["top"]-top)<.1
        mouse("mouseMoved",(end[0]+1,end[1]))
        assert loc("#guides .inserting").count()==len(selectors)
        shot("insert-preview")
        if cancel:
            page.keyboard.press("Escape")
        mouse("mouseReleased",end)
        session.detach()
        assert not inside("[data-ep-insertion]").count()
        if not cancel:
            for selector, (left,top) in zip(selectors,preview):
                assert abs(rect(selector)["left"]-left)<.1 and abs(rect(selector)["top"]-top)<.1

    start=(rect(c)["left"]+7,rect(c)["top"]+15)
    drag_insert(start,seam(a,b),[c],cancel=True)
    assert [rect(s) for s in (a,b,c)]==original
    drag_insert(start,seam(a,b),[c])
    check_row(a,c,b)
    command(loc("#undo").click)
    assert [rect(s) for s in (a,b,c)]==original
    add("Button","Delta")
    d=item("Delta")
    inside(c).click(modifiers=["Shift"])
    separation=rect(d)["left"]-rect(c)["left"]
    drag_insert(start,seam(a,b),[d,c])
    check_row(a,c,d,b)
    assert abs(rect(d)["left"]-rect(c)["left"]-separation)<.1
    assert loc(".selection-count").inner_text()=="2 selected"
    shot("inserted-group")
    command(loc("#undo").click)
    check_row(a,b,c,d)
    command(loc("#redo").click)
    check_row(a,c,d,b)
    go("index.html")
    go("Inserts.html")
    check_row(a,c,d,b)
    panel("Repository")
    with page.expect_download() as download:
        loc("#export").click()
    saved=Path(download.value.path()).read_text()
    assert "data-ep-insertion" not in saved
    example=page.context.new_page()
    example.set_content(saved)
    assert example.locator('[data-editpage-type=button]').all_inner_texts()==["Alpha","Gamma","Delta","Beta"]
    example.close()

    # Sidebars push vertically. A balanced pair can also make space when
    # both of its outside edges have already reached the page margin.
    new_layout("Rails")
    add("Sidebar","Navigation")
    add("Button","First")
    add("Button","Last")
    first,last=item("First"),item("Last")
    old_y=rect(last)["top"]
    drop("Button",left,35,(rect(first)["bottom"]+old_y)/2-rect(left)["top"])
    page.keyboard.press("Escape")
    assert rect(first)["top"] < rect(inserted)["top"] < rect(last)["top"]
    assert rect(last)["top"]>old_y and rect(first)["left"]==rect(last)["left"]
    new_layout("Full")
    add("Button","Left")
    add("Button","Right")
    a,b=item("Left"),item("Right")
    inside(a).click(modifiers=["Shift"])
    props.get_by_role("button",name="Side by side").click()
    full=rect(a)["width"]
    panel("Add")
    drop("Button",main,*seam(a,b))
    page.keyboard.press("Escape")
    check_row(a,inserted,b)
    assert abs(rect(a)["width"]-rect(b)["width"])<.1 and rect(a)["width"]<full
    assert abs(rect(b)["right"]-rect(main)["right"]+24)<.1
    shot("insert-balanced")
    command(loc("#undo").click)
    assert rect(a)["width"]==full and rect(b)["width"]==full

    # Touching windows allow insertion at their edge and nesting inside.
    new_layout("Touching")
    panel("Page Style")
    loc("#theme [name=gap]").fill("0")
    add("Custom window")
    window = "[data-editpage-type=window]"
    edge = rect(window)["right"]
    top = rect(window)["top"]
    drop("Custom window", main, edge, top)
    drop("Button", main, edge+2, top+32)
    type_text("Between")
    between = item("Between")
    assert not inside(window+" "+between).count()
    assert rect(between)["left"] == edge and rect(between)["top"] == top
    drop("Button", main, edge-150, top+50)
    type_text("Inside")
    assert inside(window+" "+item("Inside")).count() == 1

    # The executable copy can change its own DOM, never the editable draft.
    files["demo.html"] = HTML.replace("</body>", """
        <p id="demo">Static</p>
        <script>document.getElementById('demo').textContent = 'Interactive'</script>
        </body>""")
    pull()
    go("demo.html")
    assert loc("#select").is_checked() and loc("#scripts").is_checked()
    assert loc("#frame").get_attribute("sandbox") == "allow-same-origin"
    assert inside("#demo").inner_text() == "Static" and not loc("#preview").count()
    add("Text box", "Draft only")
    panel("Preview Settings")
    loc("#mode").click()
    live = page.frame_locator("#preview").locator
    live("#demo").filter(has_text="Interactive").wait_for()
    assert live("body").get_by_text("Draft only", exact=True).count() == 1
    assert loc("#preview").get_attribute("sandbox") == "allow-scripts"
    assert loc("#preview").evaluate("frame => frame.contentDocument === null")
    assert live("#demo").evaluate("""() => {
        function denied(read) {
            try { read(); return false; } catch (e) { return e.name === 'SecurityError'; }
        }
        return self.origin === 'null' && denied(() => parent.document) &&
            denied(() => localStorage) && denied(() => document.cookie);
    }""")
    assert loc("#mode").inner_text() == "Edit" and not loc("#select").is_checked()
    loc("#scripts").uncheck()
    assert not loc("#preview").count() and inside("#demo").inner_text() == "Static"
    loc("#mode").click()
    loc("#mode").click()
    assert not loc("#preview").count()
    loc("#scripts").check()
    live("#demo").filter(has_text="Interactive").wait_for()
    loc("#mode").click()
    assert not loc("#preview").count() and loc("#select").is_checked()
    assert inside("#demo").inner_text() == "Static"
    assert inside("body").get_by_text("Draft only", exact=True).is_visible()
    loc("#mode").click()
    command(loc("#undo").click)
    assert loc("#select").is_checked() and not loc("#preview").count()
    assert not inside("body").get_by_text("Draft only", exact=True).count()
    loc("#mode").click()
    live("#demo").filter(has_text="Interactive").wait_for()
    go("index.html")
    assert not loc("#preview").count() and loc("#select").is_checked()

    assert not errors, errors
    print(
        "PASS: selection, pages, draft restoration, links, layout, margins, moving, deletion, push payloads, "
        "inline editing, Shift+Enter, Ctrl+click, shared bold, scrolling toolbar, presets, outlines, toggles, "
        "sidebar positions, snap guides, resize handles, exported layout, text border selection, "
        "marquee selection, group moves, cancellation, group deletion, double-click editing, text selection, per-page undo/redo, "
        "preset creation, renaming, removal, inherited button settings and dimensions, "
        "mobile reflow, menu, overrides, HTML export, symmetric layout and row, group and sidebar insertion, "
        "script-free editing, isolated draft preview and script shutdown"
    )


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Local) as server, sync_playwright() as p:
        base = f"http://127.0.0.1:{server.server_port}/"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        context = browser.new_context(viewport={"width": 1440, "height": 920})
        page = context.new_page()
        try:
            run(page)
        except Exception:
            print("feedback:", page.locator("#feedback").text_content(), "errors:", errors)
            if os.getenv("EDITPAGE_SHOTS"):
                page.screenshot(path="/tmp/failure.png")
            raise
        finally:
            browser.close()
            server.shutdown()
