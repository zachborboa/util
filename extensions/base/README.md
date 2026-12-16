# Base

Always-on base extension.

- Auto-pin Gmail and Google Calendar tabs.
- Open chosen links in a background tab on a plain click, as Cmd(⌘) + click would, so focus stays on the page; each site's rule file names the links, which show a trailing open-in-new-tab icon and the alias cursor.
- Make Gmail suck less: restore the older, denser styling, show email bodies in a fixed-width font, and hide nags and AI Overview.
- Collapse Gmail's custom sidebar labels that have no unread mail, and point each label's link at its unread messages.
- Add a sticky bar above the Gmail inbox with a button per label (merged, approved) that picks rows carrying it.
  - Open a Gmail search for a label's inbox rows with its Search button, skipping the same labels its select button skips.
  - Turn off the select experiment below by setting `localStorage` key `base-gmail-triage-select-experiment` to `off` from the console, then refreshing the tab; it's on by default.
  - Select a label's rows on hover, archive them on click, and clear the selection by hovering Clear (select experiment).
  - Dim a label's button while no row carries it, so neither a hover nor a click does anything (select experiment).
  - Skip approved rows that also carry author or review-requested, since those may still need you.
  - Color each row's left edge by the label button that would pick it and count the rows left (select experiment).
  - Select the merged rows from the keyboard with * then M (select experiment).
- Show a link box at the top of an open Gmail thread or Google Doc that copies the subject or title in bold plus its link in one click; double-click hides the box for a minute.
- Open the pull request itself when a GitHub commit-range link (`/pull/<number>/changes/<sha>..<sha>`) points at commits a force-push rewrote away.
- Open a GitHub pull request's full changes when a commit-range link holds only a merge commit with no file changes, as a review link does when the only push since your last review merged in the base branch.
- Add an LGTM button beside Submit review on a GitHub pull request's changes page that approves with an `LGTM` comment in one click.
- Click Confirm auto-merge on a GitHub pull request as soon as Enable auto-merge opens it, so auto-merge with the default commit message takes one click.
- Jump between a GitHub pull request's changed files with J and K, so a review can go file by file from the keyboard.
- Go up from a GitHub pull request's changes to its Conversation tab with U.
- Make the frame follow the scroll on a GitHub pull request's changes by setting `localStorage` key `base-github-pull-file-cursor-scroll-framing` to `on` from the console; without it the frame stays on the file J, K, M or a click went to.
- Warn on a GitHub draft pull request that already has reviewers, since it stays out of their review queue until marked Ready for review; Copilot alone doesn't count.
- Hide GitHub's banner offering to stack a pull request with others, along with its Preview stack button.
- Add a Done finished button to GitHub's notifications page that marks every notification on the page needing no further action as done in one click.
  - Count an item as finished once it's merged, closed or closed as not planned.
  - Clear them on its own after a countdown shown on the button, which a Cancel button beside it stops for the rows then listed; finished rows pulled up from the next page start it over.
  - Run the countdown only while the tab is in view, starting it over on return, so nothing clears unseen.
- Select notifications on GitHub's notifications page from the keyboard.
  - Select every one with * then A.
  - Select the open (green) ones with * then O.
  - Select the closed (red) ones with * then C.
  - Select the merged (purple) ones with * then M.
- Open each notification on GitHub's notifications page in a background tab on a plain click, so the list stays in front.
- Open each pull request on GitHub's pull requests dashboard in a background tab on a plain click, so the list stays in front.
- Switch each YouTube video into theater mode as it opens, including videos opened from within YouTube.
