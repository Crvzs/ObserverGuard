import { expect, test } from './fixtures';

function domHtml(): string {
  return `<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Links DOM</title></head>
  <body>
    <a id="tracked" href="/story?utm_source=news&id=42&fbclid=abc&page=2#comments">tracked</a>
    <a id="pinged" href="/plain" ping="/audit">pinged</a>
    <a id="amp-viewer" href="https://www.google.com/amp/s/example.com/story/amp?x=1">viewer</a>
    <a id="amp-cache" href="https://example-com.cdn.ampproject.org/c/s/example.com/article?utm_source=amp&id=7">cache</a>
    <a id="wrapped" href="https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fstory%3Futm_source%3Dfb%26id%3D9&h=abc">wrapped</a>
    <a id="hash" href="#section">hash</a>
    <a id="mailto" href="mailto:someone@example.com">mail</a>
  </body>
</html>`;
}

test.describe('Clean Links (page scripts + Field Notes)', () => {
  test('cleans anchors on load and for DOM mutations, click-time cleanup, pings and AMP', async ({
    app,
  }) => {
    app.setHtml(domHtml());
    const port = app.httpPort;
    const page = await app.newPage();
    await page.goto(`http://localhost:${port}/dom`);

    await expect(page.locator('#tracked')).toHaveAttribute(
      'href',
      `http://localhost:${port}/story?id=42&page=2#comments`,
    );
    await expect(page.locator('#pinged')).not.toHaveAttribute('ping', /.*/);
    await expect(page.locator('#pinged')).toHaveAttribute('href', '/plain');
    await expect(page.locator('#amp-viewer')).toHaveAttribute(
      'href',
      'https://example.com/story/amp?x=1',
    );
    await expect(page.locator('#amp-cache')).toHaveAttribute(
      'href',
      'https://example.com/article?id=7',
    );
    await expect(page.locator('#wrapped')).toHaveAttribute(
      'href',
      'https://example.com/story?id=9',
    );
    await expect(page.locator('#hash')).toHaveAttribute('href', '#section');
    await expect(page.locator('#mailto')).toHaveAttribute('href', 'mailto:someone@example.com');

    // Dynamically appended anchor (childList mutation).
    await page.evaluate(() => {
      const anchor = document.createElement('a');
      anchor.id = 'dynamic';
      anchor.href = '/dyn?gclid=xyz&keep=1';
      document.body.append(anchor);
    });
    await expect(page.locator('#dynamic')).toHaveAttribute(
      'href',
      `http://localhost:${port}/dyn?keep=1`,
    );

    // Changed href attribute (attributes mutation).
    await page.evaluate(() => {
      document.getElementById('pinged')?.setAttribute('href', '/moved?utm_medium=email&ok=2');
    });
    await expect(page.locator('#pinged')).toHaveAttribute(
      'href',
      `http://localhost:${port}/moved?ok=2`,
    );

    // Click-time cleanup runs before the page's own click listener.
    const clickedHref = await page.evaluate(() => {
      const anchor = document.createElement('a');
      anchor.id = 'clicky';
      anchor.href = '/clicked?utm_term=fast&id=9';
      let observed: string | null = null;
      anchor.addEventListener('click', (event) => {
        event.preventDefault();
        observed = anchor.getAttribute('href');
      });
      document.body.append(anchor);
      anchor.click();
      return observed;
    });
    expect(clickedHref).toBe(`http://localhost:${port}/clicked?id=9`);

    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        if (!notes) return null;
        return { url: notes.url, links: notes.links };
      })
      .toEqual({
        url: `http://localhost:${port}/dom`,
        links: {
          linksCleaned: 7,
          pingsRemoved: 1,
          urlCleaned: 0,
          ampUnwrapped: 2,
          redirectsUnwrapped: 1,
          params: { utm_source: 3, fbclid: 1, gclid: 1, utm_medium: 1, utm_term: 1 },
        },
      });
  });

  test('cleans the initial address and guards SPA history calls', async ({ app }) => {
    const port = app.httpPort;
    const page = await app.newPage();
    const initial = `http://localhost:${port}/spa?utm_source=entry&id=1#top`;
    const cleanedInitial = `http://localhost:${port}/spa?id=1#top`;
    await page.goto(initial);
    await expect(page).toHaveURL(cleanedInitial);

    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        return notes ? { url: notes.url, urlCleaned: notes.links.urlCleaned, params: notes.links.params } : null;
      })
      .toEqual({
        url: cleanedInitial,
        urlCleaned: 1,
        params: { utm_source: 1 },
      });

    // history.pushState is cleaned in the main world and preserves state.
    const pushed = await page.evaluate(() => {
      history.pushState({ step: 1 }, '', '/route?utm_campaign=fall&id=2#h');
      return {
        href: location.href,
        state: history.state as unknown,
      };
    });
    expect(pushed).toEqual({
      href: `http://localhost:${port}/route?id=2#h`,
      state: { step: 1 },
    });

    // history.replaceState is cleaned too.
    const replaced = await page.evaluate(() => {
      history.replaceState({ step: 2 }, '', '/route2?fbclid=zzz&keep=a&utm_medium=mail');
      return { href: location.href, state: history.state as unknown };
    });
    expect(replaced).toEqual({
      href: `http://localhost:${port}/route2?keep=a`,
      state: { step: 2 },
    });

    // Cross-origin history updates keep throwing SecurityError.
    const crossOriginError = await page.evaluate(() => {
      try {
        history.pushState({}, '', 'https://example.com/other');
        return 'no-throw';
      } catch (error) {
        return (error as DOMException).name;
      }
    });
    expect(crossOriginError).toBe('SecurityError');

    // Already-clean same-origin calls pass through unchanged.
    const clean = await page.evaluate(() => {
      history.pushState({ step: 3 }, '', '/clean?x=1');
      return { href: location.href, state: history.state as unknown };
    });
    expect(clean).toEqual({
      href: `http://localhost:${port}/clean?x=1`,
      state: { step: 3 },
    });

    // The isolated companion records SPA edits; the clean push arrives via URL polling.
    const cleanUrl = `http://localhost:${port}/clean?x=1`;
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        return notes ? { url: notes.url, links: notes.links } : null;
      })
      .toEqual({
        url: cleanUrl,
        links: {
          linksCleaned: 0,
          pingsRemoved: 0,
          urlCleaned: 3,
          ampUnwrapped: 0,
          redirectsUnwrapped: 0,
          params: { utm_source: 1, utm_campaign: 1, fbclid: 1, utm_medium: 1 },
        },
      });

    // Going back restores the previous cleaned entry and updates the notes URL.
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL(`http://localhost:${port}/route2?keep=a`);
    await expect
      .poll(async () => (await app.notes(tabId))?.url ?? null)
      .toBe(`http://localhost:${port}/route2?keep=a`);
  });

  test('unwraps top-level AMP viewer and cache URLs without touching normal Google pages', async ({
    app,
  }) => {
    const port = app.httpsPort;
    app.setHtml(
      '<!doctype html><html><head><meta charset="utf-8"><title>AMP target</title></head><body><h1>AMP target</h1></body></html>',
      'https',
    );
    const page = await app.newPage();

    const viewerUrl = `https://www.google.com:${port}/amp/s/www.ogtest.test:${port}/amp-target/amp?x=1`;
    const viewerTarget = `https://www.ogtest.test:${port}/amp-target/amp?x=1`;
    await page.goto(viewerUrl).catch(() => undefined);
    await expect(page).toHaveURL(viewerTarget);
    await expect(page.locator('h1')).toHaveText('AMP target');
    await expect.poll(() => app.hitsFor('/amp-target/amp?x=1').length).toBe(1);
    const viewerHit = app.hitsFor('/amp-target/amp?x=1')[0]!;
    expect(viewerHit.server).toBe('https');
    expect(viewerHit.host).toBe(`www.ogtest.test:${port}`);
    // The viewer document itself was fetched first.
    expect(
      app.hits.some(
        (hit) => hit.host === `www.google.com:${port}` && hit.path.startsWith('/amp/s/'),
      ),
    ).toBe(true);

    // AMP cache URL: DNR strips utm_source from the top-level https URL, and the
    // extension unwraps to the inner target carrying the remaining query.
    app.clearHits();
    const cacheUrl = `https://example-com.cdn.ampproject.org:${port}/c/s/www.ogtest.test:${port}/cache-target?utm_source=amp&id=7`;
    const cacheTarget = `https://www.ogtest.test:${port}/cache-target?id=7`;
    await page.goto(cacheUrl).catch(() => undefined);
    await expect(page).toHaveURL(cacheTarget);
    await expect(page.locator('h1')).toHaveText('AMP target');
    await expect.poll(() => app.hitsFor('/cache-target?id=7').length).toBe(1);
    const cacheHit = app.hitsFor('/cache-target?id=7')[0]!;
    expect(cacheHit.server).toBe('https');
    expect(cacheHit.host).toBe(`www.ogtest.test:${port}`);

    // A normal Google search URL is not an AMP viewer and stays as-is.
    app.clearHits();
    const searchUrl = `https://www.google.com:${port}/search?q=observer+guard`;
    await page.goto(searchUrl);
    await expect(page).toHaveURL(searchUrl);
    expect(app.hitsFor('/search?q=observer+guard')[0]?.host).toBe(`www.google.com:${port}`);
  });

  test('unwraps top-level redirect wrappers and strips destination tracking', async ({ app }) => {
    const port = app.httpsPort;
    app.setHtml(
      '<!doctype html><html><head><meta charset="utf-8"><title>Redirect target</title></head><body><h1>Redirect target</h1></body></html>',
      'https',
    );
    const page = await app.newPage();
    const target = `https://www.ogtest.test:${port}/redirect-target?utm_source=wrap&id=4`;
    const wrapper = `https://www.google.com:${port}/url?q=${encodeURIComponent(target)}&sa=D&utm_medium=wrapper`;
    await page.goto(wrapper).catch(() => undefined);
    const finalUrl = `https://www.ogtest.test:${port}/redirect-target?id=4`;
    await expect(page).toHaveURL(finalUrl);
    await expect(page.locator('h1')).toHaveText('Redirect target');
    await expect.poll(() => app.hitsFor('/redirect-target?id=4').length).toBe(1);
    expect(app.hitsFor('/redirect-target?id=4')[0]!.host).toBe(`www.ogtest.test:${port}`);
    const tabId = await app.currentTabId(page);
    await expect.poll(async () => (await app.notes(tabId))?.url ?? null).toBe(finalUrl);
  });

  test('applies custom tracking parameters to links, address and live SPA history', async ({
    app,
  }) => {
    await app.patchSettings((s) => {
      s.modules.links.customParams = ['ref_code'];
    });
    app.setHtml(
      [
        '<!doctype html><html><head><meta charset="utf-8"><title>Custom params</title></head><body>',
        '<a id="custom" href="/custom?ref_code=abc&keep=1">custom</a>',
        '<a id="live" href="/live?live_param=1&keep=1">live</a>',
        '</body></html>',
      ].join(''),
    );
    const port = app.httpPort;
    const page = await app.newPage();
    await page.goto(`http://localhost:${port}/custom-page?ref_code=top&id=1&keep=2#frag`);
    const cleanedAddress = `http://localhost:${port}/custom-page?id=1&keep=2#frag`;
    await expect(page).toHaveURL(cleanedAddress);
    await expect(page.locator('#custom')).toHaveAttribute(
      'href',
      `http://localhost:${port}/custom?keep=1`,
    );
    await expect(page.locator('#live')).toHaveAttribute('href', '/live?live_param=1&keep=1');

    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        if (!notes) return null;
        return { url: notes.url, links: notes.links };
      })
      .toEqual({
        url: cleanedAddress,
        links: {
          linksCleaned: 1,
          pingsRemoved: 0,
          urlCleaned: 1,
          ampUnwrapped: 0,
          redirectsUnwrapped: 0,
          params: { ref_code: 2 },
        },
      });

    // Adding another custom param live sweeps existing anchors and updates the
    // MAIN-world history guard over the postMessage handshake.
    await app.patchSettings((s) => {
      s.modules.links.customParams = ['ref_code', 'live_param'];
    });
    await expect(page.locator('#live')).toHaveAttribute(
      'href',
      `http://localhost:${port}/live?keep=1`,
    );
    await page.waitForTimeout(100);
    const pushed = await page.evaluate(() => {
      history.pushState({ step: 1 }, '', '/live-spa?LIVE_PARAM=2&keep=3');
      return { href: location.href, state: history.state as unknown };
    });
    expect(pushed).toEqual({
      href: `http://localhost:${port}/live-spa?keep=3`,
      state: { step: 1 },
    });

    const liveAddress = `http://localhost:${port}/live-spa?keep=3`;
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        if (!notes) return null;
        return { url: notes.url, links: notes.links };
      })
      .toEqual({
        url: liveAddress,
        links: {
          linksCleaned: 2,
          pingsRemoved: 0,
          urlCleaned: 2,
          ampUnwrapped: 0,
          redirectsUnwrapped: 0,
          params: { ref_code: 2, live_param: 2 },
        },
      });
  });

  test('exempts allowlisted sites from DOM cleanup, address stripping and notes', async ({ app }) => {
    app.setHtml(
      [
        '<!doctype html><html><head><meta charset="utf-8"><title>Links exempt</title></head><body>',
        '<a id="tracked" href="/x?utm_source=also&keep=1">link</a>',
        '</body></html>',
      ].join(''),
    );
    await app.patchSettings((s) => {
      s.allowlist.links = ['localhost'];
    });

    const scripts = await app.getScripts();
    expect(scripts.find((script) => script.id === 'og-links-main')?.excludeMatches).toEqual([
      '*://localhost/*',
    ]);
    expect(scripts.find((script) => script.id === 'og-links-isolated')?.excludeMatches).toEqual([
      '*://localhost/*',
    ]);
    expect(scripts.find((script) => script.id === 'og-canvas-main')?.excludeMatches).toBeUndefined();

    const port = app.httpPort;
    const page = await app.newPage();
    const exemptUrl = `http://localhost:${port}/exempt?utm_source=keep&id=1`;
    await page.goto(exemptUrl);
    await page.waitForTimeout(400);
    expect(await app.currentUrl(page)).toBe(exemptUrl);
    await expect(page.locator('#tracked')).toHaveAttribute('href', '/x?utm_source=also&keep=1');

    const dynamicHref = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const anchor = document.createElement('a');
          anchor.id = 'dynamic';
          anchor.href = '/dyn?fbclid=z';
          document.body.append(anchor);
          setTimeout(() => resolve(anchor.getAttribute('href') ?? ''), 80);
        }),
    );
    expect(dynamicHref).toBe('/dyn?fbclid=z');

    // Canvas/Signal remain active on this site.
    expect(await page.evaluate(() => navigator.globalPrivacyControl)).toBe(true);
    expect(
      await page.evaluate(() => {
        const ctx = document.createElement('canvas').getContext('2d')!;
        const canvas = ctx.canvas;
        canvas.width = 8;
        canvas.height = 8;
        ctx.fillStyle = '#ff0000';
        ctx.fillRect(0, 0, 8, 8);
        const data = ctx.getImageData(0, 0, 8, 8).data;
        let changed = false;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] !== 255 || data[i + 1] !== 0 || data[i + 2] !== 0) changed = true;
        }
        return changed;
      }),
    ).toBe(true);

    // Canvas-isolated still writes pageStart, but Links records nothing.
    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => (await app.notes(tabId))?.url ?? null)
      .toBe(exemptUrl);
    await page.waitForTimeout(400);
    const notes = await app.notes(tabId);
    expect(notes?.links).toEqual({
      linksCleaned: 0,
      pingsRemoved: 0,
      urlCleaned: 0,
      ampUnwrapped: 0,
      redirectsUnwrapped: 0,
      params: {},
    });
  });
});
