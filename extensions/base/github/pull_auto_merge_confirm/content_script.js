// Click GitHub's Confirm auto-merge button as soon as Enable auto-merge opens it, so enabling auto-merge with the default commit message takes one click.
// Scope the names in a function, since every content script on the page shares one global scope.
(() => {
    const ENABLE_LABEL_PREFIX = 'Enable auto-merge';
    const CONFIRM_SELECTOR = 'button[data-telemetry-action="pull_requests.merge.enable_auto_merge"]';

    // Give up on the confirm button after this long; GitHub swaps it in well under a second when healthy.
    const CONFIRM_TIMEOUT_MS = 5000;

    // Match the Enable button by its label, since its telemetry action is shared with the button that opens a plain merge.
    function isEnableAutoMergeButton(button) {
        return button.textContent.trim().startsWith(ENABLE_LABEL_PREFIX);
    }

    function clickConfirmWhenShown() {
        const startedAt = Date.now();
        const timer = setInterval(function () {
            const confirmButton = document.querySelector(CONFIRM_SELECTOR);
            if (confirmButton !== null) {
                clearInterval(timer);
                confirmButton.click();
            } else if (Date.now() - startedAt > CONFIRM_TIMEOUT_MS) {
                clearInterval(timer);
                console.warn('Auto-merge confirm: "Confirm auto-merge" never showed');
            }
        }, 100);
    }

    function handleClick(event) {
        if (!(event.target instanceof Element)) {
            return;
        }
        const button = event.target.closest('button');
        if (button === null) {
            return;
        } else if (!isEnableAutoMergeButton(button)) {
            return;
        }
        clickConfirmWhenShown();
    }

    // Retire the copy already running when a new one loads, so an edit injected by debug_bridge/inject_content_script.sh replaces the installed copy.
    // Announce the retirement on the event every script shares, so the inject script can report whether a copy stepped aside.
    const RETIRE_EVENT = 'base-github-pull-auto-merge-confirm-retire';
    const RETIRED_EVENT = 'base-content-script-retired';
    document.dispatchEvent(new Event(RETIRE_EVENT));
    const retireController = new AbortController();
    function retire() {
        retireController.abort();
        document.dispatchEvent(new Event(RETIRED_EVENT));
    }
    document.addEventListener(RETIRE_EVENT, retire, { signal: retireController.signal });

    // Listen in the capture phase, so a click GitHub's React stops from bubbling still counts.
    document.addEventListener('click', handleClick, {
        capture: true,
        signal: retireController.signal,
    });
})();
