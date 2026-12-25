import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { isGuarded, patchMethod, reflectApply } from '../src/page/native';
import {
  GL_UNSIGNED_BYTE,
  perturbImageData,
  perturbImageDataTargets,
  perturbReadPixels,
} from '../src/page/pixels';

const CHANNEL = 'observerGuard.canvas';
/** Read counts are coalesced so a burst of readbacks posts a single message. */
const BROADCAST_DELAY_MS = 250;
/** Only the top-left region of a canvas copy is read back and noised. */
const COPY_REGION = 256;

function randomSeed(): number {
  try {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0] ?? 0;
  } catch {
    return Math.floor(Math.random() * 0xffffffff) >>> 0;
  }
}

export default defineUnlistedScript(() => {
  // A same-origin frame that navigates away from its initial about:blank
  // document keeps its window, so this script can run twice in one realm.
  // The check uses a private probe instead of a detectable window flag.
  const alreadyGuarded =
    (typeof CanvasRenderingContext2D !== 'undefined' &&
      isGuarded(CanvasRenderingContext2D.prototype.getImageData)) ||
    (typeof WebGLRenderingContext !== 'undefined' &&
      isGuarded(WebGLRenderingContext.prototype.readPixels)) ||
    (typeof WebGL2RenderingContext !== 'undefined' &&
      isGuarded(WebGL2RenderingContext.prototype.readPixels));
  if (alreadyGuarded) return;
  installCanvasGuard();
});

function installCanvasGuard(): void {
  const seed = randomSeed();
  let reads = 0;
  let broadcastPending = false;

  // Natives captured before any page script runs, so pages cannot observe or
  // break the internal copy by patching these later.
  const post = window.postMessage.bind(window);
  const setTimer = window.setTimeout.bind(window);
  const createElement = Document.prototype.createElement;
  const Uint8ArrayCtor = Uint8Array;
  const Uint8ClampedArrayCtor = Uint8ClampedArray;
  const typedArrayTag = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(Uint8ArrayCtor.prototype),
    Symbol.toStringTag,
  )?.get;
  const isByteView = (value: unknown): value is Uint8Array | Uint8ClampedArray => {
    if (value instanceof Uint8ArrayCtor || value instanceof Uint8ClampedArrayCtor) return true;
    if (!typedArrayTag || !value || typeof value !== 'object') return false;
    const tag = reflectApply(typedArrayTag, value, []) as string | undefined;
    return tag === 'Uint8Array' || tag === 'Uint8ClampedArray';
  };
  const canvasProto = typeof HTMLCanvasElement !== 'undefined' ? HTMLCanvasElement.prototype : null;
  const ctxProto = typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D.prototype : null;
  const widthDescriptor = canvasProto ? Object.getOwnPropertyDescriptor(canvasProto, 'width') : undefined;
  const heightDescriptor = canvasProto ? Object.getOwnPropertyDescriptor(canvasProto, 'height') : undefined;
  const nativeGetContext = canvasProto?.getContext;
  const nativeGetImageData = ctxProto?.getImageData;
  const nativePutImageData = ctxProto?.putImageData;
  const nativeDrawImage = ctxProto?.drawImage;
  const nativeCompositeOp = ctxProto
    ? Object.getOwnPropertyDescriptor(ctxProto, 'globalCompositeOperation')?.set
    : undefined;

  // Small LRU cache of CPU-backed scratch canvases keyed by `widthxheight` so
  // pages alternating between multiple canvas sizes (e.g. text/emoji/paint)
  // avoid reallocating Skia surfaces on every synchronous `toDataURL` call.
  const MAX_SCRATCH_ENTRIES = 4;
  interface ScratchEntry {
    key: string;
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  }
  const scratchCache: ScratchEntry[] = [];

  const acquireScratch = (width: number, height: number): ScratchEntry | null => {
    if (!nativeGetContext || !widthDescriptor?.set || !heightDescriptor?.set) return null;
    const key = `${width}x${height}`;
    for (let i = 0; i < scratchCache.length; i += 1) {
      const entry = scratchCache[i]!;
      if (entry.key === key) {
        if (i !== scratchCache.length - 1) {
          scratchCache.splice(i, 1);
          scratchCache.push(entry);
        }
        return entry;
      }
    }
    const canvas = reflectApply(createElement, document, ['canvas']) as HTMLCanvasElement;
    reflectApply(widthDescriptor.set, canvas, [width]);
    reflectApply(heightDescriptor.set, canvas, [height]);
    const ctx = reflectApply(nativeGetContext, canvas, ['2d', { willReadFrequently: true }]) as
      | CanvasRenderingContext2D
      | null;
    if (!ctx) return null;
    if (nativeCompositeOp) reflectApply(nativeCompositeOp, ctx, ['copy']);
    const entry: ScratchEntry = { key, canvas, ctx };
    if (scratchCache.length >= MAX_SCRATCH_ENTRIES) scratchCache.shift();
    scratchCache.push(entry);
    return entry;
  };

  const evictScratch = (key: string): void => {
    const index = scratchCache.findIndex((entry) => entry.key === key);
    if (index >= 0) scratchCache.splice(index, 1);
  };

  const writeBackTargets = (
    put: CanvasRenderingContext2D['putImageData'] | OffscreenCanvasRenderingContext2D['putImageData'],
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    image: ImageData,
    regionWidth: number,
    targets: readonly number[],
  ): void => {
    for (const pixel of targets) {
      const x = pixel % regionWidth;
      const y = (pixel - x) / regionWidth;
      reflectApply(put, ctx, [image, 0, 0, x, y, 1, 1]);
    }
  };

  const broadcast = (): void => {
    broadcastPending = false;
    try {
      post({ __observerGuard: CHANNEL, type: 'reads', count: reads }, '*');
    } catch {
      // postMessage can only fail if the window is being torn down.
    }
  };

  const record = (): void => {
    reads += 1;
    if (broadcastPending) return;
    broadcastPending = true;
    try {
      setTimer(broadcast, BROADCAST_DELAY_MS);
    } catch {
      broadcast();
    }
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data as { __observerGuard?: unknown; type?: unknown } | null;
    if (data && data.__observerGuard === CHANNEL && data.type === 'query') broadcast();
  });

  window.addEventListener(
    'pagehide',
    () => {
      if (broadcastPending) broadcast();
    },
    true,
  );

  const makeNoisedCopy = (canvas: HTMLCanvasElement, reuseScratch: boolean): HTMLCanvasElement | null => {
    if (!nativeGetContext || !nativeGetImageData || !nativePutImageData || !nativeDrawImage) return null;
    if (!widthDescriptor?.get || !widthDescriptor.set || !heightDescriptor?.get || !heightDescriptor.set) {
      return null;
    }
    const width = reflectApply(widthDescriptor.get, canvas, []) as number;
    const height = reflectApply(heightDescriptor.get, canvas, []) as number;
    if (width <= 0 || height <= 0) return null;

    let copy: HTMLCanvasElement;
    let ctx: CanvasRenderingContext2D | null;
    let scratchKey: string | null = null;
    if (reuseScratch) {
      const acquired = acquireScratch(width, height);
      if (!acquired) return null;
      copy = acquired.canvas;
      ctx = acquired.ctx;
      scratchKey = acquired.key;
    } else {
      copy = reflectApply(createElement, document, ['canvas']) as HTMLCanvasElement;
      reflectApply(widthDescriptor.set, copy, [width]);
      reflectApply(heightDescriptor.set, copy, [height]);
      ctx = reflectApply(nativeGetContext, copy, ['2d', { willReadFrequently: true }]) as
        | CanvasRenderingContext2D
        | null;
      if (!ctx) return null;
    }

    try {
      reflectApply(nativeDrawImage, ctx, [canvas, 0, 0]);
      const regionWidth = Math.min(width, COPY_REGION);
      const regionHeight = Math.min(height, COPY_REGION);
      // Reading a tainted copy throws SecurityError; the caller falls back to the
      // original method so the page sees exactly the error it expects.
      const image = reflectApply(nativeGetImageData, ctx, [0, 0, regionWidth, regionHeight]) as ImageData;
      const targets = perturbImageDataTargets(image, seed);
      if (targets.length === 0) return null;
      writeBackTargets(nativePutImageData, ctx, image, regionWidth, targets);
      return copy;
    } catch (error) {
      // Never reuse a scratch canvas that may have been tainted by a cross-origin draw.
      if (scratchKey !== null) evictScratch(scratchKey);
      throw error;
    }
  };

  // 1. getImageData on 2D contexts.
  if (ctxProto) {
    patchMethod(ctxProto, 'getImageData', (original, thisArg, args) => {
      const result = reflectApply(original, thisArg, args) as ImageData;
      try {
        if (perturbImageData(result, seed)) record();
      } catch {
        // Never break a successful read because noise failed.
      }
      return result;
    });
  }

  // 2. HTMLCanvasElement.toDataURL / toBlob on a detached, noised copy.
  if (canvasProto) {
    patchMethod(canvasProto, 'toDataURL', (original, thisArg, args) => {
      try {
        const copy = makeNoisedCopy(thisArg as HTMLCanvasElement, true);
        if (copy) {
          const result = reflectApply(original, copy, args) as string;
          record();
          return result;
        }
      } catch {
        // Fall through: original canvas errors must surface unchanged.
      }
      return reflectApply(original, thisArg, args) as string;
    });

    patchMethod(canvasProto, 'toBlob', (original, thisArg, args) => {
      let target = thisArg;
      let noised = false;
      try {
        const copy = makeNoisedCopy(thisArg as HTMLCanvasElement, false);
        if (copy) {
          target = copy;
          noised = true;
        }
      } catch {
        // Fall back to the original canvas.
      }
      reflectApply(original, target, args);
      // Count only once the native call accepted its arguments.
      if (noised) record();
    });
  }

  // 3. OffscreenCanvas readbacks, when the browser exposes them.
  if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') {
    const offscreenProto = OffscreenCanvasRenderingContext2D.prototype;
    const nativeOffscreenGet = offscreenProto.getImageData;
    const nativeOffscreenPut = offscreenProto.putImageData;
    const nativeOffscreenDraw = offscreenProto.drawImage;

    patchMethod(offscreenProto, 'getImageData', (original, thisArg, args) => {
      const result = reflectApply(original, thisArg, args) as ImageData;
      try {
        if (perturbImageData(result, seed)) record();
      } catch {
        // Keep the read successful.
      }
      return result;
    });

    if (typeof OffscreenCanvas !== 'undefined') {
      const OffscreenCtor = OffscreenCanvas;
      const nativeOffscreenGetContext = OffscreenCanvas.prototype.getContext;
      patchMethod(OffscreenCanvas.prototype, 'convertToBlob', (original, thisArg, args) => {
        try {
          const source = thisArg as OffscreenCanvas;
          if (source.width > 0 && source.height > 0) {
            const copy = new OffscreenCtor(source.width, source.height);
            const ctx = reflectApply(nativeOffscreenGetContext, copy, ['2d', { willReadFrequently: true }]) as
              | OffscreenCanvasRenderingContext2D
              | null;
            if (ctx) {
              reflectApply(nativeOffscreenDraw, ctx, [source, 0, 0]);
              const regionWidth = Math.min(source.width, COPY_REGION);
              const regionHeight = Math.min(source.height, COPY_REGION);
              const image = reflectApply(nativeOffscreenGet, ctx, [0, 0, regionWidth, regionHeight]) as ImageData;
              const targets = perturbImageDataTargets(image, seed);
              if (targets.length > 0) {
                writeBackTargets(nativeOffscreenPut, ctx, image, regionWidth, targets);
                const promise = reflectApply(original, copy, args) as Promise<Blob>;
                record();
                return promise;
              }
            }
          }
        } catch {
          // Fall through to the original OffscreenCanvas.
        }
        return reflectApply(original, thisArg, args) as Promise<Blob>;
      });
    }
  }

  // 4. WebGL / WebGL2 readPixels on client-side unsigned-byte buffers.
  type ReadPixelsFn = (
    x: number,
    y: number,
    width: number,
    height: number,
    format: number,
    type: number,
    pixels: ArrayBufferView | number | null,
    dstOffset?: number,
  ) => void;
  interface ReadPixelsHolder {
    readPixels: ReadPixelsFn;
  }

  const patchWebGLReadPixels = (proto: object): void => {
    if (isGuarded((proto as ReadPixelsHolder).readPixels)) return;
    patchMethod(proto as ReadPixelsHolder, 'readPixels', (original, thisArg, args) => {
      // Run the native call first so validation, GL errors and exceptions are
      // exactly what the page expects.
      const result = reflectApply(original, thisArg, args);
      try {
        const width = args[2];
        const height = args[3];
        const format = args[4];
        const type = args[5];
        const pixels = args[6];
        const dstOffset = args.length > 7 ? args[7] : 0;
        if (type === GL_UNSIGNED_BYTE && isByteView(pixels)) {
          const offset = typeof dstOffset === 'number' ? dstOffset : 0;
          if (perturbReadPixels(pixels, width, height, format, type, seed, offset)) record();
        }
      } catch {
        // Never break a successful read because noise failed.
      }
      return result;
    });
  };

  if (typeof WebGLRenderingContext !== 'undefined') {
    patchWebGLReadPixels(WebGLRenderingContext.prototype);
  }
  if (typeof WebGL2RenderingContext !== 'undefined') {
    patchWebGLReadPixels(WebGL2RenderingContext.prototype);
  }
}
