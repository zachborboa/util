// Share the sticky warning bar between the GitHub pull request scripts, which load after this file.
// Declare functions only, so the file can load twice on one page without a const clash.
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
function positionWarningBar(warningId) {
    const warning = document.getElementById(warningId);
    if (warning === null) {
        return;
    }
    warning.style.top = findTitleBarBottom() + 'px';
}

// Insert the warning above the pull request header, outside GitHub's React root so a re-render can't wipe it.
function addWarningBar(warningId, warningText) {
    const repoContent = document.getElementById('repo-content-pjax-container');
    if (repoContent === null) {
        return;
    }
    const warning = document.createElement('div');
    warning.id = warningId;
    warning.textContent = warningText;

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
    positionWarningBar(warningId);
}

// Show or clear the bar to match the page, keeping it under the title bar.
function updateWarningBar(warningId, warningText, isShown) {
    const warning = document.getElementById(warningId);
    if (isShown) {
        if (warning === null) {
            addWarningBar(warningId, warningText);
        } else if (warning.textContent !== warningText) {
            warning.textContent = warningText;
        }
    } else if (warning !== null) {
        warning.remove();
    }
    positionWarningBar(warningId);
}
