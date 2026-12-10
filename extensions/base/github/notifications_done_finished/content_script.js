// Add a button to GitHub's notifications page that marks every merged pull request's notification as done, on its own after a countdown or at once on click.
const DONE_FINISHED_BUTTON_ID = 'base-github-notifications-done-finished-button';
const DONE_FINISHED_LABEL_CLASS = 'base-github-notifications-done-finished-label';
const CANCEL_COUNTDOWN_BUTTON_ID = 'base-github-notifications-done-finished-cancel-button';

// Give enough time to read the count and reach Cancel before the merged rows clear.
const COUNTDOWN_SECONDS = 5;

let countdownSecondsLeft = null;
let countdownIntervalId = null;

// Remember the merged rows the countdown ran out or was cancelled on, so it starts over only for new ones.
// Track rows, not the URL: clearing rows pulls more up from the next page at the same URL.
const countdownEndedNotificationIds = new Set();

// Match the notifications page only; this script loads on all of GitHub so it survives GitHub's in-page navigation.
function isNotificationsPage() {
    return location.pathname === '/notifications';
}

// Tell merged rows by GitHub's merge icon, since the row carries no other merged marker.
function isFinishedRow(row) {
    return row.querySelector('.octicon-git-merge') !== null;
}

function isArchivedRow(row) {
    return row.classList.contains('notification-archived');
}

// Skip rows already marked done: GitHub keeps them in the list, hidden, until its next re-render.
function isFinishedNotDoneRow(row) {
    if (isArchivedRow(row)) {
        return false;
    }
    return isFinishedRow(row);
}

function findFinishedRows() {
    const finishedRows = [];
    for (const row of document.querySelectorAll('.js-notifications-list-item')) {
        if (isFinishedNotDoneRow(row)) {
            finishedRows.push(row);
        }
    }
    return finishedRows;
}

// Select exactly the merged rows, then press GitHub's own Done for the selection, so GitHub archives and removes them as if done by hand.
function markFinishedDone() {
    for (const row of document.querySelectorAll('.js-notifications-list-item')) {
        const checkbox = row.querySelector('.js-notification-bulk-action-check-item');

        // Click rather than set checked, so GitHub's selection count and toolbar follow along.
        if (checkbox.checked !== isFinishedNotDoneRow(row)) {
            checkbox.click();
        }
    }
    const doneSelectedButton = document.querySelector(
        '.js-notifications-mark-selected-actions form[action="/notifications/beta/archive"] button[type="submit"]',
    );
    if (doneSelectedButton === null) {
        console.warn('Done merged: found no Done button for the selected notifications');
        return;
    }
    doneSelectedButton.click();
}

function stopCountdown() {
    if (countdownIntervalId !== null) {
        clearInterval(countdownIntervalId);
    }
    countdownIntervalId = null;
    countdownSecondsLeft = null;
}

function endCountdown() {
    stopCountdown();
    for (const row of findFinishedRows()) {
        countdownEndedNotificationIds.add(row.dataset.notificationId);
    }
}

function isCountdownEndedForRows(finishedRows) {
    for (const row of finishedRows) {
        if (!countdownEndedNotificationIds.has(row.dataset.notificationId)) {
            return false;
        }
    }
    return true;
}

function tickCountdown() {
    countdownSecondsLeft -= 1;
    if (countdownSecondsLeft > 0) {
        updateDoneFinishedButton();
    } else {
        endCountdown();
        markFinishedDone();
    }
}

function startCountdown() {
    countdownSecondsLeft = COUNTDOWN_SECONDS;
    countdownIntervalId = setInterval(tickCountdown, 1000);
}

function markFinishedDoneNow() {
    endCountdown();
    markFinishedDone();
}

function cancelCountdown() {
    endCountdown();
    updateDoneFinishedButton();
}

function createCancelCountdownButton() {
    const cancelCountdownButton = document.createElement('button');
    cancelCountdownButton.id = CANCEL_COUNTDOWN_BUTTON_ID;
    cancelCountdownButton.type = 'button';
    cancelCountdownButton.className = 'btn btn-sm ml-1';
    cancelCountdownButton.title = 'Keep the merged pull requests listed';
    cancelCountdownButton.textContent = 'Cancel';
    cancelCountdownButton.addEventListener('click', cancelCountdown);
    return cancelCountdownButton;
}

// Run the countdown only while merged rows are listed and the tab is in view, so nothing clears unseen.
function updateCountdown(finishedRows) {
    if (finishedRows.length === 0) {
        stopCountdown();
    } else if (document.hidden) {
        stopCountdown();
    } else if (countdownIntervalId !== null) {
        return;
    } else if (!isCountdownEndedForRows(finishedRows)) {
        startCountdown();
    }
}

function buildDoneFinishedLabelText(finishedCount) {
    if (countdownSecondsLeft === null) {
        return `Done merged (${finishedCount})`;
    }
    return `Done merged (${finishedCount}) in ${countdownSecondsLeft}`;
}

// Lead the label with a copy of a merged row's icon, so the button's icon matches the list's shape and purple.
function createDoneFinishedButton(mergeIcon) {
    const icon = mergeIcon.cloneNode(true);
    icon.classList.add('mr-1');
    const label = document.createElement('span');
    label.className = DONE_FINISHED_LABEL_CLASS;

    const doneFinishedButton = document.createElement('button');
    doneFinishedButton.id = DONE_FINISHED_BUTTON_ID;
    doneFinishedButton.type = 'button';
    doneFinishedButton.className = 'btn btn-sm ml-3';
    doneFinishedButton.title = 'Mark every merged pull request on this page as done';
    doneFinishedButton.append(icon, label);
    doneFinishedButton.addEventListener('click', markFinishedDoneNow);
    return doneFinishedButton;
}

// Keep the count current and hide the button while no merged rows are listed; write only on change, since each write retriggers the observer.
function updateDoneFinishedButton() {
    if (!isNotificationsPage()) {
        stopCountdown();
        return;
    }
    const markAllActions = document.querySelector('.js-notifications-mark-all-actions');
    if (markAllActions === null) {
        return;
    }

    const finishedRows = findFinishedRows();
    let doneFinishedButton = document.getElementById(DONE_FINISHED_BUTTON_ID);
    if (doneFinishedButton === null) {
        // Wait for a merged row to copy the icon from; until one is listed the button would have nothing to do.
        if (finishedRows.length === 0) {
            return;
        }
        doneFinishedButton = createDoneFinishedButton(finishedRows[0].querySelector('.octicon-git-merge'));
        markAllActions.parentElement.append(doneFinishedButton);
    }
    let cancelCountdownButton = document.getElementById(CANCEL_COUNTDOWN_BUTTON_ID);
    if (cancelCountdownButton === null) {
        cancelCountdownButton = createCancelCountdownButton();
        doneFinishedButton.after(cancelCountdownButton);
    }
    const finishedCount = finishedRows.length;
    updateCountdown(finishedRows);
    const label = doneFinishedButton.querySelector(`.${DONE_FINISHED_LABEL_CLASS}`);
    const labelText = buildDoneFinishedLabelText(finishedCount);
    if (label.textContent !== labelText) {
        label.textContent = labelText;
    }
    const hidden = finishedCount === 0;
    if (doneFinishedButton.hidden !== hidden) {
        doneFinishedButton.hidden = hidden;
    }
    const cancelHidden = countdownSecondsLeft === null;
    if (cancelCountdownButton.hidden !== cancelHidden) {
        cancelCountdownButton.hidden = cancelHidden;
    }
}

// Re-add the button whenever GitHub re-renders the list or navigates to the notifications page.
// Watch class changes too, since marking a row done only swaps its class.
new MutationObserver(updateDoneFinishedButton).observe(document.documentElement, {
    attributeFilter: ['class'],
    childList: true,
    subtree: true,
});

// Pause the countdown while the tab is out of view and start it over on return.
document.addEventListener('visibilitychange', updateDoneFinishedButton);
updateDoneFinishedButton();
