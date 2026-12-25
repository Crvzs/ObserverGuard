import { browser } from 'wxt/browser';

/** Observer OS palette for the optional toolbar badge (dark ink + sodium text). */
export const BADGE_BACKGROUND_COLOR = '#141914';
export const BADGE_TEXT_COLOR = '#e8b931';

export const MAX_BADGE_COUNT = 999;

/**
 * Formats a Field Notes event total for the toolbar badge.
 * Zero hides the badge; above 999 is capped so the badge stays narrow.
 */
export function formatBadgeText(count: number): string {
  if (typeof count !== 'number' || !Number.isFinite(count)) return '';
  const whole = Math.floor(count);
  if (whole <= 0) return '';
  if (whole > MAX_BADGE_COUNT) return `${MAX_BADGE_COUNT}+`;
  return String(whole);
}

/**
 * Applies or clears a tab's badge. Every browser call is best-effort: a tab
 * can close between a Field Notes update and this call.
 */
export async function applyTabBadge(tabId: number, count: number, enabled: boolean): Promise<void> {
  const text = enabled ? formatBadgeText(count) : '';
  try {
    await browser.action.setBadgeText({ tabId, text });
  } catch {
    return;
  }
  if (!enabled || !text) return;
  try {
    await browser.action.setBadgeBackgroundColor({ tabId, color: BADGE_BACKGROUND_COLOR });
  } catch {
    // Color is cosmetic; text already updated.
  }
  try {
    await browser.action.setBadgeTextColor({ tabId, color: BADGE_TEXT_COLOR });
  } catch {
    // setBadgeTextColor is unavailable on very old builds; text stays legible.
  }
}
