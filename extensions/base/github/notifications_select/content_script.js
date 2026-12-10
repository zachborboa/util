// Add "*" shortcuts to GitHub's notifications page that select the listed notifications, all of them or by state.

// Give a reader time to reach the second key after "*", without letting a stray "*" arm a much later one.
const CHORD_TIMEOUT_MS = 1500;

let starPressedAt = null;

// Match the notifications page only; this script loads on all of GitHub so it survives GitHub's in-page navigation.
function isNotificationsPage() {
    return location.pathname === '/notifications';
}

function isTypingTarget(element) {
    if (element.isContentEditable) {
        return true;
    }
    return element.closest('input, textarea, select') !== null;
}

function isStarArmed() {
    if (starPressedAt === null) {
        return false;
    }
    return Date.now() - starPressedAt <= CHORD_TIMEOUT_MS;
}

function isEveryRow(row) {
    return true;
}

// Tell a row's state by the color class GitHub puts on its icon, so issues and pull requests in one state match alike.
function isOpenRow(row) {
    return row.querySelector('.octicon.color-fg-open') !== null;
}

function isClosedRow(row) {
    return row.querySelector('.octicon.color-fg-closed') !== null;
}

function isMergedRow(row) {
    return row.querySelector('.octicon.color-fg-done') !== null;
}

// Select exactly the rows that match, clearing the rest, so each chord leaves a known selection.
// Skip rows already marked done: GitHub keeps them in the list, hidden, until its next re-render.
function selectNotifications(isWanted) {
    for (const row of document.querySelectorAll('.js-notifications-list-item')) {
        if (row.classList.contains('notification-archived')) {
            continue;
        }
        const checkbox = row.querySelector('.js-notification-bulk-action-check-item');

        // Click rather than set checked, so GitHub's selection count and toolbar follow along.
        if (checkbox.checked !== isWanted(row)) {
            checkbox.click();
        }
    }
}

// "*" then "a" - Select every notification on the page.
// "*" then "o" - Select the open ones (green).
// "*" then "c" - Select the closed ones (red).
// "*" then "m" - Select the merged ones (purple).
const ROW_FILTER_BY_KEY = new Map([
    ['a', isEveryRow],
    ['c', isClosedRow],
    ['m', isMergedRow],
    ['o', isOpenRow],
]);

function handleKeydown(event) {
    if (!isNotificationsPage()) {
        return;
    } else if (event.defaultPrevented) {
        return;
    } else if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
    } else if (isTypingTarget(event.target)) {
        return;
    }

    // Allow Shift, since typing "*" takes it.
    if (event.key === '*') {
        event.preventDefault();
        starPressedAt = Date.now();
        return;
    }

    // Disarm on any other key, so "*" only ever pairs with the key right after it.
    const starArmed = isStarArmed();
    starPressedAt = null;
    const isWanted = ROW_FILTER_BY_KEY.get(event.key);
    if (isWanted === undefined) {
        return;
    } else if (!starArmed) {
        return;
    }
    event.preventDefault();
    selectNotifications(isWanted);
}

document.addEventListener('keydown', handleKeydown);
