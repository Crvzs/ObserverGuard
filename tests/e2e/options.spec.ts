import { expect, test } from './fixtures';

test.describe('Options / Field Manual', () => {
  test('renders the hero, five numbered sections, module cards, permissions, fonts and footer', async ({
    app,
  }) => {
    const page = await app.openOptions();
    await expect(page).toHaveTitle('Observer Guard — Field Manual');
    await expect(page.locator('.masthead-name')).toHaveText('Observer Guard');
    await expect(page.locator('.masthead .kicker')).toHaveText('Observer OS / Guard · Field manual');

    const toc = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.toc a')).map((link) => ({
        href: link.getAttribute('href'),
        number: link.querySelector('span')?.textContent,
        label: link.textContent?.replace(link.querySelector('span')?.textContent ?? '', ''),
      })),
    );
    expect(toc).toEqual([
      { href: '#posture', number: '01', label: 'Posture' },
      { href: '#modules', number: '02', label: 'Modules' },
      { href: '#permissions', number: '03', label: 'Permissions' },
      { href: '#field-notes', number: '04', label: 'Field Notes' },
      { href: '#about', number: '05', label: 'About' },
    ]);

    await expect(page.locator('.hero h1')).toHaveText('Nothing follows you out.');
    await expect(page.locator('.hero-kicker')).toHaveText('Observer OS / Guard · Field manual');
    const chips = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.hero-chips li')).map((item) => item.textContent),
    );
    expect(chips).toEqual([
      'Local only',
      'No telemetry',
      'No remote code',
      'Site access · granted',
    ]);
    await expect(page.locator('.hero-chips [data-access]')).toHaveAttribute(
      'data-access',
      'granted',
    );

    const sections = await page.evaluate(() =>
      Array.from(document.querySelectorAll('main > section')).map((section) => ({
        id: section.id,
        num: section.querySelector('.section-num')?.textContent,
        title: section.querySelector('.section-title')?.textContent,
      })),
    );
    expect(sections).toEqual([
      {
        id: 'posture',
        num: '01 / POSTURE',
        title: 'Chrome already has the locks. Turn them.',
      },
      {
        id: 'modules',
        num: '02 / MODULES',
        title: 'Five small guards, each replaceable.',
      },
      {
        id: 'permissions',
        num: '03 / PERMISSIONS',
        title: 'Access you can take back.',
      },
      {
        id: 'field-notes',
        num: '04 / FIELD NOTES',
        title: 'What fired, on this page, in memory.',
      },
      {
        id: 'about',
        num: '05 / ABOUT',
        title: 'A guard, not a gatekeeper.',
      },
    ]);

    // Rail / rule motif appears in masthead and footer.
    expect(await page.locator('.rainbow-rule').count()).toBeGreaterThanOrEqual(2);

    // Posture checklist defaults.
    const posture = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.posture-card')).map((card) => ({
        id: card.dataset.posture,
        done: card.classList.contains('is-done'),
        state: card.querySelector('.posture-state')?.textContent,
        checked: card.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked,
        steps: card.querySelectorAll('.posture-steps li').length,
        settingsTarget: card.querySelector<HTMLElement>('[data-open-settings]')?.dataset.openSettings,
      })),
    );
    expect(posture.map((item) => item.id)).toEqual([
      'httpsFirst',
      'safeBrowsing',
      'thirdPartyCookies',
      'adPrivacy',
      'clearOnExit',
      'webrtc',
    ]);
    for (const item of posture) {
      expect(item).toMatchObject({ done: false, state: 'Open', checked: false, steps: 2 });
      expect(item.settingsTarget).toMatch(/^chrome:\/\/settings\//);
    }
    await expect(page.locator('.posture-progress')).toContainText('0 / 6 marked done');

    // Module cards defaults.
    const modules = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.module-card')).map((card) => ({
        id: card.dataset.module,
        num: card.querySelector('.module-num')?.textContent,
        title: card.querySelector('.module-title')?.textContent,
        checked: card.querySelector<HTMLInputElement>('.og-toggle input')?.checked,
        toggleId: card.querySelector<HTMLInputElement>('.og-toggle input')?.id,
      })),
    );
    expect(modules).toEqual([
      {
        id: 'canvas',
        num: '01 / CANVAS',
        title: 'Canvas Guard',
        checked: true,
        toggleId: 'module-canvas-toggle',
      },
      {
        id: 'links',
        num: '02 / LINKS',
        title: 'Clean Links',
        checked: true,
        toggleId: 'module-links-toggle',
      },
      {
        id: 'https',
        num: '03 / HTTPS',
        title: 'HTTPS Upgrade',
        checked: true,
        toggleId: 'module-https-toggle',
      },
      {
        id: 'dimmer',
        num: '04 / DIMMER',
        title: 'Dimmer',
        checked: false,
        toggleId: 'module-dimmer-toggle',
      },
      {
        id: 'signal',
        num: '05 / SIGNAL',
        title: 'Signal',
        checked: true,
        toggleId: 'module-signal-toggle',
      },
    ]);
    await expect(page.locator('#module-canvas-toggle')).toHaveAttribute('role', 'switch');
    await expect(page.locator('#module-canvas-toggle')).toHaveAttribute(
      'aria-label',
      'Enable Canvas Guard',
    );
    await expect(page.locator('input[data-focus="signal-gpc"]')).toBeChecked();
    await expect(page.locator('input[data-focus="signal-referrer"]')).toBeChecked();
    await expect(page.locator('#dimmer-level')).toBeDisabled();
    await expect(page.locator('#dimmer-level')).toHaveValue('35');
    await expect(page.locator('.module-card[data-module="dimmer"] .range-value')).toHaveText('35%');
    for (const card of await page.locator('.module-card .allowlist-empty').all()) {
      await expect(card).toHaveText('On everywhere — no site exemptions.');
    }

    // Permissions section with host access present (E2E build).
    await expect(page.locator('[data-access-status]')).toHaveText('Granted');
    await expect(page.locator('[data-access-status]')).toHaveAttribute('data-access', 'granted');
    await expect(page.locator('[data-permission-revoke]')).toHaveText('Turn off site access');
    await expect(page.locator('[data-permission-grant]')).toHaveCount(0);
    const permissionKeys = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.perm-list dt')).map((term) => term.textContent),
    );
    expect(permissionKeys).toEqual([
      'storage',
      'scripting',
      'declarativeNetRequest',
      'activeTab',
      'optional · http://*/* · https://*/*',
    ]);

    // Field Notes and About copy.
    await expect(page.locator('.notes-example')).toContainText('12 canvas readbacks noised');
    expect(await page.locator('.notes-points li').count()).toBe(5);
    await expect(page.locator('.limits-card h3')).toHaveText('Honest limits of v0.1.2');
    expect(await page.locator('.limits-card li').count()).toBe(6);
    const colophon = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.colophon span')).map((span) => span.textContent),
    );
    expect(colophon[0]).toContain('Typefaces: Fraunces, Archivo and Departure Mono');
    expect(colophon[1]).toBe('Observer Guard · Build 2026.12 / v0.1.2 · MIT');
    const footerRow = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.site-footer-row span')).map((span) => span.textContent),
    );
    expect(footerRow).toEqual([
      'Local only · No telemetry · Build 2026.12 / v0.1.2',
      'Observer Guard v0.1.2 · Observer OS / Crvzs',
    ]);

    // All three bundled fonts load locally; no network is needed for them.
    const faces = await page.evaluate(async () => {
      await document.fonts.ready;
      return Array.from(document.fonts).map((face) => ({
        family: face.family.replace(/^["']|["']$/g, ''),
        status: face.status,
      }));
    });
    expect(faces).toEqual(
      expect.arrayContaining([
        { family: 'Fraunces Variable', status: 'loaded' },
        { family: 'Archivo Variable', status: 'loaded' },
        { family: 'Departure Mono', status: 'loaded' },
      ]),
    );
  });

  test('persists checklist, module, range and allowlist edits with focus and selection kept', async ({
    app,
  }) => {
    const page = await app.openOptions();

    // --- Posture checklist -------------------------------------------------
    await page.locator('[data-posture="httpsFirst"] input[type="checkbox"]').check();
    await expect
      .poll(async () => (await app.getSettings()).posture.httpsFirst)
      .toBe(true);
    await expect(page.locator('[data-posture="httpsFirst"]')).toHaveClass(/is-done/);
    await expect(page.locator('[data-posture="httpsFirst"] .posture-state')).toHaveText(
      'Marked done',
    );
    await expect(page.locator('.posture-progress')).toContainText('1 / 6 marked done');
    await expect
      .poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.focus ?? ''))
      .toBe('posture-httpsFirst');

    await page.locator('[data-posture="adPrivacy"] input[type="checkbox"]').check();
    await expect
      .poll(async () => (await app.getSettings()).posture.adPrivacy)
      .toBe(true);
    await expect(page.locator('.posture-progress')).toContainText('2 / 6 marked done');

    await page.locator('[data-posture="httpsFirst"] input[type="checkbox"]').uncheck();
    await expect
      .poll(async () => (await app.getSettings()).posture.httpsFirst)
      .toBe(false);
    await expect(page.locator('.posture-progress')).toContainText('1 / 6 marked done');
    await expect(page.locator('[data-posture="httpsFirst"]')).not.toHaveClass(/is-done/);

    // --- Dimmer module + range --------------------------------------------
    await page.locator('.module-card[data-module="dimmer"] .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.dimmer.enabled)
      .toBe(true);
    await expect(page.locator('#module-dimmer-toggle')).toBeChecked();
    await expect(page.locator('#dimmer-level')).toBeEnabled();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
      .toBe('module-dimmer-toggle');
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .toContain('og-dimmer');

    await page.locator('#dimmer-level').focus();
    await page.locator('#dimmer-level').evaluate((input: HTMLInputElement) => {
      input.value = '45';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect
      .poll(async () => (await app.getSettings()).modules.dimmer.level)
      .toBe(45);
    await expect(page.locator('#dimmer-level')).toHaveValue('45');
    await expect(page.locator('.module-card[data-module="dimmer"] .range-value')).toHaveText('45%');
    await expect
      .poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.focus ?? ''))
      .toBe('dimmer-level');

    // --- Signal sub-toggle drives its own DNR rule ------------------------
    await page.locator('input[data-focus="signal-gpc"]').uncheck();
    await expect
      .poll(async () => (await app.getSettings()).modules.signal.gpc)
      .toBe(false);
    await expect
      .poll(async () => (await app.getRules()).map((rule) => rule.id))
      .not.toContain(3001);
    await expect(page.locator('input[data-focus="signal-referrer"]')).toBeChecked();
    await page.locator('input[data-focus="signal-gpc"]').check();
    await expect
      .poll(async () => (await app.getSettings()).modules.signal.gpc)
      .toBe(true);
    await expect
      .poll(async () => (await app.getRules()).map((rule) => rule.id))
      .toContain(3001);

    // --- Allowlist form: add, validation, duplicate, chip removal ---------
    const allowInput = page.locator('[data-allowlist-form="links"] input[name="host"]');
    await allowInput.fill('Example.com');
    await allowInput.press('Enter');
    await expect
      .poll(async () => (await app.getSettings()).allowlist.links)
      .toEqual(['example.com']);
    await expect(page.locator('.module-card[data-module="links"] .allowlist-chip')).toContainText(
      'example.com',
    );
    await expect(page.locator('[data-allow-feedback="links"]')).toHaveText(
      'Exempted example.com.',
    );
    await expect(page.locator('[data-allow-feedback="links"]')).toHaveClass(/is-ok/);
    await expect(page.locator('#allow-links')).toHaveValue('');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
      .toBe('allow-links');
    await expect
      .poll(async () =>
        (await app.getScripts()).find((script) => script.id === 'og-links-main')?.excludeMatches,
      )
      .toEqual(['*://*.example.com/*', '*://example.com/*']);
    await expect
      .poll(async () =>
        (await app.getRules()).find((rule) => rule.id === 1001)?.condition.excludedRequestDomains,
      )
      .toEqual(['example.com']);

    // Invalid host: error feedback, draft kept, focus and selection preserved.
    await page.locator('#allow-links').fill('https://bad/path');
    await page
      .locator('#allow-links')
      .evaluate((input: HTMLInputElement) => input.setSelectionRange(2, 7));
    await page.locator('#allow-links').press('Enter');
    await expect(page.locator('[data-allow-feedback="links"]')).toHaveText(
      'Enter a hostname like example.com.',
    );
    await expect(page.locator('[data-allow-feedback="links"]')).toHaveClass(/is-error/);
    await expect(page.locator('#allow-links')).toHaveValue('https://bad/path');
    await expect(page.locator('#allow-links')).toBeFocused();
    const selection = await page.evaluate(() => {
      const active = document.activeElement;
      return active instanceof HTMLInputElement
        ? { start: active.selectionStart, end: active.selectionEnd }
        : null;
    });
    expect(selection).toEqual({ start: 2, end: 7 });
    expect((await app.getSettings()).allowlist.links).toEqual(['example.com']);

    // Duplicate host.
    await page.locator('#allow-links').fill('example.com');
    await page.locator('#allow-links').press('Enter');
    await expect(page.locator('[data-allow-feedback="links"]')).toHaveText(
      'example.com is already exempt.',
    );
    await expect(page.locator('[data-allow-feedback="links"]')).toHaveClass(/is-error/);
    expect((await app.getSettings()).allowlist.links).toEqual(['example.com']);

    // Remove chip.
    await page
      .locator(
        '.module-card[data-module="links"] button[aria-label="Remove example.com from Clean Links exemptions"]',
      )
      .click();
    await expect
      .poll(async () => (await app.getSettings()).allowlist.links)
      .toEqual([]);
    await expect(page.locator('.module-card[data-module="links"] .allowlist-chip')).toHaveCount(0);
    await expect(
      page.locator('.module-card[data-module="links"] .allowlist-empty'),
    ).toHaveText('On everywhere — no site exemptions.');
    await expect
      .poll(async () =>
        (await app.getScripts()).find((script) => script.id === 'og-links-main')?.excludeMatches,
      )
      .toBe(undefined);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
      .toBe('allow-links');

    // --- External settings change re-renders a live options page ----------
    await app.patchSettings((s) => {
      s.modules.links.enabled = false;
      s.posture.clearOnExit = true;
    });
    await expect(page.locator('#module-links-toggle')).not.toBeChecked();
    await expect(page.locator('[data-posture="clearOnExit"] input')).toBeChecked();
    await expect(page.locator('.posture-progress')).toContainText('2 / 6 marked done');
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .not.toContain('og-links-main');

    // --- Reload: everything is restored from local storage ----------------
    await page.reload();
    await page.waitForSelector('.page');
    await expect(page.locator('#module-dimmer-toggle')).toBeChecked();
    await expect(page.locator('#dimmer-level')).toHaveValue('45');
    await expect(page.locator('.module-card[data-module="dimmer"] .range-value')).toHaveText('45%');
    await expect(page.locator('#module-links-toggle')).not.toBeChecked();
    await expect(page.locator('[data-posture="adPrivacy"] input')).toBeChecked();
    await expect(page.locator('[data-posture="clearOnExit"] input')).toBeChecked();
    await expect(page.locator('[data-posture="httpsFirst"] input')).not.toBeChecked();
    await expect(page.locator('.posture-progress')).toContainText('2 / 6 marked done');
    await expect
      .poll(async () => {
        const settings = await app.getSettings();
        return {
          dimmer: settings.modules.dimmer,
          links: settings.modules.links.enabled,
          signalGpc: settings.modules.signal.gpc,
          posture: settings.posture,
          linksAllowlist: settings.allowlist.links,
        };
      })
      .toEqual({
        dimmer: { enabled: true, level: 45 },
        links: false,
        signalGpc: true,
        posture: {
          httpsFirst: false,
          safeBrowsing: false,
          thirdPartyCookies: false,
          adPrivacy: true,
          clearOnExit: true,
          webrtc: false,
        },
        linksAllowlist: [],
      });
  });
});
