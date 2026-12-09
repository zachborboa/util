DEBUG && console.info(EXT_LOG_PREFIX + 'docs included');

var anchorDebugField;

// Re-check the cursor's line often enough that the box reads current by the time
// a person glances at it after moving the cursor.
var REFRESH_INTERVAL_MS = 500;

// Leave a sliver of page between the toolbar and the box, so the box reads as
// floating over the document rather than as part of the toolbar.
var LINK_BOX_GAP_BELOW_TOOLBAR_PX = 3;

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

function updateEmailUrlInputValue() {
    DEBUG && console.info(EXT_LOG_PREFIX + 'updateEmailUrlInputValue');
    if (emailUrlInput) {
        emailUrlInput.value = getPageUrl();
        emailUrlInput.style.display = '';
        scrollLinkBoxToEnd();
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
        scrollLinkBoxToEnd();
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

    var emailUrlContainer = createLinkBox();

    // Lay the link out left to right, since right-to-left (there to keep a
    // clipped link's end in view) moves its trailing slash to the front.
    emailUrlInput.style.direction = 'ltr';

    // Bring the link's end back into view once the person leaves the box, after
    // any scroll reset leaving it triggers.
    emailUrlInput.addEventListener('blur', function () {
        requestAnimationFrame(scrollLinkBoxToEnd);
    });

    // Show the cursor line's style and whether the copy keeps the anchor, when debugging.
    anchorDebugField = document.createElement('div');
    anchorDebugField.style.backgroundColor = 'rgba(255, 255, 255, 0.9)';
    anchorDebugField.style.color = '#555';
    anchorDebugField.style.fontFamily = 'monospace';
    anchorDebugField.style.fontSize = '12px';
    anchorDebugField.style.padding = '2px 10px';
    anchorDebugField.style.textAlign = 'right';

    if (DEBUG) {
        emailUrlContainer.appendChild(anchorDebugField);
    }

    updateEmailUrlInputValue();

    // Re-place the box whenever "Hide the menus" toggles, which resizes the
    // header block holding the title bar, menus and toolbar.
    var menusShownTop = emailUrlContainer.style.top;
    var menusShownWidth = emailUrlInput.style.width;
    var menusShownFieldSizing = emailUrlInput.style.fieldSizing;
    new ResizeObserver(function () {
        layOutLinkBox(emailUrlContainer, menusShownTop, menusShownWidth, menusShownFieldSizing);
        scrollLinkBoxToEnd();
    }).observe(document.querySelector('#docs-chrome'));

    // Poll, since Docs rewrites the anchor without firing "hashchange" and the
    // Styles dropdown changes with no event at all.
    setInterval(refreshEmailUrlInputValue, REFRESH_INTERVAL_MS);

    DEBUG && console.groupEnd();
}

// Scroll a clipped link to its end, where the part that tells links apart sits.
// Leave the scroll alone while the person is in the box, so it never yanks a
// selection they're making.
function scrollLinkBoxToEnd() {
    if (document.activeElement === emailUrlInput) {
        return;
    }

    emailUrlInput.scrollLeft = emailUrlInput.scrollWidth;
}

// Drop the box below the toolbar while the menus are hidden, since the toolbar
// then rises into the title bar the box normally sits over. Widen it there to
// show the whole link; the container's right offset keeps its right edge put.
function layOutLinkBox(emailUrlContainer, menusShownTop, menusShownWidth, menusShownFieldSizing) {
    var docsHeader = document.querySelector('#docs-header');
    if (getComputedStyle(docsHeader).display !== 'none') {
        emailUrlContainer.style.top = menusShownTop;
        emailUrlInput.style.width = menusShownWidth;
        emailUrlInput.style.fieldSizing = menusShownFieldSizing;
    } else {
        var toolbarBottom = document.querySelector('#docs-chrome').getBoundingClientRect().bottom;
        emailUrlContainer.style.top = toolbarBottom + LINK_BOX_GAP_BELOW_TOOLBAR_PX + 'px';
        emailUrlInput.style.width = 'auto';
        emailUrlInput.style.fieldSizing = 'content';
    }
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
