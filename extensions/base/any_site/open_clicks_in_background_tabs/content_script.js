// Open plain clicks on the links a page's rule picks in a background tab, as Cmd+click does, so focus stays on the page.
// Keep this file identical across every extension that carries it; only the per-site rule files differ.
// Pass iconTargetSelector when the link wraps a whole row, to trail the icon after the title inside it rather than after the row.
function openClicksInBackgroundTabs(linkSelector, iconTargetSelector = '') {
    // Mark the picked links with the alias cursor and a trailing open-in-new-tab icon, so a reader can tell them from links that open in place.
    // Paint the icon as a mask over the link's own color, so it matches the text in light and dark themes.
    const iconUrl =
        'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 16 16%27%3E%3Cpath d=%27M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z%27/%3E%3C/svg%3E")';

    // Wrap each selector in :is() to keep a selector list whole: bare, the trailing ::after binds only its last member and paints the icon over the others.
    const iconHostSelector =
        iconTargetSelector === '' ? `:is(${linkSelector})` : `:is(${linkSelector}) :is(${iconTargetSelector})`;
    const hintStyle = document.createElement('style');
    hintStyle.textContent = `${linkSelector} { cursor: alias; }
${iconHostSelector}::after { content: ''; display: inline-block; width: 0.75em; height: 0.75em; margin-left: 0.3em; vertical-align: baseline; background-color: currentColor; mask: ${iconUrl} center / contain no-repeat; opacity: 0.7; }`;
    document.head.append(hintStyle);

    function openLinkInBackgroundTab(event) {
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
    }

    // Listen in the capture phase, so the click is claimed before a router link below the document soft-navigates in place.
    document.addEventListener('click', openLinkInBackgroundTab, { capture: true });
}
