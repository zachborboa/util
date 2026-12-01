const DEBUG = false;
// const DEBUG = true;
const EXT_LOG_PREFIX = 'Email Url :: ';

DEBUG && console.info(EXT_LOG_PREFIX + 'docs included');

var emailUrlInput;
var anchorDebugField;

// Re-check the cursor's line often enough that the box reads current by the time
// a person glances at it after moving the cursor.
var REFRESH_INTERVAL_MS = 500;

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

function getClipboardContents() {
    DEBUG && console.info(EXT_LOG_PREFIX + 'getClipboardContents');

    var documentTitle = document.querySelector('.docs-title-input').value;
    var documentUrl = getPageUrl();

    // Copy permalink to email with bolded subject line by copying richtext to
    // clipboard (alongside plaintext):
    //   <strong>Page Title Here</strong>
    //   https://mail.google.com/mail/u/0/#inbox/abc1234567890
    var richText = '<b>' + escapeHtml(documentTitle) + '</b><br />' + '\n' + documentUrl + '';
    var plainText = documentTitle + '\n' + documentUrl + '';

    return { html: richText, plainText: plainText };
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

function updateEmailUrlInputValue() {
    DEBUG && console.info(EXT_LOG_PREFIX + 'updateEmailUrlInputValue');
    if (emailUrlInput) {
        emailUrlInput.value = getPageUrl();
        emailUrlInput.style.display = '';
    } else {
        DEBUG && console.warn(EXT_LOG_PREFIX + 'input not ready');
    }

    if (DEBUG) {
        anchorDebugField.textContent = describeAnchorDecision();
    }
}

// Rewrite the box only when the copy would change, so a refresh never clears a
// selection the person is making in it.
function refreshEmailUrlInputValue() {
    var pageUrl = getPageUrl();
    if (emailUrlInput.value !== pageUrl) {
        emailUrlInput.value = pageUrl;
    }

    if (DEBUG) {
        var anchorDecision = describeAnchorDecision();
        if (anchorDebugField.textContent !== anchorDecision) {
            anchorDebugField.textContent = anchorDecision;
        }
    }
}

function main() {
    DEBUG && console.group(EXT_LOG_PREFIX + 'main');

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

    // Show the cursor line's style and whether the copy keeps the anchor, when debugging.
    anchorDebugField = document.createElement('div');
    anchorDebugField.style.backgroundColor = 'rgba(255, 255, 255, 0.9)';
    anchorDebugField.style.color = '#555';
    anchorDebugField.style.fontFamily = 'monospace';
    anchorDebugField.style.fontSize = '12px';
    anchorDebugField.style.padding = '2px 10px';
    anchorDebugField.style.textAlign = 'right';

    // Temporarily hide input when double-clicked.
    emailUrlInput.addEventListener('dblclick', function (event) {
        DEBUG && console.log('double clicked!', event);
        emailUrlInput.style.display = 'none';
        anchorDebugField.style.display = 'none';
        setTimeout(function () {
            emailUrlInput.style.display = '';
            anchorDebugField.style.display = '';
        }, 60 * 1000);
    });

    var emailUrlContainer = document.createElement('div');
    emailUrlContainer.style.position = 'absolute';
    emailUrlContainer.style.right = '300px';
    emailUrlContainer.style.top = '3px';
    emailUrlContainer.style.zIndex = '999';
    emailUrlContainer.appendChild(emailUrlInput);
    if (DEBUG) {
        emailUrlContainer.appendChild(anchorDebugField);
    }

    var body = document.querySelector('body');
    body.appendChild(emailUrlContainer);

    DEBUG && console.log(EXT_LOG_PREFIX + 'emailUrlContainer:');
    DEBUG && console.log(EXT_LOG_PREFIX + emailUrlContainer);

    updateEmailUrlInputValue();

    // Poll, since Docs rewrites the anchor without firing "hashchange" and the
    // Styles dropdown changes with no event at all.
    setInterval(refreshEmailUrlInputValue, REFRESH_INTERVAL_MS);

    DEBUG && console.groupEnd();
}

// Keep a heading's anchor only while the cursor sits on one of these styles, so
// a Title, Subtitle or body-text line copies the plain document link.
var LINKABLE_HEADING_STYLES = ['Heading 1', 'Heading 2', 'Heading 3'];

// Read the cursor line's style from the toolbar's Styles dropdown, since the
// "#heading=" anchor looks the same for every style.
function getCursorLineStyle() {
    var styleSelect = document.querySelector('#headingStyleSelect');
    if (styleSelect === null) {
        return null;
    }

    return styleSelect.innerText.trim();
}

function isCursorOnLinkableHeading() {
    return LINKABLE_HEADING_STYLES.includes(getCursorLineStyle());
}

// Name the cursor line's style, the anchor kind and whether the copy keeps it.
function describeAnchorDecision() {
    var cursorLineStyle = getCursorLineStyle();
    if (cursorLineStyle === null) {
        cursorLineStyle = 'Styles dropdown not found';
    }

    var anchor = window.location.hash;
    var anchorKind;
    if (anchor === '') {
        return cursorLineStyle + ' | no anchor';
    } else if (anchor.startsWith('#bookmark=')) {
        anchorKind = 'bookmark anchor';
    } else if (anchor.startsWith('#heading=')) {
        anchorKind = 'heading anchor';
    } else {
        anchorKind = 'other anchor';
    }

    var anchorFate = isAnchorWorthKeeping() ? 'kept' : 'dropped';
    return cursorLineStyle + ' | ' + anchorKind + ' ' + anchorFate;
}

// Keep a bookmark's or a linkable heading's anchor, since landing on it is the
// point of that link. Drop any other: Docs rewrites it as the cursor moves.
function isAnchorWorthKeeping() {
    var anchor = window.location.hash;
    if (anchor.startsWith('#bookmark=')) {
        return true;
    } else if (anchor.startsWith('#heading=')) {
        return isCursorOnLinkableHeading();
    } else {
        return false;
    }
}

function getPageUrl() {
    DEBUG && console.info(EXT_LOG_PREFIX + 'getPageUrl');

    var documentUrl =
        window.location.protocol + // "https:"
        '//' + // "//"
        window.location.hostname + // "docs.google.com"
        window.location.pathname + // "/document/d/123/edit"
        '';

    var pageUrl;
    if (isAnchorWorthKeeping()) {
        pageUrl = documentUrl + window.location.hash;
    } else if (documentUrl.endsWith('/edit')) {
        // Remove "edit" from "/edit" suffix.
        pageUrl = documentUrl.substring(0, documentUrl.length - '/edit'.length) + '/';
    } else {
        pageUrl = documentUrl;
    }

    DEBUG && console.info(EXT_LOG_PREFIX + 'pageUrl:', pageUrl);

    return pageUrl;
}

document.addEventListener('DOMContentLoaded', function () {
    DEBUG && console.info(EXT_LOG_PREFIX + 'DOMContentLoaded');
    main();
});
