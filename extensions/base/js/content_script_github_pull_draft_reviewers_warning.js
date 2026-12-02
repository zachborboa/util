// Warn on a draft pull request that already has reviewers: usually a forgotten Ready for review click, which keeps it out of their review queue.
const WARNING_ID = 'base-github-pull-draft-reviewers-warning';
const WARNING_TEXT = 'Draft with reviewers: it stays out of their review queue until you mark it Ready for review.';

function isDraft() {
    return document.querySelector('[data-component="StateLabel"][data-status="draft"]') !== null;
}

// Count people and teams only; the sidebar lists Copilot too, but Copilot has no review queue to miss the pull request in.
function hasHumanReviewer() {
    for (const reviewer of document.querySelectorAll('form[aria-label="Select reviewers"] [data-assignee-name]')) {
        if (reviewer.dataset.hovercardType !== 'copilot') {
            return true;
        }
    }
    return false;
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
    warning.style.background = 'var(--bgColor-attention-muted, #fff8c5)';
    warning.style.border = '2px solid var(--borderColor-attention-emphasis, #9a6700)';
    warning.style.borderRadius = '6px';
    warning.style.color = 'var(--fgColor-default, #1f2328)';
    warning.style.fontSize = '16px';
    warning.style.fontWeight = '600';
    warning.style.margin = '16px auto 0';
    warning.style.maxWidth = '1280px';
    warning.style.padding = '12px 16px';
    repoContent.prepend(warning);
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
}

// Re-check whenever GitHub renders the sidebar late, updates it over its socket or navigates in-page.
new MutationObserver(updateWarning).observe(document.documentElement, {
    childList: true,
    subtree: true,
});
updateWarning();
