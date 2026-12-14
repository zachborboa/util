// Switch every YouTube video page into theater mode as it loads.
const THEATER_ATTRIBUTE = 'theater';
const WATCH_PAGE_PATH = '/watch';

// Give up on the player after this long; it renders within a few seconds on a healthy connection.
const PLAYER_TIMEOUT_MS = 15000;
const POLL_INTERVAL_MS = 250;

let pollInterval = null;

function enterTheaterMode() {
    clearInterval(pollInterval);
    if (location.pathname !== WATCH_PAGE_PATH) {
        return;
    }

    const startTime = Date.now();
    pollInterval = setInterval(() => {
        if (Date.now() - startTime >= PLAYER_TIMEOUT_MS) {
            console.warn('YouTube theater mode: player not found');
            clearInterval(pollInterval);
            return;
        }

        // Read the state off the page layout, since the button's labels change between YouTube deploys.
        const watchPage = document.querySelector('ytd-watch-flexy');
        const sizeButton = document.querySelector('.ytp-size-button');
        if (watchPage === null) {
            return;
        } else if (sizeButton === null) {
            return;
        } else if (watchPage.hasAttribute(THEATER_ATTRIBUTE)) {
            clearInterval(pollInterval);
            return;
        }

        // Click once, since the button toggles and a second click before the layout updates would undo the first.
        console.log('YouTube theater mode: entering theater mode');
        clearInterval(pollInterval);
        sizeButton.click();
    }, POLL_INTERVAL_MS);
}

// Check again after each in-page navigation, since YouTube opens a video without reloading the page.
document.addEventListener('yt-navigate-finish', enterTheaterMode);
enterTheaterMode();
