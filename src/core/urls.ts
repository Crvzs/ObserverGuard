import { isTrackingParam } from '../modules/links/params';

export interface CleanUrlOptions {
  /** Unwrap Google AMP viewer / AMP cache URLs. Defaults to true. */
  amp?: boolean;
}

export interface CleanUrlResult {
  url: string;
  changed: boolean;
  removedParams: string[];
  ampNormalized: boolean;
}

const GOOGLE_HOST_RE = /^(?:www\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
const HOST_LIKE_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i;

function tryDecodeComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function decodeParamKey(rawKey: string): string {
  const decoded = tryDecodeComponent(rawKey.replace(/\+/g, ' '));
  return decoded ?? rawKey;
}

function decodeAmpTarget(rest: string): string {
  // Google sometimes percent-encodes the inner URL (scheme and/or query).
  if (/^https?%3a%2f%2f/i.test(rest) || /%3f/i.test(rest)) {
    const decoded = tryDecodeComponent(rest);
    if (decoded) return decoded;
  }
  return rest;
}

function unwrapAmp(url: URL): URL | null {
  const host = url.hostname.toLowerCase();
  let rest: string | null = null;

  if (GOOGLE_HOST_RE.test(host)) {
    if (url.pathname.startsWith('/amp/s/')) {
      rest = url.pathname.slice('/amp/s/'.length);
    } else if (url.pathname.startsWith('/amp/')) {
      const candidate = url.pathname.slice('/amp/'.length);
      if (HOST_LIKE_RE.test(candidate) || /^https?:/i.test(candidate)) rest = candidate;
    }
  } else if (host.endsWith('.cdn.ampproject.org')) {
    const match = url.pathname.match(/^\/c(?:\/s)?\/(.+)$/);
    if (match?.[1]) rest = match[1];
  }

  if (!rest) return null;

  const target = decodeAmpTarget(rest);
  const candidate = /^https?:\/\//i.test(target) ? target : `https://${target}`;
  try {
    const inner = new URL(candidate);
    if (inner.protocol !== 'http:' && inner.protocol !== 'https:') return null;
    if (inner.username || inner.password) return null;
    // For viewer/cache URLs the query on the outer URL belongs to the target
    // unless the target already carries its own (percent-encoded) query.
    if (url.search && !target.includes('?')) inner.search = url.search;
    if (url.hash && !inner.hash) inner.hash = url.hash;
    return inner;
  } catch {
    return null;
  }
}

/**
 * Remove known tracking parameters from an HTTP(S) URL. Optionally unwraps
 * Google AMP viewer / AMP cache URLs. Non-HTTP(S) URLs are returned untouched.
 *
 * Pure and dependency-free so the popup, content scripts and tests all share
 * the exact same logic.
 */
export function cleanUrl(raw: string, options: CleanUrlOptions = {}): CleanUrlResult {
  const unchanged: CleanUrlResult = { url: raw, changed: false, removedParams: [], ampNormalized: false };

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return unchanged;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return unchanged;

  let working = parsed;
  let ampNormalized = false;

  if (options.amp !== false) {
    const unwrapped = unwrapAmp(parsed);
    if (unwrapped) {
      working = unwrapped;
      ampNormalized = !sameUrl(parsed, unwrapped);
    }
  }

  const removedParams: string[] = [];
  const rawQuery = working.search.startsWith('?') ? working.search.slice(1) : '';
  if (rawQuery) {
    const segments = rawQuery.split('&');
    const kept: string[] = [];
    for (const segment of segments) {
      const rawKey = segment.split('=', 1)[0] ?? '';
      const key = decodeParamKey(rawKey);
      if (key && isTrackingParam(key)) {
        removedParams.push(key);
      } else {
        kept.push(segment);
      }
    }
    if (removedParams.length > 0) {
      const cleaned = kept.filter((segment) => segment.length > 0);
      working.search = cleaned.length > 0 ? `?${cleaned.join('&')}` : '';
    }
  }

  const changed = ampNormalized || removedParams.length > 0;
  if (!changed) return unchanged;

  return {
    url: working.href,
    changed: working.href !== raw,
    removedParams,
    ampNormalized,
  };
}

function sameUrl(a: URL, b: URL): boolean {
  return a.href === b.href;
}

export function cleanUrlString(raw: string, options?: CleanUrlOptions): string {
  return cleanUrl(raw, options).url;
}
