import { describe, expect, it } from 'vitest';
import { cleanUrl, cleanUrlString } from '../../src/core/urls';

describe('cleanUrl', () => {
  it('removes known tracking params and preserves functional ones in order', () => {
    const result = cleanUrl(
      'https://example.com/story?utm_source=news&id=42&utm_medium=email&fbclid=abc&page=2&gclid=xyz#comments',
    );
    expect(result.changed).toBe(true);
    expect(result.removedParams).toEqual(['utm_source', 'utm_medium', 'fbclid', 'gclid']);
    expect(result.url).toBe('https://example.com/story?id=42&page=2#comments');
    expect(result.ampNormalized).toBe(false);
  });

  it('removes every expanded campaign family, including prefix params and mixed case', () => {
    const result = cleanUrl(
      'https://example.com/?UTM_Campaign=fall&mtm_source=mail&pk_kwd=shoes&hsa_acc=1&matomo_cid=9&_gac_client=1&mc_cid=7&keep=yes',
    );
    expect(result.removedParams).toEqual([
      'UTM_Campaign',
      'mtm_source',
      'pk_kwd',
      'hsa_acc',
      'matomo_cid',
      '_gac_client',
      'mc_cid',
    ]);
    expect(result.url).toBe('https://example.com/?keep=yes');
  });

  it('matches percent-encoded parameter names after decoding', () => {
    const result = cleanUrl('https://example.com/?utm%5Fsource=news&ok=1');
    expect(result.removedParams).toEqual(['utm_source']);
    expect(result.url).toBe('https://example.com/?ok=1');
  });

  it('drops the query entirely when only tracking params were present', () => {
    expect(cleanUrlString('https://example.com/a?utm_source=x&fbclid=y')).toBe('https://example.com/a');
    expect(cleanUrlString('https://example.com/a?utm_source')).toBe('https://example.com/a');
  });

  it('leaves functional parameters such as queries and pagination alone', () => {
    for (const url of [
      'https://example.com/search?q=observer+guard&page=2&sort=asc',
      'https://example.com/posts?ref=homepage&id=9',
      'https://example.com/?s=utm_source',
    ]) {
      const result = cleanUrl(url);
      expect(result.changed).toBe(false);
      expect(result.url).toBe(url);
      expect(result.removedParams).toEqual([]);
    }
  });

  it('returns non-http(s) and invalid inputs untouched', () => {
    for (const raw of ['chrome://settings', 'file:///tmp/x?utm_source=1', 'mailto:a@b.c', 'http://[bad', '']) {
      const result = cleanUrl(raw);
      expect(result.changed).toBe(false);
      expect(result.url).toBe(raw);
    }
  });

  it('does not touch tracking params inside the fragment', () => {
    const result = cleanUrl('https://example.com/page?keep=1#utm_source=fragment');
    expect(result.changed).toBe(false);
    expect(result.url).toBe('https://example.com/page?keep=1#utm_source=fragment');
  });

  describe('AMP unwrapping', () => {
    it('unwraps Google AMP viewer URLs with /amp/s/', () => {
      const result = cleanUrl('https://www.google.com/amp/s/example.com/story/amp?x=1');
      expect(result.ampNormalized).toBe(true);
      expect(result.changed).toBe(true);
      expect(result.url).toBe('https://example.com/story/amp?x=1');
    });

    it('unwraps Google AMP viewer URLs without the /s/ segment', () => {
      const result = cleanUrl('https://www.google.com/amp/example.com/story');
      expect(result.url).toBe('https://example.com/story');
      expect(result.ampNormalized).toBe(true);
    });

    it('handles country Google domains', () => {
      expect(cleanUrl('https://www.google.co.uk/amp/s/example.com/a').url).toBe('https://example.com/a');
    });

    it('unwraps AMP cache URLs and strips tracking params from the inner URL', () => {
      const result = cleanUrl(
        'https://example-com.cdn.ampproject.org/c/s/example.com/article?utm_source=amp&id=7',
      );
      expect(result.ampNormalized).toBe(true);
      expect(result.removedParams).toEqual(['utm_source']);
      expect(result.url).toBe('https://example.com/article?id=7');
    });

    it('decodes percent-encoded inner targets', () => {
      const result = cleanUrl(
        'https://www.google.com/amp/s/example.com%2Fstory%3Futm_source%3Dx%26id%3D3',
      );
      expect(result.ampNormalized).toBe(true);
      expect(result.removedParams).toEqual(['utm_source']);
      expect(result.url).toBe('https://example.com/story?id=3');
    });

    it('carries the outer fragment over when the inner URL has none', () => {
      expect(cleanUrl('https://www.google.com/amp/s/example.com/story#part-2').url).toBe(
        'https://example.com/story#part-2',
      );
    });

    it('keeps the inner fragment when the AMP URL already has one', () => {
      expect(cleanUrl('https://www.google.com/amp/s/example.com%2Fstory%3Fx%3D1%23inner#outer').url).toBe(
        'https://example.com/story?x=1#inner',
      );
    });

    it('leaves non-AMP Google URLs, non-Google hosts and lookalike hosts alone', () => {
      for (const url of [
        'https://www.google.com/search?q=amp',
        'https://example.com/amp/s/example.com/story',
        'https://www.google.com.evil.test/amp/s/example.com/story',
        'https://example.com.cdn.ampproject.org.example/c/s/example.com/x',
        'https://www.google.com/amp/s/trusted.example@evil.test/story',
      ]) {
        const result = cleanUrl(url);
        expect(result.ampNormalized).toBe(false);
        expect(result.url).toBe(url);
      }
    });

    it('can be disabled with amp: false', () => {
      const raw = 'https://www.google.com/amp/s/example.com/story';
      const result = cleanUrl(raw, { amp: false });
      expect(result.ampNormalized).toBe(false);
      expect(result.changed).toBe(false);
      expect(result.url).toBe(raw);
    });

    it('still strips tracking params from an AMP viewer URL when amp: false', () => {
      const result = cleanUrl('https://www.google.com/amp/s/example.com/story?utm_source=x', {
        amp: false,
      });
      expect(result.ampNormalized).toBe(false);
      expect(result.removedParams).toEqual(['utm_source']);
      expect(result.url).toBe('https://www.google.com/amp/s/example.com/story');
    });

    it('removes tracking params after unwrapping when amp is false (inner target not parsed)', () => {
      const result = cleanUrl('https://example.com/story?utm_source=x&id=1', { amp: false });
      expect(result.removedParams).toEqual(['utm_source']);
      expect(result.url).toBe('https://example.com/story?id=1');
    });
  });
});
