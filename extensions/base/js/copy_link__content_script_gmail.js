const DEBUG = false;
// const DEBUG = true;
const EXT_LOG_PREFIX = 'Email Url :: ';

DEBUG && console.info(EXT_LOG_PREFIX + 'gmail included');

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

function getClipboardContents() {
    DEBUG && console.info(EXT_LOG_PREFIX + 'getClipboardContents');

    var emailSubject = document.querySelector('.hP').innerText;
    var emailUrl = emailUrlInput ? emailUrlInput.value : '';

    // Try to determine which email in the thread has focus. The email date to
    // use will be fetched from the focused email node instead of just selecting
    // the date from the first email in the thread.
    //
    // Try in this order:
    //   Last email that had the focus within.
    //
    //   Last in list of email nodes expanded:
    //     document.querySelectorAll('[role="list"] [aria-expanded="true"]')
    var emailNode;
    var emailNodeExpandedWithFocusWithin = document.querySelector('.__gmail-email-url__closest');
    if (emailNodeExpandedWithFocusWithin) {
        emailNode = emailNodeExpandedWithFocusWithin;
        DEBUG && console.log('using expanded email node with focus within', emailNode);
    } else {
        var emailNodesExpanded = document.querySelectorAll('[role="list"] [aria-expanded="true"]');
        if (emailNodesExpanded.length) {
            emailNode = emailNodesExpanded[emailNodesExpanded.length - 1];
            DEBUG && console.log('using last expanded email node', emailNode);
        } else {
            DEBUG && console.error('error: no expanded email nodes?');
        }
    }

    // Select the <span> containing the email date and use the date from the
    // title attribute. Example:
    //   <span class="g3" title="May 7, 2023, 5:47 PM" alt="May 7, 2023, 5:47 PM" role="gridcell" tabindex="-1">
    //     May 7, 2023, 5:47 PM (5 days ago)
    //   </span>
    var emailDateNode = emailNode.querySelector('[data-message-id] .g3');
    DEBUG && console.log('emailDateNode:', emailDateNode);

    var emailDateNodeDate = emailDateNode.getAttribute('title');
    DEBUG && console.log('emailDateNodeDate:', emailDateNodeDate);

    var emailDate = new Date(emailDateNodeDate);
    var emailDateFormatted = [
        [
            'January',
            'February',
            'March',
            'April',
            'May',
            'June',
            'July',
            'August',
            'September',
            'October',
            'November',
            'December',
        ][emailDate.getMonth()].substr(0, 3),
        ' ',
        emailDate.getDate() + ',',
        ' ',
        emailDate.getFullYear(),
        ', ',
        emailDate.getHours() > 12 ? emailDate.getHours() - 12 : emailDate.getHours(),
        ':',
        (emailDate.getMinutes().toString().length === 1 ? '0' : '') + emailDate.getMinutes(),
        ' ',
        emailDate.getHours() >= 12 ? 'pm' : 'am',
    ].join('');
    DEBUG && console.log('emailDateFormatted:', emailDateFormatted);

    // Copy permalink to email with bolded subject line by copying richtext to
    // clipboard (alongside plaintext):
    //   <strong>Email Subject Here</strong>
    //   https://mail.google.com/mail/u/0/#inbox/abc1234567890
    var richText = '<b>' + escapeHtml(emailSubject) + '</b> (' + emailDateFormatted + ')<br />' + '\n' + emailUrl + '';
    var plainText = emailSubject + ' (' + emailDateFormatted + ')' + '\n' + emailUrl + '';
    // DEBUG && console.log(richText);

    return { html: richText, plainText: plainText };
}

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

    DEBUG && console.groupEnd();
}

function onLocationHashChange() {
    DEBUG && console.info(EXT_LOG_PREFIX + 'onLocationHashChange');
    DEBUG && console.log(EXT_LOG_PREFIX + 'window.location:', window.location);
    DEBUG && console.log(EXT_LOG_PREFIX + 'window.location.hash:', window.location.hash);

    var emailId;
    if ((matches = window.location.hash.match(/^#(?:all|inbox|scheduled|sent)\/(\w{31,35})(?:\??|$)/))) {
        DEBUG && console.log(EXT_LOG_PREFIX + 'matches:', matches);
        emailId = matches[1];
    } else if ((matches = window.location.hash.match(/^#search\/.*\/(\w{31,35})(?:\??|$)/))) {
        DEBUG && console.log(EXT_LOG_PREFIX + 'matches:', matches);
        emailId = matches[1];
    } else if ((matches = window.location.hash.match(/^#label\/.*\/(\w{31,35})$/))) {
        DEBUG && console.log(EXT_LOG_PREFIX + 'matches:', matches);
        emailId = matches[1];

        // https://mail.google.com/mail/u/0/#label/MyLabel/[...]?compose=[...]
    } else if ((matches = window.location.hash.match(/^#label\/.*\/(\w{31,35})\?/))) {
        DEBUG && console.log(EXT_LOG_PREFIX + 'matches:', matches);
        emailId = matches[1];
    }

    var emailUrl = '';
    if (emailId) {
        emailUrl = 'https://mail.google.com/mail/u/0/#inbox/' + emailId;
    }
    DEBUG && console.log(EXT_LOG_PREFIX + 'emailUrl:', emailUrl);

    if (emailUrlInput) {
        emailUrlInput.value = emailUrl;

        // Hide input when url is empty.
        emailUrlInput.style.display = emailUrlInput.value === '' ? 'none' : '';
    }
}

window.addEventListener('hashchange', onLocationHashChange, false);
DEBUG && console.log(EXT_LOG_PREFIX + 'window.addEventListener hashchange added');

document.addEventListener('DOMContentLoaded', function () {
    DEBUG && console.info(EXT_LOG_PREFIX + 'DOMContentLoaded');
    main();
    onLocationHashChange();

    // Update last email within thread that had the last focus.
    document.addEventListener(
        'click',
        (event) => {
            // DEBUG && console.log('document clicked!', event);

            var target = event.target;
            var closestEmail = target.closest('[data-message-id]');
            // DEBUG && console.log('closestEmail:', closestEmail);

            if (closestEmail) {
                Array.from(document.querySelectorAll('[data-message-id]')).map((emailNode) =>
                    emailNode.classList.remove('__gmail-email-url__closest'),
                );
                closestEmail.classList.add('__gmail-email-url__closest');
            }
        },
        false,
    );
});
DEBUG && console.log(EXT_LOG_PREFIX + 'window.addEventListener DOMContentLoaded added');
