// Open the pull request itself when GitHub 404s its commit range, as it does after a force-push rewrites the range away.
const navigation = performance.getEntriesByType('navigation')[0];
if (navigation.responseStatus === 404) {
    location.replace(location.pathname.replace(/\/changes\/.*$/, '/'));
}

// Read the commit range page's route data from GitHub's embedded JSON, or null when the page carries none.
function readCommitRangeRoute() {
    const embeddedData = document.querySelector('script[data-target="react-app.embeddedData"]');
    if (embeddedData === null) {
        return null;
    }
    return JSON.parse(embeddedData.textContent).payload?.pullRequestsChangesWithRangeRoute ?? null;
}

// Match a range holding one merge commit that changes no files, as a clean merge of the base branch does.
function isEmptyMergeCommitRange(route) {
    if (route === null) {
        return false;
    } else if (route.comparison?.viewing !== 'COMMIT') {
        return false;
    } else if ((route.commit?.parents ?? []).length < 2) {
        return false;
    } else if (route.diffSummaries?.length !== 0) {
        return false;
    } else if (typeof route.urls?.changes !== 'string') {
        return false;
    }
    return true;
}

// Open the pull request's full changes when the range is an empty merge, as when the only push since the last review re-synced the base branch.
// Test GitHub's page data rather than its "No changes to show" text, so a rewording can't change what matches.
document.addEventListener('DOMContentLoaded', () => {
    const route = readCommitRangeRoute();
    if (isEmptyMergeCommitRange(route)) {
        location.replace(route.urls.changes);
    }
});
