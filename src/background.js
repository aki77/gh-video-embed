'use strict';

// GitHub's Turbo navigation rewrites the URL via history.pushState instead of
// a full document load, so Chrome's declarative `content_scripts.matches`
// only ever fires on the tab's *first* matching load. A user who opens a
// non-matching page (e.g. the repo root) and then Turbo-navigates into a PR
// never gets the content script injected. To cover that, injection is done
// imperatively here, keyed off `tabs.onUpdated`'s `url` field, which fires on
// Turbo's pushState navigations too.
//
// Scoped to PR/Issue/Actions-run pages only (not all of github.com):
// injecting into every page would run the video-link scan on file trees,
// diffs, etc. where it is not wanted.
const TARGET_PATH = /^\/[^/]+\/[^/]+\/(pull|issues|actions\/runs)\/./;

const injected = new Set();

function isTarget(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.origin === 'https://github.com' && TARGET_PATH.test(u.pathname);
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!changeInfo.url) return;
  if (!isTarget(changeInfo.url)) {
    injected.delete(tabId);
    return;
  }

  // content.js itself is idempotent per-DOM (MARK attribute), but the
  // injection call is not: executeScript re-running match.js/content.js on
  // every Turbo pushState within the same tab would rebuild the MutationObserver
  // redundantly. Track by tabId and let the tab's own navigation away (handled
  // above) clear the guard.
  if (injected.has(tabId)) return;
  injected.add(tabId);

  chrome.scripting
    .executeScript({
      target: { tabId },
      files: ['src/match.js', 'src/content.js'],
    })
    .catch((err) => {
      injected.delete(tabId);
      console.warn('[gh-video-embed] injection failed', err);
    });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  injected.delete(tabId);
});
