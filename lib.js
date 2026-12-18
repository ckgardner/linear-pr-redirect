const PR_PATH = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)/;

/** Linear review URL for a GitHub PR page, or null if not a PR page. */
export function linearReviewUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.hostname !== 'github.com') return null;
  const match = PR_PATH.exec(url.pathname);
  if (!match) return null;
  const [, owner, repo, number] = match;
  // linear.review redirects to the PR's review page in your workspace.
  return `https://linear.review/${owner}/${repo}/pull/${number}`;
}

/** Only navigations that came from a link clicked outside GitHub are redirected. */
export function shouldRedirect({ url, transitionType, transitionQualifiers, previousUrl }) {
  if (!linearReviewUrl(url)) return false;
  // Escape hatch: append #gh to any PR URL to stay on GitHub.
  if (new URL(url).hash === '#gh') return false;
  // Chrome reports links opened by other apps (Slack, Claude) as start_page.
  if (transitionType !== 'link' && transitionType !== 'start_page') return false;
  const qualifiers = transitionQualifiers ?? [];
  if (qualifiers.includes('forward_back') || qualifiers.includes('from_address_bar')) {
    return false;
  }
  if (previousUrl) {
    try {
      if (new URL(previousUrl).hostname === 'github.com') return false;
    } catch {
      // unparseable previous URL: treat as external
    }
  }
  return true;
}

/** "owner/repo/number" for a GitHub or linear.review PR URL, or null. */
export function prKey(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.hostname !== 'github.com' && url.hostname !== 'linear.review') return null;
  const match = PR_PATH.exec(url.pathname);
  return match ? `${match[1]}/${match[2]}/${match[3]}`.toLowerCase() : null;
}

/** Base path of a Linear review page ("/<workspace>/review/<slug>"), or null. */
export function reviewPath(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.hostname !== 'linear.app') return null;
  return /^\/[^/]+\/review\/[^/]+/.exec(url.pathname)?.[0] ?? null;
}
