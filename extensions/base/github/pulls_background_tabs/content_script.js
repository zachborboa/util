// Open each pull request on GitHub's pull requests dashboard (/pulls, its inbox and its tabs) in a background tab, so the list stays put while a review queue gets opened.
// Match the title links by the dashboard's test id and the links' hovercard type, since the React list's class names change with each GitHub build and the inbox's titles carry no test id of their own.
// Scope the names in a block, since every content script on the page shares one global scope.
{
    const dashboardTitleLinks = '[data-testid="pulls-dashboard-surface-layout"] a[data-hovercard-type="pull_request"]';
    openClicksInBackgroundTabs(dashboardTitleLinks);
}
