// Open the tab a content script asked for behind the clicked page, leaving focus where it was.
// Keep this file identical across every extension that carries it; only the per-site rule files differ.

// Accept only web pages, so a rule catching an odd link can't open a browser-internal page.
function isWebUrl(url) {
    const protocol = new URL(url).protocol;

    if (protocol === 'http:') {
        return true;
    } else if (protocol === 'https:') {
        return true;
    }

    return false;
}

chrome.runtime.onMessage.addListener(function (message, sender) {
    if (message.type !== 'open_background_tab') {
        return;
    } else if (!isWebUrl(message.url)) {
        return;
    }

    chrome.tabs.create({
        active: false,
        openerTabId: sender.tab.id,
        url: message.url,
        windowId: sender.tab.windowId,
    });
});
