// Share the link box between the per-site scripts, each of which defines
// getClipboardContents() and loads after this file.
const DEBUG = false;
// const DEBUG = true;
const EXT_LOG_PREFIX = 'Email Url :: ';

var emailUrlInput;

// Escape the characters HTML treats as markup, so a title like "Q&A <draft>"
// pastes as written.
function escapeHtml(text) {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

// Put both forms on the clipboard: rich text for editors that take it, plain
// text with no tags for fields that don't.
function copyToClipboard(clipboardContents) {
    function listener(event) {
        event.clipboardData.setData('text/html', clipboardContents.html);
        event.clipboardData.setData('text/plain', clipboardContents.plainText);
        event.preventDefault();
    }

    document.addEventListener('copy', listener);
    document.execCommand('copy');
    document.removeEventListener('copy', listener);
}

// Update page url on click as the url may have changed (and not fired any
// hashchange event when pushState seems to be used).
function handleClickAndFocus() {
    DEBUG && console.group(EXT_LOG_PREFIX + 'handleClickAndFocus');

    copyToClipboard(getClipboardContents());

    if (emailUrlInput) {
        emailUrlInput.select();
    }

    DEBUG && console.groupEnd();
}

function handleClick() {
    DEBUG && console.group(EXT_LOG_PREFIX + 'handleClick');
    handleClickAndFocus();
    DEBUG && console.groupEnd();
}

function handleFocus() {
    DEBUG && console.group(EXT_LOG_PREFIX + 'handleFocus');
    handleClickAndFocus();
    DEBUG && console.groupEnd();
}

// Add the link box to the page, hidden until the site script fills it, and
// return its container so the site script can add to it.
function createLinkBox() {
    emailUrlInput = document.createElement('input');
    emailUrlInput.addEventListener('click', handleClick);
    emailUrlInput.style.backgroundColor = 'transparent';
    emailUrlInput.style.border = '1px solid #999';
    emailUrlInput.style.borderRadius = '8px';
    emailUrlInput.style.boxSizing = 'border-box';
    emailUrlInput.style.direction = 'rtl';
    emailUrlInput.style.display = 'none';
    emailUrlInput.style.fontFamily = 'monospace';
    emailUrlInput.style.fontSize = '18px';
    emailUrlInput.style.minWidth = '25ch';
    emailUrlInput.style.padding = '10px';
    emailUrlInput.style.width = '100%';

    var emailUrlContainer = document.createElement('div');
    emailUrlContainer.style.position = 'absolute';
    emailUrlContainer.style.right = '300px';
    emailUrlContainer.style.top = '3px';
    emailUrlContainer.style.zIndex = '999';
    emailUrlContainer.appendChild(emailUrlInput);

    // Temporarily hide the box, and anything a site script added to it, when
    // double-clicked.
    emailUrlInput.addEventListener('dblclick', function (event) {
        DEBUG && console.log('double clicked!', event);
        var boxParts = Array.from(emailUrlContainer.children);
        for (var boxPart of boxParts) {
            boxPart.style.display = 'none';
        }
        setTimeout(function () {
            for (var boxPart of boxParts) {
                boxPart.style.display = '';
            }
        }, 60 * 1000);
    });

    var body = document.querySelector('body');
    body.appendChild(emailUrlContainer);

    DEBUG && console.log(EXT_LOG_PREFIX + 'emailUrlContainer:');
    DEBUG && console.log(EXT_LOG_PREFIX + emailUrlContainer);

    return emailUrlContainer;
}
