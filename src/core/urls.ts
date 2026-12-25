import { isTrackingParam, normalizeCustomParams } from '../modules/links/params';

export interface CleanUrlOptions {
  /** Unwrap Google AMP viewer / AMP cache URLs. Defaults to true. */
  amp?: boolean;
  /** Unwrap known redirect wrappers (Facebook, YouTube, Google, etc.). Defaults to true. */
  redirects?: boolean;
  /** Extra tracking parameter names (for example user-defined custom params). */
  extraParams?: readonly string[];
}

export interface CleanUrlResult {
  url: string;
  changed: boolean;
  removedParams: string[];
  ampNormalized: boolean;
  redirectUnwrapped: boolean;
}

const GOOGLE_HOST_RE = /^(?:www\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
const HOST_LIKE_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i;
const MAX_UNWRAP_PASSES = 2;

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

function parseRedirectTarget(raw: string | null): URL | null {
  if (!raw) return null;
  const candidate = raw.trim();
  if (!/^https?:\/\//i.test(candidate)) return null;
  try {
    const target = new URL(candidate);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    if (target.username || target.password) return null;
    return target;
  } catch {
    return null;
  }
}

/**
 * Unwrap a known redirect wrapper URL (link shims that hide the destination
 * in a query parameter). Returns the destination URL, or null when `url` is
 * not a recognized wrapper or its target is not a safe absolute HTTP(S) URL.
 */
export function unwrapRedirect(url: URL): URL | null {
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if ((host === 'l.facebook.com' || host === 'lm.facebook.com') && path === '/l.php') {
    return parseRedirectTarget(url.searchParams.get('u'));
  }
  if (host === 'l.instagram.com' && path === '/') {
    return parseRedirectTarget(url.searchParams.get('u'));
  }
  if ((host === 'www.youtube.com' || host === 'youtube.com') && path === '/redirect') {
    return parseRedirectTarget(url.searchParams.get('q'));
  }
  if (GOOGLE_HOST_RE.test(host) && path === '/url') {
    return parseRedirectTarget(url.searchParams.get('q')) ?? parseRedirectTarget(url.searchParams.get('url'));
  }
  if (host === 'out.reddit.com') {
    return parseRedirectTarget(url.searchParams.get('url'));
  }
  if (host.endsWith('.safelinks.protection.outlook.com')) {
    return parseRedirectTarget(url.searchParams.get('url'));
  }
  if (host === 'slack-redir.net' && path === '/link') {
    return parseRedirectTarget(url.searchParams.get('url'));
  }
  return null;
}

/**
 * Remove known and custom tracking parameters from an HTTP(S) URL. Optionally
 * unwraps Google AMP viewer / AMP cache URLs and known redirect wrappers (two
 * unwrap passes at most, so wrappers can chain). Non-HTTP(S) URLs are returned
 * untouched.
 *
 * Pure and dependency-free so the popup, content scripts and tests all share
 * the exact same logic.
 */
export function cleanUrl(raw: string, options: CleanUrlOptions = {}): CleanUrlResult {
  const unchanged: CleanUrlResult = {
    url: raw,
    changed: false,
    removedParams: [],
    ampNormalized: false,
    redirectUnwrapped: false,
  };

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return unchanged;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return unchanged;

  let working = parsed;
  let ampNormalized = false;
  let redirectUnwrapped = false;
  const ampEnabled = options.amp !== false;
  const redirectsEnabled = options.redirects !== false;

  for (let pass = 0; pass < MAX_UNWRAP_PASSES; pass += 1) {
    let advanced = false;
    if (ampEnabled) {
      const unwrapped = unwrapAmp(working);
      if (unwrapped && !sameUrl(working, unwrapped)) {
        working = unwrapped;
        ampNormalized = true;
        advanced = true;
      }
    }
    if (redirectsEnabled) {
      const unwrapped = unwrapRedirect(working);
      if (unwrapped && !sameUrl(working, unwrapped)) {
        working = unwrapped;
        redirectUnwrapped = true;
        advanced = true;
      }
    }
    if (!advanced) break;
  }

  const extraSet = new Set<string>(options.extraParams ? normalizeCustomParams(options.extraParams) : []);
  const removedParams: string[] = [];
  const rawQuery = working.search.startsWith('?') ? working.search.slice(1) : '';
  if (rawQuery) {
    const segments = rawQuery.split('&');
    const kept: string[] = [];
    for (const segment of segments) {
      const rawKey = segment.split('=', 1)[0] ?? '';
      const key = decodeParamKey(rawKey);
      if (key && (isTrackingParam(key) || extraSet.has(key.toLowerCase()))) {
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

  if (!ampNormalized && !redirectUnwrapped && removedParams.length === 0) return unchanged;

  return {
    url: working.href,
    changed: working.href !== raw,
    removedParams,
    ampNormalized,
    redirectUnwrapped,
  };
}

function sameUrl(a: URL, b: URL): boolean {
  return a.href === b.href;
}

export function cleanUrlString(raw: string, options?: CleanUrlOptions): string {
  return cleanUrl(raw, options).url;
}
