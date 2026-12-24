import { browser } from 'wxt/browser';

export const SITE_ORIGINS = ['http://*/*', 'https://*/*'] as const;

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
