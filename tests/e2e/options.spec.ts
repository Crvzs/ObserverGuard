import { readFileSync } from 'node:fs';
import { createDefaultSettings, type Settings } from '../../src/core/settings-model';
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

    // Optional native Chrome controls start ungranted and inert.
    const nativeCard = page.locator('[data-native-privacy]');
    await expect(nativeCard.locator('h3')).toHaveText('Native Chrome controls (optional)');
    await expect(nativeCard.locator('[data-privacy-status]')).toHaveText('Not granted');
    await expect(nativeCard.locator('[data-privacy-status]')).toHaveAttribute(
      'data-privacy-status',
      'missing',
    );
    await expect(nativeCard).toContainText('never on install');
    await expect(nativeCard.locator('[data-privacy-grant]')).toHaveText('Grant privacy controls');
    await expect(nativeCard.locator('[data-privacy-revoke]')).toHaveCount(0);
    await expect(nativeCard.locator('input[type="checkbox"]')).toHaveCount(0);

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
    const customParams = page.locator('[data-custom-params]');
    await expect(customParams.locator('.allowlist-head')).toContainText('0 / 100');
    await expect(customParams.locator('.custom-params-empty')).toHaveText(
      'No custom parameters — built-in tracking params are still stripped.',
    );
    await expect(customParams.locator('[data-custom-params-form] input')).toHaveValue('');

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
      'contextMenus',
      'optional · http://*/* · https://*/*',
      'optional · privacy',
    ]);

    // Field Notes and About copy.
    await expect(page.locator('.notes-example')).toContainText('12 canvas readbacks noised');
    await expect(page.locator('.notes-example')).toContainText('redirect unwrapped');
    expect(await page.locator('.notes-points li').count()).toBe(5);
    await expect(page.locator('.limits-card h3')).toHaveText('Honest limits of v0.2.0');
    expect(await page.locator('.limits-card li').count()).toBe(7);
    const colophon = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.colophon span')).map((span) => span.textContent),
    );
    expect(colophon[0]).toContain('Typefaces: Fraunces, Archivo and Departure Mono');
    expect(colophon[1]).toBe('Observer Guard · Build 2026.12 / v0.2.0 · MIT');
    const footerRow = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.site-footer-row span')).map((span) => span.textContent),
    );
    expect(footerRow).toEqual([
      'Local only · No telemetry · Build 2026.12 / v0.2.0',
      'Observer Guard v0.2.0 · Observer OS / Crvzs',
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

  test('grants, toggles and revokes native privacy controls from the Field Manual', async ({
    app,
  }) => {
    const page = await app.openOptions();
    const patched = await page.evaluate(() => {
      type PermissionsApi = {
        request: (details: { permissions?: string[] }) => Promise<boolean>;
        contains: (details: { permissions?: string[] }) => Promise<boolean>;
        remove: (details: { permissions?: string[] }) => Promise<boolean>;
      };
      const permissions = (chrome as unknown as { permissions: PermissionsApi }).permissions;
      let granted = false;
      try {
        Object.defineProperty(permissions, 'request', {
          configurable: true,
          value: async (details: { permissions?: string[] }) => {
            if (details.permissions?.includes('privacy')) {
              granted = true;
              return true;
            }
            return false;
          },
        });
        Object.defineProperty(permissions, 'contains', {
          configurable: true,
          value: async (details: { permissions?: string[] }) => {
            if (details.permissions?.includes('privacy')) return granted;
            return false;
          },
        });
        Object.defineProperty(permissions, 'remove', {
          configurable: true,
          value: async (details: { permissions?: string[] }) => {
            if (details.permissions?.includes('privacy')) {
              granted = false;
              return true;
            }
            return false;
          },
        });
        return true;
      } catch {
        return false;
      }
    });
    expect(patched).toBe(true);

    await page.locator('[data-privacy-grant]').click();
    const card = page.locator('[data-native-privacy]');
    await expect(card.locator('[data-privacy-status]')).toHaveText('Granted');
    await expect(card.locator('[data-privacy-status]')).toHaveAttribute(
      'data-privacy-status',
      'granted',
    );
    await expect(page.locator('[data-privacy-feedback]')).toHaveText(
      'Privacy controls granted. The switches below apply immediately.',
    );
    await expect(page.locator('[data-privacy-feedback]')).toHaveClass(/is-ok/);
    await expect(page.locator('[data-privacy-grant]')).toHaveCount(0);
    await expect(page.locator('[data-privacy-revoke]')).toHaveText('Revoke privacy access');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-focus') ?? ''))
      .toBe('privacy-revoke');

    const rows = page.locator('.native-privacy-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Protect WebRTC IP');
    await expect(rows.nth(1)).toContainText('Disable hyperlink auditing (ping)');
    await expect(rows.nth(2)).toContainText('Turn off Chrome Ad privacy');
    for (const id of ['webrtc', 'hyperlinkAuditing', 'adPrivacy']) {
      await expect(page.locator(`#native-privacy-${id}`)).not.toBeChecked();
    }

    for (const id of ['webrtc', 'hyperlinkAuditing', 'adPrivacy'] as const) {
      await page.locator(`.native-privacy-row:has(#native-privacy-${id}) .og-toggle`).click();
      await expect
        .poll(async () => (await app.getSettings()).nativePrivacy[id])
        .toBe(true);
      await expect(page.locator(`#native-privacy-${id}`)).toBeChecked();
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
        .toBe(`native-privacy-${id}`);
    }

    await page.locator('[data-privacy-revoke]').click();
    await expect(card.locator('[data-privacy-status]')).toHaveText('Not granted');
    await expect(card.locator('[data-privacy-status]')).toHaveAttribute(
      'data-privacy-status',
      'missing',
    );
    await expect(page.locator('[data-privacy-feedback]')).toHaveText(
      'Privacy access revoked. Observer Guard released the settings it controlled.',
    );
    await expect(page.locator('[data-privacy-grant]')).toHaveText('Grant privacy controls');
    await expect(page.locator('[data-privacy-revoke]')).toHaveCount(0);
    await expect(page.locator('.native-privacy-row')).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-focus') ?? ''))
      .toBe('privacy-grant');
    // Stored toggles survive revocation so they re-apply when access is granted again.
    expect((await app.getSettings()).nativePrivacy).toEqual({
      webrtc: true,
      hyperlinkAuditing: true,
      adPrivacy: true,
    });

    await page.locator('[data-privacy-grant]').click();
    await expect(page.locator('.native-privacy-row')).toHaveCount(3);
    for (const id of ['webrtc', 'hyperlinkAuditing', 'adPrivacy']) {
      await expect(page.locator(`#native-privacy-${id}`)).toBeChecked();
    }
  });

  test('edits custom tracking parameters with validation, focus and live rule updates', async ({
    app,
  }) => {
    const page = await app.openOptions();
    const input = page.locator('#custom-param');
    const feedback = page.locator('[data-custom-feedback]');

    await input.fill('  REF_CODE  ');
    await input.press('Enter');
    await expect
      .poll(async () => (await app.getSettings()).modules.links.customParams)
      .toEqual(['ref_code']);
    await expect(page.locator('[data-custom-param="ref_code"]')).toContainText('ref_code');
    await expect(feedback).toHaveText('Cleaning “ref_code” from links and addresses.');
    await expect(feedback).toHaveClass(/is-ok/);
    await expect(input).toHaveValue('');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
      .toBe('custom-param');
    await expect
      .poll(async () => {
        const rule = (await app.getRules()).find((candidate) => candidate.id === 1001);
        return rule?.action.redirect?.transform?.queryTransform?.removeParams?.includes('ref_code') ?? false;
      })
      .toBe(true);

    // Invalid name: error feedback, draft kept, focus and selection preserved.
    await input.fill('Bad Param');
    await input.evaluate((element: HTMLInputElement) => element.setSelectionRange(1, 5));
    await input.press('Enter');
    await expect(feedback).toHaveText('Use 1–48 letters, numbers, dots, underscores or hyphens.');
    await expect(feedback).toHaveClass(/is-error/);
    await expect(input).toHaveValue('Bad Param');
    await expect(input).toBeFocused();
    const selection = await page.evaluate(() => {
      const active = document.activeElement;
      return active instanceof HTMLInputElement
        ? { start: active.selectionStart, end: active.selectionEnd }
        : null;
    });
    expect(selection).toEqual({ start: 1, end: 5 });
    expect((await app.getSettings()).modules.links.customParams).toEqual(['ref_code']);

    // Duplicate after normalization.
    await input.fill('REF_CODE');
    await input.press('Enter');
    await expect(feedback).toHaveText('ref_code is already in the list.');
    await expect(feedback).toHaveClass(/is-error/);

    // Empty submission.
    await input.fill('');
    await input.press('Enter');
    await expect(feedback).toHaveText('Enter a parameter name like ref_code.');
    await expect(feedback).toHaveClass(/is-error/);

    // Submit with the button, normalized and appended.
    await input.fill('Custom.Thing');
    await page.locator('[data-custom-params-form] button[type="submit"]').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.links.customParams)
      .toEqual(['ref_code', 'custom.thing']);
    await expect(page.locator('[data-custom-param="custom.thing"]')).toContainText('custom.thing');
    await expect(page.locator('[data-custom-params] .allowlist-head')).toContainText('2 / 100');
    await expect(feedback).toHaveText('Cleaning “custom.thing” from links and addresses.');
    await expect(input).toHaveValue('');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
      .toBe('custom-param');
    await expect
      .poll(async () => {
        const rule = (await app.getRules()).find((candidate) => candidate.id === 1001);
        return rule?.action.redirect?.transform?.queryTransform?.removeParams ?? [];
      })
      .toEqual(expect.arrayContaining(['ref_code', 'custom.thing']));

    // Remove chips.
    await page
      .locator('button[aria-label="Remove ref_code from custom tracking parameters"]')
      .click();
    await expect
      .poll(async () => (await app.getSettings()).modules.links.customParams)
      .toEqual(['custom.thing']);
    await expect(page.locator('[data-custom-param="ref_code"]')).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id ?? ''))
      .toBe('custom-param');

    await page
      .locator('button[aria-label="Remove custom.thing from custom tracking parameters"]')
      .click();
    await expect
      .poll(async () => (await app.getSettings()).modules.links.customParams)
      .toEqual([]);
    await expect(page.locator('[data-custom-params] .custom-params-empty')).toHaveText(
      'No custom parameters — built-in tracking params are still stripped.',
    );
    await expect(page.locator('[data-custom-params] .allowlist-head')).toContainText('0 / 100');
    await expect
      .poll(async () => {
        const rule = (await app.getRules()).find((candidate) => candidate.id === 1001);
        return rule?.action.redirect?.transform?.queryTransform?.removeParams?.includes('ref_code') ?? true;
      })
      .toBe(false);
  });

  test('exports, imports and resets settings from Backup & restore', async ({ app }) => {
    const page = await app.openOptions();
    await page.locator('.module-card[data-module="dimmer"] .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.dimmer.enabled)
      .toBe(true);
    await page.locator('[data-posture="httpsFirst"] input').check();
    await expect
      .poll(async () => (await app.getSettings()).posture.httpsFirst)
      .toBe(true);
    const customInput = page.locator('#custom-param');
    await customInput.fill('ref_code');
    await customInput.press('Enter');
    await expect
      .poll(async () => (await app.getSettings()).modules.links.customParams)
      .toEqual(['ref_code']);

    // Export downloads a normalized JSON snapshot of local settings.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-backup-export]').click(),
    ]);
    expect(download.suggestedFilename()).toBe('observer-guard-settings.json');
    const downloadPath = await download.path();
    expect(downloadPath).not.toBeNull();
    const exported = JSON.parse(readFileSync(downloadPath!, 'utf8')) as Settings;
    expect(exported.modules.dimmer).toEqual({ enabled: true, level: 35 });
    expect(exported.modules.links.customParams).toEqual(['ref_code']);
    expect(exported.posture.httpsFirst).toBe(true);
    expect(exported.nativePrivacy).toEqual({
      webrtc: false,
      hyperlinkAuditing: false,
      adPrivacy: false,
    });
    const backupFeedback = page.locator('[data-backup-feedback]');
    await expect(backupFeedback).toHaveText('Exported observer-guard-settings.json.');
    await expect(backupFeedback).toHaveClass(/is-ok/);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-focus') ?? ''))
      .toBe('backup-export');

    // Change settings away from the exported snapshot.
    await app.patchSettings((draft) => {
      draft.modules.dimmer.enabled = false;
      draft.modules.links.customParams = [];
      draft.posture.httpsFirst = false;
    });
    await expect(page.locator('#module-dimmer-toggle')).not.toBeChecked();
    await expect(page.locator('[data-custom-param="ref_code"]')).toHaveCount(0);

    const importInput = page.locator('[data-backup-import]');
    await expect(importInput).toHaveAttribute('accept', 'application/json');
    await expect(importInput).toHaveAttribute('aria-label', 'Import settings JSON');

    // Import a valid exported snapshot.
    await importInput.setInputFiles({
      name: 'observer-guard-settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await expect
      .poll(async () => {
        const settings = await app.getSettings();
        return {
          dimmer: settings.modules.dimmer.enabled,
          customParams: settings.modules.links.customParams,
          httpsFirst: settings.posture.httpsFirst,
        };
      })
      .toEqual({ dimmer: true, customParams: ['ref_code'], httpsFirst: true });
    await expect(backupFeedback).toHaveText('Imported settings from JSON.');
    await expect(backupFeedback).toHaveClass(/is-ok/);
    await expect(page.locator('#module-dimmer-toggle')).toBeChecked();
    await expect(page.locator('[data-posture="httpsFirst"] input')).toBeChecked();
    await expect(page.locator('[data-custom-param="ref_code"]')).toContainText('ref_code');
    await expect
      .poll(async () => {
        const rule = (await app.getRules()).find((candidate) => candidate.id === 1001);
        return rule?.action.redirect?.transform?.queryTransform?.removeParams?.includes('ref_code') ?? false;
      })
      .toBe(true);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-focus') ?? ''))
      .toBe('backup-import');

    // Invalid JSON leaves settings untouched.
    await importInput.setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not json'),
    });
    await expect(backupFeedback).toHaveText('That file is not valid JSON. Nothing was imported.');
    await expect(backupFeedback).toHaveClass(/is-error/);
    expect((await app.getSettings()).modules.links.customParams).toEqual(['ref_code']);

    // Non-object JSON is rejected too.
    await importInput.setInputFiles({
      name: 'array.json',
      mimeType: 'application/json',
      buffer: Buffer.from('[]'),
    });
    await expect(backupFeedback).toHaveText(
      'Settings must be a JSON object. Nothing was imported.',
    );
    await expect(backupFeedback).toHaveClass(/is-error/);
    expect((await app.getSettings()).modules.dimmer.enabled).toBe(true);

    // Reset requires a second, explicit confirmation click.
    const reset = page.locator('[data-backup-reset]');
    await expect(reset).toHaveText('Reset to defaults');
    await expect(reset).toHaveAttribute('data-confirm', 'false');
    await reset.click();
    await expect(reset).toHaveText('Confirm reset');
    await expect(reset).toHaveAttribute('data-confirm', 'true');
    await expect(backupFeedback).toHaveText(
      'Press “Confirm reset” to restore every default setting.',
    );
    await expect(backupFeedback).toHaveClass(/is-ok/);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-focus') ?? ''))
      .toBe('backup-reset');
    expect((await app.getSettings()).modules.dimmer.enabled).toBe(true);
    expect((await app.getSettings()).modules.links.customParams).toEqual(['ref_code']);

    await reset.click();
    await expect.poll(async () => await app.getSettings()).toEqual(createDefaultSettings());
    await expect(reset).toHaveText('Reset to defaults');
    await expect(reset).toHaveAttribute('data-confirm', 'false');
    await expect(backupFeedback).toHaveText('All settings reset to defaults.');
    await expect(backupFeedback).toHaveClass(/is-ok/);
    await expect(page.locator('#module-dimmer-toggle')).not.toBeChecked();
    await expect(page.locator('[data-posture="httpsFirst"] input')).not.toBeChecked();
    await expect(page.locator('[data-custom-param="ref_code"]')).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-focus') ?? ''))
      .toBe('backup-reset');
    await expect
      .poll(async () => {
        const rule = (await app.getRules()).find((candidate) => candidate.id === 1001);
        return rule?.action.redirect?.transform?.queryTransform?.removeParams?.includes('ref_code') ?? true;
      })
      .toBe(false);
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .not.toContain('og-dimmer');
  });
});
