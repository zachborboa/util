// Show the link box on a GitHub pull request, copying its title in bold plus its link in one click.
// Scope the names in a function, since every content script on the page shares one global scope.
(() => {
    const PULL_PATH_PATTERN = /^\/[^/]+\/[^/]+\/pull\/\d+/;

    // Read the title from the page heading, matching both renderers: the React tabs and the older server-rendered one.
    // Skip GitHub's generated class names, which change between deploys.
    const TITLE_SELECTOR = 'h1[data-component="Heading"] [data-component="Text"], h1 bdi.js-issue-title';

    // Link to the pull request itself, dropping the tab and any anchor, so the link opens on the Conversation tab.
    function getPullUrl() {
        const match = location.pathname.match(PULL_PATH_PATTERN);
        if (match === null) {
            return '';
        }

        return location.origin + match[0];
    }

    // Hand the shared link box its copy; the shared script calls this by name.
    window.getClipboardContents = function () {
        const pullUrl = getPullUrl();
        const titleElement = document.querySelector(TITLE_SELECTOR);

        // Copy the link alone when the heading isn't found, so a GitHub layout change still leaves the link copyable.
        if (titleElement === null) {
            return {
                html: escapeHtml(pullUrl),
                plainText: pullUrl,
            };
        }

        const pullTitle = titleElement.textContent.trim();
        return {
            html: '<b>' + escapeHtml(pullTitle) + '</b><br />' + '\n' + escapeHtml(pullUrl) + '',
            plainText: pullTitle + '\n' + pullUrl + '',
        };
    };

    // Point the box at the current pull request, hiding it on any other page.
    // Touch it only when the link changes, so the observer never undoes a double-click hide.
    function updateLinkBox() {
        const pullUrl = getPullUrl();
        if (emailUrlInput.value === pullUrl) {
            return;
        }

        emailUrlInput.value = pullUrl;
        if (pullUrl === '') {
            emailUrlInput.style.display = 'none';
        } else {
            emailUrlInput.style.display = '';
        }
    }

    const linkBoxContainer = createLinkBox();

    // Pin the box to the bottom-right corner, since GitHub's header layout differs signed in and out and any spot there covers something.
    linkBoxContainer.style.bottom = '16px';
    linkBoxContainer.style.position = 'fixed';
    linkBoxContainer.style.right = '16px';
    linkBoxContainer.style.top = 'auto';

    // Back the box with the page color, since it floats over page content.
    emailUrlInput.style.backgroundColor = 'Canvas';
    emailUrlInput.style.color = 'CanvasText';

    // Size the box to the whole link, laid out left to right, since nothing beside it limits its width.
    emailUrlInput.style.direction = 'ltr';
    emailUrlInput.style.fieldSizing = 'content';
    emailUrlInput.style.width = 'auto';

    updateLinkBox();

    // Re-check whenever GitHub navigates in-page to another pull request or away from one.
    new MutationObserver(updateLinkBox).observe(document.documentElement, {
        childList: true,
        subtree: true,
    });
})();
