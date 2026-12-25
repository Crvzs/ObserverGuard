import { expect, test, type Request } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PROD_EXT_PATH, launchApp, type App } from './fixtures';

let app: App;

test.describe('Production bundle (optional host permissions, ungranted)', () => {
  test.beforeAll(async () => {
    app = await launchApp({
      extPath: PROD_EXT_PATH,
      hasHostAccessBuild: false,
    });
  });

  test.beforeEach(async () => {
    await app.reset();
  });

  test.afterAll(async () => {
    await app.dispose();
  });

  test('ships the approved MV3 manifest and all bundled assets', () => {
    const manifestPath = path.join(PROD_EXT_PATH, 'manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;

    expect(manifest).toMatchObject({
      manifest_version: 3,
      name: 'Observer Guard',
      short_name: 'Observer',
      version: '0.2.0',
      minimum_chrome_version: '120',
      homepage_url: 'https://crvzs.xyz',
      permissions: ['storage', 'scripting', 'declarativeNetRequest', 'activeTab', 'contextMenus'],
      optional_permissions: ['privacy'],
      optional_host_permissions: ['http://*/*', 'https://*/*'],
      commands: {
        'toggle-dimmer': {
          suggested_key: { default: 'Alt+Shift+D' },
          description: 'Toggle Dimmer on or off',
        },
        'copy-clean-link': {
          suggested_key: { default: 'Alt+Shift+C' },
          description: 'Copy a cleaned link for the current tab',
        },
      },
      background: { service_worker: 'background.js' },
      options_ui: { open_in_tab: true, page: 'options.html' },
    });
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.content_scripts).toBeUndefined();
    expect(manifest.update_url).toBeUndefined();
    expect(manifest.externally_connectable).toBeUndefined();

    const action = manifest.action as Record<string, unknown>;
    expect(action.default_popup).toBe('popup.html');
    expect(action.default_title).toBe('Observer Guard');
    expect(action.default_icon).toMatchObject({
      '16': 'icon/16.png',
      '32': 'icon/32.png',
      '48': 'icon/48.png',
      '128': 'icon/128.png',
    });
    expect(manifest.icons).toMatchObject({
      '16': 'icon/16.png',
      '32': 'icon/32.png',
      '48': 'icon/48.png',
      '128': 'icon/128.png',
    });

    for (const forbidden of [
      'tabs',
      'webRequest',
      'webRequestBlocking',
      'downloads',
      'history',
      'cookies',
      'management',
      'debugger',
      'proxy',
      'nativeMessaging',
      'declarativeNetRequestFeedback',
      'scripting.debugger',
      'offscreen',
    ]) {
      expect(manifest.permissions as string[]).not.toContain(forbidden);
    }

    const requiredFiles = [
      'background.js',
      'canvas-main.js',
      'canvas-isolated.js',
      'links-main.js',
      'links-isolated.js',
      'dimmer.js',
      'signal-main.js',
      'popup.html',
      'options.html',
      'icon/16.png',
      'icon/32.png',
      'icon/48.png',
      'icon/128.png',
      'fonts/fraunces-variable.woff2',
      'fonts/archivo-variable.woff2',
      'fonts/DepartureMono-Regular.woff2',
      'fonts/OFL-Fraunces.txt',
      'fonts/OFL-Archivo.txt',
      'fonts/LICENSE-DepartureMono.txt',
    ];
    for (const file of requiredFiles) {
      expect(existsSync(path.join(PROD_EXT_PATH, file)), file).toBe(true);
    }
  });

  test('options page is ungranted, keeps local defaults and registers nothing until access is given', async () => {
    const page = await app.openOptions();
    await expect(page.locator('.hero h1')).toHaveText('Nothing follows you out.');
    await expect(page.locator('.hero-chips [data-access]')).toHaveText(
      'Site access · not granted',
    );
    await expect(page.locator('[data-access-status]')).toHaveText('Not granted');
    await expect(page.locator('[data-access-status]')).toHaveAttribute('data-access', 'missing');

    const sectionNums = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.section-num')).map((node) => node.textContent),
    );
    expect(sectionNums).toEqual([
      '01 / POSTURE',
      '02 / MODULES',
      '03 / PERMISSIONS',
      '04 / FIELD NOTES',
      '05 / ABOUT',
    ]);
    expect(await page.locator('.module-card').count()).toBe(5);
    await expect(page.locator('[data-permission-grant]')).toHaveText('Grant site access');
    await expect(page.locator('[data-permission-revoke]')).toHaveCount(0);

    // Native privacy controls stay ungranted and inert until explicitly requested.
    const privacyCard = page.locator('[data-native-privacy]');
    await expect(privacyCard.locator('h3')).toHaveText('Native Chrome controls (optional)');
    await expect(privacyCard.locator('[data-privacy-status]')).toHaveText('Not granted');
    await expect(privacyCard.locator('[data-privacy-status]')).toHaveAttribute(
      'data-privacy-status',
      'missing',
    );
    await expect(privacyCard.locator('[data-privacy-grant]')).toHaveText('Grant privacy controls');
    await expect(privacyCard.locator('[data-privacy-revoke]')).toHaveCount(0);
    await expect(privacyCard.locator('input[type="checkbox"]')).toHaveCount(0);
    await expect(privacyCard).toContainText('never on install');
    expect(
      await app.control.evaluate(() =>
        (
          chrome as unknown as {
            permissions: { contains: (details: { permissions: string[] }) => Promise<boolean> };
          }
        ).permissions.contains({ permissions: ['privacy'] }),
      ),
    ).toBe(false);

    await expect(page.locator('.colophon span').nth(1)).toHaveText(
      'Observer Guard · Build 2026.12 / v0.2.0 · MIT',
    );
    await expect(page.locator('.site-footer-row')).toContainText(
      'Local only · No telemetry · Build 2026.12 / v0.2.0',
    );

    const commands = await app.control.evaluate(() =>
      (
        chrome as unknown as {
          commands: {
            getAll: () => Promise<
              Array<{ name?: string; description?: string; shortcut?: string }>
            >;
          };
        }
      ).commands.getAll(),
    );
    expect(commands).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'toggle-dimmer',
          description: 'Toggle Dimmer on or off',
        }),
        expect.objectContaining({
          name: 'copy-clean-link',
          description: 'Copy a cleaned link for the current tab',
        }),
      ]),
    );

    expect(await app.sync()).toEqual({ ok: true, hasAccess: false });
    expect(await app.getRules()).toEqual([]);
    expect(await app.getScripts()).toEqual([]);

    // Local preferences still save without host access, but still register nothing.
    await page.locator('.module-card[data-module="dimmer"] .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).modules.dimmer.enabled)
      .toBe(true);
    await expect(page.locator('#module-dimmer-toggle')).toBeChecked();
    await page.waitForTimeout(150);
    expect(await app.sync()).toEqual({ ok: true, hasAccess: false });
    expect(await app.getRules()).toEqual([]);
    expect(await app.getScripts()).toEqual([]);
  });

  test('popup shows the site-access banner and an inert no-site state', async () => {
    const popup = await app.context.newPage();
    await popup.goto(`chrome-extension://${app.extId}/popup.html`);
    await popup.waitForSelector('.og-popup');

    const banner = popup.locator('[data-permission-banner]');
    await expect(banner).toBeVisible();
    await expect(banner.locator('.kicker')).toHaveText('Site access off');
    await expect(banner).toContainText('Observer Guard needs your permission to read and clean pages.');
    await expect(banner.locator('button')).toHaveText('Grant site access');

    await expect(popup.locator('[data-site-host]')).toHaveText('Not a website');
    await expect(popup.locator('[data-site-host]')).toHaveClass(/is-muted/);

    const statuses = await popup.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.og-module')).map((module) => ({
        id: module.dataset.module,
        status: module.dataset.status,
        label: module.querySelector('[data-role="status"]')?.textContent,
      })),
    );
    expect(statuses).toEqual([
      { id: 'canvas', status: 'no-site', label: 'NO SITE' },
      { id: 'links', status: 'no-site', label: 'NO SITE' },
      { id: 'https', status: 'no-site', label: 'NO SITE' },
      { id: 'dimmer', status: 'no-site', label: 'NO SITE' },
      { id: 'signal', status: 'no-site', label: 'NO SITE' },
    ]);
    await expect(popup.locator('.og-site-btn')).toHaveCount(0);
    await expect(popup.locator('[data-focus="copy"]')).toBeDisabled();
    await expect(popup.locator('[data-copy-preview]')).toHaveCount(0);
    await expect(popup.locator('[data-notes-drawer]')).toHaveCount(0);
    await expect(popup.locator('.og-notes-summary')).toHaveText('0 EVENTS');

    await popup.locator('[data-notes-toggle]').click();
    await expect(popup.locator('[data-notes-drawer]')).toContainText(
      'Open a website to read Field Notes for that page.',
    );
    await expect(popup.locator('.og-footer')).toHaveText(
      'LOCAL ONLY · NO TELEMETRY · BUILD 2026.12 / v0.2.0',
    );
  });

  test('extension pages load fonts and scripts without any remote network request', async () => {
    const remoteRequests: string[] = [];
    const onRequest = (request: Request): void => {
      if (/^https?:/i.test(request.url())) remoteRequests.push(request.url());
    };
    app.context.on('request', onRequest);
    try {
      const options = await app.openOptions();
      await options.evaluate(() => document.fonts.ready);
      const popup = await app.context.newPage();
      await popup.goto(`chrome-extension://${app.extId}/popup.html`);
      await popup.waitForSelector('.og-popup');
      await popup.waitForTimeout(300);
      expect(remoteRequests).toEqual([]);
    } finally {
      app.context.off('request', onRequest);
    }
  });
});
