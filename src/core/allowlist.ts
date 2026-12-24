import type { ModuleId } from './settings-model';

/**
 * Hostnames are stored lowercase, without ports, and in punycode form.
 * Returns null when the input is not a bare hostname.
 */
export function normalizeHost(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim().toLowerCase();
  if (!value) return null;
  if (/[\s/?#@]/.test(value)) return null;

  // A single trailing dot is valid DNS notation; strip it before matching.
  if (!value.startsWith('[') && value.endsWith('.')) value = value.slice(0, -1);
  if (!value) return null;

  // Bare hostname only: allow IPv6 in brackets, reject host:port elsewhere.
  if (!value.startsWith('[') && value.includes(':')) return null;

  try {
    const url = new URL(`http://${value}`);
    if (url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
      return null;
    }
    const host = url.hostname.toLowerCase();
    if (!host) return null;
    const bare = host.endsWith('.') ? host.slice(0, -1) : host;
    if (!bare) return null;
    // Bracketed IPv6 literals were validated by the URL parser. Everything
    // else must be a sequence of non-empty DNS labels (ASCII/punycode).
    if (!bare.startsWith('[') && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(bare)) {
      return null;
    }
    return bare;
  } catch {
    return null;
  }
}

export function isIpHost(host: string): boolean {
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(bare)) {
    return bare.split('.').every((octet) => Number(octet) <= 255);
  }
  return bare.includes(':');
}

/** True for host itself and any subdomain of rule. */
export function hostMatchesRule(host: string, rule: string): boolean {
  const h = host.toLowerCase();
  const r = rule.toLowerCase();
  if (h === r) return true;
  if (isIpHost(r)) return false;
  return h.endsWith(`.${r}`);
}

export function normalizeHostList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const host = normalizeHost(item);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    out.push(host);
  }
  return out;
}

export function isAllowlisted(
  allowlist: Record<ModuleId, string[]>,
  module: ModuleId,
  host: string | null,
): boolean {
  if (!host) return false;
  const rules = allowlist[module] ?? [];
  return rules.some((rule) => hostMatchesRule(host, rule));
}

export function addAllowlistHost(allowlist: Record<ModuleId, string[]>, module: ModuleId, host: string): boolean {
  const normalized = normalizeHost(host);
  if (!normalized) return false;
  const list = allowlist[module] ?? [];
  if (list.some((rule) => hostMatchesRule(normalized, rule))) return false;
  allowlist[module] = [...list, normalized];
  return true;
}

export function removeAllowlistHost(allowlist: Record<ModuleId, string[]>, module: ModuleId, host: string): boolean {
  const normalized = normalizeHost(host);
  if (!normalized) return false;
  const list = allowlist[module] ?? [];
  const next = list.filter((rule) => rule !== normalized);
  if (next.length === list.length) return false;
  allowlist[module] = next;
  return true;
}

/** Removes every allowlist entry whose rule covers the given host. */
export function removeMatchingAllowlistHost(
  allowlist: Record<ModuleId, string[]>,
  module: ModuleId,
  host: string,
): boolean {
  const normalized = normalizeHost(host);
  if (!normalized) return false;
  const list = allowlist[module] ?? [];
  const next = list.filter((rule) => !hostMatchesRule(normalized, rule));
  if (next.length === list.length) return false;
  allowlist[module] = next;
  return true;
}

export function hostFromUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return normalizeHost(url.hostname);
  } catch {
    return null;
  }
}

/**
 * DNR domain lists accept hostnames and IP literals (including bracketed IPv6,
 * verified against Chromium's updateDynamicRules validation). Hosts are already
 * normalized lowercase by the allowlist helpers.
 */
export function toDnrDomains(hosts: readonly string[]): string[] {
  return hosts.filter((host) => typeof host === 'string' && host.length > 0);
}

/** Match patterns used for scripting.registerContentScripts excludeMatches. */
export function buildExcludeMatchPatterns(hosts: readonly string[]): string[] {
  const patterns = new Set<string>();
  for (const host of hosts) {
    const normalized = normalizeHost(host);
    if (!normalized) continue;
    patterns.add(`*://${normalized}/*`);
    const isSingleLabel = !normalized.includes('.');
    if (!isIpHost(normalized) && !isSingleLabel) {
      patterns.add(`*://*.${normalized}/*`);
    }
  }
  return [...patterns];
}
