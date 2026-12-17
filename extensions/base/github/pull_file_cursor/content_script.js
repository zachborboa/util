// Jump between a pull request's changed files with J and K, so a reviewer can go file by file from the keyboard.
// Frame the file the reviewer clicks into, or the file being read as the page scrolls once scroll framing is on, so the reviewer always sees which file J and K count from.
// Mark the framed file as viewed and move on to the next unviewed file with M, so a review is one key per file.
// Go up to the pull request's Conversation tab with U, from the whole diff or a commit range alike.
// Leave the frame on the file J, K, M or a click went to while the reviewer scrolls, unless localStorage.setItem('base-github-pull-file-cursor-scroll-framing', 'on') turns scroll framing on; removeItem turns it back off.
// Scope the names in a function, since every content script on the page shares one global scope.
(() => {
    const CURSOR_CLASS = 'base-github-pull-file-cursor';
    const SCROLL_FRAMING_STORAGE_KEY = 'base-github-pull-file-cursor-scroll-framing';
    const FILE_SELECTOR = 'div[role="region"][id^="diff-"]:has([data-diff-header-wrapper])';
    const TOOLBAR_HEIGHT_PROPERTY = '--base-github-pull-file-cursor-toolbar-height';

    // Treat a file whose top sits this close to the toolbar as scrolled to its start, absorbing subpixel scroll rounding.
    const AT_START_TOLERANCE_PX = 2;

    // Match the changes page only; this script also loads on the other pull request tabs so it survives GitHub's in-page navigation.
    function isChangesPage() {
        return /^\/[^/]+\/[^/]+\/pull\/\d+\/changes/.test(location.pathname);
    }

    // Leave the keys to whatever the reviewer is typing into: a comment box, the file filter, a review dialog.
    function isTypingTarget(element) {
        if (element.isContentEditable) {
            return true;
        }
        return element.closest('input, textarea, select') !== null;
    }

    // Read the toolbar height from the stylesheet, which also uses it to scroll each file clear of the toolbar.
    function readToolbarHeight() {
        return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(TOOLBAR_HEIGHT_PROPERTY));
    }

    // Find the file being read: the first one still showing below the toolbar, wherever the reviewer scrolled.
    function findCurrentFileIndex(files, toolbarHeight) {
        for (let index = 0; index < files.length; index++) {
            if (files[index].getBoundingClientRect().bottom > toolbarHeight) {
                return index;
            }
        }
        return files.length - 1;
    }

    // Find the framed file, which J and K step from even where the page is too short to scroll it to the top.
    function findCursorIndex(files, toolbarHeight) {
        for (let index = 0; index < files.length; index++) {
            if (files[index].classList.contains(CURSOR_CLASS)) {
                return index;
            }
        }
        return findCurrentFileIndex(files, toolbarHeight);
    }

    // Measure how much farther down the page can still scroll.
    function readScrollRoomBelow() {
        return document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
    }

    // Pick the file a key press goes to, so K first returns to the start of a file the reviewer is partway through.
    // Bring a framed file still below the toolbar up to its start with J first, like the first file under the header.
    function findTargetIndex(files, step) {
        const toolbarHeight = readToolbarHeight();
        const index = findCursorIndex(files, toolbarHeight);
        const offset = files[index].getBoundingClientRect().top - toolbarHeight;

        // Skip a file the page has no room left to scroll up, so J never sticks near the bottom of a short diff.
        const canScrollUpToStart = offset > AT_START_TOLERANCE_PX && readScrollRoomBelow() > AT_START_TOLERANCE_PX;
        if (step < 0 && offset < -AT_START_TOLERANCE_PX) {
            return index;
        } else if (step > 0 && canScrollUpToStart) {
            return index;
        }
        return index + step;
    }

    // Strip the changes tab, and any commit range after it, leaving the pull request's own address.
    function goUpToPullRequest() {
        location.assign(location.pathname.replace(/\/changes(\/.*)?$/, ''));
    }

    // Move the cursor class onto one file, clearing it from every other.
    function markFile(targetFile) {
        for (const file of document.querySelectorAll(`.${CURSOR_CLASS}`)) {
            file.classList.remove(CURSOR_CLASS);
        }
        targetFile.classList.add(CURSOR_CLASS);
    }

    // Frame a file and scroll it to the top, keeping the frame there when the page runs out of room to scroll.
    function scrollToFile(targetFile) {
        markFile(targetFile);
        targetFile.scrollIntoView({ block: 'start' });
    }

    function moveCursor(step) {
        forgetReviewerScroll();
        const files = [...document.querySelectorAll(FILE_SELECTOR)];
        if (files.length === 0) {
            return;
        }

        const targetIndex = Math.min(Math.max(findTargetIndex(files, step), 0), files.length - 1);
        scrollToFile(files[targetIndex]);
    }

    // Frame the file being read wherever the reviewer scrolled.
    function markCurrentFile() {
        if (!isChangesPage()) {
            return;
        }

        const files = [...document.querySelectorAll(FILE_SELECTOR)];
        if (files.length === 0) {
            return;
        }

        const currentFile = files[findCurrentFileIndex(files, readToolbarHeight())];
        if (currentFile.classList.contains(CURSOR_CLASS)) {
            return;
        }
        markFile(currentFile);
    }

    // Re-mark at most once per frame, since a scroll fires many events between paints.
    let isMarkScheduled = false;
    function scheduleMarkCurrentFile() {
        if (isMarkScheduled) {
            return;
        }
        isMarkScheduled = true;
        requestAnimationFrame(function () {
            isMarkScheduled = false;
            markCurrentFile();
        });
    }

    // Track whether a scroll is the reviewer's, so the scroll the browser makes when a viewed file collapses never pulls the frame off the file J, K or M went to.
    let isReviewerScroll = false;
    function noteReviewerScroll() {
        isReviewerScroll = true;
    }

    function forgetReviewerScroll() {
        isReviewerScroll = false;
    }

    // Treat the keys the browser scrolls the page with as the reviewer scrolling.
    const SCROLL_KEYS = new Set([' ', 'ArrowDown', 'ArrowUp', 'End', 'Home', 'PageDown', 'PageUp']);
    function noteScrollKey(event) {
        if (!SCROLL_KEYS.has(event.key)) {
            return;
        } else if (isTypingTarget(event.target)) {
            return;
        }
        noteReviewerScroll();
    }

    // Treat a press on the page's own scrollbar, which lands on the root element, as the reviewer scrolling.
    function noteScrollbarPress(event) {
        if (event.target !== document.documentElement) {
            return;
        }
        noteReviewerScroll();
    }

    function handleScroll() {
        if (!isReviewerScroll) {
            return;
        } else if (!isScrollFramingOn()) {
            return;
        }
        scheduleMarkCurrentFile();
    }

    // Read the setting on every scroll, so flipping it from the console takes effect without a reload.
    function isScrollFramingOn() {
        return localStorage.getItem(SCROLL_FRAMING_STORAGE_KEY) === 'on';
    }

    // Frame the file the reviewer clicks into, so J, K and M count from the file they are working in.
    function markClickedFile(event) {
        if (!isChangesPage()) {
            return;
        } else if (!(event.target instanceof Element)) {
            return;
        }

        const clickedFile = event.target.closest(FILE_SELECTOR);
        if (clickedFile === null) {
            return;
        } else if (clickedFile.classList.contains(CURSOR_CLASS)) {
            return;
        }
        markFile(clickedFile);
    }

    // Find the toggle GitHub puts in a file's header to mark the file viewed.
    function findViewedButton(file) {
        for (const button of file.querySelectorAll('[data-diff-header-wrapper] button[aria-pressed]')) {
            if (button.textContent.trim() === 'Viewed') {
                return button;
            }
        }
        return null;
    }

    // Find the first file after the given index still waiting on review, skipping files already marked viewed.
    function findNextUnviewedFile(files, index) {
        for (const file of files.slice(index + 1)) {
            const viewedButton = findViewedButton(file);
            if (viewedButton === null) {
                continue;
            } else if (viewedButton.getAttribute('aria-pressed') === 'false') {
                return file;
            }
        }
        return undefined;
    }

    // Mark the framed file as viewed, then go to the next unviewed file, staying put when none is left below.
    function markViewedAndAdvance() {
        forgetReviewerScroll();
        const files = [...document.querySelectorAll(FILE_SELECTOR)];
        if (files.length === 0) {
            return;
        }

        const index = findCursorIndex(files, readToolbarHeight());
        const nextFile = findNextUnviewedFile(files, index);
        const viewedButton = findViewedButton(files[index]);
        if (viewedButton === null) {
            return;
        } else if (viewedButton.getAttribute('aria-pressed') === 'false') {
            viewedButton.click();
        }

        if (nextFile === undefined) {
            return;
        }

        // Scroll a frame later, once GitHub has collapsed the viewed file and pulled the next one up.
        requestAnimationFrame(function () {
            scrollToFile(nextFile);
        });
    }

    // "j" - Go to the next file.
    // "k" - Go to the start of the current file, or the previous file when already there.
    // "m" - Mark the current file viewed and go to the next unviewed file.
    // "u" - Go up to the pull request's Conversation tab.
    function handleKeydown(event) {
        if (!isChangesPage()) {
            return;
        } else if (event.defaultPrevented) {
            return;
        } else if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
            return;
        } else if (isTypingTarget(event.target)) {
            return;
        }

        if (event.key === 'j') {
            event.preventDefault();
            moveCursor(1);
        } else if (event.key === 'k') {
            event.preventDefault();
            moveCursor(-1);
        } else if (event.key === 'm') {
            event.preventDefault();
            markViewedAndAdvance();
        } else if (event.key === 'u') {
            event.preventDefault();
            goUpToPullRequest();
        }
    }

    // Retire the copy already running when a new one loads, so an edit injected by debug_bridge/inject_content_script.sh replaces the installed copy.
    // Announce the retirement on the event every script shares, so the inject script can report whether a copy stepped aside.
    const RETIRE_EVENT = 'base-github-pull-file-cursor-retire';
    const RETIRED_EVENT = 'base-content-script-retired';
    document.dispatchEvent(new Event(RETIRE_EVENT));
    const retireController = new AbortController();
    function retire() {
        retireController.abort();
        document.dispatchEvent(new Event(RETIRED_EVENT));
    }
    document.addEventListener(RETIRE_EVENT, retire, { signal: retireController.signal });

    document.addEventListener('keydown', handleKeydown, { signal: retireController.signal });

    // Listen in the capture phase, so a click GitHub stops from bubbling still moves the frame.
    document.addEventListener('click', markClickedFile, { capture: true, signal: retireController.signal });
    document.addEventListener('keydown', noteScrollKey, { signal: retireController.signal });
    document.addEventListener('pointerdown', noteScrollbarPress, { signal: retireController.signal });
    window.addEventListener('wheel', noteReviewerScroll, { passive: true, signal: retireController.signal });
    window.addEventListener('touchmove', noteReviewerScroll, { passive: true, signal: retireController.signal });
    window.addEventListener('scroll', handleScroll, { passive: true, signal: retireController.signal });
    window.addEventListener('scrollend', forgetReviewerScroll, { signal: retireController.signal });
    scheduleMarkCurrentFile();
})();
