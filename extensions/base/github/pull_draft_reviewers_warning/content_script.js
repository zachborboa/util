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
    updateWarningBar(WARNING_ID, WARNING_TEXT, shouldWarn());
}

// Re-check whenever GitHub renders the sidebar late, updates it over its socket or navigates in-page.
// Watch class changes too: GitHub shows and hides its title bar by toggling a class.
new MutationObserver(updateWarning).observe(document.documentElement, {
    attributeFilter: ['class'],
    childList: true,
    subtree: true,
});
updateWarning();
