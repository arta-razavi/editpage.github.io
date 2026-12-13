# EditPage

A browser-based visual editor for GitHub Pages.

## Build a page

1. Open **Repository**, enter the repository name or URL, and choose **Pull site**.
2. Open **Pages** to edit an existing HTML file or choose **New Page +**. Enter a name or a path such as `docs/about.html`. New pages start blank with the current page style.
3. In **Add**, choose **Header** or **Sidebar**. The header stays at the top. You can have one sidebar on each side. Use **Side** to choose a free edge.
4. Select a region before adding a control, drag a control into it, or use **Region** in the toolbar. Click to add items in order, or drag to choose a position inside the region.
5. Set **Edge margin** for the space inside each region and **Element gap** for the minimum gap between controls. The defaults are 24 px and 12 px.

When you add a button by clicking or dragging, it uses the settings of the last button you added or edited on that page in this session. Its font, colours, corners, outline, explicit dimensions and link carry over. Its label starts as **Button**. Use **Link to** to change the destination or choose **No link**.

Only EditPage elements are selectable. Click the page background to clear the selection. **Delete** removes the selected item and moves the controls inside it to the main area. The key works normally while typing.

## Select and move several items

Drag from empty space around the items you want to select. Each fully enclosed item gets an outline. Hold **Shift** and click to add or remove an item, or hold **Shift** and drag to add another group. The header and sidebars stay docked.

Drag any selected item to move the whole selection. Items from one region can move together into another region that has room. If you select items across several regions, each stays in its own region. **Escape** cancels a drag or clears a group. Press **Delete** or choose **Delete** in the toolbar to remove the group.

Click anywhere on a text box or text link to select it. You can also grab the edge of a borderless box to move it.

## Align and resize

Drag an element or drag from **Add**. The outline previews the drop position. Pink guides appear when edges or centres line up, including across the page. Short lines with end marks show equal gaps. Place two items, then drag a third near the next equal interval to extend the pattern.

To insert an item or a selection from one region, drag the pointer into the gap between two neighbours in a row or column. Watch the neighbours shift to make room while the selection keeps its spacing. If a row fills the available width, explicitly sized neighbours can narrow to fit. **Shift** skips insertion, **Escape** cancels the drag and **Undo** reverses the whole change.

Select a control and drag a corner or side handle to resize it. Guides also help match another control’s width or height. Text controls grow enough to show their content. **Fit to contents** restores automatic sizing. Headers and sidebars size themselves around their contents.

Hold **Shift** to skip alignment while keeping minimum margins. Press **Escape** to cancel a move or resize. Positions and sizes are saved in the page’s HTML and CSS. Handles and guides stay in the editor.

To create two equal columns, select two items in an open row of the main page or header and choose **Side by side**. The two items share the available width, with **Element gap** centred between them and **Edge margin** on either side. The pair adjusts as the desktop width changes. For a wider gap, drag or resize toward the opposite item's mirrored edge. Pink measurements show the distance to the region edges in pixels.

## Preview a draft

Every repository opens in **Edit** with site scripts blocked. Choose **Preview** at the right of the toolbar to try the current page with your local changes. Choose **Edit** to stop the scripts and return to your draft. Interactions with the running page stay out of your saved HTML and undo history.

Only run scripts from pages you trust. To keep scripts off, uncheck **Preview Settings → Run scripts in Preview** before opening Preview. This setting starts off for private repositories.

Interactive pages run in a separate sandbox with no access to the editor's document, storage or GitHub token. The preview can run inline scripts and load public assets from the site's GitHub Pages host. Unpublished sites can use inline scripts. External services, embedded frames, pop-ups and form submissions may be unavailable. Use **Pages** to switch to another local draft.

## Mobile layout

Choose **Preview Settings → Mobile** for a 390 px preview. **Automatic mobile layout** is enabled by default on each page. The exported page adapts at widths up to 640 px. The header stays at the top, **Menu** reveals the sidebars, and columns stack in reading order. Toolbars wrap, controls have room for tapping and images scale to fit.

- In **Edit** mode, drag an item up or down in its section or use the order arrows. Drag a handle to resize. Choose alignment and text size in the mobile toolbar.
- **Reset mobile** returns the selected item to its automatic layout. Changing the phone layout leaves desktop positions and sizes intact. Adding or deleting elements, editing content and changing Page Style affect both views.
- Turn off **Automatic mobile layout** for a page to keep its desktop layout on small screens. Your mobile adjustments are retained.
- On an older EditPage layout, choose **Save mobile layout to draft** if offered. The same conversion runs when you edit or export a draft. The layout rules apply to EditPage elements. Independently authored HTML keeps its own layout.

## Edit text and formatting

Click **Add** and choose a component to place it immediately. Double-click a word in the preview to edit it. Drag across the text to select characters, then type to replace them. **Shift+Enter** inserts a line break. **Enter** or **Escape** finishes typing. Changes save automatically to the local draft.

The top toolbar follows the selection. Scroll sideways with the mouse wheel or trackpad to reach more controls. Menus open over the page.

- **B** or **Ctrl+B** toggles bold for the selected element. Text boxes, links, buttons, toolbar items, headers, sidebars and toggle lists use the same base text component. Nested controls keep their own formatting.
- In **Page Style**, fonts, sizes, colours and corner radii each start with **Default**. Add and name presets as needed. They appear directly in the toolbar when you select an element. Changing a preset updates every element that uses it on this page. Removing it switches those elements back to **Default**.
- Additional colours appear in the text, background and outline menus. Their default swatches use the default text colour, page background and default outline colour respectively. Older pages keep their saved styles as named presets.
- Use the swatches to set text, background and outline colours. **No outline** hides the border. **Page default** follows **Show button outlines** for buttons, toggle lists and toolbars. The selection border belongs to the editor.
- Double-click a toggle label to edit it. **Ctrl+click** opens or closes the list. Use **Description** to add text to an empty list or sidebar. Click a toolbar item to change its link or double-click its text to rename it. Use **+** and **−** to add or remove items.

## Undo and redo

Use the two arrows at the left of the toolbar. **Ctrl+Z** undoes an edit. **Ctrl+Shift+Z** or **Ctrl+Y** redoes it. On Mac, use **Command** in place of **Ctrl**.

Continuous typing, moving a group and deleting a selection each take one step. Each page has its own history until you refresh or close the tab. Undo and Redo change only the local draft. To publish a restored version, use **Push page**.

## Link and publish pages

Choose **Add → Clickable text**, or select an existing text box, button or toolbar item and choose **Link to**. Choose a page, a URL or a section. **Ctrl+click** a link or toggle to use it while editing. Command works on Mac. Choose **Preview** for normal clicks. Exported pages use relative links.

A black dot in **Pages** marks the page you are viewing. Hover over the coloured dot beside **EditPage** or expand a sidebar section to see the status.

- Blue **Editing** means an element is selected.
- Amber **Preview** means the current page has a local draft and no element is selected.
- Green **Live** means the page matches the version pulled from or pushed to GitHub. GitHub Pages deployment may still be in progress.

Drafts stay in this browser until you push them. Use **Repository → Push page** for each changed file, starting with any new destination pages. **Download HTML** exports the current draft individually.

## Testing

Run `node tests/snap.mjs` with Node 22 or newer to check alignment and spacing. Run `python tests/editor.py` with Python Playwright and Chromium installed. Set `CHROMIUM` to use a specific browser executable. The test serves the editor on localhost and mocks GitHub reads and writes.
