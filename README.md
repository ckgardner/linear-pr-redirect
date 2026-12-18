# PR links → Linear

A Chrome extension that opens GitHub pull request links in [Linear's PR review](https://linear.app) page.

- **Redirects PR links opened from other apps.** A `github.com/<owner>/<repo>/pull/<n>` link clicked in Slack, Claude or another app opens at `linear.review/<owner>/<repo>/pull/<n>` instead. Linear then sends it on to the PR's review page in your workspace.
- **Reuses open tabs.** If that PR's Linear review is already open, Chrome switches to that tab and closes the new one, so you don't pile up duplicates. This works for links from other apps and for links in Chrome that open a new tab, and also while the first tab is still loading. The first time a link opens a review, the extension remembers which review page belongs to that PR, and it can reuse that tab from then on; reloading the extension keeps what it learned.
- **Leaves GitHub alone otherwise.** URLs you type or paste, links clicked on GitHub itself, and back/forward navigation stay on GitHub. Add `#gh` to the end of a PR URL to skip the redirect.

## Install

1. Clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repo folder.

After pulling changes, click **Reload** on the extension card.
