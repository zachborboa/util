// Open the tab a content script asked for behind the clicked page, leaving focus where it was.
// Keep this file identical across every extension that carries it; only the per-site rule files differ.
chrome.runtime.onMessage.addListener(function (message, sender) {
    if (message.type !== 'open_background_tab') {
        return;
    }

    chrome.tabs.create({
        active: false,
        openerTabId: sender.tab.id,
        url: message.url,
        windowId: sender.tab.windowId,
    });
});
