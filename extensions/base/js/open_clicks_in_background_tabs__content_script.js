// Open plain clicks on the links a page's rule picks in a background tab, as Cmd+click does, so focus stays on the page.
// Keep this file identical across every extension that carries it; only the per-site rule files differ.
function openClicksInBackgroundTabs(linkSelector) {
    document.addEventListener('click', function (event) {
        const link = event.target.closest(linkSelector);

        // Leave every other click to the browser: a modified or middle click already picks its own tab.
        // Skip a scripted click too, so a page can't open tabs past the popup blocker's need for a real click.
        if (link === null) {
            return;
        } else if (!event.isTrusted) {
            return;
        } else if (event.defaultPrevented) {
            return;
        } else if (event.button !== 0) {
            return;
        } else if (event.metaKey) {
            return;
        } else if (event.ctrlKey) {
            return;
        } else if (event.shiftKey) {
            return;
        } else if (event.altKey) {
            return;
        }

        // Hand the tab to the background worker: only the tabs API can open one without moving focus to it.
        event.preventDefault();
        chrome.runtime.sendMessage({
            type: 'open_background_tab',
            url: link.href,
        });
    });
}
