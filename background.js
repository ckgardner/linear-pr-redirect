import { linearReviewUrl, prKey, reviewPath, shouldRedirect } from './lib.js';

const MAX_REVIEWS = 300;
const lastUrlByTab = new Map();
// PR a tab is on its way to via linear.review, until Linear settles on a review page.
const pendingPrByTab = new Map();
// Tabs opened just for a PR link; closed on arrival if that review is already open elsewhere.
const freshTabs = new Set();

// Wipes the API key and debug log stored by earlier versions, keeping learned reviews.
chrome.runtime.onInstalled.addListener(async () => {
  const stale = Object.keys(await chrome.storage.local.get(null)).filter(k => k !== 'reviews');
  await chrome.storage.local.remove(stale);
});

chrome.tabs.onRemoved.addListener(tabId => {
  lastUrlByTab.delete(tabId);
  pendingPrByTab.delete(tabId);
  freshTabs.delete(tabId);
});

chrome.webNavigation.onBeforeNavigate.addListener(({ frameId, tabId, url }) => {
  if (frameId !== 0 || new URL(url).hostname !== 'linear.review') return;
  const key = prKey(url);
  if (key) pendingPrByTab.set(tabId, key);
});

chrome.webNavigation.onCommitted.addListener(async details => {
  if (details.frameId !== 0) return;
  const { tabId, url } = details;
  const previousUrl = lastUrlByTab.get(tabId);
  lastUrlByTab.set(tabId, url);

  const redirect = shouldRedirect({ ...details, previousUrl });
  if (await isFreshTab(details, previousUrl)) {
    const key = redirect
      ? prKey(url)
      : new URL(url).hostname === 'linear.app' && pendingPrByTab.get(tabId);
    if (key && (await focusOpenReview(key, tabId))) {
      chrome.tabs.remove(tabId);
      return;
    }
    if (key) freshTabs.add(tabId);
  }

  if (redirect) {
    chrome.tabs.update(tabId, { url: linearReviewUrl(url) });
    return;
  }
  learnReview(tabId, url);
});

// Linear routes from linear.app/ to the review page client-side.
chrome.webNavigation.onHistoryStateUpdated.addListener(({ frameId, tabId, url }) => {
  if (frameId === 0) learnReview(tabId, url);
});

async function learnReview(tabId, url) {
  const key = pendingPrByTab.get(tabId);
  if (!key) return;
  const host = new URL(url).hostname;
  if (host !== 'linear.app' && host !== 'linear.review') {
    pendingPrByTab.delete(tabId);
    freshTabs.delete(tabId);
    return;
  }
  const path = reviewPath(url);
  if (!path) return;
  pendingPrByTab.delete(tabId);

  const existing = freshTabs.delete(tabId) && (await findTabAt(path, tabId));
  if (existing) {
    await focusTab(existing);
    chrome.tabs.remove(tabId);
  }

  const { reviews = {} } = await chrome.storage.local.get('reviews');
  delete reviews[key];
  reviews[key] = path;
  const keys = Object.keys(reviews);
  keys.slice(0, keys.length - MAX_REVIEWS).forEach(k => delete reviews[k]);
  await chrome.storage.local.set({ reviews });
}

/**
 * True if this navigation opened a tab with nothing else in it, so closing it loses nothing:
 * a link from another app (Slack, Claude), or a link in Chrome that opened a new tab.
 */
async function isFreshTab({ tabId, transitionType }, previousUrl) {
  if (transitionType === 'start_page') return true;
  if (transitionType !== 'link' || previousUrl) return false;
  try {
    const tab = await chrome.tabs.get(tabId);
    return tab.openerTabId !== undefined;
  } catch {
    return false;
  }
}

/** Focuses a tab already showing, or still loading, the PR's Linear review; false if there is none. */
async function focusOpenReview(key, newTabId) {
  const tab = (await findLoadingReviewTab(key, newTabId)) ?? (await findOpenReviewTab(key, newTabId));
  if (!tab) return false;
  await focusTab(tab);
  return true;
}

async function focusTab(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

async function findLoadingReviewTab(key, newTabId) {
  for (const [tabId, pendingKey] of pendingPrByTab) {
    if (tabId === newTabId || pendingKey !== key) continue;
    try {
      return await chrome.tabs.get(tabId);
    } catch {
      pendingPrByTab.delete(tabId);
    }
  }
  return undefined;
}

async function findOpenReviewTab(key, newTabId) {
  const { reviews = {} } = await chrome.storage.local.get('reviews');
  return reviews[key] ? findTabAt(reviews[key], newTabId) : undefined;
}

/** Another tab showing the Linear review at `path`. */
async function findTabAt(path, excludeTabId) {
  const base = `https://linear.app${path}`;
  const tabs = await chrome.tabs.query({ url: [base, `${base}/*`, `${base}?*`] });
  return tabs.find(t => t.id !== excludeTabId);
}
