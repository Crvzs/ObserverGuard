import { expect, test, type App } from './fixtures';

function siteHtml(port: number): string {
  return `<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Badge site</title></head>
  <body>
    <a id="tracked" href="/story?utm_source=x&id=1&fbclid=y">story</a>
    <a id="pinged" href="/plain" ping="http://localhost:${port}/audit">plain</a>
  </body>
</html>`;
}

const CLEAN_HTML = '<!doctype html><html><head><meta charset="utf-8"><title>Clean</title></head><body><p>clean</p></body></html>';

async function badgeText(app: App, tabId: number): Promise<string> {
  return app.control.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId);
}

async function readCanvas(page: import('@playwright/test').Page, times = 1): Promise<void> {
  await page.evaluate((count) => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    for (let i = 0; i < count; i += 1) ctx.getImageData(0, 0, 8, 8);
  }, times);
}

test.describe('Toolbar badge', () => {
  test('is off by default and mirrors each tab’s Field Notes when enabled', async ({ app }) => {
    app.setHtml(siteHtml(app.httpPort));
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/badge-one`);
    const tabId = await app.currentTabId(page);

    // 2 canvas readbacks + 1 clean link + 1 ping removal = 4 events.
    await readCanvas(page, 2);
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        if (!notes) return null;
        return (
          notes.canvasReads +
          notes.links.linksCleaned +
          notes.links.pingsRemoved +
          notes.links.urlCleaned +
          notes.links.ampUnwrapped +
          notes.links.redirectsUnwrapped
        );
      })
      .toBe(4);

    // Badge is off by default: counts accumulate but no badge is set.
    expect((await app.getSettings()).badge.enabled).toBe(false);
    expect(await badgeText(app, tabId)).toBe('');

    const options = await app.openOptions();
    const badgeToggle = options.locator('#badge-toggle');
    await expect(badgeToggle).not.toBeChecked();
    await expect(options.locator('.notes-badge h3')).toHaveText('Show event count on toolbar icon');
    await options.locator('.notes-badge .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).badge.enabled)
      .toBe(true);
    await expect(badgeToggle).toBeChecked();
    await expect
      .poll(() => options.evaluate(() => document.activeElement?.getAttribute('data-focus')))
      .toBe('badge-toggle');

    // Enabling the setting applies the stored session count to open tabs.
    await expect.poll(() => badgeText(app, tabId)).toBe('4');

    // Later Field Notes updates on this tab update its badge.
    await readCanvas(page, 1);
    await expect.poll(() => badgeText(app, tabId)).toBe('5');

    // A second tab starts at zero with no badge, then counts independently.
    app.setHtml(CLEAN_HTML);
    const second = await app.newPage();
    await second.goto(`http://localhost:${app.httpPort}/badge-two`);
    const secondTabId = await app.currentTabId(second);
    await expect.poll(async () => (await app.notes(secondTabId)) !== null).toBe(true);
    await expect.poll(() => badgeText(app, secondTabId)).toBe('');
    await readCanvas(second, 1);
    await expect.poll(() => badgeText(app, secondTabId)).toBe('1');
    expect(await badgeText(app, tabId)).toBe('5');

    // Turning the setting off clears badges on every open tab.
    await options.locator('.notes-badge .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).badge.enabled)
      .toBe(false);
    await expect.poll(() => badgeText(app, tabId)).toBe('');
    await expect.poll(() => badgeText(app, secondTabId)).toBe('');

    // Turning it back on restores counts that are still in session memory.
    await options.locator('.notes-badge .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).badge.enabled)
      .toBe(true);
    await expect.poll(() => badgeText(app, tabId)).toBe('5');
    await expect.poll(() => badgeText(app, secondTabId)).toBe('1');

    // A new document resets the badge to empty until events happen again.
    app.setHtml(CLEAN_HTML);
    await page.goto(`http://localhost:${app.httpPort}/badge-next`);
    await expect
      .poll(async () => {
        const notes = await app.notes(tabId);
        if (!notes) return null;
        return {
          url: notes.url,
          total:
            notes.canvasReads +
            notes.links.linksCleaned +
            notes.links.pingsRemoved +
            notes.links.urlCleaned +
            notes.links.ampUnwrapped +
            notes.links.redirectsUnwrapped,
        };
      })
      .toEqual({ url: `http://localhost:${app.httpPort}/badge-next`, total: 0 });
    await expect.poll(() => badgeText(app, tabId)).toBe('');
    await readCanvas(page, 1);
    await expect.poll(() => badgeText(app, tabId)).toBe('1');

    // Closing a tab removes its session notes and leaves other tabs alone.
    await second.close();
    await expect.poll(async () => (await app.getSession())['og.notes.' + secondTabId] ?? null).toBeNull();
    expect(await badgeText(app, tabId)).toBe('1');
  });

  test('persists the Field Notes toggle across reloads', async ({ app }) => {
    const options = await app.openOptions();
    await expect(options.locator('#badge-toggle')).not.toBeChecked();
    expect((await app.getSettings()).badge.enabled).toBe(false);

    await options.locator('.notes-badge .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).badge.enabled)
      .toBe(true);

    await options.reload();
    await options.waitForSelector('.page');
    await expect(options.locator('#badge-toggle')).toBeChecked();

    await options.locator('.notes-badge .og-toggle').click();
    await expect
      .poll(async () => (await app.getSettings()).badge.enabled)
      .toBe(false);

    await options.reload();
    await options.waitForSelector('.page');
    await expect(options.locator('#badge-toggle')).not.toBeChecked();
  });
});
