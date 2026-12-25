import { expect, test } from './fixtures';
import type { Hit } from './fixtures';

function header(hit: Hit | undefined, name: string): string | undefined {
  if (!hit) return undefined;
  const value = hit.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value.join(', ');
  return value;
}

function thirdPartyImageHtml(port: number): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="unsafe-url"><title>Signal</title></head><body>',
    '<h1>Signal</h1>',
    '<img src="/same.png">',
    `<img src="http://127.0.0.1:${port}/pixel.png?third=1">`,
    '</body></html>',
  ].join('');
}

test.describe('Signal (network + page getter)', () => {
  test('sends Sec-GPC: 1 on requests, patches the JS getter, and drops only third-party Referer', async ({
    app,
  }) => {
    app.setHtml(thirdPartyImageHtml(app.httpPort));
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/signal`);
    await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
    await expect.poll(() => app.hitsFor('/pixel.png').length).toBe(1);

    // JS getter in the page's main world.
    expect(await page.evaluate(() => navigator.globalPrivacyControl)).toBe(true);
    expect(
      await page.evaluate(() => {
        const descriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'globalPrivacyControl');
        return typeof descriptor?.get === 'function' && descriptor.get.call(navigator) === true;
      }),
    ).toBe(true);

    const main = app.hitsFor('/signal')[0];
    const same = app.hitsFor('/same.png')[0];
    const pixel = app.hitsFor('/pixel.png')[0];

    expect(main, 'main frame request').toBeDefined();
    expect(main!.host).toBe(`localhost:${app.httpPort}`);
    expect(header(main, 'sec-gpc')).toBe('1');
    expect(header(main, 'referer')).toBeUndefined();

    // First-party subresource keeps its Referer.
    expect(header(same, 'sec-gpc')).toBe('1');
    expect(header(same, 'referer')).toBe(`http://localhost:${app.httpPort}/signal`);

    // Third-party subresource keeps GPC but loses the Referer header entirely.
    expect(header(pixel, 'sec-gpc')).toBe('1');
    expect(header(pixel, 'referer')).toBeUndefined();
    expect(pixel!.host).toBe(`127.0.0.1:${app.httpPort}`);
  });

  test('respects the GPC and Trim referrer sub-toggles and updates dynamic rules live', async ({ app }) => {
    app.setHtml(thirdPartyImageHtml(app.httpPort));

    await app.patchSettings((s) => {
      s.modules.signal.trimReferrer = false;
    });
    let ids = (await app.getRules()).map((rule) => rule.id);
    expect(ids).toContain(3001);
    expect(ids).not.toContain(3002);

    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/signal-trim-off`);
    await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
    await expect.poll(() => app.hitsFor('/pixel.png').length).toBe(1);
    expect(header(app.hitsFor('/pixel.png')[0], 'sec-gpc')).toBe('1');
    expect(header(app.hitsFor('/pixel.png')[0], 'referer')).toBe(
      `http://localhost:${app.httpPort}/signal-trim-off`,
    );
    expect(await page.evaluate(() => navigator.globalPrivacyControl)).toBe(true);

    await app.patchSettings((s) => {
      s.modules.signal.gpc = false;
    });
    ids = (await app.getRules()).map((rule) => rule.id);
    expect(ids).not.toContain(3001);
    expect(ids).not.toContain(3002);
    expect((await app.getScripts()).map((script) => script.id)).not.toContain('og-signal-main');

    app.clearHits();
    const page2 = await app.newPage();
    await page2.goto(`http://localhost:${app.httpPort}/signal-off`);
    await page2.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
    await expect.poll(() => app.hitsFor('/pixel.png').length).toBe(1);
    expect(await page2.evaluate(() => navigator.globalPrivacyControl)).toBe(false);
    expect(header(app.hitsFor('/signal-off')[0], 'sec-gpc')).toBeUndefined();
    expect(header(app.hitsFor('/pixel.png')[0], 'sec-gpc')).toBeUndefined();
    // Referer trimming is still off from the first patch, so it remains present.
    expect(header(app.hitsFor('/pixel.png')[0], 'referer')).toBe(
      `http://localhost:${app.httpPort}/signal-off`,
    );
  });

  test('exempts allowlisted sites through both initiator exclusions and request-domain exclusions', async ({
    app,
  }) => {
    app.setHtml(thirdPartyImageHtml(app.httpPort));

    // Exempting the page's own host: no GPC, no getter, no referrer trimming on its requests.
    await app.patchSettings((s) => {
      s.allowlist.signal = ['localhost'];
    });
    let rules = await app.getRules();
    for (const id of [3001, 3002]) {
      const rule = rules.find((r) => r.id === id)!;
      expect(rule.condition.excludedInitiatorDomains).toEqual(['localhost']);
      expect(rule.condition.excludedRequestDomains).toEqual(['localhost']);
    }
    const scripts = await app.getScripts();
    // Single-label hosts get an exact match pattern only (no wildcard subdomain form).
    expect(scripts.find((s) => s.id === 'og-signal-main')?.excludeMatches).toEqual([
      '*://localhost/*',
    ]);

    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/sig-allow-page`);
    await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
    await expect.poll(() => app.hitsFor('/pixel.png').length).toBe(1);
    expect(header(app.hitsFor('/sig-allow-page')[0], 'sec-gpc')).toBeUndefined();
    expect(header(app.hitsFor('/same.png')[0], 'sec-gpc')).toBeUndefined();
    const pixel1 = app.hitsFor('/pixel.png')[0];
    expect(header(pixel1, 'sec-gpc')).toBeUndefined();
    expect(header(pixel1, 'referer')).toBe(`http://localhost:${app.httpPort}/sig-allow-page`);
    expect(await page.evaluate(() => navigator.globalPrivacyControl)).toBe(false);

    // Exempting only the third-party host: the page keeps GPC, that host's requests are skipped.
    await app.patchSettings((s) => {
      s.allowlist.signal = ['127.0.0.1'];
    });
    app.clearHits();
    const page2 = await app.newPage();
    await page2.goto(`http://localhost:${app.httpPort}/sig-allow-request`);
    await page2.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
    await expect.poll(() => app.hitsFor('/pixel.png').length).toBe(1);
    expect(header(app.hitsFor('/sig-allow-request')[0], 'sec-gpc')).toBe('1');
    expect(header(app.hitsFor('/same.png')[0], 'sec-gpc')).toBe('1');
    expect(header(app.hitsFor('/same.png')[0], 'referer')).toBe(
      `http://localhost:${app.httpPort}/sig-allow-request`,
    );
    const pixel2 = app.hitsFor('/pixel.png')[0];
    expect(pixel2!.host).toBe(`127.0.0.1:${app.httpPort}`);
    expect(header(pixel2, 'sec-gpc')).toBeUndefined();
    expect(header(pixel2, 'referer')).toBe(`http://localhost:${app.httpPort}/sig-allow-request`);
    expect(await page2.evaluate(() => navigator.globalPrivacyControl)).toBe(true);
  });
});

test.describe('Clean Links (DNR redirect)', () => {
  test('removes tracking params from https top-level navigations, keeps functional params and fragments', async ({
    app,
  }) => {
    app.setHtml('<!doctype html><html><body><h1>https target</h1></body></html>', 'https');
    const page = await app.newPage();
    app.clearHits();

    await page.goto(
      `https://localhost:${app.httpsPort}/story?utm_source=news&id=7&fbclid=abc&utm_campaign=fall#part-2`,
    );
    await expect(page).toHaveURL(`https://localhost:${app.httpsPort}/story?id=7#part-2`);
    const storyHits = app.hitsFor('/story');
    expect(storyHits).toHaveLength(1);
    expect(storyHits[0]!.server).toBe('https');
    expect(storyHits[0]!.path).toBe('/story?id=7');
    expect(header(storyHits[0], 'sec-gpc')).toBe('1');

    // Clean and untracked-query URLs must pass through without redirect loops.
    app.clearHits();
    await page.goto(`https://localhost:${app.httpsPort}/clean?id=1&page=2`);
    await expect(page).toHaveURL(`https://localhost:${app.httpsPort}/clean?id=1&page=2`);
    expect(app.hitsFor('/clean')).toHaveLength(1);
    expect(app.hitsFor('/clean')[0]!.path).toBe('/clean?id=1&page=2');

    app.clearHits();
    await page.goto(`https://localhost:${app.httpsPort}/noquery`);
    await expect(page).toHaveURL(`https://localhost:${app.httpsPort}/noquery`);
    expect(app.hitsFor('/noquery')).toHaveLength(1);
  });

  test('excludes allowlisted sites from the redirect and ping rules plus the page scripts', async ({
    app,
  }) => {
    await app.patchSettings((s) => {
      s.allowlist.links = ['localhost'];
    });
    for (const id of [1001, 1002]) {
      const rule = (await app.getRules()).find((r) => r.id === id);
      expect(rule, `links rule ${id}`).toBeDefined();
      expect(rule!.condition.excludedInitiatorDomains).toEqual(['localhost']);
      expect(rule!.condition.excludedRequestDomains).toEqual(['localhost']);
    }

    const scripts = await app.getScripts();
    // The scripts stay registered but exclude the allowlisted host.
    expect(scripts.find((script) => script.id === 'og-links-main')?.excludeMatches).toEqual([
      '*://localhost/*',
    ]);
    expect(scripts.find((script) => script.id === 'og-links-isolated')?.excludeMatches).toEqual([
      '*://localhost/*',
    ]);
    // Other modules' scripts still run, so their exclusions should not mention localhost.
    expect(scripts.find((script) => script.id === 'og-canvas-main')?.excludeMatches).toBeUndefined();

    app.setHtml('<!doctype html><html><body><a id="a" href="/x?utm_source=anchor&k=1">x</a></body></html>', 'https');
    const page = await app.newPage();
    app.clearHits();
    const target = `https://localhost:${app.httpsPort}/allow?utm_source=keep&fbclid=stay&id=5`;
    await page.goto(target);
    await page.waitForTimeout(400);
    expect(await app.currentUrl(page)).toBe(target);
    expect(app.hitsFor('/allow')[0]!.path).toBe('/allow?utm_source=keep&fbclid=stay&id=5');

    // Anchor cleanup is off on this site too.
    expect(await page.locator('#a').getAttribute('href')).toBe('/x?utm_source=anchor&k=1');
  });

  test('installs a ping-blocking rule while Links is enabled and removes both rules when disabled', async ({
    app,
  }) => {
    let rules = await app.getRules();
    const redirect = rules.find((rule) => rule.id === 1001)!;
    const ping = rules.find((rule) => rule.id === 1002);
    expect(redirect).toBeDefined();
    expect(ping, 'links ping rule').toBeDefined();
    expect(ping!.priority).toBe(10);
    expect(ping!.action).toEqual({ type: 'block' });
    expect(ping!.condition.resourceTypes).toEqual(['ping']);
    expect(ping!.condition.urlFilter).toBeUndefined();
    expect(ping!.condition.regexFilter).toBeUndefined();

    await app.patchSettings((s) => {
      s.allowlist.links = ['example.com', '127.0.0.1'];
    });
    rules = await app.getRules();
    for (const id of [1001, 1002]) {
      const rule = rules.find((candidate) => candidate.id === id)!;
      expect(rule.condition.excludedInitiatorDomains).toEqual(['example.com', '127.0.0.1']);
      expect(rule.condition.excludedRequestDomains).toEqual(['example.com', '127.0.0.1']);
    }

    await app.patchSettings((s) => {
      s.modules.links.enabled = false;
    });
    rules = await app.getRules();
    expect(rules.some((rule) => rule.id === 1001 || rule.id === 1002)).toBe(false);
  });

  test('merges custom tracking parameters into the DNR redirect rule and strips them from https navigations', async ({
    app,
  }) => {
    app.setHtml('<!doctype html><html><body><h1>custom params</h1></body></html>', 'https');
    await app.patchSettings((s) => {
      s.modules.links.customParams = ['ref_code', ' Ref_Code ', 'bad param', 'custom.id'];
    });

    const rule = (await app.getRules()).find((candidate) => candidate.id === 1001)!;
    const removeParams = rule.action.redirect!.transform!.queryTransform!.removeParams!;
    expect(removeParams).toContain('ref_code');
    expect(removeParams).toContain('custom.id');
    expect(removeParams).not.toContain('bad param');
    expect(removeParams.filter((name) => name === 'ref_code')).toHaveLength(1);
    expect(removeParams).toEqual([...removeParams].sort((a, b) => b.length - a.length || a.localeCompare(b)));

    const page = await app.newPage();
    app.clearHits();
    await page.goto(
      `https://localhost:${app.httpsPort}/custom?ref_code=abc&custom.id=9&id=7&keep=1&utm_source=news`,
    );
    await expect(page).toHaveURL(`https://localhost:${app.httpsPort}/custom?id=7&keep=1`);
    const hits = app.hitsFor('/custom');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.path).toBe('/custom?id=7&keep=1');
  });
});

test.describe('HTTPS Upgrade', () => {
  test('upgrades top-level http navigations on public hosts and lets Clean Links strip params after', async ({
    app,
  }) => {
    app.setHtml('<!doctype html><html><body><h1>upgraded</h1></body></html>', 'https');
    const page = await app.newPage();
    app.clearHits();

    await page.goto(`http://www.ogtest.test:${app.httpsPort}/up?utm_source=x&keep=1#frag`);
    await expect(page).toHaveURL(`https://www.ogtest.test:${app.httpsPort}/up?keep=1#frag`);
    expect(await page.evaluate(() => location.protocol)).toBe('https:');

    const hits = app.hitsFor('/up');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.server).toBe('https');
    expect(hits[0]!.host).toBe(`www.ogtest.test:${app.httpsPort}`);
    expect(hits[0]!.path).toBe('/up?keep=1');
    expect(header(hits[0], 'sec-gpc')).toBe('1');
  });

  test('leaves localhost, loopback, private-range lookalikes and single-label hosts on http', async ({ app }) => {
    app.setHtml('<!doctype html><html><body><h1>plain http</h1></body></html>', 'http');
    const page = await app.newPage();
    const p = app.httpPort;
    const cases: [string, string][] = [
      [`http://localhost:${p}/local`, '/local'],
      [`http://127.0.0.1:${p}/local-ip`, '/local-ip'],
      [`http://intranet:${p}/local-intranet`, '/local-intranet'],
      [`http://app.localhost:${p}/local-sub`, '/local-sub'],
    ];
    for (const [url, pathname] of cases) {
      app.clearHits();
      const response = await page.goto(url);
      expect(response?.status(), url).toBe(200);
      expect(await app.currentUrl(page), url).toBe(url);
      expect(await page.evaluate(() => location.protocol), url).toBe('http:');
      const hits = app.hitsFor(pathname);
      expect(hits, url).toHaveLength(1);
      expect(hits[0]!.server, url).toBe('http');
    }
  });

  test('honours allowlists and turning the module off', async ({ app }) => {
    app.setHtml('<!doctype html><html><body><h1>plain http</h1></body></html>', 'http');
    await app.patchSettings((s) => {
      s.allowlist.https = ['ogtest.test'];
    });

    let rules = await app.getRules();
    const upgrade = rules.find((rule) => rule.id === 2001)!;
    expect(upgrade.condition.excludedRequestDomains).toEqual(['ogtest.test']);
    expect(upgrade.condition.excludedInitiatorDomains).toEqual(['ogtest.test']);
    // The local-host allow rules are independent of the allowlist.
    expect(rules.some((rule) => rule.id === 2010 && rule.action.type === 'allow')).toBe(true);

    const page = await app.newPage();
    app.clearHits();
    const allowUrl = `http://www.ogtest.test:${app.httpPort}/no-upgrade`;
    const allowResp = await page.goto(allowUrl);
    expect(allowResp?.status()).toBe(200);
    expect(await app.currentUrl(page)).toBe(allowUrl);
    expect(app.hitsFor('/no-upgrade')[0]!.server).toBe('http');

    // Turning HTTPS off removes the upgrade rule and every local-host allow rule,
    // so even a non-allowlisted public host stays on http.
    await app.patchSettings((s) => {
      s.modules.https.enabled = false;
      s.allowlist.https = [];
    });
    rules = await app.getRules();
    expect(rules.some((rule) => rule.id === 2001 || rule.id === 2010 || rule.id === 2020)).toBe(false);

    app.clearHits();
    const offUrl = `http://other.ogtest.test:${app.httpPort}/https-off`;
    const offResp = await page.goto(offUrl);
    expect(offResp?.status()).toBe(200);
    expect(await app.currentUrl(page)).toBe(offUrl);
    expect(app.hitsFor('/https-off')[0]!.server).toBe('http');
  });
});

test.describe('Reconciliation', () => {
  test('turning every module off clears dynamic rules and page scripts', async ({ app }) => {
    await app.patchSettings((s) => {
      s.modules.canvas.enabled = false;
      s.modules.links.enabled = false;
      s.modules.https.enabled = false;
      s.modules.dimmer.enabled = false;
      s.modules.signal.enabled = false;
    });
    expect(await app.getRules()).toEqual([]);
    expect(await app.getScripts()).toEqual([]);

    const page = await app.newPage();
    app.clearHits();
    const url = `https://localhost:${app.httpsPort}/off?utm_source=stay&id=1`;
    await page.goto(url);
    await page.waitForTimeout(400);
    expect(await app.currentUrl(page)).toBe(url);
    expect(app.hitsFor('/off')[0]!.path).toBe('/off?utm_source=stay&id=1');
    expect(header(app.hitsFor('/off')[0], 'sec-gpc')).toBeUndefined();
    const state = await page.evaluate(() => ({
      installed: '__observerGuardCanvasInstalled' in window,
      gpc: navigator.globalPrivacyControl,
    }));
    expect(state).toEqual({ installed: false, gpc: false });
    const tabId = await app.currentTabId(page);
    expect(await app.notes(tabId)).toBeNull();
  });

  test('accepts IPv4, IPv6 and hostname allowlists across rules and script registrations', async ({ app }) => {
    await app.patchSettings((s) => {
      s.modules.dimmer.enabled = true;
      s.allowlist.canvas = ['example.com', '127.0.0.1', '[::1]'];
      s.allowlist.links = ['localhost'];
      s.allowlist.https = ['[::1]', '192.168.1.10'];
      s.allowlist.signal = ['127.0.0.1', '[2001:db8::1]'];
      s.allowlist.dimmer = ['intranet'];
    });

    const rules = await app.getRules();
    expect(rules.find((rule) => rule.id === 1001)!.condition.excludedRequestDomains).toEqual(['localhost']);
    expect(rules.find((rule) => rule.id === 1002)!.condition.excludedRequestDomains).toEqual(['localhost']);
    expect(rules.find((rule) => rule.id === 2001)!.condition.excludedRequestDomains).toEqual([
      '[::1]',
      '192.168.1.10',
    ]);
    expect(rules.find((rule) => rule.id === 3001)!.condition.excludedRequestDomains).toEqual([
      '127.0.0.1',
      '[2001:db8::1]',
    ]);
    expect(rules.find((rule) => rule.id === 3002)!.condition.excludedRequestDomains).toEqual([
      '127.0.0.1',
      '[2001:db8::1]',
    ]);

    const scripts = await app.getScripts();
    const canvas = scripts.find((script) => script.id === 'og-canvas-main');
    expect(canvas?.excludeMatches).toEqual(
      expect.arrayContaining(['*://example.com/*', '*://*.example.com/*', '*://127.0.0.1/*', '*://[::1]/*']),
    );
    expect(canvas?.excludeMatches).not.toContain('*://*.127.0.0.1/*');
    const dimmer = scripts.find((script) => script.id === 'og-dimmer');
    expect(dimmer?.excludeMatches).toEqual(['*://intranet/*']);
    expect(dimmer?.allFrames).toBe(false);
  });
});
