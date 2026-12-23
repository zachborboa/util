// Open a Gmail label view as that label's inbox search, so a click on a row's label chip shows only the mail still in the inbox.
// Leave typed searches alone; they run as typed.

const RETIRE_EVENT = 'base-gmail-label-inbox-scope-retire';
const RETIRED_EVENT = 'base-content-script-retired';
const LABEL_ROUTE = '#label/';
const SEARCH_ROUTE = '#search/';
const INBOX_TERM = 'in:inbox';

// Read the label out of a bare label view, or null for any other route; a label view with an open thread carries a second "/" segment.
function currentLabel() {
    const hash = location.hash;
    if (!hash.startsWith(LABEL_ROUTE)) {
        return null;
    }
    const encoded = hash.slice(LABEL_ROUTE.length);
    if (encoded.includes('/')) {
        return null;
    } else if (encoded === '') {
        return null;
    }
    return decodeURIComponent(encoded.replaceAll('+', ' '));
}

// Spell a label the way Gmail's search operator expects, with each space and nesting "/" as "-".
function labelSearchTerm(label) {
    return `label:${label.toLowerCase().replaceAll(' ', '-').replaceAll('/', '-')}`;
}

// Write Gmail's own search route, which spells each space as "+", replacing the history entry so Back skips the label view.
function scopeCurrentLabel() {
    const label = currentLabel();
    if (label === null) {
        return;
    }
    const query = `${labelSearchTerm(label)} ${INBOX_TERM}`;
    const encoded = encodeURIComponent(query).replaceAll('%20', '+');
    location.replace(`${SEARCH_ROUTE}${encoded}`);
}

const retireController = new AbortController();

function retire() {
    retireController.abort();
    document.dispatchEvent(new Event(RETIRED_EVENT));
}

// Retire any copy already running before listening, so a re-injected edit replaces it.
document.dispatchEvent(new Event(RETIRE_EVENT));
document.addEventListener(RETIRE_EVENT, retire, { signal: retireController.signal });
window.addEventListener('hashchange', scopeCurrentLabel, { signal: retireController.signal });

scopeCurrentLabel();
