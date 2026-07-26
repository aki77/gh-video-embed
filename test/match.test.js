import { describe, expect, it } from 'vitest';
import '../src/match.js';

const { toVideoUrl } = globalThis.__ghVideoEmbed;

describe('toVideoUrl: matching GitHub blob/raw video links', () => {
  it('normalizes a plain blob mp4 link, appending raw=true', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a.mp4')).toBe(
      'https://github.com/o/r/blob/main/a.mp4?raw=true'
    );
  });

  it('is idempotent when raw=true is already present', () => {
    const input = 'https://github.com/o/r/blob/main/a.mp4?raw=true';
    const result = toVideoUrl(input);
    expect(result).toBe(input);

    const url = new URL(result);
    // Must not become raw=true&raw=true — only one `raw` param present.
    expect(url.searchParams.getAll('raw')).toEqual(['true']);
  });

  it('preserves the case of the path (extension match is case-insensitive)', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a.MP4')).toBe(
      'https://github.com/o/r/blob/main/a.MP4?raw=true'
    );
  });

  it('keeps existing query parameters and appends raw=true', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a.mp4?plain=1')).toBe(
      'https://github.com/o/r/blob/main/a.mp4?plain=1&raw=true'
    );
  });

  it('drops the hash fragment', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a.mp4#t=10')).toBe(
      'https://github.com/o/r/blob/main/a.mp4?raw=true'
    );
  });

  it('matches the /raw/ path form', () => {
    expect(toVideoUrl('https://github.com/o/r/raw/main/a.mp4')).toBe(
      'https://github.com/o/r/raw/main/a.mp4?raw=true'
    );
  });

  it('matches refs containing slashes (ref is not parsed as a single segment)', () => {
    expect(
      toVideoUrl('https://github.com/o/r/blob/feature/v2/dir/a.mp4')
    ).toBe('https://github.com/o/r/blob/feature/v2/dir/a.mp4?raw=true');
  });

  it('preserves %20 encoding in the filename', () => {
    expect(
      toVideoUrl('https://github.com/o/r/blob/main/my%20video.mp4')
    ).toBe('https://github.com/o/r/blob/main/my%20video.mp4?raw=true');
  });

  it('preserves percent-encoding for non-ASCII (Japanese) filenames', () => {
    const input =
      'https://github.com/o/r/blob/main/%E8%A8%AD%E5%AE%9A%E7%94%BB%E9%9D%A2.mp4';
    expect(toVideoUrl(input)).toBe(`${input}?raw=true`);
  });

  it('matches .webm files', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a.webm')).toBe(
      'https://github.com/o/r/blob/main/a.webm?raw=true'
    );
  });

  it('matches .mov files', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a.mov')).toBe(
      'https://github.com/o/r/blob/main/a.mov?raw=true'
    );
  });

  it('returns raw.githubusercontent.com URLs with a signed token untouched', () => {
    const input =
      'https://raw.githubusercontent.com/o/r/main/a.mp4?token=ABC123';
    expect(toVideoUrl(input)).toBe(input);
  });

  it('returns raw.githubusercontent.com URLs without a token untouched', () => {
    const input = 'https://raw.githubusercontent.com/o/r/main/a.mp4';
    expect(toVideoUrl(input)).toBe(input);
  });
});

describe('toVideoUrl: non-matching inputs', () => {
  it('rejects a double extension that is not actually a video extension', () => {
    expect(
      toVideoUrl('https://github.com/o/r/blob/main/video.mp4.txt')
    ).toBeNull();
  });

  it('rejects an encoded dot used to spoof the extension (no decoding before matching)', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a%2Emp4')).toBeNull();
  });

  it('rejects non-video extensions', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/a.png')).toBeNull();
  });

  it('rejects the /tree/ path form', () => {
    expect(toVideoUrl('https://github.com/o/r/tree/main/a.mp4')).toBeNull();
  });

  it('rejects non-video blob files', () => {
    expect(
      toVideoUrl('https://github.com/o/r/blob/main/README.md')
    ).toBeNull();
  });

  it('rejects a blob URL with a trailing slash and no filename', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main/')).toBeNull();
  });

  it('rejects a blob URL with no filename', () => {
    expect(toVideoUrl('https://github.com/o/r/blob/main')).toBeNull();
  });

  it('rejects a blob URL missing ref/filename entirely', () => {
    expect(toVideoUrl('https://github.com/o/r/blob')).toBeNull();
  });

  it('rejects relative URLs', () => {
    expect(toVideoUrl('/o/r/blob/main/a.mp4')).toBeNull();
  });

  it('rejects http (non-https) github.com URLs', () => {
    expect(toVideoUrl('http://github.com/o/r/blob/main/a.mp4')).toBeNull();
  });

  it('rejects gist.github.com', () => {
    expect(
      toVideoUrl('https://gist.github.com/o/r/blob/main/a.mp4')
    ).toBeNull();
  });

  it('rejects unrelated hosts', () => {
    expect(toVideoUrl('https://evil.com/o/r/blob/main/a.mp4')).toBeNull();
  });

  it('rejects non-http(s) schemes', () => {
    expect(toVideoUrl('javascript:alert(1)')).toBeNull();
  });

  it('rejects non-string / nullish / empty inputs', () => {
    expect(toVideoUrl('')).toBeNull();
    expect(toVideoUrl(null)).toBeNull();
    expect(toVideoUrl(undefined)).toBeNull();
    expect(toVideoUrl(123)).toBeNull();
    expect(toVideoUrl({})).toBeNull();
    expect(toVideoUrl([])).toBeNull();
  });
});
