import { browser } from 'wxt/browser';

export const SITE_ORIGINS = ['http://*/*', 'https://*/*'] as const;
export const PRIVACY_PERMISSION = 'privacy';

export async function hasSiteAccess(): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: [...SITE_ORIGINS] });
  } catch {
    return false;
  }
}

/**
 * Must be called directly from a user gesture (click handler), before any
 * unrelated await, so Chrome shows the permission prompt.
 */
export async function requestSiteAccess(): Promise<boolean> {
  try {
    return await browser.permissions.request({ origins: [...SITE_ORIGINS] });
  } catch {
    return false;
  }
}

export async function removeSiteAccess(): Promise<boolean> {
  try {
    return await browser.permissions.remove({ origins: [...SITE_ORIGINS] });
  } catch {
    return false;
  }
}

export async function hasPrivacyAccess(): Promise<boolean> {
  try {
    return await browser.permissions.contains({ permissions: [PRIVACY_PERMISSION] });
  } catch {
    return false;
  }
}

/**
 * Requests the optional native `privacy` permission. Must be called directly
 * from a user gesture (click handler) before any unrelated await.
 */
export async function requestPrivacyAccess(): Promise<boolean> {
  try {
    return await browser.permissions.request({ permissions: [PRIVACY_PERMISSION] });
  } catch {
    return false;
  }
}

export async function removePrivacyAccess(): Promise<boolean> {
  try {
    return await browser.permissions.remove({ permissions: [PRIVACY_PERMISSION] });
  } catch {
    return false;
  }
}
