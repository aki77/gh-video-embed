'use strict';

// Extension-origin player page. Loaded in an iframe by src/content.js.
//
// The reason this page exists at all: github.com's CSP `media-src` does not
// include raw.githubusercontent.com, so a <video> in the page document cannot
// load the file. Inside a chrome-extension: iframe, this extension's own
// `extension_pages` CSP applies instead.
(function () {
  const { toVideoUrl } = globalThis.__ghVideoEmbed;

  const PARENT_ORIGIN = 'https://github.com';
  const FALLBACK_WIDTH = 16;
  const FALLBACK_HEIGHT = 9;
  const WATCHDOG_MS = 15000;

  const video = document.getElementById('v');
  const err = document.getElementById('err');

  const dark =
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-color-scheme: dark)').matches;

  document.body.style.margin = '0';
  document.body.style.background = '#000';
  document.body.style.color = dark ? '#e6edf3' : '#f0f6fc';
  document.body.style.font =
    '13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  video.style.display = 'block';
  video.style.width = '100%';
  video.style.height = '100%';

  err.style.margin = '0';
  err.style.padding = '12px';
  err.style.lineHeight = '1.6';

  let notified = false;
  let watchdog = null;

  // Fire-and-forget, child -> parent only. targetOrigin is pinned to
  // github.com rather than '*' so the message is never delivered to an
  // unexpected embedder.
  function sendResize(width, height) {
    if (notified) return;
    notified = true;
    clearTimeout(watchdog);

    parent.postMessage(
      { source: 'gh-video-embed', type: 'resize', width, height },
      PARENT_ORIGIN
    );
  }

  function showError(message) {
    err.textContent = message;
    err.hidden = false;
    video.hidden = true;
  }

  // 1. Read the requested video URL from the query string.
  const requested = new URL(location.href).searchParams.get('src');

  // 2. Re-validate with the same toVideoUrl the content script used. This page
  //    is web-accessible, so any page on github.com can frame it with an
  //    arbitrary `src`. Re-validating confines playback to GitHub-hosted
  //    media. On failure we stop without ever assigning video.src.
  const validated = toVideoUrl(requested);

  if (validated === null) {
    console.warn('[gh-video-embed] rejected src parameter:', requested);
    showError('再生できない URL です。');
    sendResize(FALLBACK_WIDTH, FALLBACK_HEIGHT);
    return;
  }

  video.addEventListener('loadedmetadata', () => {
    const w = video.videoWidth;
    const h = video.videoHeight;

    // 0x0 means audio-only or an undecodable video track; fall back to 16:9
    // rather than sending a degenerate ratio.
    if (w > 0 && h > 0) {
      sendResize(w, h);
    } else {
      sendResize(FALLBACK_WIDTH, FALLBACK_HEIGHT);
    }
  });

  video.addEventListener('error', () => {
    const code = video.error ? video.error.code : 0;
    const detail = video.error && video.error.message ? video.error.message : '';

    let message;
    switch (code) {
      case 1: // MEDIA_ERR_ABORTED
        message = '読み込みが中断されました。';
        break;
      case 2: // MEDIA_ERR_NETWORK
        message = 'ネットワークエラーで読み込めませんでした。';
        break;
      case 3: // MEDIA_ERR_DECODE
        message = '動画のデコードに失敗しました。下の「元のファイルを開く」から確認してください。';
        break;
      case 4: // MEDIA_ERR_SRC_NOT_SUPPORTED
        // The common real-world case: a .mov carrying ProRes or HEVC, which
        // Chrome cannot decode even though the file downloads fine.
        message =
          'この形式は Chrome で再生できません（.mov の ProRes / HEVC など）。下の「元のファイルを開く」からダウンロードして確認してください。';
        break;
      default:
        message = '動画を読み込めませんでした。下の「元のファイルを開く」から確認してください。';
    }

    console.warn(
      '[gh-video-embed] playback error',
      'code=' + code,
      'message=' + (detail || '(none)'),
      'src=' + validated
    );

    showError(message);
    sendResize(FALLBACK_WIDTH, FALLBACK_HEIGHT);
  });

  // 6. If metadata never arrives (stalled request, huge file, silent failure),
  //    still give the parent a ratio so an unsized empty box does not linger.
  watchdog = setTimeout(() => {
    if (notified) return;
    console.warn(
      '[gh-video-embed] metadata watchdog fired after ' + WATCHDOG_MS + 'ms',
      'src=' + validated
    );
    sendResize(FALLBACK_WIDTH, FALLBACK_HEIGHT);
  }, WATCHDOG_MS);

  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = validated;
})();
