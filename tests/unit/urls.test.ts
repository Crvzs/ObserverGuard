import { describe, expect, it } from 'vitest';
import { cleanUrl, cleanUrlString, unwrapRedirect } from '../../src/core/urls';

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

  describe('redirect unwrapping', () => {
    const wrappers: [string, string, string][] = [
      [
        'Facebook l.php',
        'https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fstory%3Fid%3D1&h=AT1',
        'https://example.com/story?id=1',
      ],
      [
        'Facebook lm.php',
        'https://lm.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fpost&h=AT2',
        'https://example.com/post',
      ],
      [
        'Instagram',
        'https://l.instagram.com/?u=https%3A%2F%2Fexample.com%2Fp%2F1%3Futm_source%3Dig&e=abc',
        'https://example.com/p/1',
      ],
      [
        'YouTube www',
        'https://www.youtube.com/redirect?event=comments&q=https%3A%2F%2Fexample.com%2Fwatch%3Fv%3D1&redir_token=x',
        'https://example.com/watch?v=1',
      ],
      [
        'YouTube bare host',
        'https://youtube.com/redirect?q=https%3A%2F%2Fexample.com%2Fx',
        'https://example.com/x',
      ],
      [
        'Google q',
        'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fsearch%3Fa%3D1&sa=D',
        'https://example.com/search?a=1',
      ],
      [
        'Google url',
        'https://www.google.co.uk/url?url=https%3A%2F%2Fexample.com%2Fstory',
        'https://example.com/story',
      ],
      [
        'Google bare host',
        'https://google.com/url?q=https://example.com/a',
        'https://example.com/a',
      ],
      [
        'Reddit out.reddit.com',
        'https://out.reddit.com/t3_abc?url=https%3A%2F%2Fexample.com%2Fpost&token=x',
        'https://example.com/post',
      ],
      [
        'Outlook SafeLinks',
        'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.com%2Fdoc&data=x',
        'https://example.com/doc',
      ],
      [
        'Slack redirect',
        'https://slack-redir.net/link?url=https%3A%2F%2Fexample.com%2Ffiles',
        'https://example.com/files',
      ],
    ];

    it.each(wrappers)('unwraps %s and strips tracking from the destination', (_name, raw, expected) => {
      const result = cleanUrl(raw);
      expect(result.redirectUnwrapped).toBe(true);
      expect(result.changed).toBe(true);
      expect(result.url).toBe(expected);
    });

    it('exposes unwrapRedirect directly and returns null for non-wrappers', () => {
      const target = unwrapRedirect(
        new URL('https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fstory'),
      );
      expect(target?.href).toBe('https://example.com/story');
      expect(unwrapRedirect(new URL('https://example.com/redirect?q=https://example.com'))).toBeNull();
    });

    it('cleans nested parameters on the destination and ignores wrapper-only params', () => {
      const result = cleanUrl(
        'https://youtube.com/redirect?q=https%3A%2F%2Fexample.com%2Fwatch%3Fv%3D1%26utm_source%3Dyt%26fbclid%3Dz%26t%3D30s&utm_medium=wrapper',
      );
      expect(result.redirectUnwrapped).toBe(true);
      expect(result.removedParams).toEqual(['utm_source', 'fbclid']);
      expect(result.url).toBe('https://example.com/watch?v=1&t=30s');
    });

    it('falls back from an invalid Google q param to the url param', () => {
      const result = cleanUrl(
        'https://www.google.com/url?q=javascript%3Aalert(1)&url=https%3A%2F%2Fexample.com%2Fok',
      );
      expect(result.redirectUnwrapped).toBe(true);
      expect(result.url).toBe('https://example.com/ok');
    });

    it('rejects targets with non-http schemes, relative URLs or userinfo', () => {
      for (const target of [
        'javascript:alert(1)',
        'ftp://example.com/file',
        'data:text/html,hi',
        '/relative/path',
        'https://user:pass@example.com/story',
        'https://user@example.com/story',
        'https://[bad',
      ]) {
        const raw = `https://l.facebook.com/l.php?u=${encodeURIComponent(target)}`;
        const result = cleanUrl(raw);
        expect(result.redirectUnwrapped, target).toBe(false);
        expect(result.changed, target).toBe(false);
        expect(result.url, target).toBe(raw);
      }
      const wrapperWithUserInfo =
        'https://user:pass@l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fstory';
      expect(cleanUrl(wrapperWithUserInfo).redirectUnwrapped).toBe(false);
    });

    it('leaves lookalike hosts and non-wrapper paths untouched', () => {
      for (const url of [
        'https://example.com/redirect?q=https%3A%2F%2Fexample.com',
        'https://evil-l.facebook.com/l.php?u=https%3A%2F%2Fexample.com',
        'https://www.google.com.evil.test/url?q=https%3A%2F%2Fexample.com',
        'https://l.facebook.com/other?u=https%3A%2F%2Fexample.com',
        'https://l.instagram.com/other?u=https%3A%2F%2Fexample.com',
        'https://www.youtube.com/other?q=https%3A%2F%2Fexample.com',
        'https://out.reddit.com.evil.test/?url=https%3A%2F%2Fexample.com',
        'https://notsafelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.com',
        'https://safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.com',
        'https://slack-redir.net/other?url=https%3A%2F%2Fexample.com',
      ]) {
        const result = cleanUrl(url);
        expect(result.redirectUnwrapped, url).toBe(false);
        expect(result.url, url).toBe(url);
      }
    });

    it('can be disabled with redirects: false while still cleaning the wrapper query', () => {
      const raw =
        'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fstory&utm_source=news&sa=D';
      const result = cleanUrl(raw, { redirects: false });
      expect(result.redirectUnwrapped).toBe(false);
      expect(result.changed).toBe(true);
      expect(result.removedParams).toEqual(['utm_source']);
      expect(result.url).toBe(
        'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fstory&sa=D',
      );
    });

    it('chains wrapper redirects and stops after two unwrap passes', () => {
      const target = 'https://example.com/story?utm_source=x&id=1';
      const inner = `https://www.google.com/url?q=${encodeURIComponent(target)}`;
      const middle = `https://l.facebook.com/l.php?u=${encodeURIComponent(inner)}`;
      const outer = `https://www.youtube.com/redirect?q=${encodeURIComponent(middle)}`;

      const two = cleanUrl(middle);
      expect(two.redirectUnwrapped).toBe(true);
      expect(two.removedParams).toEqual(['utm_source']);
      expect(two.url).toBe('https://example.com/story?id=1');

      const three = cleanUrl(outer);
      expect(three.redirectUnwrapped).toBe(true);
      expect(three.url).toBe(inner);
    });

    it('chains AMP and redirect unwrapping inside the two-pass limit', () => {
      const amp = 'https://www.google.com/amp/s/example.com/story?utm_source=x';
      const wrapper = `https://www.google.com/url?q=${encodeURIComponent(amp)}`;
      const result = cleanUrl(wrapper);
      expect(result.redirectUnwrapped).toBe(true);
      expect(result.ampNormalized).toBe(true);
      expect(result.removedParams).toEqual(['utm_source']);
      expect(result.url).toBe('https://example.com/story');
    });
  });

  describe('custom params', () => {
    it('removes extra params case-insensitively while keeping functional params', () => {
      const input = [' ref_code ', 'CUSTOM.TWO', 'bad param'];
      const result = cleanUrl(
        'https://example.com/p?REF_CODE=abc&keep=1&custom.two=2&ref%5Fcode=dup',
        { extraParams: input },
      );
      expect(result.changed).toBe(true);
      expect(result.removedParams).toEqual(['REF_CODE', 'custom.two', 'ref_code']);
      expect(result.url).toBe('https://example.com/p?keep=1');
      expect(input).toEqual([' ref_code ', 'CUSTOM.TWO', 'bad param']);
    });

    it('applies custom params to the unwrapped destination', () => {
      const result = cleanUrl(
        'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fp%3Fref_code%3Dx%26id%3D1',
        { extraParams: ['ref_code'] },
      );
      expect(result.redirectUnwrapped).toBe(true);
      expect(result.removedParams).toEqual(['ref_code']);
      expect(result.url).toBe('https://example.com/p?id=1');
    });

    it('ignores invalid custom params and stays unchanged when nothing matches', () => {
      const raw = 'https://example.com/p?bad%20param=1&ok=2';
      const result = cleanUrl(raw, { extraParams: ['bad param', 'x'.repeat(49), ''] });
      expect(result.changed).toBe(false);
      expect(result.url).toBe(raw);
      expect(result.removedParams).toEqual([]);
      expect(result.redirectUnwrapped).toBe(false);
    });

    it('is pure across repeated calls with the same custom params', () => {
      const raw = 'https://example.com/p?foo=1&keep=2';
      const options = { extraParams: ['foo'] };
      expect(cleanUrl(raw, options)).toEqual(cleanUrl(raw, options));
      expect(cleanUrl(raw, options).url).toBe('https://example.com/p?keep=2');
    });
  });
});
