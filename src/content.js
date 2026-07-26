'use strict';

// Smoke test: unconditionally inject one extension-origin iframe into any
// github.com page. No URL matching, no link scanning - the only thing under
// test is whether GitHub's frame-src CSP allows a chrome-extension: frame.
(function () {
  var MARKER = 'data-gh-video-embed';

  if (!document.body) return;
  if (document.body.querySelector('iframe[' + MARKER + ']')) return;

  var iframe = document.createElement('iframe');
  iframe.setAttribute(MARKER, '1');
  iframe.src = chrome.runtime.getURL('src/player.html');
  iframe.style.width = '100%';
  iframe.style.maxWidth = '720px';
  iframe.style.aspectRatio = '16 / 9';
  iframe.style.border = '0';
  iframe.style.display = 'block';

  document.body.insertBefore(iframe, document.body.firstChild);
  console.log('[gh-video-embed] injected player iframe:', iframe.src);
})();
