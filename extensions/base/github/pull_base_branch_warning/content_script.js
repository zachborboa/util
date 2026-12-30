// Warn on an open pull request that merges into a branch other than the repository's default, so a merge into another pull request's branch never passes for one into the default.
// Scope the names in a function, since every content script on the page shares one global scope.
(() => {
    const WARNING_ID = 'base-github-pull-base-branch-warning';
    const PULL_PATH_PATTERN = /^\/[^/]+\/[^/]+\/pull\/\d+/;
    const BRANCH_PATH_PATTERN = /^\/([^/]+\/[^/]+)\/tree\/(.+)$/;

    // Remember each repository's default branch, holding null while it's being fetched or can't be found.
    const defaultBranches = new Map();

    // Skip drafts, which GitHub won't merge, as well as merged and closed pull requests.
    function isOpen() {
        return document.querySelector('[data-component="StateLabel"][data-status="pullOpened"]') !== null;
    }

    // Read the base from the header's first branch link, which names the base ahead of the head.
    // Read the link rather than its label, since a fork's pull request puts the owner in the label.
    function readBase() {
        const branchLink = document.querySelector('a[data-component="BranchName"]');
        if (branchLink === null) {
            return null;
        }
        const match = branchLink.pathname.match(BRANCH_PATH_PATTERN);
        if (match === null) {
            return null;
        }
        return {
            repository: match[1],
            branch: decodeURIComponent(match[2]),
        };
    }

    // Find the default branch in the JSON GitHub embeds in the page for its own React app.
    function findDefaultBranch(pageDocument, repository) {
        for (const script of pageDocument.querySelectorAll('script[data-target="react-app.embeddedData"]')) {
            const routes = JSON.parse(script.textContent).payload ?? {};
            for (const route of Object.values(routes)) {
                const candidate = route?.repository;
                if (!candidate?.defaultBranch) {
                    continue;
                } else if (candidate.ownerLogin + '/' + candidate.name === repository) {
                    return candidate.defaultBranch;
                }
            }
        }
        return null;
    }

    // Fetch the pull request's own page when the current one lacks the JSON, as after GitHub navigates in-page.
    async function fetchDefaultBranch(repository) {
        const pullPath = location.pathname.match(PULL_PATH_PATTERN)[0];
        try {
            const response = await fetch(pullPath, { headers: { Accept: 'text/html' } });
            const pullDocument = new DOMParser().parseFromString(await response.text(), 'text/html');
            defaultBranches.set(repository, findDefaultBranch(pullDocument, repository));
        } catch (error) {
            console.warn('Base branch warning: fetching the default branch failed', error);
        }
        if (defaultBranches.get(repository) === null) {
            console.warn('Base branch warning: no default branch found for "' + repository + '"');
            return;
        }
        updateWarning();
    }

    function getDefaultBranch(repository) {
        if (!defaultBranches.has(repository)) {
            const defaultBranch = findDefaultBranch(document, repository);
            defaultBranches.set(repository, defaultBranch);
            if (defaultBranch === null) {
                fetchDefaultBranch(repository);
            }
        }
        return defaultBranches.get(repository);
    }

    // Return the warning to show, or an empty string when the merge goes where expected.
    function getWarningText() {
        if (!PULL_PATH_PATTERN.test(location.pathname)) {
            return '';
        } else if (!isOpen()) {
            return '';
        }
        const base = readBase();
        if (base === null) {
            return '';
        }
        const defaultBranch = getDefaultBranch(base.repository);
        if (defaultBranch === null) {
            return '';
        } else if (base.branch === defaultBranch) {
            return '';
        }
        return 'Warning: Merges into "' + base.branch + '", not "' + defaultBranch + '"';
    }

    // Track the page live, so changing the base or merging updates the warning.
    function updateWarning() {
        const warningText = getWarningText();
        updateWarningBar(WARNING_ID, warningText, warningText !== '');
    }

    // Re-check whenever GitHub renders the header late, updates it over its socket or navigates in-page.
    // Watch class changes too: GitHub shows and hides its title bar by toggling a class.
    new MutationObserver(updateWarning).observe(document.documentElement, {
        attributeFilter: ['class', 'data-status', 'href'],
        childList: true,
        subtree: true,
    });
    updateWarning();
})();
