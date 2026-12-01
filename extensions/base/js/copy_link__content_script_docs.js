const DEBUG = false;
// const DEBUG = true;
const EXT_LOG_PREFIX = 'Email Url :: ';

DEBUG && console.info(EXT_LOG_PREFIX + 'docs included');

var emailUrlInput;

function copyRichTextToClipboard(richText) {
    function listener(event) {
        event.clipboardData.setData('text/html', richText);
        event.clipboardData.setData('text/plain', richText);
        event.preventDefault();
    }

    document.addEventListener('copy', listener);
    document.execCommand('copy');
    document.removeEventListener('copy', listener);
}

function getRichText() {
    DEBUG && console.info(EXT_LOG_PREFIX + 'getRichText');

    var documentTitle = document.querySelector('.docs-title-input').value;
    var documentUrl = getPageUrl();

    // Copy permalink to email with bolded subject line by copying richtext to
    // clipboard (instead of just plaintext):
    //   <strong>Page Title Here</strong>
    //   https://mail.google.com/mail/u/0/#inbox/abc1234567890
    var richText = '<b>' + documentTitle + '</b><br />' + '\n' + documentUrl + '';

    return richText;
}

// Update page url on click as the url may have changed (and not fired any
// hashchange event when pushState seems to be used).
function handleClickAndFocus() {
    DEBUG && console.group(EXT_LOG_PREFIX + 'handleClickAndFocus');

    var richText = getRichText();
    copyRichTextToClipboard(richText);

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

    // Temporarily hide input when double-clicked.
    emailUrlInput.addEventListener('dblclick', function (event) {
        DEBUG && console.log('double clicked!', event);
        emailUrlInput.style.display = 'none';
        setTimeout(function () {
            emailUrlInput.style.display = '';
        }, 60 * 1000);
    });

    var emailUrlContainer = document.createElement('div');
    emailUrlContainer.style.position = 'absolute';
    emailUrlContainer.style.right = '300px';
    emailUrlContainer.style.top = '3px';
    emailUrlContainer.style.zIndex = '999';
    emailUrlContainer.appendChild(emailUrlInput);

    var body = document.querySelector('body');
    body.appendChild(emailUrlContainer);

    DEBUG && console.log(EXT_LOG_PREFIX + 'emailUrlContainer:');
    DEBUG && console.log(EXT_LOG_PREFIX + emailUrlContainer);

    updateEmailUrlInputValue();

    /*
    // Update email url input value when document is clicked.
    document.addEventListener('click', (event) => {
        updateEmailUrlInputValue();
    }, false);
    */

    DEBUG && console.groupEnd();
}

// Keep a heading's anchor only while the cursor sits on one of these styles, so
// a Title, Subtitle or body-text line copies the plain document link.
var LINKABLE_HEADING_STYLES = ['Heading 1', 'Heading 2', 'Heading 3'];

// Read the cursor line's style from the toolbar's Styles dropdown, since the
// "#heading=" anchor looks the same for every style.
function isCursorOnLinkableHeading() {
    var styleSelect = document.querySelector('#headingStyleSelect');
    if (styleSelect === null) {
        return false;
    }

    return LINKABLE_HEADING_STYLES.includes(styleSelect.innerText.trim());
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

// TODO: Probably track something else (or in addition to) hashchange like
// mousemouse and/or document.click as hashchange doesn't seem to fire when the
// url hash changes.

// Handle changes to hash (e.g. when cursor moves to a heading or bookmark).
// window.addEventListener('hashchange', updatePageUrl, false);

document.addEventListener('DOMContentLoaded', function () {
    DEBUG && console.info(EXT_LOG_PREFIX + 'DOMContentLoaded');
    main();
});
