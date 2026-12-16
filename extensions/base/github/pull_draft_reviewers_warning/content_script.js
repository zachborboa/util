// Warn on a draft pull request that already has reviewers: usually a forgotten Ready for review click, which keeps it out of their review queue.
const WARNING_ID = 'base-github-pull-draft-reviewers-warning';
const WARNING_TEXT = 'Warning: Mark ready for review (it already has reviewers)';

function isDraft() {
    return document.querySelector('[data-component="StateLabel"][data-status="draft"]') !== null;
}

// Skip a code owner GitHub holds back until the pull request is ready; the sidebar lists them, but their request hasn't gone out yet.
function isDeferredCodeOwner(reviewersForm, reviewer) {
    const deferredId = 'deferred-code-owner-rr-for-' + reviewer.dataset.assigneeName;
    return reviewersForm.querySelector('#' + CSS.escape(deferredId)) !== null;
}

// Skip a reviewer GitHub only suggests; the sidebar lists them under Suggestions with a Request button, but nobody has asked them to review.
function isSuggestedReviewer(reviewer) {
    return reviewer.parentElement.querySelector('.js-suggested-reviewer') !== null;
}

// Count people and teams only; the sidebar lists Copilot too, but Copilot has no review queue to miss the pull request in.
function hasHumanReviewer() {
    const reviewersForm = document.querySelector('form[aria-label="Select reviewers"]');
    if (reviewersForm === null) {
        return false;
    }
    for (const reviewer of reviewersForm.querySelectorAll('[data-assignee-name]')) {
        if (reviewer.dataset.hovercardType === 'copilot') {
            continue;
        } else if (isDeferredCodeOwner(reviewersForm, reviewer)) {
            continue;
        } else if (isSuggestedReviewer(reviewer)) {
            continue;
        }
        return true;
    }
    return false;
}

function isPinned(element) {
    const position = getComputedStyle(element).position;
    if (position === 'sticky') {
        return true;
    } else if (position === 'fixed') {
        return true;
    }
    return false;
}

// Find where GitHub's pinned pull request title bar ends; the bar has no height until the page header scrolls away.
function findTitleBarBottom() {
    for (const header of document.querySelectorAll('[class*="prc-PageHeader-PageHeader"]')) {
        if (isPinned(header)) {
            return Math.max(0, header.getBoundingClientRect().bottom);
        }
    }
    return 0;
}

// Stick the warning just under the title bar, so neither covers the other.
function positionWarning() {
    const warning = document.getElementById(WARNING_ID);
    if (warning === null) {
        return;
    }
    warning.style.top = findTitleBarBottom() + 'px';
}

// Insert the warning above the pull request header, outside GitHub's React root so a re-render can't wipe it.
function addWarning() {
    const repoContent = document.getElementById('repo-content-pjax-container');
    if (repoContent === null) {
        return;
    }
    const warning = document.createElement('div');
    warning.id = WARNING_ID;
    warning.textContent = WARNING_TEXT;

    // Use the emphasis shade, since the muted one is translucent in dark themes and the page would show through the pinned bar.
    warning.style.background = 'var(--bgColor-attention-emphasis, #9a6700)';
    warning.style.border = '2px solid var(--borderColor-attention-emphasis, #9a6700)';
    warning.style.borderRadius = '6px';
    warning.style.boxShadow = 'var(--shadow-floating-large, 0 8px 24px rgba(66, 74, 83, 0.3))';
    warning.style.color = 'var(--fgColor-onEmphasis, #ffffff)';
    warning.style.fontSize = '16px';
    warning.style.fontWeight = '600';
    warning.style.margin = '16px auto 0';
    warning.style.maxWidth = '1280px';
    warning.style.padding = '12px 16px';
    warning.style.position = 'sticky';

    // Stay under the title bar's layer, so the title bar wins any overlap while it slides in.
    warning.style.zIndex = '10';
    repoContent.prepend(warning);
    positionWarning();
}

function shouldWarn() {
    if (!isDraft()) {
        return false;
    } else if (!hasHumanReviewer()) {
        return false;
    }
    return true;
}

// Track the page live, so marking the pull request ready or removing the last reviewer clears the warning.
function updateWarning() {
    const warning = document.getElementById(WARNING_ID);
    if (shouldWarn()) {
        if (warning === null) {
            addWarning();
        }
    } else if (warning !== null) {
        warning.remove();
    }
    positionWarning();
}

// Re-check whenever GitHub renders the sidebar late, updates it over its socket or navigates in-page.
// Watch class changes too: GitHub shows and hides its title bar by toggling a class.
new MutationObserver(updateWarning).observe(document.documentElement, {
    attributeFilter: ['class'],
    childList: true,
    subtree: true,
});
updateWarning();
