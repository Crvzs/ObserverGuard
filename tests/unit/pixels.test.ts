import { describe, expect, it } from 'vitest';
import {
  GL_LUMINANCE_ALPHA,
  GL_RGB,
  GL_RGBA,
  GL_UNSIGNED_BYTE,
  MAX_PERTURBED_PIXELS,
  perturbImageData,
  perturbReadPixels,
} from '../../src/page/pixels';

const GL_ALPHA = 0x1906;
const GL_RED = 0x1903;
const GL_LUMINANCE = 0x1909;
const GL_FLOAT = 0x1406;

function fillRgba(pixels: number, color: [number, number, number, number]): Uint8Array {
  const data = new Uint8Array(pixels * 4);
  for (let i = 0; i < pixels; i += 1) data.set(color, i * 4);
  return data;
}

function analyseRgbPixels(
  data: Uint8Array | Uint8ClampedArray,
  stride: number,
  channels: number,
  base: readonly number[],
) {
  let changedPixels = 0;
  let badDelta = 0;
  let badUntouched = 0;
  const pixels = Math.floor(data.length / stride);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    let changed = false;
    for (let channel = 0; channel < stride; channel += 1) {
      const value = data[pixel * stride + channel] ?? 0;
      const expected = base[channel] ?? 0;
      if (channel >= channels) {
        if (value !== expected) badUntouched += 1;
        continue;
      }
      if (value === expected) continue;
      changed = true;
      const delta = Math.abs(value - expected);
      if (delta < 1 || delta > 3) badDelta += 1;
      if (expected === 0 && value <= expected) badDelta += 1;
      if (expected === 255 && value >= expected) badDelta += 1;
    }
    if (changed) changedPixels += 1;
  }
  return { changedPixels, badDelta, badUntouched };
}

describe('perturbReadPixels', () => {
  it('perturbs RGBA unsigned-byte reads deterministically and leaves alpha untouched', () => {
    const original = fillRgba(16 * 16, [255, 0, 0, 128]);
    const first = original.slice();
    const second = original.slice();

    expect(perturbReadPixels(first, 16, 16, GL_RGBA, GL_UNSIGNED_BYTE, 0x12345678)).toBe(true);
    expect(perturbReadPixels(second, 16, 16, GL_RGBA, GL_UNSIGNED_BYTE, 0x12345678)).toBe(true);
    expect(first).toEqual(second);

    const stats = analyseRgbPixels(first, 4, 3, [255, 0, 0, 128]);
    expect(stats.changedPixels).toBeGreaterThan(0);
    expect(stats.changedPixels).toBeLessThanOrEqual(10);
    expect(stats.badDelta).toBe(0);
    expect(stats.badUntouched).toBe(0);
    // Alpha stayed 128 on every pixel.
    for (let i = 3; i < first.length; i += 4) expect(first[i]).toBe(128);

    const otherSeed = original.slice();
    perturbReadPixels(otherSeed, 16, 16, GL_RGBA, GL_UNSIGNED_BYTE, 0x87654321);
    expect(otherSeed).not.toEqual(first);
  });

  it('perturbs RGB buffers with a 3-byte stride', () => {
    const data = new Uint8Array(10 * 10 * 3);
    for (let i = 0; i < 100; i += 1) data.set([10, 20, 30], i * 3);

    expect(perturbReadPixels(data, 10, 10, GL_RGB, GL_UNSIGNED_BYTE, 42)).toBe(true);
    const stats = analyseRgbPixels(data, 3, 3, [10, 20, 30]);
    expect(stats.changedPixels).toBeGreaterThan(0);
    expect(stats.changedPixels).toBeLessThanOrEqual(10);
    expect(stats.badDelta).toBe(0);
  });

  it('perturbs LUMINANCE_ALPHA luminance bytes and keeps alpha untouched', () => {
    const data = new Uint8Array(8 * 8 * 2);
    for (let i = 0; i < 64; i += 1) data.set([100, 200], i * 2);

    expect(perturbReadPixels(data, 8, 8, GL_LUMINANCE_ALPHA, GL_UNSIGNED_BYTE, 7)).toBe(true);
    const stats = analyseRgbPixels(data, 2, 1, [100, 200]);
    expect(stats.changedPixels).toBeGreaterThan(0);
    expect(stats.changedPixels).toBeLessThanOrEqual(10);
    expect(stats.badDelta).toBe(0);
    expect(stats.badUntouched).toBe(0);
  });

  it('respects WebGL2 dstOffset and never touches bytes outside the read region', () => {
    const prefix = 16;
    const regionBytes = 4 * 4 * 4;
    const suffix = 12;
    const buffer = new Uint8Array(prefix + regionBytes + suffix).fill(0xaa);
    for (let i = 0; i < 16; i += 1) buffer.set([255, 0, 0, 255], prefix + i * 4);

    expect(
      perturbReadPixels(buffer, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, 99, prefix),
    ).toBe(true);

    for (let i = 0; i < prefix; i += 1) expect(buffer[i]).toBe(0xaa);
    for (let i = prefix + regionBytes; i < buffer.length; i += 1) expect(buffer[i]).toBe(0xaa);

    const region = buffer.subarray(prefix, prefix + regionBytes);
    const stats = analyseRgbPixels(region, 4, 3, [255, 0, 0, 255]);
    expect(stats.changedPixels).toBe(MAX_PERTURBED_PIXELS);
    expect(stats.badDelta).toBe(0);
    expect(stats.badUntouched).toBe(0);

    // Same seed + offset on a fresh buffer yields identical bytes.
    const repeat = new Uint8Array(buffer.length).fill(0xaa);
    for (let i = 0; i < 16; i += 1) repeat.set([255, 0, 0, 255], prefix + i * 4);
    perturbReadPixels(repeat, 4, 4, GL_RGBA, GL_UNSIGNED_BYTE, 99, prefix);
    expect(repeat).toEqual(buffer);
  });

  it('leaves single-channel, depth and non-byte formats untouched', () => {
    for (const format of [GL_LUMINANCE, GL_ALPHA, GL_RED, 0x1902, 0x8d48]) {
      const data = new Uint8Array(32).fill(77);
      const snapshot = data.slice();
      expect(perturbReadPixels(data, 4, 4, format, GL_UNSIGNED_BYTE, 1)).toBe(false);
      expect(data).toEqual(snapshot);
    }
    for (const type of [GL_FLOAT, 0x140b, 0x1403, 0]) {
      const data = new Uint8Array(64).fill(77);
      const snapshot = data.slice();
      expect(perturbReadPixels(data, 4, 4, GL_RGBA, type, 1)).toBe(false);
      expect(data).toEqual(snapshot);
    }
  });

  it('rejects out-of-bounds, negative and non-integer regions without mutating', () => {
    const cases: Array<{
      data: Uint8Array;
      width: number;
      height: number;
      offset?: number;
    }> = [
      { data: new Uint8Array(4 * 4 * 4 - 1), width: 4, height: 4 },
      { data: new Uint8Array(4 * 4 * 4), width: 4, height: 4, offset: 1 },
      { data: new Uint8Array(4 * 4 * 4), width: 4, height: 4, offset: -1 },
      { data: new Uint8Array(4 * 4 * 4), width: 4, height: 4, offset: 0.5 },
      { data: new Uint8Array(4 * 4 * 4), width: 0, height: 4 },
      { data: new Uint8Array(4 * 4 * 4), width: 4, height: -1 },
      { data: new Uint8Array(4 * 4 * 4), width: 4.5, height: 4 },
      { data: new Uint8Array(4 * 4 * 4), width: Number.NaN, height: 4 },
      { data: new Uint8Array(4 * 4 * 4), width: 1e9, height: 1e9 },
    ];
    for (const testCase of cases) {
      const snapshot = testCase.data.slice();
      expect(
        perturbReadPixels(
          testCase.data,
          testCase.width,
          testCase.height,
          GL_RGBA,
          GL_UNSIGNED_BYTE,
          5,
          testCase.offset,
        ),
      ).toBe(false);
      expect(testCase.data).toEqual(snapshot);
    }
  });

  it('works on Uint8ClampedArray and subarray views', () => {
    const backing = new Uint8ClampedArray(16 + 8 * 8 * 4 + 8).fill(200);
    const view = backing.subarray(16, 16 + 8 * 8 * 4);
    for (let i = 0; i < 64; i += 1) view.set([255, 0, 0, 255], i * 4);

    expect(perturbReadPixels(view, 8, 8, GL_RGBA, GL_UNSIGNED_BYTE, 3)).toBe(true);
    const stats = analyseRgbPixels(view, 4, 3, [255, 0, 0, 255]);
    expect(stats.changedPixels).toBeGreaterThan(0);
    expect(stats.changedPixels).toBeLessThanOrEqual(10);
    expect(stats.badUntouched).toBe(0);
    for (let i = 0; i < 16; i += 1) expect(backing[i]).toBe(200);
    for (let i = 16 + 64 * 4; i < backing.length; i += 1) expect(backing[i]).toBe(200);
  });
});

describe('perturbImageData', () => {
  it('keeps the original 2D RGBA behavior with alpha untouched', () => {
    const data = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < 64; i += 1) data.set([0, 255, 0, 255], i * 4);
    expect(perturbImageData({ width: 8, height: 8, data }, 123)).toBe(true);
    const stats = analyseRgbPixels(data, 4, 3, [0, 255, 0, 255]);
    expect(stats.changedPixels).toBeGreaterThan(0);
    expect(stats.changedPixels).toBeLessThanOrEqual(MAX_PERTURBED_PIXELS);
    expect(stats.badDelta).toBe(0);
    expect(stats.badUntouched).toBe(0);
  });

  it('prefers visible (alpha > 0) edge pixels so premultiplied alpha never erases noise', () => {
    // 32x32 mostly transparent canvas with a small 6x6 opaque red square in the centre.
    const width = 32;
    const height = 32;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 13; y < 19; y += 1) {
      for (let x = 13; x < 19; x += 1) {
        data.set([200, 40, 40, 255], (y * width + x) * 4);
      }
    }
    const before = data.slice();
    expect(perturbImageData({ width, height, data }, 0xabcdef01)).toBe(true);

    let changedVisible = 0;
    let changedTransparent = 0;
    for (let i = 0; i < data.length; i += 4) {
      const diff =
        data[i] !== before[i] || data[i + 1] !== before[i + 1] || data[i + 2] !== before[i + 2];
      expect(data[i + 3]).toBe(before[i + 3]);
      if (!diff) continue;
      if (before[i + 3] === 0) changedTransparent += 1;
      else {
        changedVisible += 1;
        expect(Math.abs(data[i]! - before[i]!)).toBe(1);
        expect(Math.abs(data[i + 1]! - before[i + 1]!)).toBe(1);
        expect(Math.abs(data[i + 2]! - before[i + 2]!)).toBe(1);
      }
    }
    expect(changedVisible).toBe(MAX_PERTURBED_PIXELS);
    expect(changedTransparent).toBe(0);
  });
});
