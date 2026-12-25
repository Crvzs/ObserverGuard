import { expect, test } from './fixtures';

function siteHtml(port: number): string {
  return `<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Popup site</title></head>
  <body>
    <a id="tracked" href="/story?utm_source=x&id=1&fbclid=y">story</a>
    <a id="pinged" href="/plain" ping="http://localhost:${port}/audit">plain</a>
  </body>
</html>`;
}

test.describe('Popup', () => {
  test('shows the active site, module states, clean-link copy and Field Notes', async ({ app }) => {
    await app.context.grantPermissions(['clipboard-read', 'clipboard-write']);
    app.setHtml(siteHtml(app.httpPort));
    const port = app.httpPort;
    const page = await app.newPage();
    await page.goto(`http://localhost:${port}/popup-page`);
    await expect(page.locator('#tracked')).toHaveAttribute(
      'href',
      `http://localhost:${port}/story?id=1`,
    );

    // 2 getImageData + 1 toDataURL; links sweep cleans 1 anchor and 1 ping.
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 16, 16);
      ctx.getImageData(0, 0, 16, 16);
      ctx.getImageData(0, 0, 16, 16);
      canvas.toDataURL('image/png');
    });

    const cleanPageUrl = `http://localhost:${port}/popup-page`;
    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        if (!notes) return null;
        return {
          url: notes.url,
          canvasReads: notes.canvasReads,
          linksCleaned: notes.links.linksCleaned,
          pingsRemoved: notes.links.pingsRemoved,
          params: notes.links.params,
        };
      })
      .toEqual({
        url: cleanPageUrl,
        canvasReads: 3,
        linksCleaned: 1,
        pingsRemoved: 1,
        params: { utm_source: 1, fbclid: 1 },
      });

    const popup = await app.openPopup(page);
    await expect(popup.locator('.og-header .og-name')).toHaveText('Observer Guard');
    await expect(popup.locator('.og-header .kicker')).toHaveText('Observer OS / Guard');
    await expect(popup.locator('[data-permission-banner]')).toHaveCount(0);
    await expect(popup.locator('[data-site-host]')).toHaveText('localhost');

    const modules = await popup.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.og-module')).map((module) => ({
        id: module.dataset.module,
        num: module.querySelector('.og-module-num')?.textContent,
        title: module.querySelector('.og-module-title')?.textContent,
        status: module.dataset.status,
        label: module.querySelector('[data-role="status"]')?.textContent,
      })),
    );
    expect(modules).toEqual([
      { id: 'canvas', num: '01 / CANVAS', title: 'Canvas Guard', status: 'active', label: 'ACTIVE' },
      { id: 'links', num: '02 / LINKS', title: 'Clean Links', status: 'active', label: 'ACTIVE' },
      { id: 'https', num: '03 / HTTPS', title: 'HTTPS Upgrade', status: 'active', label: 'ACTIVE' },
      { id: 'dimmer', num: '04 / DIMMER', title: 'Dimmer', status: 'off', label: 'OFF' },
      { id: 'signal', num: '05 / SIGNAL', title: 'Signal', status: 'active', label: 'ACTIVE' },
    ]);

    // Every module offers a per-site exemption when a host is present.
    await expect(popup.locator('.og-site-btn')).toHaveCount(5);
    for (const id of ['canvas', 'links', 'https', 'dimmer', 'signal']) {
      await expect(popup.locator(`button[data-focus="site-${id}"]`)).toHaveText('Disable here');
    }

    // Signal sub-controls and Dimmer defaults.
    await expect(popup.locator('[data-focus="signal-gpc"]')).toBeChecked();
    await expect(popup.locator('[data-focus="signal-referrer"]')).toBeChecked();
    await expect(popup.locator('#dimmer-level')).toBeDisabled();
    await expect(popup.locator('#dimmer-level')).toHaveValue('35');
    await expect(popup.locator('.og-range-value')).toHaveText('35%');

    // Copy clean link (URL is already clean).
    await expect(popup.locator('[data-copy-preview]')).toHaveText(`Already clean · ${cleanPageUrl}`);
    await expect(popup.locator('[data-copy-preview]')).toHaveAttribute('title', cleanPageUrl);
    await expect(popup.locator('[data-focus="copy"]')).toBeEnabled();
    await popup.locator('[data-focus="copy"]').click();
    await expect(popup.locator('[data-copy-feedback]')).toHaveText(
      'Copied — link was already clean.',
    );
    await expect(popup.locator('[data-copy-feedback]')).toHaveClass(/is-ok/);
    expect(await popup.evaluate(() => navigator.clipboard.readText())).toBe(cleanPageUrl);

    // Field Notes stays collapsed until toggled and totals 3 + 1 + 1 = 5 events.
    const notesToggle = popup.locator('[data-notes-toggle]');
    await expect(notesToggle.locator('.og-notes-summary')).toHaveText('5 EVENTS');
    await expect(notesToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(popup.locator('[data-notes-drawer]')).toHaveCount(0);

    await notesToggle.click();
    await expect(notesToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(popup.locator('[data-notes-drawer]')).toBeVisible();
    const groups = await popup.evaluate(() =>
      Array.from(document.querySelectorAll('.og-note-group')).map((group) => ({
        label: group.querySelector('.og-note-label')?.textContent,
        value: group.querySelector('.og-note-value')?.textContent,
        detail: group.querySelector('.og-note-detail')?.textContent ?? null,
      })),
    );
    expect(groups).toEqual([
      { label: '01 / Canvas', value: '3 canvas readbacks noised', detail: null },
      {
        label: '02 / Links',
        value: '1 link cleaned · 1 ping attribute removed',
        detail: 'Params: fbclid, utm_source',
      },
      {
        label: '03 / HTTPS',
        value: 'Upgrading http pages to https. Local and private hosts are skipped.',
        detail: 'Network rule · status shown, not per-page counts.',
      },
      { label: '04 / Dimmer', value: 'Off.', detail: null },
      {
        label: '05 / Signal',
        value: 'Sec-GPC sent + navigator.globalPrivacyControl · third-party Referer removed',
        detail: 'Network rule + page getter · status shown.',
      },
    ]);
    await expect(popup.locator('.og-note-foot')).toContainText('Memory-only for this tab');
    await expect(popup.locator('.og-footer')).toHaveText(
      'LOCAL ONLY · NO TELEMETRY · BUILD 2026.12 / v0.2.0',
    );

    // Collapsing the drawer keeps the event summary.
    await notesToggle.click();
    await expect(popup.locator('[data-notes-drawer]')).toHaveCount(0);
    await expect(notesToggle.locator('.og-notes-summary')).toHaveText('5 EVENTS');
  });

  test('toggles modules and per-site exemptions from the popup', async ({ app }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/popup-toggle-site`);
    const popup = await app.openPopup(page);

    // Global module switch (Canvas off, then back on).
    await popup.locator('[data-module="canvas"] .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.canvas.enabled)
      .toBe(false);
    await expect(popup.locator('[data-module="canvas"]')).toHaveAttribute('data-status', 'off');
    await expect(popup.locator('[data-module="canvas"] [data-role="status"]')).toHaveText('OFF');
    await expect(popup.locator('#toggle-canvas')).not.toBeChecked();
    await expect.poll(() => popup.evaluate(() => document.activeElement?.id)).toBe('toggle-canvas');
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .not.toContain('og-canvas-main');

    await popup.locator('[data-module="canvas"] .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.canvas.enabled)
      .toBe(true);
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .toContain('og-canvas-main');

    // Per-site exemption for Links: adds/removes allowlist, rules and script exclusions.
    await popup.locator('button[data-focus="site-links"]').click();
    await expect
      .poll(async () => (await app.getSettings()).allowlist.links)
      .toEqual(['localhost']);
    await expect(popup.locator('[data-module="links"]')).toHaveAttribute('data-status', 'allowed');
    await expect(popup.locator('[data-module="links"] [data-role="status"]')).toHaveText(
      'OFF HERE',
    );
    await expect(popup.locator('button[data-focus="site-links"]')).toHaveText('Enable here');
    await expect
      .poll(() => popup.evaluate(() => document.activeElement?.getAttribute('data-focus')))
      .toBe('site-links');
    await expect
      .poll(async () => (await app.getScripts()).find((s) => s.id === 'og-links-main')?.excludeMatches)
      .toEqual(['*://localhost/*']);
    await expect
      .poll(async () =>
        (await app.getRules()).find((rule) => rule.id === 1001)?.condition.excludedRequestDomains,
      )
      .toEqual(['localhost']);

    await popup.locator('button[data-focus="site-links"]').click();
    await expect
      .poll(async () => (await app.getSettings()).allowlist.links)
      .toEqual([]);
    await expect(popup.locator('[data-module="links"]')).toHaveAttribute('data-status', 'active');
    await expect(popup.locator('[data-module="links"] [data-role="status"]')).toHaveText('ACTIVE');
    await expect(popup.locator('button[data-focus="site-links"]')).toHaveText('Disable here');
    await expect
      .poll(async () => (await app.getScripts()).find((s) => s.id === 'og-links-main')?.excludeMatches)
      .toBe(undefined);
    await expect
      .poll(async () =>
        (await app.getRules()).find((rule) => rule.id === 1001)?.condition.excludedRequestDomains,
      )
      .toBe(undefined);

    // Signal sub-toggles drive individual DNR rules and the getter script.
    await popup.locator('[data-focus="signal-gpc"]').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.signal.gpc)
      .toBe(false);
    await expect(popup.locator('[data-focus="signal-gpc"]')).not.toBeChecked();
    await expect
      .poll(async () => (await app.getRules()).map((rule) => rule.id))
      .not.toContain(3001);
    await expect
      .poll(async () => (await app.getRules()).map((rule) => rule.id))
      .toContain(3002);
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .not.toContain('og-signal-main');

    await popup.locator('[data-focus="signal-referrer"]').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.signal.trimReferrer)
      .toBe(false);
    await expect(popup.locator('[data-focus="signal-referrer"]')).not.toBeChecked();
    await expect
      .poll(async () => (await app.getRules()).map((rule) => rule.id))
      .not.toContain(3002);

    // Dimmer turns on, exposes its slider and registers its top-frame script.
    await popup.locator('[data-module="dimmer"] .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.dimmer.enabled)
      .toBe(true);
    await expect(popup.locator('[data-module="dimmer"]')).toHaveAttribute('data-status', 'active');
    await expect(popup.locator('[data-module="dimmer"] [data-role="status"]')).toHaveText('ACTIVE');
    await expect(popup.locator('#dimmer-level')).toBeEnabled();
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .toContain('og-dimmer');

    await popup.locator('#dimmer-level').evaluate((input: HTMLInputElement) => {
      input.value = '55';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect
      .poll(async () => (await app.getSettings()).modules.dimmer.level)
      .toBe(55);
    await expect(popup.locator('.og-range-value')).toHaveText('55%');

    // External settings changes re-render an already-open popup.
    await app.patchSettings((s) => {
      s.modules.signal.enabled = false;
    });
    await expect(popup.locator('[data-module="signal"]')).toHaveAttribute('data-status', 'off');
    await expect(popup.locator('[data-module="signal"] [data-role="status"]')).toHaveText('OFF');
    await expect(popup.locator('[data-focus="signal-gpc"]')).toBeDisabled();
    await expect(popup.locator('[data-focus="signal-referrer"]')).toBeDisabled();
  });

  test('opens the Field Manual from the popup header shortcut', async ({ app }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/popup-manual`);
    const popup = await app.openPopup(page);

    const manual = popup.locator('[data-open-options]');
    await expect(manual).toBeVisible();
    await expect(manual).toContainText('Field Manual');
    await expect(manual).toHaveAttribute('data-focus', 'open-options');

    // The fixture keeps the Field Manual open in its control tab, so spy on the
    // API call instead of expecting a second options tab to open.
    await popup.evaluate(() => {
      const calls: string[] = [];
      (window as unknown as { __openOptionsCalls?: string[] }).__openOptionsCalls = calls;
      chrome.runtime.openOptionsPage = () => {
        calls.push('openOptionsPage');
        return Promise.resolve();
      };
    });
    await manual.click();
    await expect
      .poll(() =>
        popup.evaluate(
          () => (window as unknown as { __openOptionsCalls?: string[] }).__openOptionsCalls?.length ?? 0,
        ),
      )
      .toBe(1);
  });

  test('shows a reload prompt for page-script site exemptions and reloads the tab', async ({
    app,
  }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/popup-reload`);
    const popup = await app.openPopup(page);

    // HTTPS Upgrade is DNR-only: no reload prompt.
    await popup.locator('button[data-focus="site-https"]').click();
    await expect
      .poll(async () => (await app.getSettings()).allowlist.https)
      .toEqual(['localhost']);
    await expect(popup.locator('[data-reload-prompt]')).toHaveCount(0);
    await expect(popup.locator('[data-reload-tab]')).toHaveCount(0);

    // A page-script module shows the inline prompt and keeps focus on the site button.
    await popup.locator('button[data-focus="site-canvas"]').click();
    await expect
      .poll(async () => (await app.getSettings()).allowlist.canvas)
      .toEqual(['localhost']);
    const prompt = popup.locator('[data-reload-prompt]');
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText('Reload this page to apply site exemption changes.');
    await expect(popup.locator('[data-reload-tab]')).toHaveText('Reload tab');
    await expect
      .poll(() => popup.evaluate(() => document.activeElement?.getAttribute('data-focus')))
      .toBe('site-canvas');

    // Clicking Reload tab reloads the target page and clears the prompt.
    const reloaded = page.waitForEvent('load');
    await popup.locator('[data-reload-tab]').click();
    await reloaded;
    await expect(popup.locator('[data-reload-prompt]')).toHaveCount(0);
    await expect(popup.locator('[data-reload-tab]')).toHaveCount(0);
    await expect
      .poll(() => popup.evaluate(() => document.activeElement?.getAttribute('data-focus')))
      .toBe('site-canvas');

    // Dimmer removes live when exempted, but restoring it from an exemption
    // needs a reload to inject the script again.
    await popup.locator('button[data-focus="site-dimmer"]').click();
    await expect
      .poll(async () => (await app.getSettings()).allowlist.dimmer)
      .toEqual(['localhost']);
    await expect(popup.locator('[data-reload-tab]')).toHaveCount(0);

    await popup.locator('button[data-focus="site-dimmer"]').click();
    await expect
      .poll(async () => (await app.getSettings()).allowlist.dimmer)
      .toEqual([]);
    await expect(popup.locator('[data-reload-prompt]')).toBeVisible();
    await expect(popup.locator('[data-reload-tab]')).toBeVisible();
  });

  test('previews and copies a cleaned link while showing site exemptions in Field Notes', async ({
    app,
  }) => {
    await app.context.grantPermissions(['clipboard-read', 'clipboard-write']);
    app.setHtml(
      '<!doctype html><html><head><meta charset="utf-8"><title>Kept URL</title></head><body><p>kept</p></body></html>',
    );
    await app.patchSettings((s) => {
      s.allowlist.links = ['localhost'];
      s.modules.links.customParams = ['ref_code'];
    });

    const port = app.httpPort;
    const rawUrl = `http://localhost:${port}/kept?utm_source=news&id=7&ref_code=abc&fbclid=zzz#frag`;
    const page = await app.newPage();
    await page.goto(rawUrl);
    await page.waitForTimeout(400);
    expect(await app.currentUrl(page)).toBe(rawUrl);

    // Canvas-isolated still records pageStart, so notes exist and match the tab.
    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => (await app.notes(tabId))?.url ?? null)
      .toBe(rawUrl);

    const popup = await app.openPopup(page);
    await expect(popup.locator('[data-module="links"]')).toHaveAttribute('data-status', 'allowed');
    await expect(popup.locator('[data-module="links"] [data-role="status"]')).toHaveText(
      'OFF HERE',
    );
    await expect(popup.locator('button[data-focus="site-links"]')).toHaveText('Enable here');

    const cleanedUrl = `http://localhost:${port}/kept?id=7#frag`;
    await expect(popup.locator('[data-copy-preview]')).toHaveText(`Clean · ${cleanedUrl}`);
    await expect(popup.locator('[data-copy-preview]')).toHaveAttribute('title', cleanedUrl);
    await popup.locator('[data-focus="copy"]').click();
    await expect(popup.locator('[data-copy-feedback]')).toHaveText('Copied clean link.');
    await expect(popup.locator('[data-copy-feedback]')).toHaveClass(/is-ok/);
    expect(await popup.evaluate(() => navigator.clipboard.readText())).toBe(cleanedUrl);

    // Field Notes still match the page even though the address kept tracking params.
    await expect(popup.locator('.og-notes-summary')).toHaveText('0 EVENTS');
    await popup.locator('[data-notes-toggle]').click();
    const groups = await popup.evaluate(() =>
      Array.from(document.querySelectorAll('.og-note-group')).map((group) => ({
        label: group.querySelector('.og-note-label')?.textContent,
        value: group.querySelector('.og-note-value')?.textContent,
      })),
    );
    expect(groups).toEqual([
      { label: '01 / Canvas', value: 'No canvas readbacks seen on this page.' },
      { label: '02 / Links', value: 'Exempt on this site.' },
      {
        label: '03 / HTTPS',
        value: 'Upgrading http pages to https. Local and private hosts are skipped.',
      },
      { label: '04 / Dimmer', value: 'Off.' },
      {
        label: '05 / Signal',
        value: 'Sec-GPC sent + navigator.globalPrivacyControl · third-party Referer removed',
      },
    ]);
  });
});
