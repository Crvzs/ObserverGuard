/**
 * Deterministic pixel perturbation shared by 2D canvas readbacks and WebGL
 * `readPixels`. Kept free of DOM globals so it can be unit tested in Node.
 */

/** WebGL / WebGL2 numeric constants. Used directly so page code cannot swap them. */
export const GL_UNSIGNED_BYTE = 0x1401;
export const GL_RGBA = 0x1908;
export const GL_RGB = 0x1907;
export const GL_LUMINANCE_ALPHA = 0x190a;

/** Maximum distinct pixels nudged per readback. */
export const MAX_PERTURBED_PIXELS = 4;

export type BytePixelBuffer = Uint8Array | Uint8ClampedArray;

interface PixelLayout {
  /** Bytes per pixel in the buffer. */
  stride: number;
  /** Leading channels to perturb; trailing channels (alpha) stay untouched. */
  channels: number;
}

export function hash32(value: number): number {
  let x = value >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

function layoutForFormat(format: number): PixelLayout | null {
  switch (format) {
    case GL_RGBA:
      return { stride: 4, channels: 3 };
    case GL_RGB:
      return { stride: 3, channels: 3 };
    case GL_LUMINANCE_ALPHA:
      return { stride: 2, channels: 1 };
    // LUMINANCE, ALPHA, RED and depth/integer formats are left untouched.
    default:
      return null;
  }
}

function hasAlpha(layout: PixelLayout): boolean {
  return layout.stride > layout.channels;
}

function pixelAlpha(data: BytePixelBuffer, dstOffset: number, pixel: number, layout: PixelLayout): number {
  return data[dstOffset + pixel * layout.stride + layout.channels] ?? 255;
}

function differsFromNeighbor(
  data: BytePixelBuffer,
  dstOffset: number,
  pixel: number,
  width: number,
  pixels: number,
  layout: PixelLayout,
): boolean {
  const base = dstOffset + pixel * layout.stride;
  const x = pixel % width;
  // Compare against the immediate horizontal neighbor (left or right).
  const neighbor = x + 1 < width ? pixel + 1 : pixel > 0 ? pixel - 1 : pixel;
  if (neighbor === pixel || neighbor >= pixels) return false;
  const other = dstOffset + neighbor * layout.stride;
  for (let c = 0; c < layout.stride; c += 1) {
    if (data[base + c] !== data[other + c]) return true;
  }
  return false;
}

/**
 * Selects up to `count` distinct pixel indices deterministically:
 * 1. Prefer visible (`alpha > 0`) edge / non-uniform pixels so noise lands on
 *    anti-aliased text/shapes/WebGL geometry instead of flat solid fills, and
 *    cannot be erased by premultiplied-alpha `putImageData`.
 * 2. Fall back to any visible (`alpha > 0`) pixel when the canvas is a flat fill.
 * 3. Fall back to any pixel if the entire buffer is transparent (`alpha === 0`).
 */
function pickTargetPixels(
  data: BytePixelBuffer,
  width: number,
  pixels: number,
  layout: PixelLayout,
  seed: number,
  dstOffset: number,
  count: number,
): number[] {
  const checkAlpha = hasAlpha(layout);
  const edgeCandidates: number[] = [];
  const visibleCandidates: number[] = [];

  // Scan the buffer once (bounded to <= 256x256 in toDataURL) to classify pixels.
  // Stop early once we have a small deterministic pool of visible edge pixels.
  const maxSample = 64;
  const step = pixels > maxSample * 8 ? Math.floor(pixels / (maxSample * 8)) : 1;

  for (let p = 0; p < pixels; p += step) {
    if (checkAlpha && pixelAlpha(data, dstOffset, p, layout) === 0) continue;
    if (visibleCandidates.length < maxSample) visibleCandidates.push(p);
    if (differsFromNeighbor(data, dstOffset, p, width, pixels, layout)) {
      edgeCandidates.push(p);
      if (edgeCandidates.length >= maxSample) break;
    }
  }

  // If strided scan missed a sparse drawing on a large transparent canvas, do a
  // full pass until we collect enough visible pixels.
  if (step > 1 && visibleCandidates.length < count) {
    visibleCandidates.length = 0;
    edgeCandidates.length = 0;
    for (let p = 0; p < pixels; p += 1) {
      if (checkAlpha && pixelAlpha(data, dstOffset, p, layout) === 0) continue;
      if (visibleCandidates.length < maxSample) visibleCandidates.push(p);
      if (differsFromNeighbor(data, dstOffset, p, width, pixels, layout)) {
        edgeCandidates.push(p);
        if (edgeCandidates.length >= maxSample) break;
      }
      if (visibleCandidates.length >= maxSample && edgeCandidates.length >= count) break;
    }
  }

  const chosen = new Set<number>();
  const pickFromPool = (pool: readonly number[]): void => {
    const len = pool.length;
    if (len === 0) return;
    for (let k = 0; k < count && chosen.size < count; k += 1) {
      let idx = hash32((seed + Math.imul(k + 1, 0x9e3779b1)) >>> 0) % len;
      for (let tries = 0; tries < len; tries += 1) {
        const candidate = pool[idx]!;
        if (!chosen.has(candidate)) {
          chosen.add(candidate);
          break;
        }
        idx = (idx + 1) % len;
      }
    }
  };

  if (edgeCandidates.length > 0) pickFromPool(edgeCandidates);
  if (chosen.size < count && visibleCandidates.length > 0) pickFromPool(visibleCandidates);

  // Entire buffer is transparent (alpha === 0 everywhere): pick directly across all pixels.
  for (let k = 0; chosen.size < count; k += 1) {
    let pixel = hash32((seed + Math.imul(k + 1, 0x9e3779b1)) >>> 0) % pixels;
    while (chosen.has(pixel)) pixel = (pixel + 1) % pixels;
    chosen.add(pixel);
  }

  return [...chosen];
}

/**
 * Perturb up to `MAX_PERTURBED_PIXELS` distinct pixels inside `data` by ±1 per
 * colour channel (away from the nearest byte edge so a channel always changes,
 * even on solid black or solid white buffers). Alpha is never touched, and the
 * same seed + buffer always yields the same deltas within the document.
 *
 * Returns the perturbed pixel indices (empty array when the region is invalid).
 */
function perturbPixels(
  data: BytePixelBuffer,
  width: number,
  height: number,
  layout: PixelLayout,
  seed: number,
  dstOffset: number,
): number[] {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return [];
  }
  if (!Number.isInteger(dstOffset) || dstOffset < 0) return [];

  const pixels = width * height;
  if (!Number.isSafeInteger(pixels) || pixels <= 0) return [];
  const end = dstOffset + pixels * layout.stride;
  if (!Number.isSafeInteger(end) || end > data.length) return [];

  const count = Math.min(MAX_PERTURBED_PIXELS, pixels);
  const targets = pickTargetPixels(data, width, pixels, layout, seed, dstOffset, count);

  for (const pixel of targets) {
    const offset = dstOffset + pixel * layout.stride;
    for (let channel = 0; channel < layout.channels; channel += 1) {
      const current = data[offset + channel] ?? 0;
      data[offset + channel] = current <= 127 ? current + 1 : current - 1;
    }
  }
  return targets;
}

/** Perturbs an ImageData in place and returns the perturbed pixel indices. */
export function perturbImageDataTargets(
  image: { width: number; height: number; data: Uint8ClampedArray },
  seed: number,
): number[] {
  return perturbPixels(image.data, image.width, image.height, { stride: 4, channels: 3 }, seed, 0);
}

export function perturbImageData(
  image: { width: number; height: number; data: Uint8ClampedArray },
  seed: number,
): boolean {
  return perturbImageDataTargets(image, seed).length > 0;
}

/**
 * Perturbs a WebGL `readPixels` client buffer. Only `UNSIGNED_BYTE` buffers in
 * RGBA, RGB or LUMINANCE_ALPHA layouts are handled; alpha bytes and all other
 * formats/types (including WebGL2 PBO offsets, which are numbers) are skipped.
 */
export function perturbReadPixels(
  pixels: BytePixelBuffer,
  width: number,
  height: number,
  format: number,
  type: number,
  seed: number,
  dstOffset = 0,
): boolean {
  if (type !== GL_UNSIGNED_BYTE) return false;
  const layout = layoutForFormat(format);
  if (!layout) return false;
  return perturbPixels(pixels, width, height, layout, seed, dstOffset).length > 0;
}
