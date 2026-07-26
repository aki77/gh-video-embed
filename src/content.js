'use strict';

// Content script (classic, not a module), injected imperatively by
// src/background.js via chrome.scripting.executeScript. `src/match.js` is
// listed first in that call, so it has already populated
// `globalThis.__ghVideoEmbed` in this isolated world by the time this runs.
(function () {
  // background.js injects this script imperatively (see src/background.js)
  // and guards against re-injecting into the same tab, but this flag is a
  // second line of defense in case that guard is ever bypassed: without it, a
  // second injection would attach a second MutationObserver + message
  // listener onto the same page.
  if (globalThis.__ghVideoEmbedLoaded) return;
  globalThis.__ghVideoEmbedLoaded = true;

  const { toVideoUrl, MESSAGE_SOURCE } = globalThis.__ghVideoEmbed;

  const MARK = 'data-gh-video-embedded';
  // Skipping processed anchors in the selector rather than in JS: the whole
  // body is rescanned on every mutation, and on a busy PR the great majority
  // of matches are anchors we have already embedded.
  const UNPROCESSED_LINKS = `a[href]:not([${MARK}])`;
  const PLAYER = chrome.runtime.getURL('src/player.html');
  // Derived at runtime rather than hardcoded: the extension id (and therefore
  // the origin) differs between unpacked installs and the Web Store build.
  // getURL('') returns "chrome-extension://<id>/", so drop the trailing slash
  // to get the origin exactly as it appears in `MessageEvent.origin`.
  const EXT_ORIGIN = chrome.runtime.getURL('').slice(0, -1);

  // The iframes this script created. Used to identify the sender of a
  // postMessage by window identity (see the message listener below).
  const frames = new Set();

  // --- Unit A: link -> player replacement -----------------------------------

  function scan(root) {
    if (!root) return;

    // The `:not([MARK])` in the selector is what makes scan() idempotent, and
    // is the third layer of the MutationObserver loop guard below.
    for (const anchor of root.querySelectorAll(UNPROCESSED_LINKS)) {
      // `anchor.href` (the IDL attribute) is always an absolute URL, which is
      // what toVideoUrl requires; `getAttribute('href')` would not be.
      const videoUrl = toVideoUrl(anchor.href);
      if (videoUrl === null) continue;

      // Checked after toVideoUrl, not before: closest() walks ancestors to the
      // root, while toVideoUrl rejects the overwhelming majority of links
      // (navigation, mentions, issue refs) on a cheap extension test. This
      // keeps the ancestor walk to the handful of links that are real videos.
      //
      // Links inside code blocks and diffs are content being *displayed*, not
      // references to follow. Never rewrite them.
      if (anchor.closest('pre, code')) continue;

      embed(anchor, videoUrl);
    }
  }

  function embed(anchor, videoUrl) {
    // Mark before touching the DOM: the insertion below triggers mutation
    // records, and if anything re-entered scan() before the mark was set the
    // same anchor would be embedded twice.
    anchor.setAttribute(MARK, '1');

    const wrapper = document.createElement('div');
    wrapper.className = 'gh-video-embed';
    wrapper.setAttribute(MARK, '1');
    wrapper.style.margin = '8px 0';

    // Build the player URL with the URL API so the video URL is properly
    // percent-encoded as a query parameter (it can contain `?`, `&`, and
    // non-ASCII escapes). Never string-concatenate this.
    const playerUrl = new URL(PLAYER);
    playerUrl.searchParams.set('src', videoUrl);

    const iframe = document.createElement('iframe');
    iframe.src = playerUrl.toString();
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('loading', 'lazy');
    iframe.setAttribute('title', 'Video player');
    iframe.style.width = '100%';
    iframe.style.maxWidth = '720px';
    iframe.style.border = '0';
    iframe.style.display = 'block';
    // Initial ratio guess so the box has its final-ish size before metadata
    // arrives; this suppresses layout shift. Replaced by the real ratio via
    // the `resize` message.
    iframe.style.aspectRatio = '16 / 9';
    iframe.style.maxHeight = '80vh';

    // Move the original anchor rather than cloning it: keeping the exact node
    // preserves its href, any GitHub-attached behavior, and avoids
    // re-resolving a relative href.
    anchor.replaceWith(wrapper);
    wrapper.append(iframe, anchor);

    anchor.textContent = 'Open original file';
    anchor.style.display = 'inline-block';
    anchor.style.marginTop = '4px';
    anchor.style.fontSize = '12px';

    frames.add(iframe);
  }

  // --- Unit B: aspect-ratio resize via postMessage --------------------------

  function applyRatio(iframe, data) {
    const { width, height } = data;
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    if (width <= 0 || height <= 0) return;

    // Set `aspect-ratio`, not a pixel height. `width: 100%` stays in place, so
    // the box keeps the right shape through window resizes, sidebar collapse
    // and narrow/mobile widths without any further messages. A pixel height
    // computed from offsetWidth would go stale on every reflow.
    iframe.style.aspectRatio = `${width} / ${height}`;
  }

  window.addEventListener('message', (e) => {
    if (e.origin !== EXT_ORIGIN) return;

    const d = e.data;
    if (!d || d.source !== MESSAGE_SOURCE || d.type !== 'resize') return;

    // Match the sender by window identity, not by URL or index: URLs are not
    // unique (the same video can be linked twice on one page) and indices go
    // stale as GitHub re-renders. Only iframes this script created are in
    // `frames`, so nothing else on the page can be resized.
    for (const iframe of frames) {
      if (iframe.contentWindow === e.source) {
        applyRatio(iframe, d);
        break;
      }
    }
  });

  // --- Unit C: MutationObserver ---------------------------------------------

  let timer = null;

  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  });

  function run() {
    observer.disconnect();
    try {
      // Always rescan the whole body instead of diffing `addedNodes`: GitHub
      // re-renders large subtrees wholesale, so a diff-based approach drops
      // links. A full rescan is safe because MARK makes scan() idempotent.
      scan(document.body);
    } finally {
      connect();
    }
  }

  function connect() {
    // Deliberately no `attributes: true`. This script sets attributes (MARK)
    // and styles, so observing attributes would make our own writes the
    // genuine source of a feedback loop.
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // Infinite-loop avoidance rests on three independent layers:
  //   1. the observer is disconnected for the whole duration of scan(), so
  //      mutations we cause are never delivered to us;
  //   2. the 150ms debounce coalesces bursts and moves the work off the
  //      mutation microtask, so a mutation cannot synchronously re-enter;
  //   3. MARK makes scan() idempotent, so even if a mutation is missed the
  //      next pass converges instead of oscillating.
  //
  // Turbo events (`turbo:load` etc.) are intentionally not subscribed to:
  // `childList + subtree` on document.body already observes Turbo navigations
  // and "show hidden items" expansions as DOM changes, so they add no coverage
  // while adding a dependency on event names that may change.

  if (!document.body) return;
  run();
})();
