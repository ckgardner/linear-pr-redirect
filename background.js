import { linearReviewUrl, prKey, reviewPath, shouldRedirect } from './lib.js';

const MAX_REVIEWS = 300;
const lastUrlByTab = new Map();
// PR a tab is on its way to via linear.review, until Linear settles on a review page.
const pendingPrByTab = new Map();

// Wipes the API key and debug log stored by earlier versions.
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.clear());

chrome.tabs.onRemoved.addListener(tabId => {
  lastUrlByTab.delete(tabId);
  pendingPrByTab.delete(tabId);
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
  // Links opened from other apps (Slack, Claude) always get a fresh tab, so closing it is safe.
  if (details.transitionType === 'start_page') {
    const key = redirect
      ? prKey(url)
      : new URL(url).hostname === 'linear.app' && pendingPrByTab.get(tabId);
    if (key && (await focusOpenReview(key, tabId))) {
      chrome.tabs.remove(tabId);
      return;
    }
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
    return;
  }
  const path = reviewPath(url);
  if (!path) return;
  pendingPrByTab.delete(tabId);

  const { reviews = {} } = await chrome.storage.local.get('reviews');
  delete reviews[key];
  reviews[key] = path;
  const keys = Object.keys(reviews);
  keys.slice(0, keys.length - MAX_REVIEWS).forEach(k => delete reviews[k]);
  await chrome.storage.local.set({ reviews });
}

/** Focuses a tab already showing the PR's Linear review; false if there is none. */
async function focusOpenReview(key, newTabId) {
  const { reviews = {} } = await chrome.storage.local.get('reviews');
  const path = reviews[key];
  if (!path) return false;
  const base = `https://linear.app${path}`;
  const tabs = await chrome.tabs.query({ url: [base, `${base}/*`, `${base}?*`] });
  const tab = tabs.find(t => t.id !== newTabId);
  if (!tab) return false;
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  return true;
}
