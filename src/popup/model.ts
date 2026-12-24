import { hostMatchesRule, normalizeHost } from '../core/allowlist';
import type { ModuleId, Settings } from '../core/settings-model';

export function hostnameOf(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return normalizeHost(url.hostname);
  } catch {
    return null;
  }
}

export interface PageInfo {
  tabId: number | null;
  url: string | null;
  host: string | null;
  isWeb: boolean;
}

export function isAllowlistedFor(settings: Settings, module: ModuleId, host: string | null): boolean {
  if (!host) return false;
  return (settings.allowlist[module] ?? []).some((rule) => hostMatchesRule(host, rule));
}

export type ModuleStatusKind = 'active' | 'off' | 'allowed' | 'no-access' | 'no-site';

export interface ModuleStatus {
  kind: ModuleStatusKind;
  label: string;
  /** Text for the per-site action button, or null when no host is present. */
  siteAction: 'exempt' | 'restore' | null;
}

/**
 * Describes whether a module is acting on the current site. Pure so it can be
 * tested without a browser and rendered consistently in the popup.
 */
export function describeModuleStatus(
  settings: Settings,
  module: ModuleId,
  host: string | null,
  hasSiteAccess: boolean,
): ModuleStatus {
  if (!host) return { kind: 'no-site', label: 'NO SITE', siteAction: null };
  const allowed = isAllowlistedFor(settings, module, host);
  if (allowed) return { kind: 'allowed', label: 'OFF HERE', siteAction: 'restore' };
  const enabled = settings.modules[module].enabled;
  if (!enabled) return { kind: 'off', label: 'OFF', siteAction: 'exempt' };
  if (!hasSiteAccess) return { kind: 'no-access', label: 'NO ACCESS', siteAction: 'exempt' };
  return { kind: 'active', label: 'ACTIVE', siteAction: 'exempt' };
}

export function pageInfoFromTab(tab: { id?: number; url?: string } | null | undefined): PageInfo {
  const tabId = typeof tab?.id === 'number' ? tab.id : null;
  const url = typeof tab?.url === 'string' ? tab.url : null;
  const host = hostnameOf(url);
  return { tabId, url, host, isWeb: host !== null };
}

export function displayHost(host: string | null): string {
  if (!host) return 'Not a website';
  return host;
}

export interface LinkSummaryRow {
  label: string;
  value: string;
}

export function formatParamSummary(params: Record<string, number>): string {
  const entries = Object.entries(params)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (entries.length === 0) return '';
  return entries.map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(', ');
}
