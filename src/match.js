// Pure functions for detecting GitHub video file links and normalizing them
// into a playable URL. No DOM / no `chrome` APIs are used here so that this
// file can be loaded both as a classic (non-module) content script and from
// the extension's own pages via a plain <script> tag.
(function (root) {
  const VIDEO_EXT = /\.(mp4|webm|mov)$/i;

  // NOTE: We intentionally test against `pathname` (not the decoded pathname,
  // and not the full href). Two reasons:
  // 1. Never decodeURIComponent before testing: decoding would let an
  //    encoded dot (`%2E`) turn `a%2Emp4` into `a.mp4`, spoofing the
  //    extension check. `u.pathname` from the URL parser keeps percent
  //    escapes intact, so `%2E` stays `%2E` and correctly fails to match.
  // 2. Using `pathname` instead of the whole `href`/`toString()` keeps
  //    `?raw=true` query strings and `#anchor` fragments from being able to
  //    satisfy the `$` end-of-string anchor in VIDEO_EXT.
  const hasVideoExt = (pathname) => VIDEO_EXT.test(pathname);

  // Returns a normalized, playable video URL (string), or null if `href`
  // does not point at a recognized GitHub-hosted video file.
  //
  // `href` must be an absolute URL. This function does not accept a base
  // and will not resolve relative URLs; callers are expected to pass
  // something like `a.href` (the IDL attribute, which is always resolved to
  // an absolute URL by the browser), not `a.getAttribute('href')`.
  function toVideoUrl(href) {
    if (typeof href !== 'string' || href === '') return null;

    let u;
    try {
      // No base argument on purpose: relative URLs must throw here and
      // resolve to null rather than silently resolving against some
      // assumed base.
      u = new URL(href);
    } catch {
      return null;
    }

    if (u.origin === 'https://raw.githubusercontent.com') {
      if (!hasVideoExt(u.pathname)) return null;
      // Raw URLs may carry a signed `?token=...` query string; return as-is,
      // untouched, and never append `raw=true` to it.
      return u.toString();
    }

    if (u.origin === 'https://github.com') {
      const segments = u.pathname.slice(1).split('/');
      const [owner, repo, kind, ...rest] = segments;
      if (!owner || !repo) return null;
      if (kind !== 'blob' && kind !== 'raw') return null;
      if (rest.length < 1) return null;
      if (!hasVideoExt(u.pathname)) return null;

      // Idempotent regardless of whether `raw` was already present.
      u.searchParams.set('raw', 'true');
      u.hash = '';
      return u.toString();
    }

    return null;
  }

  // MESSAGE_SOURCE tags every postMessage between content.js and player.js.
  // Shared from here (the only file both contexts load) so a rename cannot
  // desync the sender from the receiver: a mismatch would silently drop the
  // message, leaving the iframe stuck at its placeholder ratio with no error.
  root.__ghVideoEmbed = { toVideoUrl, MESSAGE_SOURCE: 'gh-video-embed' };
})(globalThis);
