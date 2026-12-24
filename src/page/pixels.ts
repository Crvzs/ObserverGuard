/**
 * Deterministic pixel perturbation shared by 2D canvas readbacks and WebGL
 * `readPixels`. Kept free of DOM globals so it can be unit tested in Node.
 */

/** WebGL / WebGL2 numeric constants. Used directly so page code cannot swap them. */
export const GL_UNSIGNED_BYTE = 0x1401;
export const GL_RGBA = 0x1908;
export const GL_RGB = 0x1907;
export const GL_LUMINANCE_ALPHA = 0x190a;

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

/**
 * Perturb up to 10 distinct pixels inside `data`. Deltas are chosen away from
 * the nearest byte edge so a channel always changes, even on solid black or
 * solid white buffers. The same seed + pixel index always yields the same
 * delta, keeping repeat reads stable within the document.
 */
function perturbPixels(
  data: BytePixelBuffer,
  width: number,
  height: number,
  layout: PixelLayout,
  seed: number,
  dstOffset: number,
): boolean {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return false;
  }
  if (!Number.isInteger(dstOffset) || dstOffset < 0) return false;

  const pixels = width * height;
  if (!Number.isSafeInteger(pixels) || pixels <= 0) return false;
  const end = dstOffset + pixels * layout.stride;
  if (!Number.isSafeInteger(end) || end > data.length) return false;

  // Pick distinct pixels so no pixel is ever perturbed twice (which could stack
  // deltas past ±3 or break the "up to 10 pixels" promise).
  const count = Math.min(10, pixels);
  const chosen = new Set<number>();
  for (let k = 0; k < count; k += 1) {
    let pixel = hash32((seed + Math.imul(k + 1, 0x9e3779b1)) >>> 0) % pixels;
    while (chosen.has(pixel)) pixel = (pixel + 1) % pixels;
    chosen.add(pixel);
    const offset = dstOffset + pixel * layout.stride;
    for (let channel = 0; channel < layout.channels; channel += 1) {
      const h = hash32(
        (seed ^ Math.imul(pixel + 1, 0x85ebca6b) ^ Math.imul(channel + 7, 0xc2b2ae35)) >>> 0,
      );
      const magnitude = (h % 3) + 1;
      const current = data[offset + channel] ?? 0;
      data[offset + channel] = current <= 127 ? current + magnitude : current - magnitude;
    }
  }
  return true;
}

export function perturbImageData(
  image: { width: number; height: number; data: Uint8ClampedArray },
  seed: number,
): boolean {
  return perturbPixels(image.data, image.width, image.height, { stride: 4, channels: 3 }, seed, 0);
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
  return perturbPixels(pixels, width, height, layout, seed, dstOffset);
}
