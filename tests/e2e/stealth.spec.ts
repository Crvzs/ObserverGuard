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

      // Cross-realm Uint8Array passed into the parent window's WebGL context is still perturbed.
      const parentGlCanvas = document.createElement('canvas');
      parentGlCanvas.width = 16;
      parentGlCanvas.height = 16;
      const parentGl = (parentGlCanvas.getContext('webgl', { preserveDrawingBuffer: true }) ??
        parentGlCanvas.getContext('webgl2', { preserveDrawingBuffer: true })) as
        | WebGLRenderingContext
        | WebGL2RenderingContext
        | null;
      let crossRealmWebglChanged = -1;
      if (parentGl) {
        parentGl.clearColor(1, 0, 0, 1);
        parentGl.clear(parentGl.COLOR_BUFFER_BIT);
        const foreignPixels = new blankWindow.Uint8Array(16 * 16 * 4);
        parentGl.readPixels(0, 0, 16, 16, parentGl.RGBA, parentGl.UNSIGNED_BYTE, foreignPixels);
        crossRealmWebglChanged = 0;
        for (let i = 0; i < foreignPixels.length; i += 4) {
          if (foreignPixels[i] !== 255 || foreignPixels[i + 1] !== 0 || foreignPixels[i + 2] !== 0) {
            crossRealmWebglChanged += 1;
          }
        }
      }

      return {
        blankChanged,
        borrowedChanged,
        webglChanged,
        crossRealmWebglChanged,
        gpc: (blank.contentWindow as Window).navigator.globalPrivacyControl,
      };
    });

    expect(result.blankChanged).toBeGreaterThan(0);
    expect(result.borrowedChanged).toBeGreaterThan(0);
    expect(result.webglChanged).toBeGreaterThan(0);
    expect(result.webglChanged).toBeLessThanOrEqual(10);
    expect(result.crossRealmWebglChanged).toBeGreaterThan(0);
    expect(result.crossRealmWebglChanged).toBeLessThanOrEqual(10);
    expect(result.gpc).toBe(true);
  });

  test('leaves no detectable globals, keeps Function.prototype.toString native, and preserves method metadata', async ({
    app,
  }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/stealth`);

    const result = await page.evaluate(() => {
      const gpcGetter = Object.getOwnPropertyDescriptor(Navigator.prototype, 'globalPrivacyControl')?.get;
      const webglProto = typeof WebGLRenderingContext !== 'undefined' ? WebGLRenderingContext.prototype : null;
      const webgl2Proto = typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext.prototype : null;

      return {
        globals: Object.getOwnPropertyNames(window).filter((key) => /observerguard|^__og/i.test(key)),
        symbols: Object.getOwnPropertySymbols(window).length,
        getImageDataName: CanvasRenderingContext2D.prototype.getImageData.name,
        getImageDataLength: CanvasRenderingContext2D.prototype.getImageData.length,
        toDataURLName: HTMLCanvasElement.prototype.toDataURL.name,
        toBlobName: HTMLCanvasElement.prototype.toBlob.name,
        webglReadPixelsName: webglProto?.readPixels.name ?? null,
        webglReadPixelsLength: webglProto?.readPixels.length ?? null,
        webgl2ReadPixelsName: webgl2Proto?.readPixels.name ?? null,
        webgl2ReadPixelsLength: webgl2Proto?.readPixels.length ?? null,
        pushStateName: History.prototype.pushState.name,
        pushStateLength: History.prototype.pushState.length,
        // Function.prototype.toString must remain completely untouched native C++.
        toStringItself: Function.prototype.toString.call(Function.prototype.toString),
        toStringViaMethod: Function.prototype.toString.toString(),
        toStringProxyResult: Function.prototype.toString.call(new Proxy(() => undefined, {})),
        toStringProtoObjectThrows: (() => {
          try {
            Function.prototype.toString.call(Object.create(Function.prototype));
            return 'no-throw';
          } catch (error) {
            return (error as Error).constructor.name;
          }
        })(),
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
    expect(result.getImageDataName).toBe('getImageData');
    expect(result.getImageDataLength).toBe(4);
    expect(result.toDataURLName).toBe('toDataURL');
    expect(result.toBlobName).toBe('toBlob');
    expect(result.webglReadPixelsName).toBe('readPixels');
    expect(result.webglReadPixelsLength).toBe(7);
    expect(result.webgl2ReadPixelsName).toBe('readPixels');
    expect(result.webgl2ReadPixelsLength).toBe(7);
    expect(result.pushStateName).toBe('pushState');
    expect(result.pushStateLength).toBe(2);
    expect(result.toStringItself).toBe('function toString() { [native code] }');
    expect(result.toStringViaMethod).toBe('function toString() { [native code] }');
    expect(result.toStringProxyResult).toBe('function () { [native code] }');
    expect(result.toStringProtoObjectThrows).toBe('TypeError');
    expect(result.gpcGetterName).toBe('get globalPrivacyControl');
    expect(result.toBlobPrototype).toBe(false);
    expect(result.illegalThis).toBe('TypeError');
  });

  test('passes CreepJS-style non-Proxy prototype, constructor and descriptor checks', async ({ app }) => {
    const page = await app.newPage();
    await page.goto(`http://localhost:${app.httpPort}/stealth-proxy-checks`);

    const report = await page.evaluate(() => {
      const gpcDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'globalPrivacyControl');
      const targets: Array<[string, unknown]> = [
        ['Function.toString', Function.prototype.toString],
        ['Canvas2D.getImageData', CanvasRenderingContext2D.prototype.getImageData],
        ['Canvas.toDataURL', HTMLCanvasElement.prototype.toDataURL],
        ['Canvas.toBlob', HTMLCanvasElement.prototype.toBlob],
        ['Offscreen2D.getImageData', OffscreenCanvasRenderingContext2D.prototype.getImageData],
        ['Offscreen.convertToBlob', OffscreenCanvas.prototype.convertToBlob],
        ['WebGL.readPixels', WebGLRenderingContext.prototype.readPixels],
        ['WebGL2.readPixels', WebGL2RenderingContext.prototype.readPixels],
        ['History.pushState', History.prototype.pushState],
        ['History.replaceState', History.prototype.replaceState],
        ['Navigator.gpc.get', gpcDesc?.get],
      ];

      const failures: string[] = [];
      for (const [label, fn] of targets) {
        if (typeof fn !== 'function') {
          failures.push(`${label}: not a function`);
          continue;
        }
        // 1. Reflect.setPrototypeOf cyclic check (Proxy returns true / recurses).
        try {
          if (Reflect.setPrototypeOf(fn, fn) !== false) {
            failures.push(`${label}: Reflect.setPrototypeOf(fn, fn) did not return false`);
          }
        } catch (err) {
          failures.push(`${label}: Reflect.setPrototypeOf threw ${(err as Error).name}`);
        }
        // 2. Object.setPrototypeOf cyclic check must throw TypeError (not RangeError).
        try {
          Object.setPrototypeOf(fn, fn);
          failures.push(`${label}: Object.setPrototypeOf(fn, fn) did not throw`);
        } catch (err) {
          if ((err as Error).name !== 'TypeError') {
            failures.push(`${label}: Object.setPrototypeOf threw ${(err as Error).name}`);
          }
        }
        // 3. __proto__ cyclic assignment must throw TypeError (not RangeError).
        try {
          (fn as unknown as { __proto__: unknown }).__proto__ = fn;
          failures.push(`${label}: __proto__ = fn did not throw`);
        } catch (err) {
          if ((err as Error).name !== 'TypeError') {
            failures.push(`${label}: __proto__ threw ${(err as Error).name}`);
          }
        }
        // 4. Non-constructable & no prototype property.
        if ('prototype' in fn) failures.push(`${label}: has own/inherited prototype property`);
        try {
          Reflect.construct(fn, []);
          failures.push(`${label}: is constructable`);
        } catch (err) {
          if ((err as Error).name !== 'TypeError') {
            failures.push(`${label}: construct threw ${(err as Error).name}`);
          }
        }
        // 5. Own property names match native functions.
        const ownNames = Object.getOwnPropertyNames(fn).sort().join(',');
        if (ownNames !== 'length,name') {
          failures.push(`${label}: ownNames=${ownNames}`);
        }
      }

      // 6. Navigator.prototype.globalPrivacyControl enforces legal receiver.
      let protoCallError = 'no-throw';
      try {
        gpcDesc?.get?.call(Navigator.prototype);
      } catch (err) {
        protoCallError = (err as Error).name;
      }

      // 7. Thrown errors must not leak chrome-extension:// frames in Error.stack.
      const stackChecks: Array<[string, () => unknown]> = [
        ['Function.toString', () => Function.prototype.toString.call({})],
        ['Canvas2D.getImageData', () => CanvasRenderingContext2D.prototype.getImageData.call({}, 0, 0, 1, 1)],
        ['Canvas.toDataURL', () => HTMLCanvasElement.prototype.toDataURL.call({})],
        ['History.pushState', () => History.prototype.pushState.call({}, null, '', '/x')],
        ['Navigator.gpc', () => gpcDesc?.get?.call(Navigator.prototype)],
      ];
      const leakedStacks: string[] = [];
      for (const [label, trigger] of stackChecks) {
        try {
          trigger();
          leakedStacks.push(`${label}: did not throw`);
        } catch (err) {
          const stack = String((err as Error)?.stack ?? '');
          if (stack.includes('chrome-extension://')) {
            leakedStacks.push(`${label}: ${stack}`);
          }
        }
      }

      return {
        failures,
        protoCallError,
        leakedStacks,
        gpcValue: navigator.globalPrivacyControl,
      };
    });

    expect(report.failures).toEqual([]);
    expect(report.protoCallError).toBe('TypeError');
    expect(report.leakedStacks).toEqual([]);
    expect(report.gpcValue).toBe(true);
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

  test('posts zero observerGuard.links messages on normal page load with default settings', async ({
    app,
  }) => {
    const page = await app.newPage();
    await page.addInitScript(() => {
      const seen: unknown[] = [];
      (window as unknown as { __ogLinkMessages: unknown[] }).__ogLinkMessages = seen;
      window.addEventListener('message', (event) => {
        const data = event.data as { __observerGuard?: unknown } | null;
        if (data && data.__observerGuard === 'observerGuard.links') seen.push(data);
      });
    });
    await page.goto(`http://localhost:${app.httpPort}/quiet-load`);
    await page.waitForTimeout(300);
    const messages = await page.evaluate(
      () => (window as unknown as { __ogLinkMessages: unknown[] }).__ogLinkMessages,
    );
    expect(messages).toEqual([]);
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
