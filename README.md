# EditPage

A browser-based visual editor for GitHub Pages.

## Build a page

1. Open **Repository**, enter the repository name or URL, and choose **Pull site**.
2. Open **Pages** to edit an existing HTML file or choose **New Page +**. Enter a name or a path such as `docs/about.html`. New pages start blank with the current page style.
3. In **Add**, choose **Header** or **Sidebar**. The header stays at the top. You can have one sidebar on each side. Use **Side** to choose a free edge.
4. Select a region before adding a control, drag a control into it, or use **Region** in the toolbar. Header contents wrap across the page and sidebar contents stack vertically. The main area uses rows that wrap as space changes.
5. Set **Primary margin** for the space inside each region and **Secondary margin** for the minimum gap between controls. The defaults are 24 px and 12 px.

Only EditPage elements are selectable. Click the page background to clear the selection. **Delete** removes the selected item and moves the controls inside it to the main area. The key works normally while typing.

## Link and publish pages

Choose **Link to** on a button, or check **Clickable text** on a text box and choose a page. Turn off **Select elements** in **Preview Settings** to test the links. The exported HTML uses relative links.

Drafts stay in this browser until you push them. Use **Repository → Push page** for each changed file, starting with any new destination pages. **Download HTML** exports the current draft individually.

## Testing

Run `python tests/editor.py` with Python Playwright and Chromium installed. Set `CHROMIUM` to use a specific browser executable. The test serves the editor on localhost and mocks GitHub reads and writes.
