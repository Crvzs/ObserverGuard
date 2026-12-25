import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { expect, test } from './fixtures';

type PixelData = ArrayLike<number>;

function decodeDataUrl(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('Not a data URL');
  return Buffer.from(dataUrl.slice(comma + 1), 'base64');
}

async function decodePng(input: Buffer): Promise<Buffer> {
  return sharp(input).ensureAlpha().raw().toBuffer();
}

/**
 * Counts pixels that changed away from pure red and checks that each changed
 * channel moved by 1–3 in the expected direction with alpha untouched.
 */
function analyseRed(data: PixelData): { changed: number; badAlpha: number; badDelta: number } {
  let changed = 0;
  let badAlpha = 0;
  let badDelta = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const base = [255, 0, 0];
    let pixelChanged = false;
    for (let c = 0; c < 3; c += 1) {
      const value = data[i + c] ?? 0;
      const expected = base[c] ?? 0;
      if (value === expected) continue;
      pixelChanged = true;
      const delta = c === 0 ? expected - value : value - expected;
      if (delta < 1 || delta > 3) badDelta += 1;
    }
    if (pixelChanged) changed += 1;
    if ((data[i + 3] ?? 255) !== 255) badAlpha += 1;
  }
  return { changed, badAlpha, badDelta };
}

async function sampleCanvas(page: Page) {
  return page.evaluate(async () => {
    const bytesToBase64 = (bytes: Uint8Array): string => {
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    };
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 32, 32);

    const before = Array.from(ctx.getImageData(0, 0, 32, 32).data);
    const dataUrl = canvas.toDataURL('image/png');
    const after = Array.from(ctx.getImageData(0, 0, 32, 32).data);
    const blobB64 = await new Promise<string>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('toBlob returned null'));
          return;
        }
        void blob.arrayBuffer().then(
          (buffer) => resolve(bytesToBase64(new Uint8Array(buffer))),
          (error: unknown) => reject(error),
        );
      }, 'image/png');
    });
    return { before, after, dataUrl, blobB64 };
  });
}

test.describe('Canvas Guard', () => {
  test('perturbs getImageData in place, deterministically per document, leaving alpha alone', async ({
    app,
  }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/canvas-read`);

    const result = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 64, 64);
      const first = ctx.getImageData(0, 0, 64, 64);
      const second = ctx.getImageData(0, 0, 64, 64);
      return { first: Array.from(first.data), second: Array.from(second.data) };
    });

    // Repeat reads inside one document return the same noised pixels.
    expect(result.first).toEqual(result.second);
    const stats = analyseRed(result.first);
    expect(stats.changed).toBeGreaterThan(0);
    expect(stats.changed).toBeLessThanOrEqual(10);
    expect(stats.badAlpha).toBe(0);
    expect(stats.badDelta).toBe(0);
  });

  test('perturbs WebGL readPixels UNSIGNED_BYTE RGBA reads deterministically and counts them', async ({
    app,
  }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/canvas-webgl`);

    const result = await page.evaluate(() => {
      const read = (kind: 'webgl' | 'webgl2') => {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const gl = canvas.getContext(kind, { preserveDrawingBuffer: true }) as
          | WebGLRenderingContext
          | WebGL2RenderingContext
          | null;
        if (!gl) return null;
        gl.clearColor(1, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const first = new Uint8Array(32 * 32 * 4);
        const second = new Uint8Array(32 * 32 * 4);
        gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, first);
        gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, second);
        return { first: Array.from(first), second: Array.from(second), error: gl.getError() };
      };
      return { webgl: read('webgl'), webgl2: read('webgl2') };
    });

    expect(result.webgl, 'WebGL context').not.toBeNull();
    if (!result.webgl) return;

    // Repeat reads in one document are identical, bounded and leave alpha alone.
    expect(result.webgl.first).toEqual(result.webgl.second);
    const stats = analyseRed(result.webgl.first);
    expect(stats.changed).toBeGreaterThan(0);
    expect(stats.changed).toBeLessThanOrEqual(10);
    expect(stats.badAlpha).toBe(0);
    expect(stats.badDelta).toBe(0);
    expect(result.webgl.error).toBe(0);

    if (result.webgl2) {
      expect(result.webgl2.first).toEqual(result.webgl2.second);
      const stats2 = analyseRed(result.webgl2.first);
      expect(stats2.changed).toBeGreaterThan(0);
      expect(stats2.changed).toBeLessThanOrEqual(10);
      expect(stats2.badAlpha).toBe(0);
      expect(stats2.badDelta).toBe(0);
      expect(result.webgl2.error).toBe(0);
    }

    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => (await app.notes(tabId))?.canvasReads ?? 0)
      .toBe(result.webgl2 ? 4 : 2);
  });

  test('perturbs visible pixels on mostly-transparent WebGL toDataURL without premultiplied-alpha erasure', async ({
    app,
  }) => {
    const renderSparseWebgl = async (page: Page) =>
      page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const gl = canvas.getContext('webgl', { alpha: true, preserveDrawingBuffer: true });
        if (!gl) return null;
        // Mostly transparent background, with a small 16x16 opaque red patch in the centre.
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(56, 56, 16, 16);
        gl.clearColor(1, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return canvas.toDataURL('image/png');
      });

    await app.patchSettings((s) => {
      s.allowlist.canvas = ['localhost'];
    });
    const basePage = await app.newPage();
    await basePage.goto(`http://localhost:${app.httpPort}/webgl-sparse-base`);
    const baseline = await renderSparseWebgl(basePage);
    expect(baseline).not.toBeNull();

    await app.patchSettings((s) => {
      s.allowlist.canvas = [];
    });
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/webgl-sparse-guarded`);
    const first = await renderSparseWebgl(page);
    const second = await renderSparseWebgl(page);
    expect(first).not.toBeNull();
    expect(first).toBe(second);
    expect(first).not.toBe(baseline);

    // Every changed pixel must be inside the opaque patch with ±1 RGB delta and alpha untouched.
    const basePixels = await decodePng(decodeDataUrl(baseline!));
    const guardedPixels = await decodePng(decodeDataUrl(first!));
    let changed = 0;
    for (let i = 0; i < basePixels.length; i += 4) {
      expect(guardedPixels[i + 3]).toBe(basePixels[i + 3]);
      const diff =
        guardedPixels[i] !== basePixels[i] ||
        guardedPixels[i + 1] !== basePixels[i + 1] ||
        guardedPixels[i + 2] !== basePixels[i + 2];
      if (!diff) continue;
      changed += 1;
      expect(basePixels[i + 3]).toBe(255);
      expect(Math.abs(guardedPixels[i]! - basePixels[i]!)).toBe(1);
      expect(Math.abs(guardedPixels[i + 1]! - basePixels[i + 1]!)).toBe(1);
      expect(Math.abs(guardedPixels[i + 2]! - basePixels[i + 2]!)).toBe(1);
    }
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThanOrEqual(4);
  });

  test('noises toDataURL/toBlob on detached copies without changing the source canvas', async ({
    app,
  }) => {
    // Baseline from a page where Canvas is exempt so readbacks are untouched.
    await app.patchSettings((s) => {
      s.allowlist.canvas = ['localhost'];
    });
    const baselinePage = await app.newPage();
    await baselinePage.goto(`http://localhost:${app.httpPort}/canvas-baseline`);
    const baseline = await sampleCanvas(baselinePage);
    expect(baseline.before).toEqual(baseline.after);
    expect(analyseRed(baseline.before).changed).toBe(0);
    expect(analyseRed(await decodePng(decodeDataUrl(baseline.dataUrl))).changed).toBe(0);
    expect(analyseRed(await decodePng(Buffer.from(baseline.blobB64, 'base64'))).changed).toBe(0);

    await app.patchSettings((s) => {
      s.allowlist.canvas = [];
    });
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/canvas-copy`);
    const protectedSample = await sampleCanvas(page);

    // Reading the original before and after toDataURL proves the source canvas
    // was not mutated: patched getImageData is stable on an untouched canvas.
    expect(protectedSample.before).toEqual(protectedSample.after);
    const sourceStats = analyseRed(protectedSample.before);
    expect(sourceStats.changed).toBeGreaterThan(0);
    expect(sourceStats.changed).toBeLessThanOrEqual(10);

    const dataPixels = await decodePng(decodeDataUrl(protectedSample.dataUrl));
    const blobPixels = await decodePng(Buffer.from(protectedSample.blobB64, 'base64'));
    const dataStats = analyseRed(dataPixels);
    const blobStats = analyseRed(blobPixels);
    expect(dataStats.changed).toBeGreaterThan(0);
    expect(dataStats.changed).toBeLessThanOrEqual(10);
    expect(dataStats.badDelta).toBe(0);
    expect(dataStats.badAlpha).toBe(0);
    expect(blobStats).toEqual(dataStats);
    // Noise is deterministic for the document, so both encoders see identical pixels.
    expect(Buffer.compare(dataPixels, blobPixels)).toBe(0);
    expect(protectedSample.dataUrl).not.toBe(baseline.dataUrl);
    expect(protectedSample.blobB64).not.toBe(baseline.blobB64);

    // 2 getImageData + 1 toDataURL + 1 toBlob in the protected document.
    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => (await app.notes(tabId))?.canvasReads ?? 0)
      .toBe(4);
  });

  test('preserves SecurityError for tainted canvases and does not count failed reads', async ({
    app,
  }) => {
    app.setHtml(
      [
        '<!doctype html><html><head><meta charset="utf-8"><title>Tainted</title></head><body>',
        `<img id="cross" src="http://127.0.0.1:${app.httpPort}/pixel.png">`,
        '</body></html>',
      ].join(''),
    );
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/canvas-tainted`);
    await page.waitForFunction(() => {
      const img = document.getElementById('cross');
      return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
    });

    const outcome = await page.evaluate(async () => {
      const img = document.getElementById('cross') as HTMLImageElement;
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 4;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, 4, 4);

      let getImageError = '';
      try {
        ctx.getImageData(0, 0, 4, 4);
      } catch (error) {
        getImageError = (error as DOMException).name;
      }

      let dataUrlError = '';
      try {
        canvas.toDataURL('image/png');
      } catch (error) {
        dataUrlError = (error as DOMException).name;
      }

      const result = await new Promise<{ hasBlob: boolean; error: string; callbackCalls: number }>((resolve) => {
        let callbackCalls = 0;
        try {
          canvas.toBlob((value) => {
            callbackCalls += 1;
            resolve({ hasBlob: value !== null, error: '', callbackCalls });
          });
        } catch (error) {
          resolve({ hasBlob: false, error: (error as DOMException).name, callbackCalls });
        }
      });

      return { getImageError, dataUrlError, blob: result };
    });

    // Tainted readbacks keep throwing exactly like native canvas APIs.
    expect(outcome.getImageError).toBe('SecurityError');
    expect(outcome.dataUrlError).toBe('SecurityError');
    expect(outcome.blob).toEqual({ hasBlob: false, error: 'SecurityError', callbackCalls: 0 });

    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => (await app.notes(tabId))?.url ?? null)
      .toBe(`http://localhost:${app.httpPort}/canvas-tainted`);
    await page.waitForTimeout(500);
    // Failed tainted readbacks must not be recorded as noised reads.
    expect((await app.notes(tabId))?.canvasReads ?? 0).toBe(0);
  });

  test('noises OffscreenCanvas getImageData and convertToBlob', async ({ app }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/canvas-offscreen`);

    const result = await page.evaluate(async () => {
      const offscreen = new OffscreenCanvas(16, 16);
      const ctx = offscreen.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 16, 16);
      const image = ctx.getImageData(0, 0, 16, 16);
      const blob = await offscreen.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return { pixels: Array.from(image.data), blobB64: btoa(binary) };
    });

    const readStats = analyseRed(result.pixels);
    expect(readStats.changed).toBeGreaterThan(0);
    expect(readStats.changed).toBeLessThanOrEqual(10);
    expect(readStats.badAlpha).toBe(0);
    expect(readStats.badDelta).toBe(0);

    const blobStats = analyseRed(await decodePng(Buffer.from(result.blobB64, 'base64')));
    expect(blobStats.changed).toBeGreaterThan(0);
    expect(blobStats.changed).toBeLessThanOrEqual(10);
    expect(blobStats.badAlpha).toBe(0);
    expect(blobStats.badDelta).toBe(0);

    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => (await app.notes(tabId))?.canvasReads ?? 0)
      .toBe(2);
  });

  test('exempts an allowlisted host while other modules keep running', async ({ app }) => {
    app.setHtml(
      [
        '<!doctype html><html><head><meta charset="utf-8"><title>Canvas exempt</title></head><body>',
        '<a id="link" href="/next?utm_source=t&keep=1">next</a>',
        '</body></html>',
      ].join(''),
    );
    await app.patchSettings((s) => {
      s.allowlist.canvas = ['localhost'];
    });

    const scripts = await app.getScripts();
    expect(scripts.find((script) => script.id === 'og-canvas-main')?.excludeMatches).toEqual([
      '*://localhost/*',
    ]);
    expect(scripts.find((script) => script.id === 'og-canvas-isolated')?.excludeMatches).toEqual([
      '*://localhost/*',
    ]);

    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/canvas-exempt`);
    await expect(page.locator('#link')).toHaveAttribute(
      'href',
      `http://localhost:${app.httpPort}/next?keep=1`,
    );

    const result = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 16, 16);
      const pixels = Array.from(ctx.getImageData(0, 0, 16, 16).data);
      const dataUrl = canvas.toDataURL('image/png');
      return {
        installed: '__observerGuardCanvasInstalled' in window,
        pixels,
        dataUrl,
        gpc: navigator.globalPrivacyControl,
      };
    });

    expect(result.installed).toBe(false);
    expect(analyseRed(result.pixels).changed).toBe(0);
    expect(analyseRed(await decodePng(decodeDataUrl(result.dataUrl))).changed).toBe(0);
    // Signal's page getter still runs on this host.
    expect(result.gpc).toBe(true);

    // Links' isolated script still runs and records pageStart; canvas counts stay zero.
    const tabId = await app.currentTabId(page);
    await expect
      .poll(async () => (await app.notes(tabId))?.url ?? null)
      .toBe(`http://localhost:${app.httpPort}/canvas-exempt`);
    await page.waitForTimeout(400);
    expect((await app.notes(tabId))?.canvasReads ?? 0).toBe(0);
  });
});
