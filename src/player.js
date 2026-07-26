'use strict';

// Smoke test: verify that an extension-origin iframe can play media that the
// host page CSP (github.com) would otherwise block.
var TEST_URL = 'https://github.com/chromium/chromium/blob/main/media/test/data/bear.mp4?raw=true';

var video = document.getElementById('v');

// Styles are applied here because player.html must stay free of inline
// style/script (extension_pages CSP: default-src 'none'; script-src 'self').
document.body.style.margin = '0';
document.body.style.background = '#000';
video.style.display = 'block';
video.style.width = '100%';
video.style.height = '100%';

video.controls = true;
video.playsInline = true;
video.preload = 'metadata';

video.addEventListener('loadedmetadata', function () {
  console.log(
    '[gh-video-embed] SMOKE TEST OK: loadedmetadata',
    'duration=' + video.duration,
    'size=' + video.videoWidth + 'x' + video.videoHeight,
    'currentSrc=' + video.currentSrc
  );
});

video.addEventListener('error', function () {
  var err = video.error;
  console.warn(
    '[gh-video-embed] SMOKE TEST FAILED: error',
    'code=' + (err ? err.code : 'unknown'),
    'message=' + (err && err.message ? err.message : '(none)'),
    'src=' + TEST_URL
  );
});

video.src = TEST_URL;
