import type { Page } from '@playwright/test';
import { expect, test, type App } from './fixtures';

interface ChromeEvent<TArgs extends unknown[]> {
  dispatch: (...args: TArgs) => void;
}

interface ChromeTestHooks {
  commands: { onCommand: ChromeEvent<[string]> };
  contextMenus: { onClicked: ChromeEvent<[Record<string, unknown>, Record<string, unknown>]> };
}

async function dispatchCommand(app: App, command: string) {
  await app.sw.evaluate(
    ({ command: requested }) => {
      const hooks = chrome as unknown as ChromeTestHooks;
      hooks.commands.onCommand.dispatch(requested);
    },
    { command },
  );
}

async function clickContextMenu(
  app: App,
  menuItemId: string,
  linkUrl: string,
  tabId: number,
) {
  await app.sw.evaluate(
    ({ menuItemId: id, linkUrl: url, tabId: targetTabId }) => {
      const hooks = chrome as unknown as ChromeTestHooks;
      hooks.contextMenus.onClicked.dispatch({ menuItemId: id, linkUrl: url }, { id: targetTabId });
    },
    { menuItemId, linkUrl, tabId },
  );
}

async function readClipboard(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

test.describe('Everyday UX (commands, context menu, toast)', () => {
  test('toggles Dimmer with the keyboard command', async ({ app }) => {
    expect((await app.getSettings()).modules.dimmer.enabled).toBe(false);
    expect((await app.getScripts()).some((script) => script.id === 'og-dimmer')).toBe(false);

    await dispatchCommand(app, 'toggle-dimmer');
    await expect.poll(async () => (await app.getSettings()).modules.dimmer.enabled).toBe(true);
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .toContain('og-dimmer');

    await dispatchCommand(app, 'toggle-dimmer');
    await expect.poll(async () => (await app.getSettings()).modules.dimmer.enabled).toBe(false);
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .not.toContain('og-dimmer');
  });

  test('copies a cleaned current-tab link with the shortcut and shows a self-dismissing toast', async ({
    app,
  }) => {
    await app.patchSettings((settings) => {
      settings.allowlist.links = ['localhost'];
      settings.modules.links.customParams = ['ref_code'];
    });
    const port = app.httpPort;
    await app.context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: `http://localhost:${port}`,
    });
    const page = await app.newPage();
    const rawUrl = `http://localhost:${port}/article?utm_source=news&ref_code=abc&id=7#frag`;
    await page.goto(rawUrl);
    await page.bringToFront();
    await expect(page).toHaveURL(rawUrl);

    await dispatchCommand(app, 'copy-clean-link');
    const host = page.locator('#og-copy-toast');
    await expect(host).toHaveCount(1);
    const hostStyle = await host.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        position: style.position,
        right: style.right,
        bottom: style.bottom,
        zIndex: style.zIndex,
        pointerEvents: style.pointerEvents,
      };
    });
    expect(hostStyle).toEqual({
      position: 'fixed',
      right: '18px',
      bottom: '18px',
      zIndex: '2147483647',
      pointerEvents: 'none',
    });
    const toast = await host.evaluate((element) => {
      const box = element.shadowRoot?.querySelector('[role="status"]');
      return {
        text: box?.textContent ?? '',
        pointerEvents: box ? getComputedStyle(box).pointerEvents : '',
        borderLeft: box ? getComputedStyle(box).borderLeftColor : '',
      };
    });
    expect(toast.text).toBe('Copied clean link');
    expect(toast.pointerEvents).toBe('none');
    expect(toast.borderLeft).toContain('227, 163, 75');
    expect(await readClipboard(page)).toBe(`http://localhost:${port}/article?id=7#frag`);

    // The toast removes itself after roughly two seconds.
    await expect(host).toHaveCount(0, { timeout: 5_000 });

    // Already-clean input gets the neutral message.
    const cleanUrl = `http://localhost:${port}/clean?id=1`;
    await page.goto(cleanUrl);
    await page.bringToFront();
    await dispatchCommand(app, 'copy-clean-link');
    const cleanHost = page.locator('#og-copy-toast');
    await expect(cleanHost).toHaveCount(1);
    await expect
      .poll(() =>
        cleanHost.evaluate(
          (element) => element.shadowRoot?.querySelector('[role="status"]')?.textContent ?? '',
        ),
      )
      .toBe('Copied — already clean');
    expect(await readClipboard(page)).toBe(cleanUrl);
  });

  test('cleans, unwraps and copies a link from the context menu', async ({ app }) => {
    await app.patchSettings((settings) => {
      settings.modules.links.customParams = ['ref_code'];
    });
    const port = app.httpPort;
    await app.context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: `http://localhost:${port}`,
    });
    const page = await app.newPage();
    await page.goto(`http://localhost:${port}/context-menu`);
    await page.bringToFront();
    const tab = await app.tabInfoFor(page);

    const target = 'https://example.com/story?utm_source=fb&ref_code=abc&id=9#top';
    const wrapped = `https://l.facebook.com/l.php?u=${encodeURIComponent(target)}&h=abc`;
    await clickContextMenu(app, 'og-copy-clean-link', wrapped, tab.id);
    const host = page.locator('#og-copy-toast');
    await expect(host).toHaveCount(1);
    await expect
      .poll(() =>
        host.evaluate(
          (element) => element.shadowRoot?.querySelector('[role="status"]')?.textContent ?? '',
        ),
      )
      .toBe('Copied clean link');
    expect(await readClipboard(page)).toBe('https://example.com/story?id=9#top');
    await expect(host).toHaveCount(0, { timeout: 5_000 });

    await clickContextMenu(app, 'og-copy-clean-link', 'https://example.com/clean?x=1', tab.id);
    const cleanHost = page.locator('#og-copy-toast');
    await expect(cleanHost).toHaveCount(1);
    await expect
      .poll(() =>
        cleanHost.evaluate(
          (element) => element.shadowRoot?.querySelector('[role="status"]')?.textContent ?? '',
        ),
      )
      .toBe('Copied — already clean');
    expect(await readClipboard(page)).toBe('https://example.com/clean?x=1');
  });
});
