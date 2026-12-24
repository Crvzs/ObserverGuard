import { expect, test } from './fixtures';

function dimmerHtml(): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Dimmer</title>
    <style>
      #probe {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        margin: 0;
        padding: 0;
        border: 0;
        z-index: 1;
        background: #fdfdfd;
        color: #111;
        font: 20px sans-serif;
      }
    </style>
  </head>
  <body>
    <button id="probe" type="button">probe</button>
    <script>
      window.__probeClicks = 0;
      document.getElementById('probe').addEventListener('click', () => {
        window.__probeClicks += 1;
      });
      if (window.top === window) {
        const frame = document.createElement('iframe');
        frame.id = 'child';
        frame.src = '/child-frame';
        document.body.append(frame);
      }
    </script>
  </body>
</html>`;
}

test.describe('Dimmer', () => {
  test('stays off and unregistered by default', async ({ app }) => {
    app.setHtml(dimmerHtml());
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/dimmer-off`);
    await expect(page.locator('#probe')).toBeVisible();
    expect(await page.locator('og-dimmer').count()).toBe(0);
    expect((await app.getScripts()).map((script) => script.id)).not.toContain('og-dimmer');
  });

  test('covers the top frame, passes clicks through and follows live settings', async ({ app }) => {
    app.setHtml(dimmerHtml());
    await app.patchSettings((s) => {
      s.modules.dimmer.enabled = true;
    });

    const scripts = await app.getScripts();
    expect(scripts.find((script) => script.id === 'og-dimmer')).toMatchObject({
      id: 'og-dimmer',
      js: ['dimmer.js'],
      matches: ['http://*/*', 'https://*/*'],
      runAt: 'document_start',
      allFrames: false,
      world: 'ISOLATED',
      persistAcrossSessions: true,
    });

    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/dimmer-on`);
    await page.waitForSelector('og-dimmer[data-observer-guard="dimmer"]');

    const overlayInfo = await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>('og-dimmer[data-observer-guard="dimmer"]')!;
      const layer = host.shadowRoot?.querySelector<HTMLElement>('[data-og-dimmer-layer]');
      if (!layer) throw new Error('dimmer layer missing');
      const layerStyle = getComputedStyle(layer);
      const hostStyle = getComputedStyle(host);
      const rect = layer.getBoundingClientRect();
      return {
        parentIsRoot: host.parentElement === document.documentElement,
        hostAriaHidden: host.getAttribute('aria-hidden'),
        layerAriaHidden: layer.getAttribute('aria-hidden'),
        opacity: layerStyle.opacity,
        background: layerStyle.backgroundColor,
        layerPointerEvents: layerStyle.pointerEvents,
        hostPointerEvents: hostStyle.pointerEvents,
        hostPosition: hostStyle.position,
        zIndex: hostStyle.zIndex,
        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    });

    expect(overlayInfo).toMatchObject({
      parentIsRoot: true,
      hostAriaHidden: 'true',
      layerAriaHidden: 'true',
      opacity: '0.35',
      background: 'rgb(0, 0, 0)',
      layerPointerEvents: 'none',
      hostPointerEvents: 'none',
      hostPosition: 'fixed',
      zIndex: '2147483647',
    });
    expect(overlayInfo.rect).toEqual({
      left: 0,
      top: 0,
      width: overlayInfo.viewport.width,
      height: overlayInfo.viewport.height,
    });

    // The overlay never intercepts pointer input.
    await page.mouse.click(180, 180);
    expect(
      await page.evaluate(() => (window as unknown as { __probeClicks: number }).__probeClicks),
    ).toBe(1);

    // Top frame only: the iframe receives no overlay.
    await expect.poll(() => page.frames().length).toBe(2);
    const child = page.frames().find((frame) => frame !== page.mainFrame())!;
    await expect.poll(() => child.evaluate(() => document.readyState)).toBe('complete');
    expect(await child.evaluate(() => document.querySelectorAll('og-dimmer').length)).toBe(0);

    // Live level change updates the existing overlay without recreating it.
    await page.evaluate(() => {
      document
        .querySelector<HTMLElement>('og-dimmer[data-observer-guard="dimmer"]')!
        .setAttribute('data-test-marker', 'keep');
    });
    await app.patchSettings((s) => {
      s.modules.dimmer.level = 60;
    });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const host = document.querySelector('og-dimmer[data-observer-guard="dimmer"]');
          const layer = host?.shadowRoot?.querySelector('[data-og-dimmer-layer]');
          return layer ? getComputedStyle(layer).opacity : null;
        }),
      )
      .toBe('0.6');
    expect(await page.locator('og-dimmer').count()).toBe(1);
    expect(
      await page.evaluate(() =>
        document
          .querySelector('og-dimmer[data-observer-guard="dimmer"]')
          ?.getAttribute('data-test-marker'),
      ),
    ).toBe('keep');

    // Allowlisting the host removes the overlay immediately, and removing the
    // exemption brings it back at the stored level.
    await app.patchSettings((s) => {
      s.allowlist.dimmer = ['localhost'];
    });
    await expect.poll(() => page.locator('og-dimmer').count()).toBe(0);
    await expect
      .poll(async () => (await app.getScripts()).find((s) => s.id === 'og-dimmer')?.excludeMatches)
      .toEqual(['*://localhost/*']);

    await app.patchSettings((s) => {
      s.allowlist.dimmer = [];
    });
    await expect.poll(() => page.locator('og-dimmer').count()).toBe(1);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const host = document.querySelector('og-dimmer[data-observer-guard="dimmer"]');
          const layer = host?.shadowRoot?.querySelector('[data-og-dimmer-layer]');
          return layer ? getComputedStyle(layer).opacity : null;
        }),
      )
      .toBe('0.6');

    // Turning the module off removes the overlay and unregisters the script.
    await app.patchSettings((s) => {
      s.modules.dimmer.enabled = false;
    });
    await expect.poll(() => page.locator('og-dimmer').count()).toBe(0);
    await expect
      .poll(async () => (await app.getScripts()).map((script) => script.id))
      .not.toContain('og-dimmer');
  });

  test('does not inject on an allowlisted host after a reload', async ({ app }) => {
    app.setHtml(dimmerHtml());
    await app.patchSettings((s) => {
      s.modules.dimmer.enabled = true;
      s.allowlist.dimmer = ['localhost'];
    });

    expect((await app.getScripts()).find((script) => script.id === 'og-dimmer')?.excludeMatches)
      .toEqual(['*://localhost/*']);

    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/dimmer-exempt`);
    await expect(page.locator('#probe')).toBeVisible();
    await page.waitForTimeout(400);
    expect(await page.locator('og-dimmer').count()).toBe(0);
  });
});
