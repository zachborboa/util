// Open each pull request on GitHub's pull request lists (the /pulls dashboard with its inbox and tabs, and each repository's pull list) in a background tab, so the list stays put while a review queue gets opened.
// Match title links by test id and hovercard type, since the React lists' class names change with each GitHub build.
// Scope the names in a block, since every content script on the page shares one global scope.
{
    // Scope the dashboard's links by its layout's test id, since the inbox's titles carry no test id of their own.
    const dashboardTitleLinks = '[data-testid="pulls-dashboard-surface-layout"] a[data-hovercard-type="pull_request"]';

    // Require the pull request hovercard type, so issue titles sharing the repository list's test id stay out.
    const repositoryTitleLinks = 'a[data-testid="listitem-title-link"][data-hovercard-type="pull_request"]';
    openClicksInBackgroundTabs(`${dashboardTitleLinks}, ${repositoryTitleLinks}`);
}
