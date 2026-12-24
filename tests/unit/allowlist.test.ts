import { describe, expect, it } from 'vitest';
import {
  addAllowlistHost,
  buildExcludeMatchPatterns,
  hostFromUrl,
  hostMatchesRule,
  isAllowlisted,
  isIpHost,
  normalizeHost,
  normalizeHostList,
  removeAllowlistHost,
  removeMatchingAllowlistHost,
  toDnrDomains,
} from '../../src/core/allowlist';
import { createDefaultSettings } from '../../src/core/settings-model';

describe('normalizeHost', () => {
  it('lowercases, trims, strips a trailing dot and converts IDNs to punycode', () => {
    expect(normalizeHost('  EXAMPLE.com  ')).toBe('example.com');
    expect(normalizeHost('example.com.')).toBe('example.com');
    expect(normalizeHost('münich.de')).toBe('xn--mnich-kva.de');
  });

  it('accepts IPv4 and bracketed IPv6 hosts', () => {
    expect(normalizeHost('127.0.0.1')).toBe('127.0.0.1');
    expect(normalizeHost('[::1]')).toBe('[::1]');
    expect(normalizeHost('[2001:DB8::1]')).toBe('[2001:db8::1]');
  });

  it('rejects URLs, paths, ports, credentials, whitespace and empty input', () => {
    for (const raw of [
      '',
      '   ',
      'https://example.com',
      'example.com/path',
      'example.com:8080',
      'user@example.com',
      'example.com?x=1',
      'example.com#frag',
      'exa mple.com',
      '.',
      '..',
    ]) {
      expect(normalizeHost(raw), raw).toBeNull();
    }
  });

  it('rejects non-string values at runtime', () => {
    expect(normalizeHost(null as unknown as string)).toBeNull();
    expect(normalizeHost(42 as unknown as string)).toBeNull();
  });
});

describe('isIpHost', () => {
  it('detects valid IPv4 literals and IPv6 literals only', () => {
    expect(isIpHost('127.0.0.1')).toBe(true);
    expect(isIpHost('192.168.1.1')).toBe(true);
    expect(isIpHost('999.1.1.1')).toBe(false);
    expect(isIpHost('[::1]')).toBe(true);
    expect(isIpHost('2001:db8::1')).toBe(true);
    expect(isIpHost('example.com')).toBe(false);
    expect(isIpHost('[example.com]')).toBe(false);
  });
});

describe('hostMatchesRule', () => {
  it('matches exact hosts and subdomains, not suffix lookalikes', () => {
    expect(hostMatchesRule('example.com', 'example.com')).toBe(true);
    expect(hostMatchesRule('news.example.com', 'example.com')).toBe(true);
    expect(hostMatchesRule('a.b.example.com', 'example.com')).toBe(true);
    expect(hostMatchesRule('notexample.com', 'example.com')).toBe(false);
    expect(hostMatchesRule('example.com.evil.test', 'example.com')).toBe(false);
    expect(hostMatchesRule('EXAMPLE.COM', 'Example.Com')).toBe(true);
  });

  it('never treats an IP rule as a parent of other hosts', () => {
    expect(hostMatchesRule('127.0.0.1', '127.0.0.1')).toBe(true);
    expect(hostMatchesRule('127.0.0.2', '127.0.0.1')).toBe(false);
    expect(hostMatchesRule('news.127.0.0.1', '127.0.0.1')).toBe(false);
    expect(hostMatchesRule('[::1]', '[::1]')).toBe(true);
    expect(hostMatchesRule('[::2]', '[::1]')).toBe(false);
  });
});

describe('normalizeHostList', () => {
  it('normalizes entries, drops invalid values, duplicates and covered entries', () => {
    // normalizeHostList dedupes exact duplicates; coverage is preserved as written.
    expect(
      normalizeHostList(['Example.com', 'example.com', 'EXAMPLE.COM.', 'bad/host', 7, 'news.example.com']),
    ).toEqual(['example.com', 'news.example.com']);
  });

  it('returns an empty list for non-arrays', () => {
    expect(normalizeHostList(undefined)).toEqual([]);
    expect(normalizeHostList('example.com')).toEqual([]);
    expect(normalizeHostList(null)).toEqual([]);
  });
});

describe('allowlist mutations', () => {
  const allowlist = () => createDefaultSettings().allowlist;

  it('adds normalized hosts and refuses duplicates or already-covered subdomains', () => {
    const list = allowlist();
    expect(addAllowlistHost(list, 'links', 'Example.com')).toBe(true);
    expect(list.links).toEqual(['example.com']);
    expect(addAllowlistHost(list, 'links', 'example.com')).toBe(false);
    expect(addAllowlistHost(list, 'links', 'news.example.com')).toBe(false);
    expect(addAllowlistHost(list, 'links', 'not-a host')).toBe(false);
    expect(list.links).toEqual(['example.com']);
  });

  it('keeps modules isolated from each other', () => {
    const list = allowlist();
    addAllowlistHost(list, 'canvas', 'example.com');
    expect(list.canvas).toEqual(['example.com']);
    expect(list.links).toEqual([]);
    expect(isAllowlisted(list, 'canvas', 'news.example.com')).toBe(true);
    expect(isAllowlisted(list, 'links', 'news.example.com')).toBe(false);
  });

  it('removes only an exact rule with removeAllowlistHost', () => {
    const list = allowlist();
    addAllowlistHost(list, 'signal', 'news.example.com');
    addAllowlistHost(list, 'signal', 'example.com');
    expect(removeAllowlistHost(list, 'signal', 'example.com')).toBe(true);
    expect(list.signal).toEqual(['news.example.com']);
    expect(removeAllowlistHost(list, 'signal', 'example.com')).toBe(false);
  });

  it('removes every covering rule with removeMatchingAllowlistHost', () => {
    const list = allowlist();
    addAllowlistHost(list, 'canvas', 'example.com');
    addAllowlistHost(list, 'canvas', 'cdn.example.org');
    addAllowlistHost(list, 'canvas', 'news.example.com');
    expect(removeMatchingAllowlistHost(list, 'canvas', 'shop.example.com')).toBe(true);
    expect(list.canvas).toEqual(['cdn.example.org']);
    expect(removeMatchingAllowlistHost(list, 'canvas', 'nothing.test')).toBe(false);
  });
});

describe('hostFromUrl', () => {
  it('extracts normalized hosts from http(s) URLs only', () => {
    expect(hostFromUrl('https://News.Example.com:8443/a')).toBe('news.example.com');
    expect(hostFromUrl('http://127.0.0.1:3000/')).toBe('127.0.0.1');
    expect(hostFromUrl('chrome://settings')).toBeNull();
    expect(hostFromUrl('file:///tmp/a')).toBeNull();
    expect(hostFromUrl('not a url')).toBeNull();
    expect(hostFromUrl(null)).toBeNull();
    expect(hostFromUrl(undefined)).toBeNull();
  });
});

describe('DNR helpers', () => {
  it('passes hostnames, single-label hosts and IP literals through to DNR', () => {
    expect(toDnrDomains(['example.com', '127.0.0.1', '[::1]', 'intranet'])).toEqual([
      'example.com',
      '127.0.0.1',
      '[::1]',
      'intranet',
    ]);
    expect(toDnrDomains(['', 'example.com'])).toEqual(['example.com']);
    expect(toDnrDomains([])).toEqual([]);
  });

  it('builds exact and wildcard excludeMatches for domain names', () => {
    expect(buildExcludeMatchPatterns(['example.com', 'example.com'])).toEqual([
      '*://example.com/*',
      '*://*.example.com/*',
    ]);
  });

  it('builds exact-only excludeMatches for IPs and single-label hosts', () => {
    expect(buildExcludeMatchPatterns(['127.0.0.1', '[::1]', 'intranet', 'bad host'])).toEqual([
      '*://127.0.0.1/*',
      '*://[::1]/*',
      '*://intranet/*',
    ]);
    expect(buildExcludeMatchPatterns([])).toEqual([]);
  });
});
