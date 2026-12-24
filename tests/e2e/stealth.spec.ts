import { expect, test } from './fixtures';

/**
 * Regression tests from the v0.1.0 audit: page-world patches must not be
 * bypassable through same-origin blank frames, and must not hand fingerprinting
 * scripts an easy "this browser runs Observer Guard" signal.
 */
test.describe('Page-world hardening', () => {
  test('patches canvas readbacks inside about:blank and srcdoc iframes', async ({ app }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/frames-blank`);

    const result = await page.evaluate(() => {
      const read = (win: Window & typeof globalThis): number => {
        const canvas = win.document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        ctx.fillStyle = '#ff0000';
        ctx.fillRect(0, 0, 32, 32);
        const data = ctx.getImageData(0, 0, 32, 32).data;
        let changed = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] !== 255 || data[i + 1] !== 0 || data[i + 2] !== 0) changed += 1;
        }
        return changed;
      };

      // Classic bypass: grab pristine prototypes from a fresh same-origin frame.
      const blank = document.createElement('iframe');
      document.body.appendChild(blank);
      const blankChanged = read(blank.contentWindow as Window & typeof globalThis);

      const proto = (blank.contentWindow as Window & typeof globalThis).CanvasRenderingContext2D.prototype;
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 16, 16);
      const borrowed = proto.getImageData.call(ctx, 0, 0, 16, 16).data;
      let borrowedChanged = 0;
      for (let i = 0; i < borrowed.length; i += 4) {
        if (borrowed[i] !== 255 || borrowed[i + 1] !== 0 || borrowed[i + 2] !== 0) borrowedChanged += 1;
      }

      // WebGL readPixels inside an about:blank frame is patched too.
      const blankWindow = blank.contentWindow as Window & typeof globalThis;
      const glCanvas = blankWindow.document.createElement('canvas');
      glCanvas.width = 16;
      glCanvas.height = 16;
      const gl = (glCanvas.getContext('webgl', { preserveDrawingBuffer: true }) ??
        glCanvas.getContext('webgl2', { preserveDrawingBuffer: true })) as
        | WebGLRenderingContext
        | WebGL2RenderingContext
        | null;
      let webglChanged = -1;
      if (gl) {
        gl.clearColor(1, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const pixels = new blankWindow.Uint8Array(16 * 16 * 4);
        gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        webglChanged = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] !== 255 || pixels[i + 1] !== 0 || pixels[i + 2] !== 0) webglChanged += 1;
        }
      }

      return {
        blankChanged,
        borrowedChanged,
        webglChanged,
        gpc: (blank.contentWindow as Window).navigator.globalPrivacyControl,
      };
    });

    expect(result.blankChanged).toBeGreaterThan(0);
    expect(result.borrowedChanged).toBeGreaterThan(0);
    expect(result.webglChanged).toBeGreaterThan(0);
    expect(result.webglChanged).toBeLessThanOrEqual(10);
    expect(result.gpc).toBe(true);
  });

  test('leaves no detectable globals and keeps patched functions looking native', async ({ app }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/stealth`);

    const result = await page.evaluate(() => {
      const gpcGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, 'globalPrivacyControl')?.get;
      const webglProto = typeof WebGLRenderingContext !== 'undefined' ? WebGLRenderingContext.prototype : null;
      const webgl2Proto = typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext.prototype : null;

      return {
        globals: Object.getOwnPropertyNames(window).filter((key) => /observerguard|^__og/i.test(key)),
        symbols: Object.getOwnPropertySymbols(window).length,
        getImageData: Function.prototype.toString.call(CanvasRenderingContext2D.prototype.getImageData),
        getImageDataName: CanvasRenderingContext2D.prototype.getImageData.name,
        getImageDataLength: CanvasRenderingContext2D.prototype.getImageData.length,
        toDataURL: Function.prototype.toString.call(HTMLCanvasElement.prototype.toDataURL),
        toDataURLName: HTMLCanvasElement.prototype.toDataURL.name,
        toBlob: Function.prototype.toString.call(HTMLCanvasElement.prototype.toBlob),
        webglReadPixels: webglProto ? Function.prototype.toString.call(webglProto.readPixels) : null,
        webglReadPixelsName: webglProto?.readPixels.name ?? null,
        webglReadPixelsLength: webglProto?.readPixels.length ?? null,
        webgl2ReadPixels: webgl2Proto ? Function.prototype.toString.call(webgl2Proto.readPixels) : null,
        webgl2ReadPixelsName: webgl2Proto?.readPixels.name ?? null,
        webgl2ReadPixelsLength: webgl2Proto?.readPixels.length ?? null,
        pushState: Function.prototype.toString.call(History.prototype.pushState),
        pushStateName: History.prototype.pushState.name,
        pushStateLength: History.prototype.pushState.length,
        toStringItself: Function.prototype.toString.call(Function.prototype.toString),
        toStringViaMethod: Function.prototype.toString.toString(),
        gpcGetter: gpcGetter ? Function.prototype.toString.call(gpcGetter) : null,
        gpcGetterName: gpcGetter?.name ?? null,
        toBlobPrototype: 'prototype' in HTMLCanvasElement.prototype.toBlob,
        illegalThis: (() => {
          try {
            Function.prototype.toString.call({});
            return 'no-throw';
          } catch (error) {
            return (error as Error).constructor.name;
          }
        })(),
      };
    });

    expect(result.globals).toEqual([]);
    expect(result.symbols).toBe(0);
    expect(result.getImageData).toBe('function getImageData() { [native code] }');
    expect(result.getImageDataName).toBe('getImageData');
    expect(result.getImageDataLength).toBe(4);
    expect(result.toDataURL).toBe('function toDataURL() { [native code] }');
    expect(result.toDataURLName).toBe('toDataURL');
    expect(result.toBlob).toBe('function toBlob() { [native code] }');
    expect(result.webglReadPixels).toBe('function readPixels() { [native code] }');
    expect(result.webglReadPixelsName).toBe('readPixels');
    expect(result.webglReadPixelsLength).toBe(7);
    expect(result.webgl2ReadPixels).toBe('function readPixels() { [native code] }');
    expect(result.webgl2ReadPixelsName).toBe('readPixels');
    expect(result.webgl2ReadPixelsLength).toBe(7);
    expect(result.pushState).toBe('function pushState() { [native code] }');
    expect(result.pushStateName).toBe('pushState');
    expect(result.pushStateLength).toBe(2);
    expect(result.toStringItself).toBe('function toString() { [native code] }');
    expect(result.toStringViaMethod).toBe('function toString() { [native code] }');
    expect(result.gpcGetter).toBe('function get globalPrivacyControl() { [native code] }');
    expect(result.gpcGetterName).toBe('get globalPrivacyControl');
    expect(result.toBlobPrototype).toBe(false);
    expect(result.illegalThis).toBe('TypeError');
  });

  test('does not post a window message for every canvas read', async ({ app }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/canvas-burst`);

    const messages = await page.evaluate(async () => {
      let seen = 0;
      window.addEventListener('message', () => {
        seen += 1;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 8;
      canvas.height = 8;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      for (let i = 0; i < 200; i += 1) ctx.getImageData(0, 0, 8, 8);
      await new Promise((resolve) => setTimeout(resolve, 600));
      return seen;
    });

    // Reads are coalesced: a burst of 200 reads produces a handful of messages.
    expect(messages).toBeLessThanOrEqual(3);

    const tabId = await app.currentTabId(page);
    await expect.poll(async () => (await app.notes(tabId))?.canvasReads ?? 0).toBe(200);
  });

  // Playwright's Chromium runs with the back/forward cache disabled, so this
  // covers the reload path; the bfcache path is handled by a pageshow listener.
  test('keeps counting Field Notes after navigating back', async ({ app }) => {
    app.setHtml(
      '<!doctype html><html><head><meta charset="utf-8"><title>bf</title></head><body><a id="l" href="/x?utm_source=a">x</a></body></html>',
    );
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/bf-first`);
    const tabId = await app.currentTabId(page);
    await expect.poll(async () => (await app.notes(tabId))?.url ?? null).toBe(
      `http://localhost:${app.httpPort}/bf-first`,
    );

    await page.goto(`http://localhost:${app.httpPort}/bf-second`);
    await expect.poll(async () => (await app.notes(tabId))?.url ?? null).toBe(
      `http://localhost:${app.httpPort}/bf-second`,
    );

    await page.goBack();
    await expect.poll(async () => (await app.notes(tabId))?.url ?? null).toBe(
      `http://localhost:${app.httpPort}/bf-first`,
    );
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 4;
      canvas.getContext('2d')!.getImageData(0, 0, 4, 4);
    });
    await expect.poll(async () => (await app.notes(tabId))?.canvasReads ?? 0).toBe(1);
  });
});
