import { describe, expect, it } from 'vitest';
import { formatBadgeText } from '../../src/background/badge';
import { totalTabEvents, type TabNotes } from '../../src/background/notes';

function notesWith(canvasReads: number, links: Partial<TabNotes['links']>): TabNotes {
  return {
    tabId: 7,
    docId: 'doc-1',
    url: 'https://example.com/',
    startedAt: 1,
    updatedAt: 2,
    canvasReads,
    links: {
      linksCleaned: 0,
      pingsRemoved: 0,
      urlCleaned: 0,
      ampUnwrapped: 0,
      redirectsUnwrapped: 0,
      params: {},
      ...links,
    },
  };
}

describe('formatBadgeText', () => {
  it('hides zero and formats counts up to the 999+ cap', () => {
    expect(formatBadgeText(0)).toBe('');
    expect(formatBadgeText(1)).toBe('1');
    expect(formatBadgeText(42)).toBe('42');
    expect(formatBadgeText(999)).toBe('999');
    expect(formatBadgeText(1000)).toBe('999+');
    expect(formatBadgeText(123456)).toBe('999+');
  });

  it('handles negative, fractional and non-finite input safely', () => {
    expect(formatBadgeText(-5)).toBe('');
    expect(formatBadgeText(2.9)).toBe('2');
    expect(formatBadgeText(Number.NaN)).toBe('');
    expect(formatBadgeText(Number.POSITIVE_INFINITY)).toBe('');
    expect(formatBadgeText(Number.NEGATIVE_INFINITY)).toBe('');
  });
});

describe('totalTabEvents', () => {
  it('sums canvas reads and every links counter, ignoring param names', () => {
    const notes = notesWith(3, {
      linksCleaned: 4,
      pingsRemoved: 5,
      urlCleaned: 6,
      ampUnwrapped: 7,
      redirectsUnwrapped: 8,
      params: { utm_source: 9, fbclid: 2 },
    });
    expect(totalTabEvents(notes)).toBe(3 + 4 + 5 + 6 + 7 + 8);
  });

  it('returns zero for a fresh record', () => {
    expect(totalTabEvents(notesWith(0, {}))).toBe(0);
  });
});
