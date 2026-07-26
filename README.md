# GitHub Video Embed

A Chrome extension that automatically replaces links to video files hosted in a repository — found on GitHub PR pages, Issue pages, and Actions run summary pages — with an inline, playable player.

Background: we store E2E test (Playwright) screenshot videos (mp4) on a dedicated branch and reference them from PR descriptions. Previously you had to click the link and open it in another tab just to check the content, which was a review hassle. With this extension installed, those links are replaced in-place with a player you can watch right on the page.

## Install

Not published on the Chrome Web Store. Load it as an unpacked extension.

1. Open `chrome://extensions`
2. Turn on "Developer mode" in the top right
3. Click "Load unpacked" and select this repository's directory

## Supported pages and URL formats

The content script only runs on:

- `https://github.com/{owner}/{repo}/pull/*` (PRs, including the Conversation tab and its comments)
- `https://github.com/{owner}/{repo}/issues/*` (Issues and their comments)
- `https://github.com/{owner}/{repo}/actions/runs/*` (Actions run summary pages)

It is intentionally scoped to just these pages, not all of `github.com` — running everywhere would rewrite video links on pages like file listings or the code browser, where that'd be surprising rather than helpful.

On those pages, links in the following formats are targeted:

- `https://github.com/{owner}/{repo}/blob/{ref}/{path}.{mp4,webm,mov}` (with or without `?raw=true`)
- `https://github.com/{owner}/{repo}/raw/{ref}/{path}.{mp4,webm,mov}`
- Direct links to `https://raw.githubusercontent.com/...`

Extensions are matched case-insensitively. Percent-encoded paths (e.g. containing non-ASCII characters) are supported. Branch names containing slashes, like `feature/v2`, are also handled correctly.

## How it works (notes for future me)

GitHub's CSP (`media-src`) does not include `raw.githubusercontent.com`, so inserting a `<video src>` directly into the page can't play it. `blob/...?raw=true` is a **two-hop redirect** that goes through `github.com/{owner}/{repo}/raw/refs/heads/...`, and since CSP is evaluated against every URL in the redirect chain, it gets blocked at the end even though the intermediate hop is `github.com`.

A `chrome-extension:` scheme page, on the other hand, is not subject to the host page's CSP. So we embed the extension's bundled `player.html` as an iframe and play the `<video>` inside it. Inside the iframe, the manifest's `content_security_policy.extension_pages` applies instead, so allowing `raw.githubusercontent.com` there lets it play.

We also considered and rejected rewriting the CSP response header with `declarativeNetRequest`. GitHub's `script-src` includes a nonce that changes per request, so a partial rewrite isn't possible — the only option would be to strip the CSP entirely, which isn't worth doing on `github.com` while logged in. This is a record of that decision, so we don't retread the same ground if we ever try to "simplify" the iframe approach.

See also: [aki77/artifact-branch-publish-action](https://github.com/aki77/artifact-branch-publish-action) (the GitHub Action this extension assumes, for saving E2E test screenshot videos to a dedicated branch).

## Known limitations

- `.mov` playback depends on codec. H.264 plays fine, but Chrome cannot play ProRes / HEVC. In that case the player shows an error, with an "Open original file" link to the original file
- Large files are slower to start streaming
- Chrome only (Firefox / Safari are not supported)
- Cases where the URL appears as plain text rather than a link (e.g. the "Files changed" tab) are not covered
- Links inside code blocks (`pre` / `code`) are intentionally left unreplaced

## Development

```sh
pnpm install
pnpm test
```

`pnpm test` runs the vitest unit tests for `src/match.js` (the URL matching logic). There is no build step — the files under `src/` are loaded as-is as the extension.
